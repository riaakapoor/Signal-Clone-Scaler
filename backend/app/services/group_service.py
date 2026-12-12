from fastapi import HTTPException, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import utcnow
from app.models import Conversation, ConversationMember, Message, MessageReceipt, User
from app.schemas.chat import (
    ConversationOut,
    GroupAddMembersIn,
    GroupCreateIn,
    GroupMemberRoleIn,
    GroupUpdateIn,
    MessageOut,
    MessageReceiptDetailOut,
)
from app.schemas.user import PublicUserOut
from app.services.chat_service import (
    _build_message_out,
    _get_active_member,
    get_conversation_member_ids,
    hydrate_conversation_out,
)
from app.services.storage_service import delete_avatar_by_url, save_avatar_file
from app.ws.manager import ws_manager


async def _get_group_conversation(
    db: AsyncSession,
    conversation_id: str,
) -> Conversation:
    conv = await db.scalar(select(Conversation).where(Conversation.id == conversation_id))
    if conv is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )
    if conv.type != "group":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Operation is only valid for group conversations.",
        )
    return conv


async def _require_group_admin(
    db: AsyncSession,
    conversation_id: str,
    user_id: str,
) -> ConversationMember:
    member = await _get_active_member(db, conversation_id, user_id)
    if member.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only group admins can perform this action.",
        )
    return member


async def _create_system_message(
    db: AsyncSession,
    conv: Conversation,
    actor: User,
    body: str,
) -> MessageOut:
    now = utcnow()
    max_seq = (
        await db.scalar(
            select(func.coalesce(func.max(Message.seq), 0)).where(
                Message.conversation_id == conv.id
            )
        )
    ) or 0
    msg = Message(
        conversation_id=conv.id,
        seq=int(max_seq) + 1,
        sender_id=actor.id,
        message_type="system",
        body=body,
        expires_in_seconds=0,
        created_at=now,
    )
    db.add(msg)
    await db.flush()
    conv.last_message_id = msg.id
    conv.last_activity_at = now
    return _build_message_out(msg, [])


async def _broadcast_group_update(
    db: AsyncSession,
    conv: Conversation,
    member_ids: list[str],
    system_msg: MessageOut | None = None,
) -> None:
    if system_msg is not None:
        await ws_manager.send_to_users(
            member_ids,
            {"type": "message.new", "payload": {"message": system_msg.model_dump(mode="json")}},
        )

    for uid in member_ids:
        member = await db.scalar(
            select(ConversationMember).where(
                ConversationMember.conversation_id == conv.id,
                ConversationMember.user_id == uid,
                ConversationMember.left_at.is_(None),
            )
        )
        if member is not None:
            conv_out = await hydrate_conversation_out(db, conv, member)
            await ws_manager.send_to_user(
                uid,
                {
                    "type": "conversation.updated",
                    "payload": {"conversation": conv_out.model_dump(mode="json")},
                },
            )


async def create_group(
    db: AsyncSession,
    creator: User,
    payload: GroupCreateIn,
) -> ConversationOut:
    clean_title = payload.title.strip()
    if not clean_title:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Group name cannot be empty.",
        )

    unique_peer_ids = [uid for uid in dict.fromkeys(payload.member_ids) if uid != creator.id]
    if not unique_peer_ids:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Select at least one other member for the group.",
        )

    valid_users = (
        await db.scalars(select(User).where(User.id.in_(unique_peer_ids)))
    ).all()
    if len(valid_users) != len(unique_peer_ids):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="One or more selected users do not exist.",
        )

    now = utcnow()
    conv = Conversation(
        type="group",
        title=clean_title,
        description=(payload.description or "").strip() or None,
        created_by=creator.id,
        last_activity_at=now,
    )
    db.add(conv)
    await db.flush()

    creator_member = ConversationMember(
        conversation_id=conv.id,
        user_id=creator.id,
        role="admin",
        last_read_message_seq=1,
    )
    peer_members = [
        ConversationMember(
            conversation_id=conv.id,
            user_id=u.id,
            role="member",
            last_read_message_seq=0,
        )
        for u in valid_users
    ]
    db.add_all([creator_member, *peer_members])
    await db.flush()

    sys_msg = await _create_system_message(
        db, conv, creator, f"{creator.display_name} created the group \"{clean_title}\""
    )
    await db.commit()
    await db.refresh(conv)

    all_member_ids = [creator.id, *[u.id for u in valid_users]]
    await _broadcast_group_update(db, conv, all_member_ids, system_msg=sys_msg)
    return await hydrate_conversation_out(db, conv, creator_member)


