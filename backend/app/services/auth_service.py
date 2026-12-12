import logging
import re
from datetime import timedelta

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import (
    create_access_token,
    ensure_utc,
    generate_otp_code,
    generate_refresh_token,
    hash_secret,
    pick_avatar_color,
    utcnow,
    verify_secret_hash,
)
from app.models import OTPCode, Session, User

logger = logging.getLogger(__name__)

PHONE_RE = re.compile(r"^\+[1-9]\d{6,14}$")
USERNAME_RE = re.compile(r"^[a-z0-9_]{3,30}$")


def normalize_phone_number(raw: str) -> str:
    cleaned = re.sub(r"[\s\-\(\)\.]+", "", raw.strip())
    if cleaned.startswith("00"):
        cleaned = "+" + cleaned[2:]
    elif not cleaned.startswith("+"):
        cleaned = "+" + cleaned
    if not PHONE_RE.match(cleaned):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid phone number format. Use international format, e.g. +15551234567.",
        )
    return cleaned


def normalize_username(raw: str | None) -> str | None:
    if raw is None:
        return None
    cleaned = raw.strip().lstrip("@").lower()
    if cleaned == "":
        return None
    if not USERNAME_RE.match(cleaned):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Username must be 3-30 characters using lowercase letters, numbers, or underscores.",
        )
    return cleaned


def derive_device_name(explicit_name: str | None, user_agent: str | None) -> str:
    if explicit_name and explicit_name.strip():
        return explicit_name.strip()[:120]
    if not user_agent:
        return "Signal Web Client"
    ua = user_agent.lower()
    browser = "Browser"
    if "edg/" in ua:
        browser = "Edge"
    elif "chrome/" in ua and "chromium" not in ua:
        browser = "Chrome"
    elif "firefox/" in ua:
        browser = "Firefox"
    elif "safari/" in ua and "chrome" not in ua:
        browser = "Safari"

    os_name = "Desktop"
    if "windows" in ua:
        os_name = "Windows"
    elif "mac os" in ua or "macintosh" in ua:
        os_name = "macOS"
    elif "linux" in ua:
        os_name = "Linux"
    elif "android" in ua:
        os_name = "Android"
    elif "iphone" in ua or "ipad" in ua:
        os_name = "iOS"

    return f"{browser} on {os_name}"


async def request_otp(
    db: AsyncSession,
    raw_phone: str,
    purpose: str,
) -> tuple[int, str | None]:
    phone = normalize_phone_number(raw_phone)
    existing_user = await db.scalar(select(User).where(User.phone_number == phone))

    if purpose == "signup" and existing_user is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this phone number already exists. Please log in.",
        )
    if purpose == "login" and existing_user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No account found for this phone number. Please sign up first.",
        )

    now = utcnow()
    # Mark any previous unconsumed OTPs for this phone + purpose as consumed
    await db.execute(
        update(OTPCode)
        .where(
            OTPCode.phone_number == phone,
            OTPCode.purpose == purpose,
            OTPCode.consumed_at.is_(None),
        )
        .values(consumed_at=now)
    )

    code = generate_otp_code()
    otp_row = OTPCode(
        phone_number=phone,
        code_hash=hash_secret(code),
        purpose=purpose,
        attempts=0,
        expires_at=now + timedelta(seconds=settings.OTP_EXPIRE_SECONDS),
    )
    db.add(otp_row)
    await db.commit()

    dev_otp: str | None = None
    if settings.is_development or settings.SHOW_DEV_OTP:
        dev_otp = code
        logger.info("[DEV OTP] phone=%s purpose=%s code=%s", phone, purpose, code)

    return settings.OTP_EXPIRE_SECONDS, dev_otp


async def verify_and_consume_otp(
    db: AsyncSession,
    phone: str,
    purpose: str,
    otp_code: str,
) -> None:
    otp_row = await db.scalar(
        select(OTPCode)
        .where(
            OTPCode.phone_number == phone,
            OTPCode.purpose == purpose,
            OTPCode.consumed_at.is_(None),
        )
        .order_by(OTPCode.created_at.desc())
    )

    if otp_row is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active verification code found. Please request a new OTP.",
        )

    now = utcnow()
    if ensure_utc(otp_row.expires_at) <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification code has expired. Please request a new OTP.",
        )

    if otp_row.attempts >= settings.OTP_MAX_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many invalid OTP attempts. Please request a new code.",
        )

    if not verify_secret_hash(otp_code, otp_row.code_hash):
        otp_row.attempts += 1
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid verification code.",
        )

    otp_row.consumed_at = now


