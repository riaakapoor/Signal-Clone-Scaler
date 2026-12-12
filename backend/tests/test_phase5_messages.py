import io
import struct
import zlib
from datetime import timedelta

import pytest
from httpx import AsyncClient
from PIL import Image
from sqlalchemy import select
from starlette.testclient import TestClient

from app.core.config import settings
from app.core.security import ensure_utc, utcnow
from app.models import Message


async def _signup(client: AsyncClient, phone: str, name: str, username: str) -> dict:
    otp_res = await client.post(
        "/api/v1/auth/otp/request",
        json={"phone_number": phone, "purpose": "signup"},
    )
    assert otp_res.status_code == 200
    response = await client.post(
        "/api/v1/auth/signup",
        json={
            "phone_number": phone,
            "otp": otp_res.json()["dev_otp"],
            "display_name": name,
            "username": username,
        },
    )
    assert response.status_code == 201
    return response.json()


def _signup_sync(client: TestClient, phone: str, name: str, username: str) -> dict:
    otp_res = client.post(
        "/api/v1/auth/otp/request",
        json={"phone_number": phone, "purpose": "signup"},
    )
    response = client.post(
        "/api/v1/auth/signup",
        json={
            "phone_number": phone,
            "otp": otp_res.json()["dev_otp"],
            "display_name": name,
            "username": username,
        },
    )
    assert response.status_code == 201
    return response.json()


def _png_bytes() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (20, 12), color=(44, 107, 237)).save(buffer, format="PNG")
    return buffer.getvalue()


def _oversized_png_header() -> bytes:
    def chunk(name: bytes, content: bytes) -> bytes:
        body = name + content
        return struct.pack(">I", len(content)) + body + struct.pack(
            ">I", zlib.crc32(body)
        )

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", 40_000_001, 1, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", b"")
        + chunk(b"IEND", b"")
    )


@pytest.mark.asyncio
async def test_image_attachment_metadata_download_and_membership(client: AsyncClient):
    alice = await _signup(client, "+15556000001", "Alice", "alice_p5")
    bob = await _signup(client, "+15556000002", "Bob", "bob_p5")
    outsider = await _signup(client, "+15556000003", "Outsider", "outsider_p5")
    alice_headers = {"Authorization": f"Bearer {alice['access_token']}"}
    bob_headers = {"Authorization": f"Bearer {bob['access_token']}"}
    outsider_headers = {"Authorization": f"Bearer {outsider['access_token']}"}

    conversation = await client.post(
        "/api/v1/conversations/direct",
        headers=alice_headers,
        json={"recipient_id": bob["user"]["id"]},
    )
    conversation_id = conversation.json()["id"]
    png = _png_bytes()
    upload = await client.post(
        f"/api/v1/conversations/{conversation_id}/attachments",
        headers=alice_headers,
        files={"file": ("team.png", png, "image/png")},
        data={"caption": "Look at this"},
    )
    assert upload.status_code == 201
    message = upload.json()
    assert message["message_type"] == "attachment"
    assert message["body"] == "Look at this"
    assert message["attachment"]["filename"] == "team.png"
    assert message["attachment"]["size_bytes"] == len(png)
    assert message["attachment"]["width"] == 20
    assert message["attachment"]["height"] == 12

    download = await client.get(message["attachment"]["download_url"], headers=bob_headers)
    assert download.status_code == 200
    assert download.content == png
    assert download.headers["content-disposition"].startswith("inline;")

    denied = await client.get(
        message["attachment"]["download_url"], headers=outsider_headers
    )
    assert denied.status_code == 403

    persisted = await client.get(
        f"/api/v1/conversations/{conversation_id}/messages", headers=bob_headers
    )
    assert persisted.json()["messages"][0]["attachment"]["id"] == message["attachment"]["id"]


