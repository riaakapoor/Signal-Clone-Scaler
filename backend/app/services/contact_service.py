from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Contact, User
from app.schemas.contact import ContactAddIn, ContactOut, ContactUpdateIn
from app.schemas.user import to_public_user_out
from app.services.auth_service import normalize_phone_number, normalize_username
from app.ws.manager import ws_manager


def _to_contact_out(contact: Contact, target_user: User) -> ContactOut:
    return ContactOut(
        id=contact.id,
        contact_user_id=contact.contact_user_id,
        nickname=contact.nickname,
        is_blocked=contact.is_blocked,
        is_favorite=contact.is_favorite,
        is_online=ws_manager.is_online(target_user.id),
        user=to_public_user_out(target_user),
        created_at=contact.created_at,
        updated_at=contact.updated_at,
    )


async def list_contacts(db: AsyncSession, owner_user_id: str) -> list[ContactOut]:
    rows = (
        await db.execute(
            select(Contact, User)
            .join(User, User.id == Contact.contact_user_id)
            .where(Contact.owner_user_id == owner_user_id)
            .order_by(Contact.is_favorite.desc(), User.display_name.asc())
        )
    ).all()
    return [_to_contact_out(contact, user) for contact, user in rows]


async def add_contact(
    db: AsyncSession,
    owner_user_id: str,
    payload: ContactAddIn,
) -> ContactOut:
    target_user: User | None = None

    if payload.user_id:
        target_user = await db.scalar(select(User).where(User.id == payload.user_id))
    elif payload.phone_number:
        phone = normalize_phone_number(payload.phone_number)
        target_user = await db.scalar(select(User).where(User.phone_number == phone))
        if (
            target_user is not None
            and target_user.phone_number_discoverability == "nobody"
        ):
            target_user = None
    elif payload.username:
        uname = normalize_username(payload.username)
        if uname:
            target_user = await db.scalar(select(User).where(User.username == uname))
    else:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide user_id, phone_number, or username to add a contact.",
        )

    if target_user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    if target_user.id == owner_user_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="You cannot add yourself as a contact.",
        )

    existing = await db.scalar(
        select(Contact).where(
            Contact.owner_user_id == owner_user_id,
            Contact.contact_user_id == target_user.id,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This user is already in your contacts.",
        )

    clean_nickname = payload.nickname.strip() if payload.nickname else None
    if clean_nickname == "":
        clean_nickname = None

    contact = Contact(
        owner_user_id=owner_user_id,
        contact_user_id=target_user.id,
        nickname=clean_nickname,
    )
    db.add(contact)
    await db.commit()
    await db.refresh(contact)
    return _to_contact_out(contact, target_user)


async def update_contact(
    db: AsyncSession,
    owner_user_id: str,
    contact_user_id: str,
    payload: ContactUpdateIn,
) -> ContactOut:
    row = (
        await db.execute(
            select(Contact, User)
            .join(User, User.id == Contact.contact_user_id)
            .where(
                Contact.owner_user_id == owner_user_id,
                Contact.contact_user_id == contact_user_id,
            )
        )
    ).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Contact not found.",
        )
    contact, target_user = row
    updates = payload.model_dump(exclude_unset=True)

    if "nickname" in updates:
        nick = (updates["nickname"] or "").strip()
        contact.nickname = nick if nick else None
    if "is_blocked" in updates and updates["is_blocked"] is not None:
        contact.is_blocked = updates["is_blocked"]
    if "is_favorite" in updates and updates["is_favorite"] is not None:
        contact.is_favorite = updates["is_favorite"]

    await db.commit()
    await db.refresh(contact)
    return _to_contact_out(contact, target_user)


async def delete_contact(
    db: AsyncSession,
    owner_user_id: str,
    contact_user_id: str,
) -> None:
    contact = await db.scalar(
        select(Contact).where(
            Contact.owner_user_id == owner_user_id,
            Contact.contact_user_id == contact_user_id,
        )
    )
    if contact is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Contact not found.",
        )
    await db.delete(contact)
    await db.commit()
