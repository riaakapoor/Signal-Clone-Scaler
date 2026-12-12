from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.user import UserOut


class OTPRequestIn(BaseModel):
    phone_number: str = Field(..., min_length=7, max_length=32)
    purpose: Literal["signup", "login"]


class OTPRequestOut(BaseModel):
    message: str
    expires_in: int
    dev_otp: str | None = None


class SignupIn(BaseModel):
    phone_number: str = Field(..., min_length=7, max_length=32)
    otp: str = Field(..., min_length=6, max_length=6, pattern=r"^\d{6}$")
    display_name: str = Field(..., min_length=1, max_length=100)
    username: str | None = Field(default=None, min_length=3, max_length=50)
    device_name: str | None = Field(default=None, max_length=120)


class LoginIn(BaseModel):
    phone_number: str = Field(..., min_length=7, max_length=32)
    otp: str = Field(..., min_length=6, max_length=6, pattern=r"^\d{6}$")
    device_name: str | None = Field(default=None, max_length=120)


class SessionOut(BaseModel):
    id: str
    device_name: str
    ip_address: str | None
    is_primary: bool
    is_current: bool = False
    last_active_at: datetime
    expires_at: datetime
    created_at: datetime

    model_config = {"from_attributes": True}


class AuthOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut
    session: SessionOut
