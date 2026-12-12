from collections import defaultdict
from datetime import timedelta

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import ensure_utc, utcnow
from app.models import (
    Attachment,
    Conversation,
    Message,
    MessageHidden,
    MessageReaction,
    MessageReceipt,
    User,
)
from app.schemas.chat import MessageOut, MessagePageOut, ReactionSummaryOut
from app.services.chat_service import (
    _build_reaction_summaries,
    _check_direct_block_state,
    _get_active_member,
    get_conversation_member_ids,
    hydrate_message_out,
)


async def get_conversation_messages(
    db: AsyncSession,
    conversation_id: str,
    user_id: str,
    before_seq: int | None = None,
    limit: int = 50,
) -> MessagePageOut:
    await _get_active_member(db, conversation_id, user_id)
    hidden_subq = select(MessageHidden.message_id).where(MessageHidden.user_id == user_id)
    now = utcnow()

    stmt = select(Message).where(
        Message.conversation_id == conversation_id,
        ~Message.id.in_(hidden_subq),
        or_(Message.expires_at.is_(None), Message.expires_at > now),
    )
    if before_seq is not None:
        stmt = stmt.where(Message.seq < before_seq)

    rows = (
        await db.scalars(stmt.order_by(Message.seq.desc()).limit(limit + 1))
    ).all()
    has_more = len(rows) > limit
    page_rows = list(reversed(rows[:limit]))

    msg_ids = [m.id for m in page_rows]
    receipts_map: dict[str, list[MessageReceipt]] = defaultdict(list)
    if msg_ids:
        all_receipts = (
            await db.scalars(
                select(MessageReceipt).where(MessageReceipt.message_id.in_(msg_ids))
            )
        ).all()
        for r in all_receipts:
            receipts_map[r.message_id].append(r)

    return MessagePageOut(
        messages=[
            await hydrate_message_out(db, msg, receipts_map[msg.id], viewer_id=user_id)
            for msg in page_rows
        ],
        has_more=has_more,
    )


async def ensure_can_send_message(
    db: AsyncSession,
    conversation_id: str,
    sender_id: str,
) -> None:
    conv = await db.scalar(select(Conversation).where(Conversation.id == conversation_id))
    if conv is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )
    await _get_active_member(db, conversation_id, sender_id)
    if conv.type == "direct":
        member_ids = await get_conversation_member_ids(db, conversation_id)
        others = [uid for uid in member_ids if uid != sender_id]
        if others:
            blocked, blocked_by_other = await _check_direct_block_state(
                db, sender_id, others[0]
            )
            if blocked or blocked_by_other:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Cannot send messages in a blocked conversation.",
                )


