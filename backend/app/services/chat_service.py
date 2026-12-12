from collections import defaultdict

from fastapi import HTTPException, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import ensure_utc, utcnow
from app.models import (
    Attachment,
    Contact,
    Conversation,
    ConversationMember,
    Message,
    MessageHidden,
    MessageReaction,
    MessageReceipt,
    User,
)
from app.schemas.chat import (
    ConversationMemberOut,
    ConversationOut,
    ConversationPreferencesIn,
    MessageAttachmentOut,
    MessageOut,
    MessageReplyPreviewOut,
    ReactionSummaryOut,
    ReceiptsSummaryOut,
)
from app.schemas.user import PublicUserOut
from app.ws.manager import ws_manager


def _direct_pair_key(user_a: str, user_b: str) -> str:
    lo, hi = sorted([user_a, user_b])
    return f"{lo}:{hi}"


def _build_message_out(
    msg: Message,
    receipts: list[MessageReceipt],
) -> MessageOut:
    total = len(receipts)
    delivered = sum(1 for r in receipts if r.delivered_at is not None)
    read = sum(1 for r in receipts if r.read_at is not None)
    if total > 0 and read == total:
        msg_status = "read"
    elif delivered > 0:
        msg_status = "delivered"
    else:
        msg_status = "sent"

    return MessageOut(
        id=msg.id,
        conversation_id=msg.conversation_id,
        seq=msg.seq,
        sender_id=msg.sender_id,
        client_msg_id=msg.client_msg_id,
        message_type=msg.message_type,  # type: ignore[arg-type]
        body=msg.body,
        reply_to_message_id=msg.reply_to_message_id,
        expires_in_seconds=msg.expires_in_seconds,
        expires_at=msg.expires_at,
        deleted_for_everyone_at=msg.deleted_for_everyone_at,
        created_at=msg.created_at,
        status=msg_status,  # type: ignore[arg-type]
        receipts_summary=ReceiptsSummaryOut(
            delivered_count=delivered,
            read_count=read,
            total_recipients=total,
        ),
    )


async def _build_reaction_summaries(
    db: AsyncSession,
    message_id: str,
    viewer_id: str | None = None,
) -> list[ReactionSummaryOut]:
    rows = (
        await db.execute(
            select(MessageReaction, User)
            .join(User, User.id == MessageReaction.user_id)
            .where(MessageReaction.message_id == message_id)
            .order_by(MessageReaction.emoji.asc(), User.display_name.asc())
        )
    ).all()
    grouped: dict[str, list[User]] = defaultdict(list)
    for reaction, user in rows:
        grouped[reaction.emoji].append(user)
    return [
        ReactionSummaryOut(
            emoji=emoji,
            count=len(users),
            users=[PublicUserOut.model_validate(user) for user in users],
            reacted_by_me=viewer_id is not None
            and any(user.id == viewer_id for user in users),
        )
        for emoji, users in grouped.items()
    ]


async def hydrate_message_out(
    db: AsyncSession,
    msg: Message,
    receipts: list[MessageReceipt],
    viewer_id: str | None = None,
) -> MessageOut:
    out = _build_message_out(msg, receipts)
    attachment = await db.scalar(
        select(Attachment).where(Attachment.message_id == msg.id)
    )
    attachment_out = (
        MessageAttachmentOut(
            id=attachment.id,
            filename=attachment.original_filename,
            mime_type=attachment.mime_type,
            size_bytes=attachment.size_bytes,
            download_url=f"{settings.API_V1_PREFIX}/messages/attachments/{attachment.id}",
            width=attachment.width,
            height=attachment.height,
        )
        if attachment is not None
        else None
    )

    reply_preview = None
    if msg.reply_to_message_id:
        replied_to = await db.scalar(
            select(Message).where(Message.id == msg.reply_to_message_id)
        )
        if replied_to is not None:
            replied_attachment = await db.scalar(
                select(Attachment).where(Attachment.message_id == replied_to.id)
            )
            has_expired = (
                replied_to.expires_at is not None
                and ensure_utc(replied_to.expires_at) <= utcnow()
            )
            reply_preview = MessageReplyPreviewOut(
                id=replied_to.id,
                sender_id=None if has_expired else replied_to.sender_id,
                body="Message expired" if has_expired else replied_to.body,
                message_type=(
                    "system" if has_expired else replied_to.message_type
                ),  # type: ignore[arg-type]
                attachment_filename=(
                    replied_attachment.original_filename
                    if replied_attachment is not None and not has_expired
                    else None
                ),
            )

    reactions = await _build_reaction_summaries(db, msg.id, viewer_id)
    return out.model_copy(
        update={
            "attachment": attachment_out,
            "reply_preview": reply_preview,
            "reactions": reactions,
        }
    )


async def _get_active_member(
    db: AsyncSession,
    conversation_id: str,
    user_id: str,
) -> ConversationMember:
    member = await db.scalar(
        select(ConversationMember).where(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.user_id == user_id,
            ConversationMember.left_at.is_(None),
        )
    )
    if member is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not an active member of this conversation.",
        )
    return member


