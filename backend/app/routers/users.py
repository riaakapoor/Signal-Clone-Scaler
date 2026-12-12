from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.deps import get_current_user
from app.models import User
from app.schemas.user import PublicUserOut, UserOut, UserUpdateIn, to_public_user_out
from app.services.auth_service import normalize_username
from app.services.storage_service import (
    delete_avatar_by_url,
    resolve_safe_avatar_path,
    save_avatar_file,
)

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me", response_model=UserOut)
async def get_me(current_user: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(current_user)


@router.patch("/me", response_model=UserOut)
async def update_me(
    payload: UserUpdateIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    updates = payload.model_dump(exclude_unset=True)

    if "display_name" in updates:
        clean_name = (updates["display_name"] or "").strip()
        if not clean_name:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Display name cannot be empty.",
            )
        current_user.display_name = clean_name

    if "username" in updates:
        new_username = normalize_username(updates["username"])
        if new_username is not None and new_username != current_user.username:
            existing = await db.scalar(select(User).where(User.username == new_username))
            if existing is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This username is already taken.",
                )
        current_user.username = new_username

    if "bio" in updates and updates["bio"] is not None:
        current_user.bio = updates["bio"].strip()

    for field in (
        "read_receipts_enabled",
        "typing_indicators_enabled",
        "notifications_enabled",
        "notification_preview",
        "sound_enabled",
        "theme",
        "default_disappearing_seconds",
        "phone_number_visibility",
        "phone_number_discoverability",
        "screen_lock_enabled",
        "screen_security_enabled",
    ):
        if field in updates and updates[field] is not None:
            setattr(current_user, field, updates[field])

    await db.commit()
    await db.refresh(current_user)
    return UserOut.model_validate(current_user)


@router.post("/me/avatar", response_model=UserOut)
async def upload_my_avatar(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    filename = await save_avatar_file(file)
    old_avatar_url = current_user.avatar_url
    current_user.avatar_url = f"{settings.API_V1_PREFIX}/users/avatars/{filename}"
    await db.commit()
    await db.refresh(current_user)
    delete_avatar_by_url(old_avatar_url)
    return UserOut.model_validate(current_user)


@router.delete("/me/avatar", response_model=UserOut)
async def delete_my_avatar(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    old_avatar_url = current_user.avatar_url
    current_user.avatar_url = None
    await db.commit()
    await db.refresh(current_user)
    delete_avatar_by_url(old_avatar_url)
    return UserOut.model_validate(current_user)


@router.get("/avatars/{filename}")
async def get_avatar(filename: str) -> FileResponse:
    path = resolve_safe_avatar_path(filename)
    return FileResponse(
        path=path,
        headers={"Cache-Control": "public, max-age=86400"},
    )


@router.get("/search", response_model=list[PublicUserOut])
async def search_users(
    q: str = Query(..., min_length=1, max_length=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[PublicUserOut]:
    escaped = q.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    pattern = f"%{escaped}%"
    users = (
        await db.scalars(
            select(User)
            .where(
                User.id != current_user.id,
                or_(
                    and_(
                        User.phone_number_discoverability == "everybody",
                        User.phone_number.ilike(pattern, escape="\\"),
                    ),
                    User.username.ilike(pattern, escape="\\"),
                    User.display_name.ilike(pattern, escape="\\"),
                ),
            )
            .order_by(User.display_name.asc())
            .limit(20)
        )
    ).all()
    return [to_public_user_out(user) for user in users]
