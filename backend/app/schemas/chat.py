from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.user import PublicUserOut


class DirectConversationIn(BaseModel):
    recipient_id: str


class GroupCreateIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    member_ids: list[str] = Field(..., min_length=1, max_length=100)


class GroupUpdateIn(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=500)


class GroupAddMembersIn(BaseModel):
    user_ids: list[str] = Field(..., min_length=1, max_length=100)


class GroupMemberRoleIn(BaseModel):
    role: Literal["admin", "member"]


class MessageReceiptDetailOut(BaseModel):
    recipient_id: str
    user: PublicUserOut
    delivered_at: datetime | None
    read_at: datetime | None


class ConversationPreferencesIn(BaseModel):
    is_pinned: bool | None = None
    is_archived: bool | None = None
    muted_until: datetime | None = None


class DisappearingTimerIn(BaseModel):
    seconds: Literal[0, 30, 300, 3600, 86400, 604800]


class MessageSendIn(BaseModel):
    body: str = Field(..., min_length=1, max_length=10000)
    client_msg_id: str | None = Field(default=None, max_length=64)
    reply_to_message_id: str | None = None


class MessageAttachmentOut(BaseModel):
    id: str
    filename: str
    mime_type: str
    size_bytes: int
    download_url: str
    width: int | None
    height: int | None


class MessageReplyPreviewOut(BaseModel):
    id: str
    sender_id: str | None
    body: str | None
    message_type: Literal["text", "attachment", "system"]
    attachment_filename: str | None = None


class ReactionSummaryOut(BaseModel):
    emoji: str
    count: int
    users: list[PublicUserOut]
    reacted_by_me: bool = False


class MessageReactionIn(BaseModel):
    emoji: str = Field(..., min_length=1, max_length=16)


class MarkReadIn(BaseModel):
    up_to_seq: int = Field(..., ge=0)


class ReceiptsSummaryOut(BaseModel):
    delivered_count: int
    read_count: int
    total_recipients: int


class MessageOut(BaseModel):
    id: str
    conversation_id: str
    seq: int
    sender_id: str | None
    client_msg_id: str | None
    message_type: Literal["text", "attachment", "system"]
    body: str | None
    reply_to_message_id: str | None
    expires_in_seconds: int
    expires_at: datetime | None
    deleted_for_everyone_at: datetime | None
    created_at: datetime
    status: Literal["sending", "sent", "delivered", "read"]
    receipts_summary: ReceiptsSummaryOut
    attachment: MessageAttachmentOut | None = None
    reply_preview: MessageReplyPreviewOut | None = None
    reactions: list[ReactionSummaryOut] = Field(default_factory=list)


class MessagePageOut(BaseModel):
    messages: list[MessageOut]
    has_more: bool


class ConversationMemberOut(BaseModel):
    user_id: str
    role: Literal["admin", "member"]
    is_online: bool = False
    nickname: str | None = None
    last_read_message_seq: int
    joined_at: datetime
    user: PublicUserOut


class ConversationOut(BaseModel):
    id: str
    type: Literal["direct", "group"]
    title: str | None
    description: str | None
    avatar_url: str | None
    disappearing_timer_seconds: int
    last_activity_at: datetime
    is_pinned: bool
    is_archived: bool
    muted_until: datetime | None
    last_read_message_seq: int
    unread_count: int
    other_user_blocked: bool = False
    blocked_by_other: bool = False
    last_message: MessageOut | None = None
    members: list[ConversationMemberOut]