async def get_conversation_member_ids(db: AsyncSession, conversation_id: str) -> list[str]:
    rows = (
        await db.scalars(
            select(ConversationMember.user_id).where(
                ConversationMember.conversation_id == conversation_id,
                ConversationMember.left_at.is_(None),
            )
        )
    ).all()
    return list(rows)


async def get_peer_user_ids(db: AsyncSession, user_id: str) -> set[str]:
    my_conv_ids = select(ConversationMember.conversation_id).where(
        ConversationMember.user_id == user_id,
        ConversationMember.left_at.is_(None),
    )
    conv_peers = (
        await db.scalars(
            select(ConversationMember.user_id).where(
                ConversationMember.conversation_id.in_(my_conv_ids),
                ConversationMember.user_id != user_id,
                ConversationMember.left_at.is_(None),
            )
        )
    ).all()
    contact_peers = (
        await db.scalars(
            select(Contact.contact_user_id).where(Contact.owner_user_id == user_id)
        )
    ).all()
    reverse_contacts = (
        await db.scalars(
            select(Contact.owner_user_id).where(Contact.contact_user_id == user_id)
        )
    ).all()
    return set(conv_peers) | set(contact_peers) | set(reverse_contacts)


async def _check_direct_block_state(
    db: AsyncSession,
    user_id: str,
    other_user_id: str,
) -> tuple[bool, bool]:
    rows = (
        await db.scalars(
            select(Contact).where(
                or_(
                    and_(
                        Contact.owner_user_id == user_id,
                        Contact.contact_user_id == other_user_id,
                    ),
                    and_(
                        Contact.owner_user_id == other_user_id,
                        Contact.contact_user_id == user_id,
                    ),
                )
            )
        )
    ).all()
    other_blocked = any(
        c.owner_user_id == user_id and c.contact_user_id == other_user_id and c.is_blocked
        for c in rows
    )
    blocked_by_other = any(
        c.owner_user_id == other_user_id and c.contact_user_id == user_id and c.is_blocked
        for c in rows
    )
    return other_blocked, blocked_by_other


async def hydrate_conversation_out(
    db: AsyncSession,
    conversation: Conversation,
    viewer_member: ConversationMember,
) -> ConversationOut:
    viewer_id = viewer_member.user_id

    member_rows = (
        await db.execute(
            select(ConversationMember, User)
            .join(User, User.id == ConversationMember.user_id)
            .where(
                ConversationMember.conversation_id == conversation.id,
                ConversationMember.left_at.is_(None),
            )
            .order_by(ConversationMember.joined_at.asc())
        )
    ).all()

    peer_ids = [u.id for _m, u in member_rows if u.id != viewer_id]
    nicknames: dict[str, str | None] = {}
    if peer_ids:
        contact_rows = (
            await db.scalars(
                select(Contact).where(
                    Contact.owner_user_id == viewer_id,
                    Contact.contact_user_id.in_(peer_ids),
                )
            )
        ).all()
        nicknames = {c.contact_user_id: c.nickname for c in contact_rows}

    members_out = [
        ConversationMemberOut(
            user_id=m.user_id,
            role=m.role,  # type: ignore[arg-type]
            is_online=ws_manager.is_online(u.id),
            nickname=nicknames.get(u.id),
            last_read_message_seq=m.last_read_message_seq,
            joined_at=m.joined_at,
            user=PublicUserOut.model_validate(u),
        )
        for m, u in member_rows
    ]

    other_blocked = False
    blocked_by_other = False
    if conversation.type == "direct" and peer_ids:
        other_blocked, blocked_by_other = await _check_direct_block_state(
            db, viewer_id, peer_ids[0]
        )

    hidden_subq = select(MessageHidden.message_id).where(MessageHidden.user_id == viewer_id)
    now = utcnow()
    unread_count = (
        await db.scalar(
            select(func.count(Message.id)).where(
                Message.conversation_id == conversation.id,
                Message.seq > viewer_member.last_read_message_seq,
                Message.sender_id != viewer_id,
                Message.deleted_for_everyone_at.is_(None),
                ~Message.id.in_(hidden_subq),
                or_(Message.expires_at.is_(None), Message.expires_at > now),
            )
        )
    ) or 0

    last_msg_out: MessageOut | None = None
    last_msg = await db.scalar(
        select(Message)
        .where(
            Message.conversation_id == conversation.id,
            ~Message.id.in_(hidden_subq),
            or_(Message.expires_at.is_(None), Message.expires_at > now),
        )
        .order_by(Message.seq.desc())
        .limit(1)
    )
    if last_msg is not None:
        receipts = (
            await db.scalars(
                select(MessageReceipt).where(MessageReceipt.message_id == last_msg.id)
            )
        ).all()
        last_msg_out = await hydrate_message_out(
            db, last_msg, list(receipts), viewer_id=viewer_id
        )

    return ConversationOut(
        id=conversation.id,
        type=conversation.type,  # type: ignore[arg-type]
        title=conversation.title,
        description=conversation.description,
        avatar_url=conversation.avatar_url,
        disappearing_timer_seconds=conversation.disappearing_timer_seconds,
        last_activity_at=conversation.last_activity_at,
        is_pinned=viewer_member.is_pinned,
        is_archived=viewer_member.is_archived,
        muted_until=viewer_member.muted_until,
        last_read_message_seq=viewer_member.last_read_message_seq,
        unread_count=int(unread_count),
        other_user_blocked=other_blocked,
        blocked_by_other=blocked_by_other,
        last_message=last_msg_out,
        members=members_out,
    )


