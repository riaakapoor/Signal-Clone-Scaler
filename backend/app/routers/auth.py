from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.deps import AuthContext, get_auth_context
from app.core.security import ensure_utc, utcnow
from app.models import Session
from app.schemas.auth import AuthOut, LoginIn, OTPRequestIn, OTPRequestOut, SessionOut, SignupIn
from app.schemas.user import UserOut
from app.services.auth_service import (
    login_user,
    refresh_user_session,
    request_otp,
    signup_user,
)
from app.ws.manager import ws_manager

router = APIRouter(prefix="/auth", tags=["auth"])


def _set_refresh_cookie(response: Response, raw_refresh_token: str) -> None:
    response.set_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        value=raw_refresh_token,
        httponly=True,
        samesite="lax",
        secure=(settings.ENVIRONMENT == "production"),
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        path=f"{settings.API_V1_PREFIX}/auth",
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        path=f"{settings.API_V1_PREFIX}/auth",
    )


def _build_auth_out(user, session: Session, access_token: str) -> AuthOut:
    session_out = SessionOut(
        id=session.id,
        device_name=session.device_name,
        ip_address=session.ip_address,
        is_primary=session.is_primary,
        is_current=True,
        last_active_at=session.last_active_at,
        expires_at=session.expires_at,
        created_at=session.created_at,
    )
    return AuthOut(
        access_token=access_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserOut.model_validate(user),
        session=session_out,
    )


@router.post("/otp/request", response_model=OTPRequestOut)
async def otp_request(
    payload: OTPRequestIn,
    db: AsyncSession = Depends(get_db),
) -> OTPRequestOut:
    expires_in, dev_otp = await request_otp(
        db=db,
        raw_phone=payload.phone_number,
        purpose=payload.purpose,
    )
    return OTPRequestOut(
        message="Verification code generated.",
        expires_in=expires_in,
        dev_otp=dev_otp,
    )


@router.post("/signup", response_model=AuthOut, status_code=status.HTTP_201_CREATED)
async def signup(
    payload: SignupIn,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> AuthOut:
    user_agent = request.headers.get("user-agent")
    ip_address = request.client.host if request.client else None
    user, session, access_token, raw_refresh = await signup_user(
        db=db,
        raw_phone=payload.phone_number,
        otp_code=payload.otp,
        display_name=payload.display_name,
        raw_username=payload.username,
        device_name=payload.device_name,
        user_agent=user_agent,
        ip_address=ip_address,
    )
    _set_refresh_cookie(response, raw_refresh)
    return _build_auth_out(user, session, access_token)


@router.post("/login", response_model=AuthOut)
async def login(
    payload: LoginIn,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> AuthOut:
    user_agent = request.headers.get("user-agent")
    ip_address = request.client.host if request.client else None
    user, session, access_token, raw_refresh = await login_user(
        db=db,
        raw_phone=payload.phone_number,
        otp_code=payload.otp,
        device_name=payload.device_name,
        user_agent=user_agent,
        ip_address=ip_address,
    )
    _set_refresh_cookie(response, raw_refresh)
    return _build_auth_out(user, session, access_token)


@router.post("/refresh", response_model=AuthOut)
async def refresh_session(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    signal_refresh_token: str | None = Cookie(default=None),
) -> AuthOut:
    user_agent = request.headers.get("user-agent")
    ip_address = request.client.host if request.client else None
    user, session, access_token, new_refresh = await refresh_user_session(
        db=db,
        raw_refresh_token=signal_refresh_token,
        user_agent=user_agent,
        ip_address=ip_address,
    )
    _set_refresh_cookie(response, new_refresh)
    return _build_auth_out(user, session, access_token)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    response: Response,
    ctx: AuthContext = Depends(get_auth_context),
    db: AsyncSession = Depends(get_db),
) -> None:
    ctx.session.revoked_at = utcnow()
    await db.commit()
    await ws_manager.close_session(ctx.session.id)
    _clear_refresh_cookie(response)


@router.get("/sessions", response_model=list[SessionOut])
async def list_sessions(
    ctx: AuthContext = Depends(get_auth_context),
    db: AsyncSession = Depends(get_db),
) -> list[SessionOut]:
    now = utcnow()
    rows = (
        await db.scalars(
            select(Session)
            .where(Session.user_id == ctx.user.id, Session.revoked_at.is_(None))
            .order_by(Session.last_active_at.desc())
        )
    ).all()
    return [
        SessionOut(
            id=row.id,
            device_name=row.device_name,
            ip_address=row.ip_address,
            is_primary=row.is_primary,
            is_current=(row.id == ctx.session.id),
            last_active_at=row.last_active_at,
            expires_at=row.expires_at,
            created_at=row.created_at,
        )
        for row in rows
        if ensure_utc(row.expires_at) > now
    ]


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_session(
    session_id: str,
    response: Response,
    ctx: AuthContext = Depends(get_auth_context),
    db: AsyncSession = Depends(get_db),
) -> None:
    target = await db.scalar(
        select(Session).where(
            Session.id == session_id,
            Session.user_id == ctx.user.id,
            Session.revoked_at.is_(None),
        )
    )
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Session not found",
        )
    target.revoked_at = utcnow()
    await db.commit()
    await ws_manager.close_session(target.id)
    if target.id == ctx.session.id:
        _clear_refresh_cookie(response)
