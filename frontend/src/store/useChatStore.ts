import { create } from "zustand";
import { ApiError, contactsApi, conversationsApi } from "@/lib/api";
import { isConversationMuted } from "@/lib/notifications";
import { useAuthStore } from "@/store/useAuthStore";
import {
  generateClientMsgId,
  sortConversations,
  updateMessageReactions,
  upsertConversation,
  upsertMessage,
} from "@/store/chatStoreUtils";
import {
  clearTypingTimers,
  createChatStoreWebSocketHandler,
} from "@/store/chatStoreWebSocket";
import type { ChatState } from "@/store/chatStoreTypes";
import type { MessageItem } from "@/types";

export type { NotificationToast } from "@/store/chatStoreTypes";

export const useChatStore = create<ChatState>((set, get) => ({
  contacts: [],
  loadingContacts: false,
  contactsError: null,

  conversations: [],
  activeConversationId: null,
  loadingConversations: false,
  conversationsError: null,

  messagesByConv: {},
  hasMoreByConv: {},
  loadingMessagesByConv: {},
  messagesErrorByConv: {},
  unreadDividerSeqByConv: {},

  typingByConv: {},
  wsStatus: "disconnected",
  wsSender: null,
  toast: null,
  receiptUpdateVersions: {},

  setWsStatus: (wsStatus) => set({ wsStatus }),
  setWsSender: (wsSender) => set({ wsSender }),
  dismissToast: () => set({ toast: null }),

  resetChatState: () => {
    clearTypingTimers();
    set({
      contacts: [],
      loadingContacts: false,
      contactsError: null,
      conversations: [],
      activeConversationId: null,
      loadingConversations: false,
      conversationsError: null,
      messagesByConv: {},
      hasMoreByConv: {},
      loadingMessagesByConv: {},
      messagesErrorByConv: {},
      unreadDividerSeqByConv: {},
      typingByConv: {},
      wsStatus: "disconnected",
      wsSender: null,
      toast: null,
      receiptUpdateVersions: {},
    });
  },

  fetchContacts: async () => {
    const token = useAuthStore.getState().accessToken;
    if (!token) return;
    set({ loadingContacts: true, contactsError: null });
    try {
      const contacts = await contactsApi.list(token);
      set({ contacts, loadingContacts: false });
    } catch (err) {
      set({
        loadingContacts: false,
        contactsError: err instanceof ApiError ? err.detail : "Failed to load contacts.",
      });
    }
  },

  addContact: async (payload) => {
    const token = useAuthStore.getState().accessToken;
    if (!token) throw new Error("Not authenticated");
    const created = await contactsApi.add(token, payload);
    set((state) => ({ contacts: [...state.contacts, created] }));
    return created;
  },

  updateContact: async (contactUserId, payload) => {
    const token = useAuthStore.getState().accessToken;
    if (!token) throw new Error("Not authenticated");
    const updated = await contactsApi.update(token, contactUserId, payload);
    set((state) => ({
      contacts: state.contacts.map((c) =>
        c.contact_user_id === contactUserId ? updated : c
      ),
    }));
    await get().fetchConversations();
    return updated;
  },

  deleteContact: async (contactUserId) => {
    const token = useAuthStore.getState().accessToken;
    if (!token) throw new Error("Not authenticated");
    await contactsApi.remove(token, contactUserId);
    set((state) => ({
      contacts: state.contacts.filter((c) => c.contact_user_id !== contactUserId),
    }));
    await get().fetchConversations();
  },

  fetchConversations: async () => {
    const token = useAuthStore.getState().accessToken;
    if (!token) return;
    set({ loadingConversations: true, conversationsError: null });
    try {
      const list = await conversationsApi.list(token);
      set({
        conversations: sortConversations(list),
        loadingConversations: false,
      });
    } catch (err) {
      set({
        loadingConversations: false,
        conversationsError:
          err instanceof ApiError ? err.detail : "Failed to load conversations.",
      });
    }
  },

  openDirectConversation: async (recipientId) => {
    const token = useAuthStore.getState().accessToken;
    if (!token) throw new Error("Not authenticated");
    const conv = await conversationsApi.getOrCreateDirect(token, recipientId);
    set((state) => ({
      conversations: upsertConversation(state.conversations, conv),
    }));
    await get().selectConversation(conv.id);
    return conv;
  },

  createGroup: async ({ title, description, memberIds, avatarFile }) => {
    const token = useAuthStore.getState().accessToken;
    if (!token) throw new Error("Not authenticated");
    let group = await conversationsApi.createGroup(token, {
      title,
      description: description ?? null,
      member_ids: memberIds,
    });
    if (avatarFile) {
      group = await conversationsApi.uploadGroupAvatar(token, group.id, avatarFile);
    }
    set((state) => ({
      conversations: upsertConversation(state.conversations, group),
    }));
    await get().selectConversation(group.id);
    return group;
  },

  updateGroup: async (conversationId, payload) => {
    const token = useAuthStore.getState().accessToken;
    if (!token) throw new Error("Not authenticated");
    const updated = await conversationsApi.updateGroup(token, conversationId, payload);
    set((state) => ({
      conversations: upsertConversation(state.conversations, updated),
    }));
    return updated;
  },

  uploadGroupAvatar: async (conversationId, file) => {
    const token = useAuthStore.getState().accessToken;
    if (!token) throw new Error("Not authenticated");
    const updated = await conversationsApi.uploadGroupAvatar(token, conversationId, file);
    set((state) => ({
      conversations: upsertConversation(state.conversations, updated),
    }));
    return updated;
  },

  deleteGroupAvatar: async (conversationId) => {
    const token = useAuthStore.getState().accessToken;
    if (!token) throw new Error("Not authenticated");
    const updated = await conversationsApi.deleteGroupAvatar(token, conversationId);
    set((state) => ({
      conversations: upsertConversation(state.conversations, updated),
    }));
    return updated;
  },

  addGroupMembers: async (conversationId, userIds) => {
    const token = useAuthStore.getState().accessToken;
    if (!token) throw new Error("Not authenticated");
    const updated = await conversationsApi.addMembers(token, conversationId, userIds);
    set((state) => ({
      conversations: upsertConversation(state.conversations, updated),
    }));
    return updated;
  },

  updateGroupMemberRole: async (conversationId, targetUserId, role) => {
    const token = useAuthStore.getState().accessToken;
    if (!token) throw new Error("Not authenticated");
    const updated = await conversationsApi.updateMemberRole(
      token,
      conversationId,
      targetUserId,
      role
    );
    set((state) => ({
      conversations: upsertConversation(state.conversations, updated),
    }));
    return updated;
  },

  removeOrLeaveGroupMember: async (conversationId, targetUserId) => {
    const token = useAuthStore.getState().accessToken;
    const currentUserId = useAuthStore.getState().user?.id;
    if (!token) throw new Error("Not authenticated");
    await conversationsApi.removeOrLeaveMember(token, conversationId, targetUserId);
    if (targetUserId === currentUserId) {
      set((state) => ({
        conversations: state.conversations.filter((c) => c.id !== conversationId),
        activeConversationId:
          state.activeConversationId === conversationId
            ? null
            : state.activeConversationId,
      }));
    } else {
      const updated = await conversationsApi.get(token, conversationId);
      set((state) => ({
        conversations: upsertConversation(state.conversations, updated),
      }));
    }
  },

  updateDisappearingTimer: async (conversationId, seconds) => {
    const token = useAuthStore.getState().accessToken;
    if (!token) throw new Error("Not authenticated");
    const updated = await conversationsApi.updateDisappearingTimer(
      token,
      conversationId,
      seconds
    );
    set((state) => ({
      conversations: upsertConversation(state.conversations, updated),
    }));
    return updated;
  },

  selectConversation: async (conversationId) => {
    const prevId = get().activeConversationId;
    const targetConv = conversationId
      ? get().conversations.find((c) => c.id === conversationId)
      : null;

    set((state) => {
      const nextDividers = { ...state.unreadDividerSeqByConv };
      if (prevId && prevId !== conversationId) {
        nextDividers[prevId] = null;
      }
      if (conversationId && targetConv && targetConv.unread_count > 0) {
        nextDividers[conversationId] = targetConv.last_read_message_seq;
      } else if (conversationId) {
        nextDividers[conversationId] = null;
      }
      return {
        activeConversationId: conversationId,
        unreadDividerSeqByConv: nextDividers,
      };
    });

    if (!conversationId) return;

    const existingMsgs = get().messagesByConv[conversationId];
    if (!existingMsgs) {
      await get().loadMessages(conversationId, false);
    }

    const msgs = get().messagesByConv[conversationId] ?? [];
    const maxSeq = msgs.length > 0 ? msgs[msgs.length - 1].seq : 0;
    const conv = get().conversations.find((c) => c.id === conversationId);
    if (maxSeq > 0 && conv && conv.unread_count > 0) {
      await get().markConversationRead(conversationId, maxSeq);
    }
  },

  loadMessages: async (conversationId, loadOlder = false) => {
    const token = useAuthStore.getState().accessToken;
    if (!token) return;

    const currentMsgs = get().messagesByConv[conversationId] ?? [];
    const beforeSeq =
      loadOlder && currentMsgs.length > 0 ? currentMsgs[0].seq : undefined;

    set((state) => ({
      loadingMessagesByConv: { ...state.loadingMessagesByConv, [conversationId]: true },
      messagesErrorByConv: { ...state.messagesErrorByConv, [conversationId]: null },
    }));

    try {
      const page = await conversationsApi.getMessages(token, conversationId, beforeSeq, 50);
      set((state) => {
        const existing = state.messagesByConv[conversationId] ?? [];
        const merged = loadOlder ? [...page.messages, ...existing] : page.messages;
        const deduped = Array.from(
          new Map(merged.map((m) => [m.id, m])).values()
        ).sort((a, b) => a.seq - b.seq);

        return {
          messagesByConv: { ...state.messagesByConv, [conversationId]: deduped },
          hasMoreByConv: { ...state.hasMoreByConv, [conversationId]: page.has_more },
          loadingMessagesByConv: {
            ...state.loadingMessagesByConv,
            [conversationId]: false,
          },
        };
      });
    } catch (err) {
      set((state) => ({
        loadingMessagesByConv: {
          ...state.loadingMessagesByConv,
          [conversationId]: false,
        },
        messagesErrorByConv: {
          ...state.messagesErrorByConv,
          [conversationId]:
            err instanceof ApiError ? err.detail : "Failed to load messages.",
        },
      }));
    }
  },

  togglePinConversation: async (conversationId) => {
    const token = useAuthStore.getState().accessToken;
    const conv = get().conversations.find((c) => c.id === conversationId);
    if (!token || !conv) return;
    const updated = await conversationsApi.updatePreferences(token, conversationId, {
      is_pinned: !conv.is_pinned,
    });
    set((state) => ({
      conversations: upsertConversation(state.conversations, updated),
    }));
  },

  toggleMuteConversation: async (conversationId, hours = 24 * 365) => {
    const token = useAuthStore.getState().accessToken;
    const conv = get().conversations.find((c) => c.id === conversationId);
    if (!token || !conv) return;
    const currentlyMuted = isConversationMuted(conv.muted_until);
    const nextMutedUntil = currentlyMuted
      ? null
      : new Date(Date.now() + hours * 3600 * 1000).toISOString();
    const updated = await conversationsApi.updatePreferences(token, conversationId, {
      muted_until: nextMutedUntil,
    });
    set((state) => ({
      conversations: upsertConversation(state.conversations, updated),
    }));
  },

  toggleArchiveConversation: async (conversationId) => {
    const token = useAuthStore.getState().accessToken;
    const conv = get().conversations.find((c) => c.id === conversationId);
    if (!token || !conv) return;
    const updated = await conversationsApi.updatePreferences(token, conversationId, {
      is_archived: !conv.is_archived,
    });
    set((state) => ({
      conversations: upsertConversation(state.conversations, updated),
      activeConversationId:
        state.activeConversationId === conversationId
          ? null
          : state.activeConversationId,
    }));
  },

  markConversationRead: async (conversationId, upToSeq) => {
    const token = useAuthStore.getState().accessToken;
    if (!token || upToSeq <= 0) return;

    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === conversationId
          ? {
              ...c,
              unread_count: 0,
              last_read_message_seq: Math.max(c.last_read_message_seq, upToSeq),
            }
          : c
      ),
    }));

    const sentViaWs = get().wsSender?.("receipt.read", {
      conversation_id: conversationId,
      up_to_seq: upToSeq,
    });
    if (!sentViaWs) {
      await conversationsApi.markRead(token, conversationId, upToSeq).catch(() => {});
    }
  },

  markVisibleConversationRead: async (conversationId) => {
    const state = get();
    const conversation = state.conversations.find((c) => c.id === conversationId);
    const messages = state.messagesByConv[conversationId] ?? [];
    const maxSeq = messages.length > 0 ? messages[messages.length - 1].seq : 0;
    if (!conversation || conversation.unread_count === 0 || maxSeq === 0) return;

    set((current) => ({
      unreadDividerSeqByConv: {
        ...current.unreadDividerSeqByConv,
        [conversationId]:
          current.unreadDividerSeqByConv[conversationId] ??
          conversation.last_read_message_seq,
      },
    }));
    await get().markConversationRead(conversationId, maxSeq);
  },

  pruneExpiredMessages: (conversationId) => {
    const now = Date.now();
    set((state) => {
      const messages = state.messagesByConv[conversationId] ?? [];
      const expiredIds = new Set(
        messages
          .filter(
            (message) =>
              message.expires_at &&
              new Date(message.expires_at).getTime() <= now
          )
          .map((message) => message.id)
      );
      if (expiredIds.size === 0) return state;

      const retained = messages
        .filter((message) => !expiredIds.has(message.id))
        .map((message) =>
          message.reply_preview && expiredIds.has(message.reply_preview.id)
            ? {
                ...message,
                reply_preview: {
                  ...message.reply_preview,
                  sender_id: null,
                  body: "Message expired",
                  message_type: "system" as const,
                  attachment_filename: null,
                },
              }
            : message
        );
      return {
        messagesByConv: {
          ...state.messagesByConv,
          [conversationId]: retained,
        },
        conversations: state.conversations.map((conversation) =>
          conversation.id === conversationId &&
          conversation.last_message &&
          expiredIds.has(conversation.last_message.id)
            ? { ...conversation, last_message: retained[retained.length - 1] ?? null }
            : conversation
        ),
      };
    });
  },

  sendMessage: async (conversationId, body, replyToMessageId) => {
    const user = useAuthStore.getState().user;
    const token = useAuthStore.getState().accessToken;
    const trimmed = body.trim();
    if (!user || !token || !trimmed) return;

    const clientMsgId = generateClientMsgId();
    const conv = get().conversations.find((c) => c.id === conversationId);
    const existingMsgs = get().messagesByConv[conversationId] ?? [];
    const replyTarget = replyToMessageId
      ? existingMsgs.find((message) => message.id === replyToMessageId)
      : undefined;
    const expiresInSeconds = conv?.disappearing_timer_seconds ?? 0;
    const now = new Date();
    const optimisticSeq =
      existingMsgs.length > 0 ? existingMsgs[existingMsgs.length - 1].seq + 1 : 1;
    const recipientCount = conv
      ? Math.max(1, conv.members.filter((m) => m.user_id !== user.id).length)
      : 1;

    const optimisticMsg: MessageItem = {
      id: clientMsgId,
      conversation_id: conversationId,
      seq: optimisticSeq,
      sender_id: user.id,
      client_msg_id: clientMsgId,
      message_type: "text",
      body: trimmed,
      reply_to_message_id: replyToMessageId ?? null,
      reply_preview: replyTarget
        ? {
            id: replyTarget.id,
            sender_id: replyTarget.sender_id,
            body: replyTarget.body,
            message_type: replyTarget.message_type,
            attachment_filename: replyTarget.attachment?.filename ?? null,
          }
        : null,
      reactions: [],
      expires_in_seconds: expiresInSeconds,
      expires_at:
        expiresInSeconds > 0
          ? new Date(now.getTime() + expiresInSeconds * 1000).toISOString()
          : null,
      deleted_for_everyone_at: null,
      created_at: now.toISOString(),
      status: "sending",
      receipts_summary: {
        delivered_count: 0,
        read_count: 0,
        total_recipients: recipientCount,
      },
    };

    set((state) => ({
      unreadDividerSeqByConv: {
        ...state.unreadDividerSeqByConv,
        [conversationId]: null,
      },
      messagesByConv: {
        ...state.messagesByConv,
        [conversationId]: [...(state.messagesByConv[conversationId] ?? []), optimisticMsg],
      },
      conversations: sortConversations(
        state.conversations.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                last_message: optimisticMsg,
                last_activity_at: optimisticMsg.created_at,
              }
            : c
        )
      ),
    }));

    const sentViaWs = get().wsSender?.("message.send", {
      conversation_id: conversationId,
      client_msg_id: clientMsgId,
      body: trimmed,
      reply_to_message_id: replyToMessageId,
    });

    if (!sentViaWs) {
      try {
        const persisted = await conversationsApi.sendMessage(token, conversationId, {
          body: trimmed,
          client_msg_id: clientMsgId,
          reply_to_message_id: replyToMessageId,
        });
        set((state) => ({
          messagesByConv: {
            ...state.messagesByConv,
            [conversationId]: (state.messagesByConv[conversationId] ?? []).map((m) =>
              m.client_msg_id === clientMsgId ? persisted : m
            ),
          },
          conversations: sortConversations(
            state.conversations.map((c) =>
              c.id === conversationId
                ? {
                    ...c,
                    last_message: persisted,
                    last_activity_at: persisted.created_at,
                  }
                : c
            )
          ),
        }));
      } catch (err) {
        set((state) => ({
          messagesByConv: {
            ...state.messagesByConv,
            [conversationId]: (state.messagesByConv[conversationId] ?? []).filter(
              (m) => m.client_msg_id !== clientMsgId
            ),
          },
        }));
        throw err;
      }
    }
  },

  sendAttachment: async (conversationId, file, caption, replyToMessageId) => {
    const user = useAuthStore.getState().user;
    const token = useAuthStore.getState().accessToken;
    if (!user || !token) throw new Error("Not authenticated");
    const clientMsgId = generateClientMsgId();
    const sent = await conversationsApi.sendAttachment(
      token,
      conversationId,
      file,
      caption.trim(),
      clientMsgId,
      replyToMessageId
    );
    set((state) => ({
      messagesByConv: {
        ...state.messagesByConv,
        [conversationId]: upsertMessage(
          state.messagesByConv[conversationId] ?? [],
          sent
        ),
      },
      conversations: sortConversations(
        state.conversations.map((conversation) =>
          conversation.id === conversationId
            ? {
                ...conversation,
                last_message: sent,
                last_activity_at: sent.created_at,
              }
            : conversation
        )
      ),
    }));
    return sent;
  },

  reactToMessage: async (messageId, emoji) => {
    const token = useAuthStore.getState().accessToken;
    if (!token) throw new Error("Not authenticated");

    const reactions = await conversationsApi.setReaction(token, messageId, emoji);
    const message = Object.values(get().messagesByConv)
      .flat()
      .find((item) => item.id === messageId);
    const conversation = get().conversations.find(
      (item) => item.last_message?.id === messageId
    );
    if (message || conversation) {
      const conversationId = message?.conversation_id ?? conversation?.id;
      if (conversationId) {
        set((state) =>
          updateMessageReactions(state, conversationId, messageId, reactions)
        );
      }
    }
  },

  removeMessageReaction: async (messageId) => {
    const token = useAuthStore.getState().accessToken;
    if (!token) throw new Error("Not authenticated");

    const reactions = await conversationsApi.removeReaction(token, messageId);
    const message = Object.values(get().messagesByConv)
      .flat()
      .find((item) => item.id === messageId);
    const conversation = get().conversations.find(
      (item) => item.last_message?.id === messageId
    );
    if (message || conversation) {
      const conversationId = message?.conversation_id ?? conversation?.id;
      if (conversationId) {
        set((state) =>
          updateMessageReactions(state, conversationId, messageId, reactions)
        );
      }
    }
  },

  sendTyping: (conversationId, isTyping) => {
    const user = useAuthStore.getState().user;
    if (!user?.typing_indicators_enabled) return;
    get().wsSender?.(isTyping ? "typing.start" : "typing.stop", {
      conversation_id: conversationId,
    });
  },

  handleWsEvent: createChatStoreWebSocketHandler(set, get),
}));