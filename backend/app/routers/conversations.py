from fastapi import APIRouter, Depends, File, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models import User
from app.schemas.chat import (
    ConversationOut,
    ConversationPreferencesIn,
    DisappearingTimerIn,
    DirectConversationIn,
    GroupAddMembersIn,
    GroupCreateIn,
    GroupMemberRoleIn,
    GroupUpdateIn,
)
from app.services.chat_service import (
    get_conversation_by_id,
    get_or_create_direct_conversation,
    list_conversations,
    update_conversation_preferences,
    update_disappearing_timer,
)
from app.services.group_service import (
    add_group_members,
    create_group,
    delete_group_avatar,
    remove_or_leave_group_member,
    update_group_details,
    update_group_member_role,
    upload_group_avatar,
)
from app.services.storage_service import resolve_safe_avatar_path

router = APIRouter(prefix="/conversations", tags=["conversations"])


@router.get("", response_model=list[ConversationOut])
async def get_conversations(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ConversationOut]:
    return await list_conversations(db, current_user.id)


@router.post("/direct", response_model=ConversationOut, status_code=status.HTTP_200_OK)
async def create_or_get_direct(
    payload: DirectConversationIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationOut:
    return await get_or_create_direct_conversation(db, current_user.id, payload.recipient_id)


@router.post("/groups", response_model=ConversationOut, status_code=status.HTTP_201_CREATED)
async def create_group_conversation(
    payload: GroupCreateIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationOut:
    return await create_group(db, current_user, payload)


@router.get("/avatars/{filename}")
async def get_group_avatar(filename: str) -> FileResponse:
    path = resolve_safe_avatar_path(filename)
    return FileResponse(
        path=path,
        headers={"Cache-Control": "public, max-age=86400"},
    )


@router.get("/{conversation_id}", response_model=ConversationOut)
async def get_conversation(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationOut:
    return await get_conversation_by_id(db, conversation_id, current_user.id)


@router.patch("/{conversation_id}", response_model=ConversationOut)
async def patch_group_details(
    conversation_id: str,
    payload: GroupUpdateIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationOut:
    return await update_group_details(db, conversation_id, current_user, payload)


@router.post("/{conversation_id}/avatar", response_model=ConversationOut)
async def post_group_avatar(
    conversation_id: str,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationOut:
    return await upload_group_avatar(db, conversation_id, current_user, file)


@router.delete("/{conversation_id}/avatar", response_model=ConversationOut)
async def remove_group_avatar(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationOut:
    return await delete_group_avatar(db, conversation_id, current_user)


@router.patch("/{conversation_id}/preferences", response_model=ConversationOut)
async def patch_conversation_preferences(
    conversation_id: str,
    payload: ConversationPreferencesIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationOut:
    return await update_conversation_preferences(db, conversation_id, current_user.id, payload)


@router.patch("/{conversation_id}/disappearing-timer", response_model=ConversationOut)
async def patch_disappearing_timer(
    conversation_id: str,
    payload: DisappearingTimerIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationOut:
    return await update_disappearing_timer(
        db, conversation_id, current_user.id, payload.seconds
    )


@router.post("/{conversation_id}/members", response_model=ConversationOut)
async def post_group_members(
    conversation_id: str,
    payload: GroupAddMembersIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationOut:
    return await add_group_members(db, conversation_id, current_user, payload)


@router.patch("/{conversation_id}/members/{target_user_id}", response_model=ConversationOut)
async def patch_group_member_role(
    conversation_id: str,
    target_user_id: str,
    payload: GroupMemberRoleIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationOut:
    return await update_group_member_role(
        db, conversation_id, current_user, target_user_id, payload
    )


@router.delete(
    "/{conversation_id}/members/{target_user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_group_member(
    conversation_id: str,
    target_user_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await remove_or_leave_group_member(db, conversation_id, current_user, target_user_id)
