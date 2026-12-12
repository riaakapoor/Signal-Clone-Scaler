from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user
from app.core.security import ensure_utc, utcnow
from app.models import Attachment, Message, User
from app.schemas.chat import (
    MarkReadIn,
    MessageReactionIn,
    MessageOut,
    MessagePageOut,
    MessageReceiptDetailOut,
    MessageSendIn,
    ReactionSummaryOut,
)
from app.services.chat_service import _get_active_member
from app.services.message_service import (
    ensure_can_send_message,
    get_conversation_messages,
    mark_conversation_read,
    send_message,
    update_message_reaction,
)
from app.services.storage_service import (
    delete_attachment_file,
    resolve_safe_attachment_path,
    save_attachment_file,
)
from app.services.group_service import get_message_receipt_details
from app.ws.manager import ws_manager

router = APIRouter(tags=["messages"])


@router.get("/conversations/{conversation_id}/messages", response_model=MessagePageOut)
async def list_messages(
    conversation_id: str,
    before_seq: int | None = Query(default=None, ge=1),
    limit: int = Query(default=50, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessagePageOut:
    return await get_conversation_messages(
        db=db,
        conversation_id=conversation_id,
        user_id=current_user.id,
        before_seq=before_seq,
        limit=limit,
    )


@router.post(
    "/conversations/{conversation_id}/messages",
    response_model=MessageOut,
    status_code=status.HTTP_201_CREATED,
)
async def post_message(
    conversation_id: str,
    payload: MessageSendIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageOut:
    msg_out, member_ids = await send_message(
        db=db,
        conversation_id=conversation_id,
        sender=current_user,
        body=payload.body,
        client_msg_id=payload.client_msg_id,
        reply_to_message_id=payload.reply_to_message_id,
    )
    await ws_manager.send_to_users(
        member_ids,
        {"type": "message.new", "payload": {"message": msg_out.model_dump(mode="json")}},
    )
    return msg_out


@router.post(
    "/conversations/{conversation_id}/attachments",
    response_model=MessageOut,
    status_code=status.HTTP_201_CREATED,
)
async def post_attachment_message(
    conversation_id: str,
    file: UploadFile = File(...),
    caption: str | None = Form(default=None, max_length=10000),
    client_msg_id: str | None = Form(default=None, max_length=64),
    reply_to_message_id: str | None = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageOut:
    await ensure_can_send_message(db, conversation_id, current_user.id)
    (
        stored_filename,
        original_filename,
        mime_type,
        width,
        height,
        size_bytes,
    ) = await save_attachment_file(file)
    attachment = Attachment(
        uploader_id=current_user.id,
        original_filename=original_filename,
        storage_path=stored_filename,
        mime_type=mime_type,
        size_bytes=size_bytes,
        width=width,
        height=height,
    )
    try:
        msg_out, member_ids = await send_message(
            db=db,
            conversation_id=conversation_id,
            sender=current_user,
            body=caption,
            client_msg_id=client_msg_id,
            reply_to_message_id=reply_to_message_id,
            message_type="attachment",
            attachment=attachment,
        )
    except Exception:
        delete_attachment_file(stored_filename)
        raise
    if attachment.message_id is None:
        delete_attachment_file(stored_filename)

    await ws_manager.send_to_users(
        member_ids,
        {"type": "message.new", "payload": {"message": msg_out.model_dump(mode="json")}},
    )
    return msg_out


@router.get("/messages/attachments/{attachment_id}")
async def get_attachment(
    attachment_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FileResponse:
    attachment = await db.scalar(
        select(Attachment).where(Attachment.id == attachment_id)
    )
    if attachment is None or attachment.message_id is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Attachment not found.",
        )
    message = await db.scalar(
        select(Message).where(Message.id == attachment.message_id)
    )
    if message is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Attachment not found.",
        )
    await _get_active_member(db, message.conversation_id, current_user.id)
    if message.expires_at is not None:
        if ensure_utc(message.expires_at) <= utcnow():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Attachment has expired.",
            )
    return FileResponse(
        path=resolve_safe_attachment_path(attachment.storage_path),
        media_type=attachment.mime_type,
        filename=attachment.original_filename,
        content_disposition_type="inline"
        if attachment.mime_type.startswith("image/")
        else "attachment",
        headers={"X-Content-Type-Options": "nosniff"},
    )


async def _broadcast_reaction_update(
    conversation_id: str,
    message_id: str,
    member_ids: list[str],
    reactions: list[ReactionSummaryOut],
) -> None:
    await ws_manager.send_to_users(
        member_ids,
        {
            "type": "reaction.updated",
            "payload": {
                "conversation_id": conversation_id,
                "message_id": message_id,
                "reactions": [reaction.model_dump(mode="json") for reaction in reactions],
            },
        },
    )


@router.put(
    "/messages/{message_id}/reactions",
    response_model=list[ReactionSummaryOut],
)
async def put_message_reaction(
    message_id: str,
    payload: MessageReactionIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ReactionSummaryOut]:
    conversation_id, member_ids, reactions = await update_message_reaction(
        db, message_id, current_user.id, payload.emoji
    )
    await _broadcast_reaction_update(
        conversation_id, message_id, member_ids, reactions
    )
    return reactions


@router.delete(
    "/messages/{message_id}/reactions",
    response_model=list[ReactionSummaryOut],
)
async def delete_message_reaction(
    message_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ReactionSummaryOut]:
    conversation_id, member_ids, reactions = await update_message_reaction(
        db, message_id, current_user.id, None
    )
    await _broadcast_reaction_update(
        conversation_id, message_id, member_ids, reactions
    )
    return reactions


@router.post("/conversations/{conversation_id}/read")
async def mark_read(
    conversation_id: str,
    payload: MarkReadIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    last_seq, events = await mark_conversation_read(
        db=db,
        reader=current_user,
        conversation_id=conversation_id,
        up_to_seq=payload.up_to_seq,
    )
    for ev in events:
        sender_id = ev.pop("sender_id")
        await ws_manager.send_to_user(
            sender_id,
            {"type": "receipt.updated", "payload": ev},
        )
    return {"last_read_message_seq": last_seq}


@router.get("/messages/{message_id}/receipts", response_model=list[MessageReceiptDetailOut])
async def get_receipt_details(
    message_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[MessageReceiptDetailOut]:
    return await get_message_receipt_details(db, message_id, current_user.id)