@pytest.mark.asyncio
async def test_attachment_type_and_size_validation(client: AsyncClient, monkeypatch):
    alice = await _signup(client, "+15556100001", "Alice", "alice_p5_file")
    bob = await _signup(client, "+15556100002", "Bob", "bob_p5_file")
    headers = {"Authorization": f"Bearer {alice['access_token']}"}
    conv = await client.post(
        "/api/v1/conversations/direct",
        headers=headers,
        json={"recipient_id": bob["user"]["id"]},
    )
    conv_id = conv.json()["id"]

    bad_extension = await client.post(
        f"/api/v1/conversations/{conv_id}/attachments",
        headers=headers,
        files={"file": ("payload.exe", b"nope", "application/octet-stream")},
    )
    assert bad_extension.status_code == 415

    invalid_image = await client.post(
        f"/api/v1/conversations/{conv_id}/attachments",
        headers=headers,
        files={"file": ("fake.png", b"not a png", "image/png")},
    )
    assert invalid_image.status_code == 415
    invalid_archive = await client.post(
        f"/api/v1/conversations/{conv_id}/attachments",
        headers=headers,
        files={"file": ("fake.docx", b"PK\x03\x04not an archive", "application/octet-stream")},
    )
    assert invalid_archive.status_code == 415
    oversized_image = await client.post(
        f"/api/v1/conversations/{conv_id}/attachments",
        headers=headers,
        files={
            "file": (
                "oversized.png",
                _oversized_png_header(),
                "image/png",
            )
        },
    )
    assert oversized_image.status_code == 413

    monkeypatch.setattr("app.core.config.settings.MAX_UPLOAD_MB", 1)
    too_large = await client.post(
        f"/api/v1/conversations/{conv_id}/attachments",
        headers=headers,
        files={"file": ("large.txt", b"x" * (1024 * 1024 + 1), "text/plain")},
    )
    assert too_large.status_code == 413


@pytest.mark.asyncio
async def test_duplicate_attachment_client_id_does_not_leave_orphan_file(
    client: AsyncClient,
):
    alice = await _signup(client, "+15556500001", "Alice", "alice_p5_dup")
    bob = await _signup(client, "+15556500002", "Bob", "bob_p5_dup")
    headers = {"Authorization": f"Bearer {alice['access_token']}"}
    conversation = await client.post(
        "/api/v1/conversations/direct",
        headers=headers,
        json={"recipient_id": bob["user"]["id"]},
    )
    conversation_id = conversation.json()["id"]

    first = await client.post(
        f"/api/v1/conversations/{conversation_id}/attachments",
        headers=headers,
        files={"file": ("first.png", _png_bytes(), "image/png")},
        data={"client_msg_id": "same-client-id"},
    )
    duplicate = await client.post(
        f"/api/v1/conversations/{conversation_id}/attachments",
        headers=headers,
        files={"file": ("second.png", _png_bytes(), "image/png")},
        data={"client_msg_id": "same-client-id"},
    )

    assert first.status_code == duplicate.status_code == 201
    assert duplicate.json()["id"] == first.json()["id"]
    stored_files = list((settings.UPLOAD_DIR / "attachments").iterdir())
    assert len(stored_files) == 1


