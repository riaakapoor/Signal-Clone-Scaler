import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt

from app.core.config import settings

SIGNAL_AVATAR_PALETTE = [
    "#3B79F6",  # Signal Blue
    "#0D9488",  # Teal
    "#7C3AED",  # Violet
    "#DB2777",  # Pink
    "#D97706",  # Amber
    "#059669",  # Emerald
    "#4F46E5",  # Indigo
    "#DC2626",  # Crimson
]


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def pick_avatar_color(seed: str) -> str:
    digest = hashlib.sha256(seed.encode("utf-8")).digest()
    return SIGNAL_AVATAR_PALETTE[digest[0] % len(SIGNAL_AVATAR_PALETTE)]


def generate_otp_code() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_secret(value: str) -> str:
    return hmac.new(
        settings.JWT_SECRET_KEY.encode("utf-8"),
        value.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def verify_secret_hash(value: str, expected_hash: str) -> bool:
    computed = hash_secret(value)
    return hmac.compare_digest(computed, expected_hash)


def generate_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def create_access_token(user_id: str, session_id: str) -> str:
    now = utcnow()
    payload: dict[str, Any] = {
        "sub": user_id,
        "sid": session_id,
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)).timestamp()),
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    return jwt.decode(
        token,
        settings.JWT_SECRET_KEY,
        algorithms=[settings.JWT_ALGORITHM],
    )
