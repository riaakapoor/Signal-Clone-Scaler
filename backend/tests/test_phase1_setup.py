import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.security import create_access_token, decode_access_token, hash_secret, verify_secret_hash
from app.models import Contact, Conversation, User


EXPECTED_TABLES = {
    "users",
    "otp_codes",
    "sessions",
    "contacts",
    "conversations",
    "conversation_members",
    "messages",
    "attachments",
    "message_receipts",
    "message_reactions",
    "message_hidden",
}


@pytest.mark.asyncio
async def test_health_endpoint_and_sqlite_pragmas(client: AsyncClient):
    response = await client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["database"]["connected"] is True
    assert data["database"]["foreign_keys"] is True
    assert data["database"]["journal_mode"] == "wal"


@pytest.mark.parametrize(
    "origin",
    [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://192.168.29.180:3000",
    ],
)
@pytest.mark.asyncio
async def test_cors_preflight_allows_development_origins(
    client: AsyncClient, origin: str
):
    response = await client.options(
        "/api/v1/auth/otp/request",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == origin
    assert response.headers["access-control-allow-credentials"] == "true"
    assert "POST" in response.headers["access-control-allow-methods"]
    allowed_headers = response.headers["access-control-allow-headers"].lower()
    assert "authorization" in allowed_headers
    assert "content-type" in allowed_headers


@pytest.mark.asyncio
async def test_all_normalized_tables_created(db_session: AsyncSession):
    result = await db_session.execute(
        text("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';")
    )
    tables = {row[0] for row in result.fetchall()}
    assert EXPECTED_TABLES.issubset(tables)


@pytest.mark.asyncio
async def test_contact_cannot_reference_self(db_session: AsyncSession):
    user = User(
        phone_number="+15550001111",
        display_name="Alice",
        avatar_color="#3B79F6",
    )
    db_session.add(user)
    await db_session.flush()

    self_contact = Contact(owner_user_id=user.id, contact_user_id=user.id)
    db_session.add(self_contact)
    with pytest.raises(IntegrityError):
        await db_session.commit()
    await db_session.rollback()


@pytest.mark.asyncio
async def test_direct_conversation_pair_uniqueness(db_session: AsyncSession):
    c1 = Conversation(type="direct", direct_pair_key="u1:u2")
    c2 = Conversation(type="direct", direct_pair_key="u1:u2")
    db_session.add_all([c1, c2])
    with pytest.raises(IntegrityError):
        await db_session.commit()
    await db_session.rollback()


def test_dev_otp_flag_restricted_to_development():
    dev_settings = Settings(ENVIRONMENT="development")
    test_settings = Settings(ENVIRONMENT="test")
    prod_settings = Settings(
        ENVIRONMENT="production",
        JWT_SECRET_KEY="test-production-secret-that-is-long-enough",
    )
    assert dev_settings.is_development is True
    assert test_settings.is_development is False
    assert prod_settings.is_development is False


def test_security_helpers_jwt_and_secret_hashing():
    hashed = hash_secret("123456")
    assert verify_secret_hash("123456", hashed) is True
    assert verify_secret_hash("000000", hashed) is False

    token = create_access_token(user_id="user-1", session_id="sess-1")
    payload = decode_access_token(token)
    assert payload["sub"] == "user-1"
    assert payload["sid"] == "sess-1"
    assert payload["type"] == "access"