async def get_or_create_direct_conversation(
    db: AsyncSession,
    current_user_id: str,
    recipient_id: str,
) -> ConversationOut:
    if recipient_id == current_user_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Cannot create a direct conversation with yourself.",
        )

    recipient = await db.scalar(select(User).where(User.id == recipient_id))
    if recipient is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Recipient user not found.",
        )

    pair_key = _direct_pair_key(current_user_id, recipient_id)
    conv = await db.scalar(
        select(Conversation).where(Conversation.direct_pair_key == pair_key)
    )
    if conv is None:
        try:
            conv = Conversation(
                type="direct",
                direct_pair_key=pair_key,
                created_by=current_user_id,
                last_activity_at=utcnow(),
            )
            db.add(conv)
            await db.flush()
            db.add_all(
                [
                    ConversationMember(
                        conversation_id=conv.id,
                        user_id=current_user_id,
                        role="member",
                    ),
                    ConversationMember(
                        conversation_id=conv.id,
                        user_id=recipient_id,
                        role="member",
                    ),
                ]
            )
            await db.commit()
            await db.refresh(conv)
        except IntegrityError:
            await db.rollback()
            conv = await db.scalar(
                select(Conversation).where(Conversation.direct_pair_key == pair_key)
            )
            if conv is None:
                raise

    viewer_member = await _get_active_member(db, conv.id, current_user_id)
    return await hydrate_conversation_out(db, conv, viewer_member)


async def list_conversations(
    db: AsyncSession,
    user_id: str,
) -> list[ConversationOut]:
    rows = (
        await db.execute(
            select(Conversation, ConversationMember)
            .join(
                ConversationMember,
                ConversationMember.conversation_id == Conversation.id,
            )
            .where(
                ConversationMember.user_id == user_id,
                ConversationMember.left_at.is_(None),
            )
            .order_by(
                ConversationMember.is_pinned.desc(),
                Conversation.last_activity_at.desc(),
            )
        )
    ).all()

    results: list[ConversationOut] = []
    for conv, member in rows:
        results.append(await hydrate_conversation_out(db, conv, member))
    return results


async def get_conversation_by_id(
    db: AsyncSession,
    conversation_id: str,
    user_id: str,
) -> ConversationOut:
    conv = await db.scalar(select(Conversation).where(Conversation.id == conversation_id))
    if conv is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )
    member = await _get_active_member(db, conversation_id, user_id)
    return await hydrate_conversation_out(db, conv, member)


async def update_conversation_preferences(
    db: AsyncSession,
    conversation_id: str,
    user_id: str,
    payload: ConversationPreferencesIn,
) -> ConversationOut:
    conv = await db.scalar(select(Conversation).where(Conversation.id == conversation_id))
    if conv is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")
    member = await _get_active_member(db, conversation_id, user_id)
    updates = payload.model_dump(exclude_unset=True)
    if "is_pinned" in updates and updates["is_pinned"] is not None:
        member.is_pinned = updates["is_pinned"]
    if "is_archived" in updates and updates["is_archived"] is not None:
        member.is_archived = updates["is_archived"]
    if "muted_until" in updates:
        member.muted_until = updates["muted_until"]
    await db.commit()
    await db.refresh(member)
    return await hydrate_conversation_out(db, conv, member)


async def update_disappearing_timer(
    db: AsyncSession,
    conversation_id: str,
    user_id: str,
    seconds: int,
) -> ConversationOut:
    conv = await db.scalar(select(Conversation).where(Conversation.id == conversation_id))
    if conv is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )
    member = await _get_active_member(db, conversation_id, user_id)
    if conv.type == "group" and member.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only group admins can change the disappearing-message timer.",
        )
    conv.disappearing_timer_seconds = seconds
    await db.commit()
    await db.refresh(conv)

    member_ids = await get_conversation_member_ids(db, conversation_id)
    for member_id in member_ids:
        active_member = await db.scalar(
            select(ConversationMember).where(
                ConversationMember.conversation_id == conversation_id,
                ConversationMember.user_id == member_id,
                ConversationMember.left_at.is_(None),
            )
        )
        if active_member is None:
            continue
        conversation_out = await hydrate_conversation_out(db, conv, active_member)
        await ws_manager.send_to_user(
            member_id,
            {
                "type": "conversation.updated",
                "payload": {"conversation": conversation_out.model_dump(mode="json")},
            },
        )
    return await hydrate_conversation_out(db, conv, member)
