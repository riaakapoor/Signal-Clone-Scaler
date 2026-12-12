import jwt
from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.database import get_session_factory
from app.core.security import decode_access_token, ensure_utc, utcnow
from app.models import Conversation, Session, User
from app.schemas.ws import WSIncomingEvent
from app.services.chat_service import (
    _check_direct_block_state,
    _get_active_member,
    get_conversation_member_ids,
    get_peer_user_ids,
)
from app.services.message_service import (
    mark_conversation_read,
    mark_messages_delivered,
    send_message,
    update_message_reaction,
)
from app.ws.manager import ws_manager

router = APIRouter(tags=["websocket"])


async def _authenticate_ws(
    token: str | None,
    db: AsyncSession,
) -> tuple[User, str] | None:
    if not token:
        return None
    try:
        payload = decode_access_token(token)
    except jwt.PyJWTError:
        return None
    if payload.get("type") != "access":
        return None

    user_id = payload.get("sub")
    session_id = payload.get("sid")
    if not user_id or not session_id:
        return None

    session = await db.scalar(
        select(Session).where(Session.id == session_id, Session.user_id == user_id)
    )
    if session is None or session.revoked_at is not None:
        return None
    if ensure_utc(session.expires_at) <= utcnow():
        return None

    user = await db.scalar(select(User).where(User.id == user_id))
    if user is None:
        return None
    return user, session.id


