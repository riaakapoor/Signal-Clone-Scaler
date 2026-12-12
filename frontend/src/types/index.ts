export type ThemeMode = "light" | "dark" | "system";
export type NotificationPreviewMode = "full" | "name_only" | "none";
export type PhoneNumberPrivacy = "everybody" | "nobody";
export type OtpPurpose = "signup" | "login";
export type MessageStatus = "sending" | "sent" | "delivered" | "read";
export type WSStatus = "disconnected" | "connecting" | "connected" | "reconnecting";

export interface HealthResponse {
  status: string;
  environment: string;
  database: {
    connected: boolean;
    foreign_keys: boolean;
    journal_mode: string;
  };
}

export interface UserProfile {
  id: string;
  phone_number: string;
  username: string | null;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  avatar_color: string;
  last_seen_at: string | null;
  read_receipts_enabled: boolean;
  typing_indicators_enabled: boolean;
  notifications_enabled: boolean;
  notification_preview: NotificationPreviewMode;
  sound_enabled: boolean;
  theme: ThemeMode;
  default_disappearing_seconds: number;
  phone_number_visibility: PhoneNumberPrivacy;
  phone_number_discoverability: PhoneNumberPrivacy;
  screen_lock_enabled: boolean;
  screen_security_enabled: boolean;
  created_at: string;
}

export interface PublicUserProfile {
  id: string;
  phone_number: string;
  username: string | null;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  avatar_color: string;
  last_seen_at: string | null;
}

export interface OTPRequestResponse {
  message: string;
  expires_in: number;
  dev_otp: string | null;
}

export interface SessionInfo {
  id: string;
  device_name: string;
  ip_address: string | null;
  is_primary: boolean;
  is_current: boolean;
  last_active_at: string;
  expires_at: string;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: UserProfile;
  session: SessionInfo;
}

export interface UserUpdateInput {
  display_name?: string;
  username?: string | null;
  bio?: string;
  read_receipts_enabled?: boolean;
  typing_indicators_enabled?: boolean;
  notifications_enabled?: boolean;
  notification_preview?: NotificationPreviewMode;
  sound_enabled?: boolean;
  theme?: ThemeMode;
  default_disappearing_seconds?: number;
  phone_number_visibility?: PhoneNumberPrivacy;
  phone_number_discoverability?: PhoneNumberPrivacy;
  screen_lock_enabled?: boolean;
  screen_security_enabled?: boolean;
}

export interface ContactItem {
  id: string;
  contact_user_id: string;
  nickname: string | null;
  is_blocked: boolean;
  is_favorite: boolean;
  is_online: boolean;
  user: PublicUserProfile;
  created_at: string;
  updated_at: string;
}

export interface ReceiptsSummary {
  delivered_count: number;
  read_count: number;
  total_recipients: number;
}

export interface MessageAttachment {
  id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  download_url: string;
  width: number | null;
  height: number | null;
}

export interface MessageReplyPreview {
  id: string;
  sender_id: string | null;
  body: string | null;
  message_type: "text" | "attachment" | "system";
  attachment_filename: string | null;
}

export interface MessageReaction {
  emoji: string;
  count: number;
  users: PublicUserProfile[];
  reacted_by_me?: boolean;
}

export interface MessageReceiptDetail {
  recipient_id: string;
  user: PublicUserProfile;
  delivered_at: string | null;
  read_at: string | null;
}

export interface MessageItem {
  id: string;
  conversation_id: string;
  seq: number;
  sender_id: string | null;
  client_msg_id: string | null;
  message_type: "text" | "attachment" | "system";
  body: string | null;
  reply_to_message_id: string | null;
  expires_in_seconds: number;
  expires_at: string | null;
  deleted_for_everyone_at: string | null;
  created_at: string;
  status: MessageStatus;
  receipts_summary: ReceiptsSummary;
  attachment?: MessageAttachment | null;
  reply_preview?: MessageReplyPreview | null;
  reactions?: MessageReaction[];
}

export interface MessagePage {
  messages: MessageItem[];
  has_more: boolean;
}

export interface ConversationMember {
  user_id: string;
  role: "admin" | "member";
  is_online: boolean;
  nickname: string | null;
  last_read_message_seq: number;
  joined_at: string;
  user: PublicUserProfile;
}

export interface Conversation {
  id: string;
  type: "direct" | "group";
  title: string | null;
  description: string | null;
  avatar_url: string | null;
  disappearing_timer_seconds: number;
  last_activity_at: string;
  is_pinned: boolean;
  is_archived: boolean;
  muted_until: string | null;
  last_read_message_seq: number;
  unread_count: number;
  other_user_blocked: boolean;
  blocked_by_other: boolean;
  last_message: MessageItem | null;
  members: ConversationMember[];
}

export interface WSIncomingEvent {
  type:
    | "pong"
    | "message.new"
    | "message.ack"
    | "receipt.updated"
    | "typing.updated"
    | "presence.updated"
    | "conversation.updated"
    | "conversation.removed"
    | "reaction.updated"
    | "error";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: Record<string, any>;
}
