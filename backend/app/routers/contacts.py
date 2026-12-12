from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models import User
from app.schemas.contact import ContactAddIn, ContactOut, ContactUpdateIn
from app.services.contact_service import (
    add_contact,
    delete_contact,
    list_contacts,
    update_contact,
)

router = APIRouter(prefix="/contacts", tags=["contacts"])


@router.get("", response_model=list[ContactOut])
async def get_contacts(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ContactOut]:
    return await list_contacts(db, current_user.id)


@router.post("", response_model=ContactOut, status_code=status.HTTP_201_CREATED)
async def create_contact(
    payload: ContactAddIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ContactOut:
    return await add_contact(db, current_user.id, payload)


@router.patch("/{contact_user_id}", response_model=ContactOut)
async def patch_contact(
    contact_user_id: str,
    payload: ContactUpdateIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ContactOut:
    return await update_contact(db, current_user.id, contact_user_id, payload)


@router.delete("/{contact_user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_contact(
    contact_user_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await delete_contact(db, current_user.id, contact_user_id)
