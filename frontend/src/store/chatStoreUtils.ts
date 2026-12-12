import type { Conversation, MessageItem, MessageReaction } from "@/types";
import type { ChatState } from "@/store/chatStoreTypes";

export function sortConversations(list: Conversation[]): Conversation[] {
  return [...list].sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
    return new Date(b.last_activity_at).getTime() - new Date(a.last_activity_at).getTime();
  });
}

export function generateClientMsgId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `cm-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function upsertConversation(
  list: Conversation[],
  conversation: Conversation
): Conversation[] {
  const exists = list.some((item) => item.id === conversation.id);
  const next = exists
    ? list.map((item) => (item.id === conversation.id ? conversation : item))
    : [conversation, ...list];
  return sortConversations(next);
}

export function upsertMessage(list: MessageItem[], message: MessageItem): MessageItem[] {
  const index = list.findIndex(
    (item) =>
      item.id === message.id ||
      (message.client_msg_id && item.client_msg_id === message.client_msg_id)
  );
  const merged =
    index >= 0
      ? list.map((item, itemIndex) => (itemIndex === index ? message : item))
      : [...list, message];
  return merged.sort((a, b) => a.seq - b.seq);
}

export function updateMessageReactions(
  state: ChatState,
  conversationId: string,
  messageId: string,
  reactions: MessageReaction[]
): Partial<ChatState> {
  return {
    messagesByConv: {
      ...state.messagesByConv,
      [conversationId]: (state.messagesByConv[conversationId] ?? []).map((message) =>
        message.id === messageId ? { ...message, reactions } : message
      ),
    },
    conversations: state.conversations.map((conversation) =>
      conversation.id === conversationId &&
      conversation.last_message?.id === messageId
        ? {
            ...conversation,
            last_message: { ...conversation.last_message, reactions },
          }
        : conversation
    ),
  };
}