async def update_group_details(
    db: AsyncSession,
    conversation_id: str,
    actor: User,
    payload: GroupUpdateIn,
) -> ConversationOut:
    conv = await _get_group_conversation(db, conversation_id)
    actor_member = await _require_group_admin(db, conversation_id, actor.id)

    updates = payload.model_dump(exclude_unset=True)
    changes: list[str] = []

    if "title" in updates:
        clean_title = (updates["title"] or "").strip()
        if not clean_title:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Group name cannot be empty.",
            )
        if clean_title != conv.title:
            conv.title = clean_title
            changes.append(f"renamed the group to \"{clean_title}\"")

    if "description" in updates:
        clean_desc = (updates["description"] or "").strip() or None
        if clean_desc != conv.description:
            conv.description = clean_desc
            changes.append("updated the group description")

    sys_msg: MessageOut | None = None
    if changes:
        sys_msg = await _create_system_message(
            db, conv, actor, f"{actor.display_name} {' and '.join(changes)}"
        )
        actor_member.last_read_message_seq = max(
            actor_member.last_read_message_seq, sys_msg.seq
        )

    await db.commit()
    await db.refresh(conv)
    member_ids = await get_conversation_member_ids(db, conv.id)
    await _broadcast_group_update(db, conv, member_ids, system_msg=sys_msg)
    return await hydrate_conversation_out(db, conv, actor_member)


async def upload_group_avatar(
    db: AsyncSession,
    conversation_id: str,
    actor: User,
    file: UploadFile,
) -> ConversationOut:
    conv = await _get_group_conversation(db, conversation_id)
    actor_member = await _require_group_admin(db, conversation_id, actor.id)

    filename = await save_avatar_file(file)
    old_url = conv.avatar_url
    conv.avatar_url = f"{settings.API_V1_PREFIX}/conversations/avatars/{filename}"
    sys_msg = await _create_system_message(
        db, conv, actor, f"{actor.display_name} updated the group photo"
    )
    actor_member.last_read_message_seq = max(
        actor_member.last_read_message_seq, sys_msg.seq
    )
    await db.commit()
    await db.refresh(conv)
    delete_avatar_by_url(old_url)

    member_ids = await get_conversation_member_ids(db, conv.id)
    await _broadcast_group_update(db, conv, member_ids, system_msg=sys_msg)
    return await hydrate_conversation_out(db, conv, actor_member)


async def delete_group_avatar(
    db: AsyncSession,
    conversation_id: str,
    actor: User,
) -> ConversationOut:
    conv = await _get_group_conversation(db, conversation_id)
    actor_member = await _require_group_admin(db, conversation_id, actor.id)

    old_url = conv.avatar_url
    conv.avatar_url = None
    await db.commit()
    await db.refresh(conv)
    delete_avatar_by_url(old_url)

    member_ids = await get_conversation_member_ids(db, conv.id)
    await _broadcast_group_update(db, conv, member_ids)
    return await hydrate_conversation_out(db, conv, actor_member)


async def add_group_members(
    db: AsyncSession,
    conversation_id: str,
    actor: User,
    payload: GroupAddMembersIn,
) -> ConversationOut:
    conv = await _get_group_conversation(db, conversation_id)
    actor_member = await _require_group_admin(db, conversation_id, actor.id)

    candidate_ids = list(dict.fromkeys(payload.user_ids))
    users = (await db.scalars(select(User).where(User.id.in_(candidate_ids)))).all()
    if len(users) != len(candidate_ids):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="One or more users do not exist.",
        )

    max_seq = (
        await db.scalar(
            select(func.coalesce(func.max(Message.seq), 0)).where(
                Message.conversation_id == conv.id
            )
        )
    ) or 0

    added_names: list[str] = []
    now = utcnow()
    for target_user in users:
        existing_row = await db.scalar(
            select(ConversationMember).where(
                ConversationMember.conversation_id == conv.id,
                ConversationMember.user_id == target_user.id,
            )
        )
        if existing_row is not None:
            if existing_row.left_at is None:
                continue  # Already an active member
            existing_row.left_at = None
            existing_row.role = "member"
            existing_row.joined_at = now
            existing_row.last_read_message_seq = int(max_seq)
            added_names.append(target_user.display_name)
        else:
            db.add(
                ConversationMember(
                    conversation_id=conv.id,
                    user_id=target_user.id,
                    role="member",
                    joined_at=now,
                    last_read_message_seq=int(max_seq),
                )
            )
            added_names.append(target_user.display_name)

    if not added_names:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Selected users are already active members of this group.",
        )

    await db.flush()
    sys_msg = await _create_system_message(
        db, conv, actor, f"{actor.display_name} added {', '.join(added_names)}"
    )
    actor_member.last_read_message_seq = max(
        actor_member.last_read_message_seq, sys_msg.seq
    )
    await db.commit()
    await db.refresh(conv)

    member_ids = await get_conversation_member_ids(db, conv.id)
    await _broadcast_group_update(db, conv, member_ids, system_msg=sys_msg)
    return await hydrate_conversation_out(db, conv, actor_member)


