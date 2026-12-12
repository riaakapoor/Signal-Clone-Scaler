from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.user import PublicUserOut


class ContactAddIn(BaseModel):
    user_id: str | None = None
    phone_number: str | None = Field(default=None, max_length=32)
    username: str | None = Field(default=None, max_length=50)
    nickname: str | None = Field(default=None, max_length=100)


class ContactUpdateIn(BaseModel):
    nickname: str | None = Field(default=None, max_length=100)
    is_blocked: bool | None = None
    is_favorite: bool | None = None


class ContactOut(BaseModel):
    id: str
    contact_user_id: str
    nickname: str | None
    is_blocked: bool
    is_favorite: bool
    is_online: bool = False
    user: PublicUserOut
    created_at: datetime
    updated_at: datetime