@router.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    token: str | None = Query(default=None),
    session_factory: async_sessionmaker[AsyncSession] = Depends(get_session_factory),
) -> None:
    async with session_factory() as db:
        authentication = await _authenticate_ws(token, db)
        if authentication is None:
            await websocket.close(code=1008)
            return
        user, session_id = authentication
        user_id = user.id

    became_online = await ws_manager.connect(user_id, session_id, websocket)

    # Flush pending delivery receipts & broadcast online presence
    async with session_factory() as db:
        delivered_events = await mark_messages_delivered(db, recipient_id=user_id)
        for ev in delivered_events:
            sender_id = ev.pop("sender_id")
            await ws_manager.send_to_user(
                sender_id,
                {"type": "receipt.updated", "payload": ev},
            )

        if became_online:
            peers = await get_peer_user_ids(db, user_id)
            await ws_manager.send_to_users(
                peers,
                {
                    "type": "presence.updated",
                    "payload": {
                        "user_id": user_id,
                        "is_online": True,
                        "last_seen_at": None,
                    },
                },
            )

    try:
        while True:
            raw = await websocket.receive_json()
            try:
                event = WSIncomingEvent.model_validate(raw)
            except ValidationError as exc:
                await websocket.send_json(
                    {
                        "type": "error",
                        "payload": {"code": "invalid_event", "message": str(exc)},
                    }
                )
                continue

            if event.type == "ping":
                await websocket.send_json(
                    {"type": "pong", "payload": {"server_time": utcnow().isoformat()}}
                )
                continue

            async with session_factory() as db:
                current_user = await db.scalar(select(User).where(User.id == user_id))
                if current_user is None:
                    await websocket.close(code=1008)
                    break

                try:
                    if event.type == "message.send":
                        conv_id = str(event.payload.get("conversation_id", ""))
                        body = str(event.payload.get("body", ""))
                        client_msg_id = event.payload.get("client_msg_id")
                        reply_to = event.payload.get("reply_to_message_id")

                        msg_out, member_ids = await send_message(
                            db=db,
                            conversation_id=conv_id,
                            sender=current_user,
                            body=body,
                            client_msg_id=client_msg_id,
                            reply_to_message_id=reply_to,
                        )
                        if client_msg_id:
                            await ws_manager.send_to_user(
                                user_id,
                                {
                                    "type": "message.ack",
                                    "payload": {
                                        "client_msg_id": client_msg_id,
                                        "message_id": msg_out.id,
                                        "conversation_id": msg_out.conversation_id,
                                        "seq": msg_out.seq,
                                        "created_at": msg_out.created_at.isoformat(),
                                    },
                                },
                            )
                        await ws_manager.send_to_users(
                            member_ids,
                            {
                                "type": "message.new",
                                "payload": {"message": msg_out.model_dump(mode="json")},
                            },
                        )

                    elif event.type in ("typing.start", "typing.stop"):
                        if not current_user.typing_indicators_enabled:
                            continue
                        conv_id = str(event.payload.get("conversation_id", ""))
                        await _get_active_member(db, conv_id, user_id)
                        conv = await db.scalar(
                            select(Conversation).where(Conversation.id == conv_id)
                        )
                        member_ids = await get_conversation_member_ids(db, conv_id)
                        if conv and conv.type == "direct":
                            others = [uid for uid in member_ids if uid != user_id]
                            if others:
                                a_blk, b_blk = await _check_direct_block_state(
                                    db, user_id, others[0]
                                )
                                if a_blk or b_blk:
                                    continue

                        await ws_manager.send_to_users(
                            member_ids,
                            {
                                "type": "typing.updated",
                                "payload": {
                                    "conversation_id": conv_id,
                                    "user_id": user_id,
                                    "is_typing": event.type == "typing.start",
                                },
                            },
                            exclude_user_id=user_id,
                        )

                    elif event.type == "receipt.delivered":
                        conv_id = event.payload.get("conversation_id")
                        msg_ids = event.payload.get("message_ids")
                        events = await mark_messages_delivered(
                            db=db,
                            recipient_id=user_id,
                            conversation_id=conv_id,
                            message_ids=msg_ids,
                        )
                        for ev in events:
                            sender_id = ev.pop("sender_id")
                            await ws_manager.send_to_user(
                                sender_id,
                                {"type": "receipt.updated", "payload": ev},
                            )

                    elif event.type == "receipt.read":
                        conv_id = str(event.payload.get("conversation_id", ""))
                        up_to_seq = int(event.payload.get("up_to_seq", 0))
                        _last_seq, events = await mark_conversation_read(
                            db=db,
                            reader=current_user,
                            conversation_id=conv_id,
                            up_to_seq=up_to_seq,
                        )
                        for ev in events:
                            sender_id = ev.pop("sender_id")
                            await ws_manager.send_to_user(
                                sender_id,
                                {"type": "receipt.updated", "payload": ev},
                            )

                    elif event.type in ("reaction.set", "reaction.remove"):
                        message_id = str(event.payload.get("message_id", ""))
                        emoji = (
                            str(event.payload.get("emoji", ""))
                            if event.type == "reaction.set"
                            else None
                        )
                        conversation_id, member_ids, reactions = await update_message_reaction(
                            db,
                            message_id,
                            user_id,
                            emoji,
                        )
                        await ws_manager.send_to_users(
                            member_ids,
                            {
                                "type": "reaction.updated",
                                "payload": {
                                    "conversation_id": conversation_id,
                                    "message_id": message_id,
                                    "reactions": [
                                        reaction.model_dump(mode="json")
                                        for reaction in reactions
                                    ],
                                },
                            },
                        )

                except HTTPException as exc:
                    await websocket.send_json(
                        {
                            "type": "error",
                            "payload": {
                                "code": exc.status_code,
                                "message": exc.detail,
                                "client_msg_id": event.payload.get("client_msg_id"),
                            },
                        }
                    )
    except WebSocketDisconnect:
        pass
    finally:
        became_offline = await ws_manager.disconnect(
            user_id, session_id, websocket
        )
        if became_offline:
            offline_at = utcnow()
            async with session_factory() as db:
                u = await db.scalar(select(User).where(User.id == user_id))
                if u is not None:
                    u.last_seen_at = offline_at
                    await db.commit()
                peers = await get_peer_user_ids(db, user_id)
                await ws_manager.send_to_users(
                    peers,
                    {
                        "type": "presence.updated",
                        "payload": {
                            "user_id": user_id,
                            "is_online": False,
                            "last_seen_at": offline_at.isoformat(),
                        },
                    },
                )
