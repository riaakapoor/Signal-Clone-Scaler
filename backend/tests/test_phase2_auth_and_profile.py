import io

import pytest
from httpx import AsyncClient
from PIL import Image

from app.core.config import INSECURE_DEFAULT_JWT_SECRET_KEY, Settings, settings


def _make_png_bytes() -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (32, 32), color=(44, 107, 237))
    img.save(buf, format="PNG")
    return buf.getvalue()


async def _signup_helper(
    client: AsyncClient,
    phone: str,
    display_name: str,
    username: str | None = None,
) -> dict:
    otp_resp = await client.post(
        "/api/v1/auth/otp/request",
        json={"phone_number": phone, "purpose": "signup"},
    )
    assert otp_resp.status_code == 200
    dev_otp = otp_resp.json()["dev_otp"]
    assert dev_otp is not None and len(dev_otp) == 6

    resp = await client.post(
        "/api/v1/auth/signup",
        json={
            "phone_number": phone,
            "otp": dev_otp,
            "display_name": display_name,
            "username": username,
            "device_name": "Pytest Client",
        },
    )
    assert resp.status_code == 201
    return resp.json()


@pytest.mark.asyncio
async def test_dev_otp_hidden_outside_development(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    resp = await client.post(
        "/api/v1/auth/otp/request",
        json={"phone_number": "+15551112222", "purpose": "signup"},
    )
    assert resp.status_code == 200
    assert resp.json()["dev_otp"] is None


@pytest.mark.asyncio
async def test_user_privacy_preferences_are_saved_and_enforced(client: AsyncClient):
    owner = await _signup_helper(client, "+15551110001", "Privacy Owner", "owner")
    target = await _signup_helper(client, "+15551110002", "Privacy Target", "target")
    target_headers = {"Authorization": f"Bearer {target['access_token']}"}
    owner_headers = {"Authorization": f"Bearer {owner['access_token']}"}

    updated = await client.patch(
        "/api/v1/users/me",
        headers=target_headers,
        json={
            "phone_number_visibility": "nobody",
            "phone_number_discoverability": "nobody",
            "screen_lock_enabled": True,
            "screen_security_enabled": True,
        },
    )
    assert updated.status_code == 200
    assert updated.json()["phone_number_visibility"] == "nobody"
    assert updated.json()["phone_number_discoverability"] == "nobody"
    assert updated.json()["screen_lock_enabled"] is True
    assert updated.json()["screen_security_enabled"] is True

    saved_preferences = await client.get(
        "/api/v1/users/me",
        headers=target_headers,
    )
    assert saved_preferences.status_code == 200
    assert saved_preferences.json()["phone_number_visibility"] == "nobody"
    assert saved_preferences.json()["screen_lock_enabled"] is True

    phone_search = await client.get(
        "/api/v1/users/search",
        params={"q": "+15551110002"},
        headers=owner_headers,
    )
    assert phone_search.status_code == 200
    assert all(user["id"] != target["user"]["id"] for user in phone_search.json())

    username_search = await client.get(
        "/api/v1/users/search",
        params={"q": "target"},
        headers=owner_headers,
    )
    matching_target = next(
        user for user in username_search.json() if user["id"] == target["user"]["id"]
    )
    assert matching_target["phone_number"] == ""

    phone_contact = await client.post(
        "/api/v1/contacts",
        headers=owner_headers,
        json={"phone_number": "+15551110002"},
    )
    assert phone_contact.status_code == 404

    username_contact = await client.post(
        "/api/v1/contacts",
        headers=owner_headers,
        json={"username": "target"},
    )
    assert username_contact.status_code == 201
    assert username_contact.json()["user"]["phone_number"] == ""


def test_production_settings_reject_default_or_short_jwt_secret():
    with pytest.raises(ValueError, match="Production requires"):
        Settings(
            ENVIRONMENT="production",
            JWT_SECRET_KEY=INSECURE_DEFAULT_JWT_SECRET_KEY,
        )
    with pytest.raises(ValueError, match="Production requires"):
        Settings(ENVIRONMENT="production", JWT_SECRET_KEY="too-short")
    assert Settings(
        ENVIRONMENT="production",
        JWT_SECRET_KEY="x" * 32,
    ).JWT_SECRET_KEY != INSECURE_DEFAULT_JWT_SECRET_KEY


@pytest.mark.asyncio
async def test_signup_otp_validation_attempts_and_login_flow(client: AsyncClient):
    # Login for nonexistent user fails
    missing_login = await client.post(
        "/api/v1/auth/otp/request",
        json={"phone_number": "+15551234567", "purpose": "login"},
    )
    assert missing_login.status_code == 404

    # Request signup OTP
    otp_req = await client.post(
        "/api/v1/auth/otp/request",
        json={"phone_number": "+1 (555) 123-4567", "purpose": "signup"},
    )
    assert otp_req.status_code == 200
    code = otp_req.json()["dev_otp"]

    # Wrong OTP fails
    bad_signup = await client.post(
        "/api/v1/auth/signup",
        json={
            "phone_number": "+15551234567",
            "otp": "000000" if code != "000000" else "111111",
            "display_name": "Alice",
            "username": "alice_dev",
        },
    )
    assert bad_signup.status_code == 400

    # Valid OTP succeeds
    good_signup = await client.post(
        "/api/v1/auth/signup",
        json={
            "phone_number": "+15551234567",
            "otp": code,
            "display_name": "Alice",
            "username": "alice_dev",
        },
    )
    assert good_signup.status_code == 201
    data = good_signup.json()
    assert data["user"]["phone_number"] == "+15551234567"
    assert data["user"]["username"] == "alice_dev"
    assert settings.REFRESH_COOKIE_NAME in client.cookies

    # Duplicate signup OTP request rejected
    dup_req = await client.post(
        "/api/v1/auth/otp/request",
        json={"phone_number": "+15551234567", "purpose": "signup"},
    )
    assert dup_req.status_code == 409

    # Login flow
    login_otp_req = await client.post(
        "/api/v1/auth/otp/request",
        json={"phone_number": "+15551234567", "purpose": "login"},
    )
    assert login_otp_req.status_code == 200
    login_code = login_otp_req.json()["dev_otp"]

    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"phone_number": "+15551234567", "otp": login_code, "device_name": "Laptop"},
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["session"]["device_name"] == "Laptop"