@pytest.mark.asyncio
async def test_replies_reactions_and_disappearing_message_persistence(
    client: AsyncClient, db_session
):
    alice = await _signup(client, "+15556200001", "Alice", "alice_p5_chat")
    bob = await _signup(client, "+15556200002", "Bob", "bob_p5_chat")
    outsider = await _signup(client, "+15556200003", "Outsider", "outsider_p5_chat")
    alice_headers = {"Authorization": f"Bearer {alice['access_token']}"}
    bob_headers = {"Authorization": f"Bearer {bob['access_token']}"}
    outsider_headers = {"Authorization": f"Bearer {outsider['access_token']}"}

    direct = await client.post(
        "/api/v1/conversations/direct",
        headers=alice_headers,
        json={"recipient_id": bob["user"]["id"]},
    )
    conversation_id = direct.json()["id"]
    original = await client.post(
        f"/api/v1/conversations/{conversation_id}/messages",
        headers=bob_headers,
        json={"body": "Original message"},
    )
    original_id = original.json()["id"]
    reply = await client.post(
        f"/api/v1/conversations/{conversation_id}/messages",
        headers=alice_headers,
        json={"body": "My reply", "reply_to_message_id": original_id},
    )
    assert reply.status_code == 201
    assert reply.json()["reply_preview"]["id"] == original_id
    assert reply.json()["reply_preview"]["body"] == "Original message"

    added = await client.put(
        f"/api/v1/messages/{original_id}/reactions",
        headers=alice_headers,
        json={"emoji": "❤️"},
    )
    assert added.status_code == 200
    assert added.json()[0]["count"] == 1
    assert added.json()[0]["users"][0]["id"] == alice["user"]["id"]

    replaced = await client.put(
        f"/api/v1/messages/{original_id}/reactions",
        headers=bob_headers,
        json={"emoji": "❤️"},
    )
    assert replaced.json()[0]["count"] == 2
    unauthorized = await client.put(
        f"/api/v1/messages/{original_id}/reactions",
        headers=outsider_headers,
        json={"emoji": "👍"},
    )
    assert unauthorized.status_code == 403
    removed = await client.delete(
        f"/api/v1/messages/{original_id}/reactions", headers=alice_headers
    )
    assert removed.json()[0]["count"] == 1

    timer = await client.patch(
        f"/api/v1/conversations/{conversation_id}/disappearing-timer",
        headers=alice_headers,
        json={"seconds": 30},
    )
    assert timer.status_code == 200
    assert timer.json()["disappearing_timer_seconds"] == 30
    timed_message = await client.post(
        f"/api/v1/conversations/{conversation_id}/messages",
        headers=alice_headers,
        json={"body": "This will expire"},
    )
    assert timed_message.status_code == 201
    message_id = timed_message.json()["id"]
    expiry = timed_message.json()["expires_at"]
    assert expiry is not None
    assert timed_message.json()["expires_in_seconds"] == 30

    message_row = await db_session.scalar(
        select(Message).where(Message.id == message_id)
    )
    assert message_row is not None
    assert message_row.expires_at is not None
    assert ensure_utc(message_row.expires_at) > utcnow()
    message_row.expires_at = utcnow() - timedelta(seconds=1)
    original_row = await db_session.scalar(
        select(Message).where(Message.id == original_id)
    )
    assert original_row is not None
    original_row.expires_at = utcnow() - timedelta(seconds=1)
    await db_session.commit()

    history = await client.get(
        f"/api/v1/conversations/{conversation_id}/messages", headers=bob_headers
    )
    assert message_id not in {item["id"] for item in history.json()["messages"]}
    reply_in_history = next(
        item for item in history.json()["messages"] if item["id"] == reply.json()["id"]
    )
    assert reply_in_history["reply_preview"]["body"] == "Message expired"
    assert reply_in_history["reply_preview"]["sender_id"] is None
    conversation_again = await client.get(
        f"/api/v1/conversations/{conversation_id}", headers=bob_headers
    )
    assert conversation_again.json()["last_message"]["id"] != message_id

    outsider_timer = await client.patch(
        f"/api/v1/conversations/{conversation_id}/disappearing-timer",
        headers=outsider_headers,
        json={"seconds": 0},
    )
    assert outsider_timer.status_code == 403


