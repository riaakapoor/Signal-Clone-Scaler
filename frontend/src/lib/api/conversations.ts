import { apiFetch, apiFetchBlob } from "@/lib/api/client";
import type {
  Conversation,
  MessageItem,
  MessagePage,
  MessageReaction,
  MessageReceiptDetail,
} from "@/types";

export const conversationsApi = {
  getAttachment(token: string, downloadUrl: string): Promise<Blob> {
    return apiFetchBlob(downloadUrl, token);
  },

  list(token: string): Promise<Conversation[]> {
    return apiFetch<Conversation[]>("/conversations", {}, token);
  },

  getOrCreateDirect(token: string, recipientId: string): Promise<Conversation> {
    return apiFetch<Conversation>(
      "/conversations/direct",
      {
        method: "POST",
        body: JSON.stringify({ recipient_id: recipientId }),
      },
      token
    );
  },

  createGroup(
    token: string,
    payload: { title: string; description?: string | null; member_ids: string[] }
  ): Promise<Conversation> {
    return apiFetch<Conversation>(
      "/conversations/groups",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      token
    );
  },

  updateGroup(
    token: string,
    conversationId: string,
    payload: { title?: string; description?: string | null }
  ): Promise<Conversation> {
    return apiFetch<Conversation>(
      `/conversations/${conversationId}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      },
      token
    );
  },

  uploadGroupAvatar(
    token: string,
    conversationId: string,
    file: File
  ): Promise<Conversation> {
    const formData = new FormData();
    formData.append("file", file);
    return apiFetch<Conversation>(
      `/conversations/${conversationId}/avatar`,
      {
        method: "POST",
        body: formData,
      },
      token
    );
  },

  deleteGroupAvatar(token: string, conversationId: string): Promise<Conversation> {
    return apiFetch<Conversation>(
      `/conversations/${conversationId}/avatar`,
      { method: "DELETE" },
      token
    );
  },

  addMembers(
    token: string,
    conversationId: string,
    userIds: string[]
  ): Promise<Conversation> {
    return apiFetch<Conversation>(
      `/conversations/${conversationId}/members`,
      {
        method: "POST",
        body: JSON.stringify({ user_ids: userIds }),
      },
      token
    );
  },

  updateMemberRole(
    token: string,
    conversationId: string,
    targetUserId: string,
    role: "admin" | "member"
  ): Promise<Conversation> {
    return apiFetch<Conversation>(
      `/conversations/${conversationId}/members/${targetUserId}`,
      {
        method: "PATCH",
        body: JSON.stringify({ role }),
      },
      token
    );
  },

  removeOrLeaveMember(
    token: string,
    conversationId: string,
    targetUserId: string
  ): Promise<void> {
    return apiFetch<void>(
      `/conversations/${conversationId}/members/${targetUserId}`,
      { method: "DELETE" },
      token
    );
  },

  getMessageReceipts(
    token: string,
    messageId: string
  ): Promise<MessageReceiptDetail[]> {
    return apiFetch<MessageReceiptDetail[]>(`/messages/${messageId}/receipts`, {}, token);
  },

  get(token: string, conversationId: string): Promise<Conversation> {
    return apiFetch<Conversation>(`/conversations/${conversationId}`, {}, token);
  },

  updatePreferences(
    token: string,
    conversationId: string,
    payload: {
      is_pinned?: boolean;
      is_archived?: boolean;
      muted_until?: string | null;
    }
  ): Promise<Conversation> {
    return apiFetch<Conversation>(
      `/conversations/${conversationId}/preferences`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      },
      token
    );
  },

  updateDisappearingTimer(
    token: string,
    conversationId: string,
    seconds: number
  ): Promise<Conversation> {
    return apiFetch<Conversation>(
      `/conversations/${conversationId}/disappearing-timer`,
      {
        method: "PATCH",
        body: JSON.stringify({ seconds }),
      },
      token
    );
  },

  getMessages(
    token: string,
    conversationId: string,
    beforeSeq?: number,
    limit = 50
  ): Promise<MessagePage> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (beforeSeq !== undefined) params.set("before_seq", String(beforeSeq));
    return apiFetch<MessagePage>(
      `/conversations/${conversationId}/messages?${params.toString()}`,
      {},
      token
    );
  },

  sendMessage(
    token: string,
    conversationId: string,
    payload: {
      body: string;
      client_msg_id?: string;
      reply_to_message_id?: string | null;
    }
  ): Promise<MessageItem> {
    return apiFetch<MessageItem>(
      `/conversations/${conversationId}/messages`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      token
    );
  },

  sendAttachment(
    token: string,
    conversationId: string,
    file: File,
    caption: string,
    clientMsgId: string,
    replyToMessageId?: string
  ): Promise<MessageItem> {
    const formData = new FormData();
    formData.append("file", file);
    if (caption) formData.append("caption", caption);
    formData.append("client_msg_id", clientMsgId);
    if (replyToMessageId) formData.append("reply_to_message_id", replyToMessageId);
    return apiFetch<MessageItem>(
      `/conversations/${conversationId}/attachments`,
      { method: "POST", body: formData },
      token
    );
  },

  setReaction(token: string, messageId: string, emoji: string): Promise<MessageReaction[]> {
    return apiFetch<MessageReaction[]>(
      `/messages/${messageId}/reactions`,
      { method: "PUT", body: JSON.stringify({ emoji }) },
      token
    );
  },

  removeReaction(token: string, messageId: string): Promise<MessageReaction[]> {
    return apiFetch<MessageReaction[]>(
      `/messages/${messageId}/reactions`,
      { method: "DELETE" },
      token
    );
  },

  markRead(
    token: string,
    conversationId: string,
    upToSeq: number
  ): Promise<{ last_read_message_seq: number }> {
    return apiFetch<{ last_read_message_seq: number }>(
      `/conversations/${conversationId}/read`,
      {
        method: "POST",
        body: JSON.stringify({ up_to_seq: upToSeq }),
      },
      token
    );
  },
};
