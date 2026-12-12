from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.models.user import User


PhoneNumberPrivacy = Literal["everybody", "nobody"]

class UserOut(BaseModel):
    id: str
    phone_number: str
    username: str | None
    display_name: str
    bio: str
    avatar_url: str | None
    avatar_color: str
    last_seen_at: datetime | None
    read_receipts_enabled: bool
    typing_indicators_enabled: bool
    notifications_enabled: bool
    notification_preview: Literal["full", "name_only", "none"]
    sound_enabled: bool
    theme: Literal["light", "dark", "system"]
    default_disappearing_seconds: int
    phone_number_visibility: PhoneNumberPrivacy
    phone_number_discoverability: PhoneNumberPrivacy
    screen_lock_enabled: bool
    screen_security_enabled: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class PublicUserOut(BaseModel):
    id: str
    phone_number: str
    username: str | None
    display_name: str
    bio: str
    avatar_url: str | None
    avatar_color: str
    last_seen_at: datetime | None

    model_config = {"from_attributes": True}


def to_public_user_out(user: User) -> PublicUserOut:
    public_user = PublicUserOut.model_validate(user)
    if user.phone_number_visibility == "nobody":
        public_user.phone_number = ""
    return public_user


class UserUpdateIn(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=100)
    username: str | None = Field(default=None, max_length=50)
    bio: str | None = Field(default=None, max_length=255)
    read_receipts_enabled: bool | None = None
    typing_indicators_enabled: bool | None = None
    notifications_enabled: bool | None = None
    notification_preview: Literal["full", "name_only", "none"] | None = None
    sound_enabled: bool | None = None
    theme: Literal["light", "dark", "system"] | None = None
    default_disappearing_seconds: int | None = Field(default=None, ge=0, le=604800)
    phone_number_visibility: PhoneNumberPrivacy | None = None
    phone_number_discoverability: PhoneNumberPrivacy | None = None
    screen_lock_enabled: bool | None = None
    screen_security_enabled: bool | None = None