async def create_session_for_user(
    db: AsyncSession,
    user: User,
    device_name: str,
    user_agent: str | None,
    ip_address: str | None,
) -> tuple[Session, str, str]:
    now = utcnow()
    raw_refresh = generate_refresh_token()
    session_row = Session(
        user_id=user.id,
        refresh_token_hash=hash_secret(raw_refresh),
        device_name=device_name,
        user_agent=user_agent[:512] if user_agent else None,
        ip_address=ip_address[:64] if ip_address else None,
        is_primary=True,
        last_active_at=now,
        expires_at=now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )
    db.add(session_row)
    user.last_seen_at = now
    await db.flush()

    access_token = create_access_token(user_id=user.id, session_id=session_row.id)
    return session_row, access_token, raw_refresh


async def signup_user(
    db: AsyncSession,
    raw_phone: str,
    otp_code: str,
    display_name: str,
    raw_username: str | None,
    device_name: str | None,
    user_agent: str | None,
    ip_address: str | None,
) -> tuple[User, Session, str, str]:
    phone = normalize_phone_number(raw_phone)
    username = normalize_username(raw_username)
    clean_display_name = display_name.strip()
    if not clean_display_name:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Display name cannot be empty.",
        )

    existing_phone = await db.scalar(select(User).where(User.phone_number == phone))
    if existing_phone is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this phone number already exists.",
        )

    if username is not None:
        existing_username = await db.scalar(select(User).where(User.username == username))
        if existing_username is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This username is already taken.",
            )

    await verify_and_consume_otp(db, phone, "signup", otp_code)

    user = User(
        phone_number=phone,
        username=username,
        display_name=clean_display_name,
        avatar_color=pick_avatar_color(phone),
        last_seen_at=utcnow(),
    )
    db.add(user)
    await db.flush()

    resolved_device = derive_device_name(device_name, user_agent)
    session_row, access_token, raw_refresh = await create_session_for_user(
        db=db,
        user=user,
        device_name=resolved_device,
        user_agent=user_agent,
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(user)
    await db.refresh(session_row)
    return user, session_row, access_token, raw_refresh


async def login_user(
    db: AsyncSession,
    raw_phone: str,
    otp_code: str,
    device_name: str | None,
    user_agent: str | None,
    ip_address: str | None,
) -> tuple[User, Session, str, str]:
    phone = normalize_phone_number(raw_phone)
    user = await db.scalar(select(User).where(User.phone_number == phone))
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No account found for this phone number.",
        )

    await verify_and_consume_otp(db, phone, "login", otp_code)

    resolved_device = derive_device_name(device_name, user_agent)
    session_row, access_token, raw_refresh = await create_session_for_user(
        db=db,
        user=user,
        device_name=resolved_device,
        user_agent=user_agent,
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(user)
    await db.refresh(session_row)
    return user, session_row, access_token, raw_refresh


async def refresh_user_session(
    db: AsyncSession,
    raw_refresh_token: str | None,
    user_agent: str | None,
    ip_address: str | None,
) -> tuple[User, Session, str, str]:
    if not raw_refresh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing refresh token",
        )

    token_hash = hash_secret(raw_refresh_token)
    session_row = await db.scalar(
        select(Session).where(Session.refresh_token_hash == token_hash)
    )
    if session_row is None or session_row.revoked_at is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or revoked session",
        )

    now = utcnow()
    if ensure_utc(session_row.expires_at) <= now:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please log in again.",
        )

    user = await db.scalar(select(User).where(User.id == session_row.user_id))
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
        )

    # Rotate refresh token
    new_refresh = generate_refresh_token()
    session_row.refresh_token_hash = hash_secret(new_refresh)
    session_row.last_active_at = now
    session_row.expires_at = now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    if user_agent:
        session_row.user_agent = user_agent[:512]
    if ip_address:
        session_row.ip_address = ip_address[:64]
    user.last_seen_at = now

    access_token = create_access_token(user_id=user.id, session_id=session_row.id)
    await db.commit()
    await db.refresh(user)
    await db.refresh(session_row)
    return user, session_row, access_token, new_refresh