@pytest.mark.asyncio
async def test_otp_rate_limit_after_max_attempts(client: AsyncClient):
    otp_req = await client.post(
        "/api/v1/auth/otp/request",
        json={"phone_number": "+15558889999", "purpose": "signup"},
    )
    real_code = otp_req.json()["dev_otp"]
    wrong_code = "000000" if real_code != "000000" else "999999"

    for _ in range(settings.OTP_MAX_ATTEMPTS):
        res = await client.post(
            "/api/v1/auth/signup",
            json={
                "phone_number": "+15558889999",
                "otp": wrong_code,
                "display_name": "Tester",
            },
        )
        assert res.status_code == 400

    locked = await client.post(
        "/api/v1/auth/signup",
        json={
            "phone_number": "+15558889999",
            "otp": real_code,
            "display_name": "Tester",
        },
    )
    assert locked.status_code == 429


@pytest.mark.asyncio
async def test_persistent_session_refresh_rotation_and_logout(client: AsyncClient):
    auth_data = await _signup_helper(client, "+15552223333", "Bob", "bob_user")
    access_token = auth_data["access_token"]
    old_cookie = client.cookies.get(settings.REFRESH_COOKIE_NAME)
    assert old_cookie is not None

    # Refresh rotates cookie and returns new access token
    refresh_resp = await client.post("/api/v1/auth/refresh")
    assert refresh_resp.status_code == 200
    new_access = refresh_resp.json()["access_token"]
    new_cookie = client.cookies.get(settings.REFRESH_COOKIE_NAME)
    assert new_cookie is not None and new_cookie != old_cookie

    # List sessions
    sessions_resp = await client.get(
        "/api/v1/auth/sessions",
        headers={"Authorization": f"Bearer {new_access}"},
    )
    assert sessions_resp.status_code == 200
    assert len(sessions_resp.json()) == 1
    assert sessions_resp.json()[0]["is_current"] is True

    # Logout revokes session
    logout_resp = await client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {new_access}"},
    )
    assert logout_resp.status_code == 204

    # Access token from revoked session is immediately rejected
    me_after_logout = await client.get(
        "/api/v1/users/me",
        headers={"Authorization": f"Bearer {new_access}"},
    )
    assert me_after_logout.status_code == 401

    # Refresh after logout is rejected
    refresh_after_logout = await client.post("/api/v1/auth/refresh")
    assert refresh_after_logout.status_code == 401


@pytest.mark.asyncio
async def test_profile_update_avatar_upload_and_user_search(client: AsyncClient):
    alice = await _signup_helper(client, "+15553334444", "Alice Signal", "alice_sig")
    alice_token = alice["access_token"]
    headers = {"Authorization": f"Bearer {alice_token}"}

    # Update profile & privacy settings
    patch_resp = await client.patch(
        "/api/v1/users/me",
        headers=headers,
        json={
            "display_name": "Alice Updated",
            "bio": "Privacy matters",
            "theme": "dark",
            "read_receipts_enabled": False,
            "notification_preview": "name_only",
        },
    )
    assert patch_resp.status_code == 200
    patched = patch_resp.json()
    assert patched["display_name"] == "Alice Updated"
    assert patched["bio"] == "Privacy matters"
    assert patched["theme"] == "dark"
    assert patched["read_receipts_enabled"] is False
    assert patched["notification_preview"] == "name_only"

    # Reject fake image file masquerading as PNG
    bad_avatar = await client.post(
        "/api/v1/users/me/avatar",
        headers=headers,
        files={"file": ("malware.png", b"not-actually-a-png", "image/png")},
    )
    assert bad_avatar.status_code == 415

    # Upload valid PNG avatar
    png_bytes = _make_png_bytes()
    good_avatar = await client.post(
        "/api/v1/users/me/avatar",
        headers=headers,
        files={"file": ("avatar.png", png_bytes, "image/png")},
    )
    assert good_avatar.status_code == 200
    avatar_url = good_avatar.json()["avatar_url"]
    assert avatar_url is not None

    # Fetch uploaded avatar
    fetch_avatar = await client.get(avatar_url)
    assert fetch_avatar.status_code == 200
    assert fetch_avatar.content == png_bytes

    # Delete avatar
    del_avatar = await client.delete("/api/v1/users/me/avatar", headers=headers)
    assert del_avatar.status_code == 200
    assert del_avatar.json()["avatar_url"] is None

    # Create second user and search
    bob = await _signup_helper(client, "+15554445555", "Bob Builder", "bob_build")
    bob_headers = {"Authorization": f"Bearer {bob['access_token']}"}

    search_resp = await client.get("/api/v1/users/search?q=alice", headers=bob_headers)
    assert search_resp.status_code == 200
    results = search_resp.json()
    assert len(results) == 1
    assert results[0]["username"] == "alice_sig"
