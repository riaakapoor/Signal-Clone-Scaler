import type {
  ContactItem,
  Conversation,
  MessageItem,
  WSIncomingEvent,
  WSStatus,
} from "@/types";

export type WsSender = (type: string, payload: Record<string, unknown>) => boolean;

export interface NotificationToast {
  id: string;
  conversationId: string;
  title: string;
  body: string;
}

export interface ChatState {
  contacts: ContactItem[];
  loadingContacts: boolean;
  contactsError: string | null;

  conversations: Conversation[];
  activeConversationId: string | null;
  loadingConversations: boolean;
  conversationsError: string | null;

  messagesByConv: Record<string, MessageItem[]>;
  hasMoreByConv: Record<string, boolean>;
  loadingMessagesByConv: Record<string, boolean>;
  messagesErrorByConv: Record<string, string | null>;
  unreadDividerSeqByConv: Record<string, number | null>;

  typingByConv: Record<string, string[]>;
  wsStatus: WSStatus;
  wsSender: WsSender | null;
  toast: NotificationToast | null;
  receiptUpdateVersions: Record<string, number>;

  setWsStatus: (status: WSStatus) => void;
  setWsSender: (sender: WsSender | null) => void;
  dismissToast: () => void;
  resetChatState: () => void;

  fetchContacts: () => Promise<void>;
  addContact: (payload: {
    user_id?: string;
    phone_number?: string;
    username?: string;
    nickname?: string | null;
  }) => Promise<ContactItem>;
  updateContact: (
    contactUserId: string,
    payload: { nickname?: string | null; is_blocked?: boolean; is_favorite?: boolean }
  ) => Promise<ContactItem>;
  deleteContact: (contactUserId: string) => Promise<void>;

  fetchConversations: () => Promise<void>;
  openDirectConversation: (recipientId: string) => Promise<Conversation>;
  createGroup: (payload: {
    title: string;
    description?: string | null;
    memberIds: string[];
    avatarFile?: File | null;
  }) => Promise<Conversation>;
  updateGroup: (
    conversationId: string,
    payload: { title?: string; description?: string | null }
  ) => Promise<Conversation>;
  uploadGroupAvatar: (conversationId: string, file: File) => Promise<Conversation>;
  deleteGroupAvatar: (conversationId: string) => Promise<Conversation>;
  addGroupMembers: (conversationId: string, userIds: string[]) => Promise<Conversation>;
  updateGroupMemberRole: (
    conversationId: string,
    targetUserId: string,
    role: "admin" | "member"
  ) => Promise<Conversation>;
  removeOrLeaveGroupMember: (
    conversationId: string,
    targetUserId: string
  ) => Promise<void>;
  updateDisappearingTimer: (
    conversationId: string,
    seconds: number
  ) => Promise<Conversation>;

  selectConversation: (conversationId: string | null) => Promise<void>;
  loadMessages: (conversationId: string, loadOlder?: boolean) => Promise<void>;
  togglePinConversation: (conversationId: string) => Promise<void>;
  toggleMuteConversation: (conversationId: string, hours?: number) => Promise<void>;
  toggleArchiveConversation: (conversationId: string) => Promise<void>;
  markConversationRead: (conversationId: string, upToSeq: number) => Promise<void>;
  markVisibleConversationRead: (conversationId: string) => Promise<void>;
  pruneExpiredMessages: (conversationId: string) => void;

  sendMessage: (
    conversationId: string,
    body: string,
    replyToMessageId?: string
  ) => Promise<void>;
  sendAttachment: (
    conversationId: string,
    file: File,
    caption: string,
    replyToMessageId?: string
  ) => Promise<MessageItem>;
  reactToMessage: (messageId: string, emoji: string) => Promise<void>;
  removeMessageReaction: (messageId: string) => Promise<void>;
  sendTyping: (conversationId: string, isTyping: boolean) => void;
  handleWsEvent: (event: WSIncomingEvent) => void;
}
