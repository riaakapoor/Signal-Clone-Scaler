import type { StoreApi } from "zustand";
import { getConversationDisplay } from "@/lib/formatters";
import {
  formatNotificationContent,
  isConversationMuted,
  playNotificationChime,
  triggerBrowserNotification,
} from "@/lib/notifications";
import { useAuthStore } from "@/store/useAuthStore";
import {
  sortConversations,
  updateMessageReactions,
  upsertConversation,
} from "@/store/chatStoreUtils";
import type { ChatState } from "@/store/chatStoreTypes";
import type {
  Conversation,
  MessageItem,
  MessageReaction,
  ReceiptsSummary,
  WSIncomingEvent,
} from "@/types";

type SetChatState = StoreApi<ChatState>["setState"];
type GetChatState = StoreApi<ChatState>["getState"];

const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function clearTypingTimers(): void {
  typingTimers.forEach((timer) => clearTimeout(timer));
  typingTimers.clear();
}

export function createChatStoreWebSocketHandler(
  set: SetChatState,
  get: GetChatState
): (event: WSIncomingEvent) => void {
  return (event) => {
    const currentUser = useAuthStore.getState().user;
    if (!currentUser) return;

    if (event.type === "error") {
      const clientMsgId = String(event.payload.client_msg_id ?? "");
      const errorMessage = String(
        event.payload.message ?? "Message could not be sent."
      );
      const toastId = `toast-ws-error-${clientMsgId || Date.now()}`;
      set((state) => {
        let conversationId = state.activeConversationId ?? "";
        const messagesByConv = { ...state.messagesByConv };

        if (clientMsgId) {
          for (const [convId, messages] of Object.entries(messagesByConv)) {
            if (messages.some((message) => message.client_msg_id === clientMsgId)) {
              conversationId = convId;
              messagesByConv[convId] = messages.filter(
                (message) => message.client_msg_id !== clientMsgId
              );
              break;
            }
          }
        }

        return {
          messagesByConv,
          toast: {
            id: toastId,
            conversationId,
            title: "Message not sent",
            body: errorMessage,
          },
        };
      });
      setTimeout(() => {
        if (get().toast?.id === toastId) set({ toast: null });
      }, 4500);
      return;
    }

    if (event.type === "conversation.updated") {
      const updatedConv = event.payload.conversation as Conversation;
      set((state) => ({
        conversations: upsertConversation(state.conversations, updatedConv),
      }));
      return;
    }

    if (event.type === "conversation.removed") {
      const removedId = String(event.payload.conversation_id || "");
      set((state) => ({
        conversations: state.conversations.filter((conversation) => conversation.id !== removedId),
        activeConversationId:
          state.activeConversationId === removedId ? null : state.activeConversationId,
      }));
      return;
    }

    if (event.type === "message.ack") {
      const { client_msg_id, message_id, conversation_id, seq, created_at } =
        event.payload as {
          client_msg_id: string;
          message_id: string;
          conversation_id: string;
          seq: number;
          created_at: string;
        };

      set((state) => ({
        messagesByConv: {
          ...state.messagesByConv,
          [conversation_id]: (state.messagesByConv[conversation_id] ?? []).map((message) =>
            message.client_msg_id === client_msg_id
              ? {
                  ...message,
                  id: message_id,
                  seq,
                  created_at,
                  status: message.status === "sending" ? "sent" : message.status,
                }
              : message
          ),
        },
      }));
      return;
    }

    if (event.type === "message.new") {
      const incoming = event.payload.message as MessageItem;
      if (
        incoming.expires_at &&
        new Date(incoming.expires_at).getTime() <= Date.now()
      ) {
        return;
      }
      const conversationId = incoming.conversation_id;
      const isActive = get().activeConversationId === conversationId;
      const isFromOther = incoming.sender_id !== currentUser.id;
      const isSystem = incoming.message_type === "system";

      const targetConversation = get().conversations.find(
        (conversation) => conversation.id === conversationId
      );
      if (!targetConversation) {
        get().fetchConversations().catch(() => {});
      }

      const isAppHidden = typeof document !== "undefined" && document.hidden;

      set((state) => {
        const list = state.messagesByConv[conversationId] ?? [];
        const matchIndex = list.findIndex(
          (message) =>
            message.id === incoming.id ||
            (incoming.client_msg_id &&
              message.client_msg_id === incoming.client_msg_id)
        );
        const nextList =
          matchIndex >= 0
            ? list.map((message, index) =>
                index === matchIndex ? incoming : message
              )
            : [...list, incoming].sort((a, b) => a.seq - b.seq);

        const nextTyping = { ...state.typingByConv };
        if (incoming.sender_id && nextTyping[conversationId]) {
          nextTyping[conversationId] = nextTyping[conversationId].filter(
            (userId) => userId !== incoming.sender_id
          );
        }

        const shouldMarkReadNow = isActive && !isAppHidden;

        return {
          messagesByConv: { ...state.messagesByConv, [conversationId]: nextList },
          typingByConv: nextTyping,
          conversations: sortConversations(
            state.conversations.map((conversation) => {
              if (conversation.id !== conversationId) return conversation;
              const incrementUnread =
                isFromOther && !isSystem && !shouldMarkReadNow ? 1 : 0;
              return {
                ...conversation,
                last_message: incoming,
                last_activity_at: incoming.created_at,
                unread_count: shouldMarkReadNow
                  ? 0
                  : conversation.unread_count + incrementUnread,
                last_read_message_seq: shouldMarkReadNow
                  ? Math.max(conversation.last_read_message_seq, incoming.seq)
                  : conversation.last_read_message_seq,
              };
            })
          ),
        };
      });

      if (isFromOther && !isSystem) {
        get().wsSender?.("receipt.delivered", {
          conversation_id: conversationId,
          message_ids: [incoming.id],
        });
        if (isActive && !isAppHidden) {
          get().markConversationRead(conversationId, incoming.seq).catch(() => {});
        } else {
          const conversation = get().conversations.find(
            (item) => item.id === conversationId
          );
          const muted = conversation
            ? isConversationMuted(conversation.muted_until)
            : false;
          if (!muted) {
            if (currentUser.sound_enabled) {
              playNotificationChime();
            }
            if (currentUser.notifications_enabled) {
              const senderMember = conversation?.members.find(
                (member) => member.user_id === incoming.sender_id
              );
              const senderName =
                senderMember?.nickname ||
                senderMember?.user.display_name ||
                "New Message";
              const conversationTitle =
                conversation?.type === "group"
                  ? getConversationDisplay(conversation, currentUser.id).name
                  : null;
              const content = formatNotificationContent(
                currentUser.notification_preview,
                senderName,
                conversationTitle,
                incoming.body
              );

              if (isAppHidden) {
                triggerBrowserNotification(content, `conv-${conversationId}`, () => {
                  get().selectConversation(conversationId).catch(() => {});
                });
              } else {
                const toastId = `toast-${incoming.id}`;
                set({
                  toast: {
                    id: toastId,
                    conversationId,
                    title: content.title,
                    body: content.body,
                  },
                });
                setTimeout(() => {
                  if (get().toast?.id === toastId) set({ toast: null });
                }, 4500);
              }
            }
          }
        }
      }
      return;
    }

    if (event.type === "receipt.updated") {
      const { conversation_id, message_id, status, receipts_summary } =
        event.payload as {
          conversation_id: string;
          message_id: string;
          status: "sent" | "delivered" | "read";
          receipts_summary?: ReceiptsSummary;
        };

      const rank = { sending: 0, sent: 1, delivered: 2, read: 3 };
      set((state) => ({
        receiptUpdateVersions: {
          ...state.receiptUpdateVersions,
          [message_id]: (state.receiptUpdateVersions[message_id] ?? 0) + 1,
        },
        messagesByConv: {
          ...state.messagesByConv,
          [conversation_id]: (state.messagesByConv[conversation_id] ?? []).map((message) =>
            message.id === message_id
              ? {
                  ...message,
                  status:
                    rank[status] >= rank[message.status]
                      ? status
                      : message.status,
                  receipts_summary:
                    receipts_summary ?? message.receipts_summary,
                }
              : message
          ),
        },
        conversations: state.conversations.map((conversation) =>
          conversation.id === conversation_id &&
          conversation.last_message?.id === message_id
            ? {
                ...conversation,
                last_message: {
                  ...conversation.last_message,
                  status:
                    rank[status] >= rank[conversation.last_message.status]
                      ? status
                      : conversation.last_message.status,
                  receipts_summary:
                    receipts_summary ?? conversation.last_message.receipts_summary,
                },
              }
            : conversation
        ),
      }));
      return;
    }

    if (event.type === "reaction.updated") {
      const { conversation_id, message_id, reactions } = event.payload as {
        conversation_id: string;
        message_id: string;
        reactions: MessageReaction[];
      };
      set((state) =>
        updateMessageReactions(state, conversation_id, message_id, reactions)
      );
      return;
    }

    if (event.type === "typing.updated") {
      const { conversation_id, user_id, is_typing } = event.payload as {
        conversation_id: string;
        user_id: string;
        is_typing: boolean;
      };
      const timerKey = `${conversation_id}:${user_id}`;
      const existingTimer = typingTimers.get(timerKey);
      if (existingTimer) {
        clearTimeout(existingTimer);
        typingTimers.delete(timerKey);
      }

      set((state) => {
        const current = state.typingByConv[conversation_id] ?? [];
        const next = is_typing
          ? Array.from(new Set([...current, user_id]))
          : current.filter((id) => id !== user_id);
        return {
          typingByConv: { ...state.typingByConv, [conversation_id]: next },
        };
      });

      if (is_typing) {
        const timeout = setTimeout(() => {
          typingTimers.delete(timerKey);
          set((state) => ({
            typingByConv: {
              ...state.typingByConv,
              [conversation_id]: (state.typingByConv[conversation_id] ?? []).filter(
                (id) => id !== user_id
              ),
            },
          }));
        }, 5000);
        typingTimers.set(timerKey, timeout);
      }
      return;
    }

    if (event.type === "presence.updated") {
      const { user_id, is_online, last_seen_at } = event.payload as {
        user_id: string;
        is_online: boolean;
        last_seen_at: string | null;
      };
      set((state) => ({
        contacts: state.contacts.map((contact) =>
          contact.contact_user_id === user_id
            ? {
                ...contact,
                is_online,
                user: {
                  ...contact.user,
                  last_seen_at: last_seen_at ?? contact.user.last_seen_at,
                },
              }
            : contact
        ),
        conversations: state.conversations.map((conversation) => ({
          ...conversation,
          members: conversation.members.map((member) =>
            member.user_id === user_id
              ? {
                  ...member,
                  is_online,
                  user: {
                    ...member.user,
                    last_seen_at: last_seen_at ?? member.user.last_seen_at,
                  },
                }
              : member
          ),
        })),
      }));
    }
  };
}