async def send_message(
    db: AsyncSession,
    conversation_id: str,
    sender: User,
    body: str | None,
    client_msg_id: str | None = None,
    reply_to_message_id: str | None = None,
    message_type: str = "text",
    attachment: Attachment | None = None,
) -> tuple[MessageOut, list[str]]:
    clean_body = body.strip() if body else ""
    if not clean_body and message_type == "text":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Message body cannot be empty.",
        )
    if message_type not in {"text", "attachment"}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unsupported message type.",
        )
    if (message_type == "attachment") != (attachment is not None):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Attachment metadata is required for attachment messages.",
        )

    conv = await db.scalar(select(Conversation).where(Conversation.id == conversation_id))
    if conv is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")

    sender_member = await _get_active_member(db, conversation_id, sender.id)
    member_ids = await get_conversation_member_ids(db, conversation_id)

    if conv.type == "direct":
        others = [uid for uid in member_ids if uid != sender.id]
        if others:
            other_blocked, blocked_by_other = await _check_direct_block_state(
                db, sender.id, others[0]
            )
            if other_blocked or blocked_by_other:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Cannot send messages in a blocked conversation.",
                )

    if client_msg_id:
        existing_msg = await db.scalar(
            select(Message).where(
                Message.sender_id == sender.id,
                Message.client_msg_id == client_msg_id,
            )
        )
        if existing_msg is not None:
            if existing_msg.conversation_id != conversation_id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Client message ID has already been used in another conversation.",
                )
            existing_receipts = (
                await db.scalars(
                    select(MessageReceipt).where(MessageReceipt.message_id == existing_msg.id)
                )
            ).all()
            return (
                await hydrate_message_out(
                    db, existing_msg, list(existing_receipts), viewer_id=sender.id
                ),
                member_ids,
            )

    if reply_to_message_id:
        reply_target = await db.scalar(
            select(Message).where(
                Message.id == reply_to_message_id,
                Message.conversation_id == conversation_id,
            )
        )
        if reply_target is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Replied-to message not found in this conversation.",
            )
        if (
            reply_target.expires_at is not None
            and ensure_utc(reply_target.expires_at) <= utcnow()
        ):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Replied-to message has expired.",
            )

    now = utcnow()
    for attempt in range(3):
        max_seq = (
            await db.scalar(
                select(func.coalesce(func.max(Message.seq), 0)).where(
                    Message.conversation_id == conversation_id
                )
            )
        ) or 0
        next_seq = int(max_seq) + 1

        msg = Message(
            conversation_id=conversation_id,
            seq=next_seq,
            sender_id=sender.id,
            client_msg_id=client_msg_id,
            reply_to_message_id=reply_to_message_id,
            message_type=message_type,
            body=clean_body or None,
            expires_in_seconds=conv.disappearing_timer_seconds,
            expires_at=(
                now + timedelta(seconds=conv.disappearing_timer_seconds)
                if conv.disappearing_timer_seconds > 0
                else None
            ),
            created_at=now,
        )
        db.add(msg)
        try:
            await db.flush()
            break
        except IntegrityError:
            await db.rollback()
            if attempt == 2:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Could not sequence message due to concurrent writes.",
                )
            # Re-fetch member after rollback
            sender_member = await _get_active_member(db, conversation_id, sender.id)
            conv = await db.scalar(select(Conversation).where(Conversation.id == conversation_id))
            assert conv is not None

    recipient_ids = [uid for uid in member_ids if uid != sender.id]
    receipts = [
        MessageReceipt(message_id=msg.id, recipient_id=rid)
        for rid in recipient_ids
    ]
    db.add_all(receipts)
    if attachment is not None:
        if attachment.uploader_id != sender.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Attachment uploader does not match the message sender.",
            )
        attachment.message_id = msg.id
        db.add(attachment)

    conv.last_message_id = msg.id
    conv.last_activity_at = now
    if sender_member.last_read_message_seq < msg.seq:
        sender_member.last_read_message_seq = msg.seq

    await db.commit()
    await db.refresh(msg)
    return await hydrate_message_out(db, msg, receipts, viewer_id=sender.id), member_ids


async def update_message_reaction(
    db: AsyncSession,
    message_id: str,
    user_id: str,
    emoji: str | None,
) -> tuple[str, list[str], list[ReactionSummaryOut]]:
    msg = await db.scalar(select(Message).where(Message.id == message_id))
    if msg is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Message not found.",
        )
    await _get_active_member(db, msg.conversation_id, user_id)
    if msg.expires_at is not None and ensure_utc(msg.expires_at) <= utcnow():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Message has expired.",
        )

    reaction = await db.scalar(
        select(MessageReaction).where(
            MessageReaction.message_id == message_id,
            MessageReaction.user_id == user_id,
        )
    )
    if emoji is None:
        if reaction is not None:
            await db.delete(reaction)
    else:
        clean_emoji = emoji.strip()
        if not clean_emoji or any(ord(char) < 32 for char in clean_emoji):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Reaction emoji is invalid.",
            )
        if reaction is None:
            db.add(
                MessageReaction(
                    message_id=message_id,
                    user_id=user_id,
                    emoji=clean_emoji,
                )
            )
        else:
            reaction.emoji = clean_emoji

    await db.commit()
    member_ids = await get_conversation_member_ids(db, msg.conversation_id)
    reactions = await _build_reaction_summaries(db, message_id)
    return msg.conversation_id, member_ids, reactions