async def update_group_member_role(
    db: AsyncSession,
    conversation_id: str,
    actor: User,
    target_user_id: str,
    payload: GroupMemberRoleIn,
) -> ConversationOut:
    conv = await _get_group_conversation(db, conversation_id)
    actor_member = await _require_group_admin(db, conversation_id, actor.id)
    target_member = await _get_active_member(db, conversation_id, target_user_id)
    target_user = await db.scalar(select(User).where(User.id == target_user_id))
    assert target_user is not None

    if target_member.role == payload.role:
        return await hydrate_conversation_out(db, conv, actor_member)

    if target_member.role == "admin" and payload.role == "member":
        admin_count = (
            await db.scalar(
                select(func.count(ConversationMember.user_id)).where(
                    ConversationMember.conversation_id == conv.id,
                    ConversationMember.role == "admin",
                    ConversationMember.left_at.is_(None),
                )
            )
        ) or 0
        if admin_count <= 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot demote the only remaining group admin.",
            )

    target_member.role = payload.role
    action_text = (
        f"made {target_user.display_name} an admin"
        if payload.role == "admin"
        else f"removed {target_user.display_name} as admin"
    )
    sys_msg = await _create_system_message(
        db, conv, actor, f"{actor.display_name} {action_text}"
    )
    actor_member.last_read_message_seq = max(
        actor_member.last_read_message_seq, sys_msg.seq
    )
    await db.commit()
    await db.refresh(conv)

    member_ids = await get_conversation_member_ids(db, conv.id)
    await _broadcast_group_update(db, conv, member_ids, system_msg=sys_msg)
    return await hydrate_conversation_out(db, conv, actor_member)


async def remove_or_leave_group_member(
    db: AsyncSession,
    conversation_id: str,
    actor: User,
    target_user_id: str,
) -> None:
    conv = await _get_group_conversation(db, conversation_id)
    is_self_leave = actor.id == target_user_id
    if not is_self_leave:
        await _require_group_admin(db, conversation_id, actor.id)

    target_member = await _get_active_member(db, conversation_id, target_user_id)
    target_user = await db.scalar(select(User).where(User.id == target_user_id))
    assert target_user is not None

    now = utcnow()
    was_admin = target_member.role == "admin"
    target_member.left_at = now

    # If the last admin is leaving, promote earliest remaining active member
    if was_admin:
        remaining_admins = (
            await db.scalar(
                select(func.count(ConversationMember.user_id)).where(
                    ConversationMember.conversation_id == conv.id,
                    ConversationMember.role == "admin",
                    ConversationMember.left_at.is_(None),
                    ConversationMember.user_id != target_user_id,
                )
            )
        ) or 0
        if remaining_admins == 0:
            successor = await db.scalar(
                select(ConversationMember)
                .where(
                    ConversationMember.conversation_id == conv.id,
                    ConversationMember.left_at.is_(None),
                    ConversationMember.user_id != target_user_id,
                )
                .order_by(ConversationMember.joined_at.asc())
                .limit(1)
            )
            if successor is not None:
                successor.role = "admin"

    text_body = (
        f"{actor.display_name} left the group"
        if is_self_leave
        else f"{actor.display_name} removed {target_user.display_name}"
    )
    sys_msg = await _create_system_message(db, conv, actor, text_body)
    await db.commit()
    await db.refresh(conv)

    remaining_ids = await get_conversation_member_ids(db, conv.id)
    await _broadcast_group_update(db, conv, remaining_ids, system_msg=sys_msg)
    await ws_manager.send_to_user(
        target_user_id,
        {
            "type": "conversation.removed",
            "payload": {"conversation_id": conv.id},
        },
    )


async def get_message_receipt_details(
    db: AsyncSession,
    message_id: str,
    viewer_id: str,
) -> list[MessageReceiptDetailOut]:
    msg = await db.scalar(select(Message).where(Message.id == message_id))
    if msg is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Message not found.",
        )
    await _get_active_member(db, msg.conversation_id, viewer_id)
    if msg.sender_id != viewer_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the message sender can inspect per-recipient receipts.",
        )

    rows = (
        await db.execute(
            select(MessageReceipt, User)
            .join(User, User.id == MessageReceipt.recipient_id)
            .where(MessageReceipt.message_id == message_id)
            .order_by(User.display_name.asc())
        )
    ).all()

    return [
        MessageReceiptDetailOut(
            recipient_id=receipt.recipient_id,
            user=PublicUserOut.model_validate(user),
            delivered_at=receipt.delivered_at,
            read_at=receipt.read_at,
        )
        for receipt, user in rows
    ]