@pytest.mark.asyncio
async def test_group_attachment_replies_and_admin_timer_permissions(
    client: AsyncClient, db_session
):
    admin = await _signup(client, "+15556400001", "Admin", "admin_p5_group")
    member = await _signup(client, "+15556400002", "Member", "member_p5_group")
    outsider = await _signup(client, "+15556400003", "Outsider", "outsider_p5_group")
    admin_headers = {"Authorization": f"Bearer {admin['access_token']}"}
    member_headers = {"Authorization": f"Bearer {member['access_token']}"}
    outsider_headers = {"Authorization": f"Bearer {outsider['access_token']}"}
    group = await client.post(
        "/api/v1/conversations/groups",
        headers=admin_headers,
        json={"title": "Phase Five", "member_ids": [member["user"]["id"]]},
    )
    group_id = group.json()["id"]

    upload = await client.post(
        f"/api/v1/conversations/{group_id}/attachments",
        headers=member_headers,
        files={"file": ("team.png", _png_bytes(), "image/png")},
    )
    assert upload.status_code == 201
    attachment_message = upload.json()
    assert attachment_message["message_type"] == "attachment"
    assert (
        await client.get(
            attachment_message["attachment"]["download_url"],
            headers=admin_headers,
        )
    ).status_code == 200
    unauthorized_upload = await client.post(
        f"/api/v1/conversations/{group_id}/attachments",
        headers=outsider_headers,
        files={"file": ("team.png", _png_bytes(), "image/png")},
    )
    assert unauthorized_upload.status_code == 403

    reply = await client.post(
        f"/api/v1/conversations/{group_id}/messages",
        headers=admin_headers,
        json={
            "body": "Reply in the group",
            "reply_to_message_id": attachment_message["id"],
        },
    )
    assert reply.status_code == 201
    assert reply.json()["reply_preview"]["id"] == attachment_message["id"]
    assert reply.json()["reply_preview"]["attachment_filename"] == "team.png"

    denied_timer = await client.patch(
        f"/api/v1/conversations/{group_id}/disappearing-timer",
        headers=member_headers,
        json={"seconds": 300},
    )
    assert denied_timer.status_code == 403
    enabled_timer = await client.patch(
        f"/api/v1/conversations/{group_id}/disappearing-timer",
        headers=admin_headers,
        json={"seconds": 300},
    )
    assert enabled_timer.status_code == 200
    expiring_message = await client.post(
        f"/api/v1/conversations/{group_id}/messages",
        headers=member_headers,
        json={"body": "Expires for all group members"},
    )
    assert expiring_message.json()["expires_in_seconds"] == 300
    assert expiring_message.json()["expires_at"] is not None

    attachment_row = await db_session.scalar(
        select(Message).where(Message.id == attachment_message["id"])
    )
    assert attachment_row is not None
    attachment_row.expires_at = utcnow() - timedelta(seconds=1)
    await db_session.commit()
    expired_download = await client.get(
        attachment_message["attachment"]["download_url"],
        headers=admin_headers,
    )
    assert expired_download.status_code == 404


def test_group_reaction_websocket_broadcast(ws_app):
    with TestClient(ws_app) as client:
        alice = _signup_sync(client, "+15556300001", "Alice", "alice_p5_ws")
        bob = _signup_sync(client, "+15556300002", "Bob", "bob_p5_ws")
        headers = {"Authorization": f"Bearer {alice['access_token']}"}
        group = client.post(
            "/api/v1/conversations/groups",
            headers=headers,
            json={"title": "Reactions", "member_ids": [bob["user"]["id"]]},
        ).json()
        group_id = group["id"]
        message = client.post(
            f"/api/v1/conversations/{group_id}/messages",
            headers=headers,
            json={"body": "React to this"},
        ).json()

        with (
            client.websocket_connect(f"/api/v1/ws?token={alice['access_token']}") as ws_alice,
            client.websocket_connect(f"/api/v1/ws?token={bob['access_token']}") as ws_bob,
        ):
            ws_bob.send_json(
                {
                    "type": "reaction.set",
                    "payload": {"message_id": message["id"], "emoji": "🎉"},
                }
            )

            def receive_target(ws):
                for _ in range(10):
                    event = ws.receive_json()
                    if (
                        event["type"] == "reaction.updated"
                        and event["payload"]["message_id"] == message["id"]
                    ):
                        return event
                raise AssertionError("Did not receive reaction update for sent message")

            alice_event = receive_target(ws_alice)
            bob_event = receive_target(ws_bob)
            assert alice_event["payload"]["reactions"][0]["emoji"] == "🎉"
            assert alice_event["payload"]["reactions"][0]["count"] == 1
            assert bob_event["payload"]["reactions"] == alice_event["payload"]["reactions"]