async def _build_receipt_update_events(
    db: AsyncSession,
    dirty_items: list[tuple[Message, str, str]],
) -> list[dict]:
    if not dirty_items:
        return []
    msg_ids = list({msg.id for msg, _rstatus, _ts in dirty_items})
    all_receipts = (
        await db.scalars(
            select(MessageReceipt).where(MessageReceipt.message_id.in_(msg_ids))
        )
    ).all()
    by_msg: dict[str, list[MessageReceipt]] = defaultdict(list)
    for r in all_receipts:
        by_msg[r.message_id].append(r)

    events: list[dict] = []
    for msg, recipient_status, ts_iso in dirty_items:
        if not msg.sender_id:
            continue
        receipts = by_msg[msg.id]
        total = len(receipts)
        delivered = sum(1 for r in receipts if r.delivered_at is not None)
        read = sum(1 for r in receipts if r.read_at is not None)
        if total > 0 and read == total:
            agg_status = "read"
        elif delivered > 0:
            agg_status = "delivered"
        else:
            agg_status = "sent"
        events.append(
            {
                "sender_id": msg.sender_id,
                "conversation_id": msg.conversation_id,
                "message_id": msg.id,
                "recipient_status": recipient_status,
                "status": agg_status,
                "receipts_summary": {
                    "delivered_count": delivered,
                    "read_count": read,
                    "total_recipients": total,
                },
                "timestamp": ts_iso,
            }
        )
    return events


async def mark_messages_delivered(
    db: AsyncSession,
    recipient_id: str,
    conversation_id: str | None = None,
    message_ids: list[str] | None = None,
) -> list[dict]:
    now = utcnow()
    stmt = (
        select(MessageReceipt, Message)
        .join(Message, Message.id == MessageReceipt.message_id)
        .where(
            MessageReceipt.recipient_id == recipient_id,
            MessageReceipt.delivered_at.is_(None),
        )
    )
    if conversation_id:
        stmt = stmt.where(Message.conversation_id == conversation_id)
    if message_ids:
        stmt = stmt.where(MessageReceipt.message_id.in_(message_ids))

    rows = (await db.execute(stmt)).all()
    if not rows:
        return []

    dirty: list[tuple[Message, str, str]] = []
    ts_iso = now.isoformat()
    for receipt, msg in rows:
        receipt.delivered_at = now
        dirty.append((msg, "delivered", ts_iso))
    await db.commit()

    events = await _build_receipt_update_events(db, dirty)
    for ev in events:
        ev["recipient_id"] = recipient_id
    return events


async def mark_conversation_read(
    db: AsyncSession,
    reader: User,
    conversation_id: str,
    up_to_seq: int,
) -> tuple[int, list[dict]]:
    member = await _get_active_member(db, conversation_id, reader.id)
    max_seq = (
        await db.scalar(
            select(func.coalesce(func.max(Message.seq), 0)).where(
                Message.conversation_id == conversation_id
            )
        )
    ) or 0
    clamped_seq = min(up_to_seq, int(max_seq))
    if clamped_seq > member.last_read_message_seq:
        member.last_read_message_seq = clamped_seq

    now = utcnow()
    ts_iso = now.isoformat()
    rows = (
        await db.execute(
            select(MessageReceipt, Message)
            .join(Message, Message.id == MessageReceipt.message_id)
            .where(
                MessageReceipt.recipient_id == reader.id,
                Message.conversation_id == conversation_id,
                Message.seq <= clamped_seq,
                or_(MessageReceipt.delivered_at.is_(None), MessageReceipt.read_at.is_(None)),
            )
        )
    ).all()

    dirty: list[tuple[Message, str, str]] = []
    for receipt, msg in rows:
        if receipt.delivered_at is None:
            receipt.delivered_at = now
            if not reader.read_receipts_enabled:
                dirty.append((msg, "delivered", ts_iso))
        if reader.read_receipts_enabled and receipt.read_at is None:
            receipt.read_at = now
            dirty.append((msg, "read", ts_iso))

    await db.commit()
    events = await _build_receipt_update_events(db, dirty)
    for ev in events:
        ev["recipient_id"] = reader.id
    return member.last_read_message_seq, events
