import io

import pytest
from httpx import AsyncClient
from PIL import Image
from starlette.testclient import TestClient


def _make_png_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (24, 24), color=(13, 148, 136)).save(buf, format="PNG")
    return buf.getvalue()


async def _signup(client: AsyncClient, phone: str, name: str, username: str) -> dict:
    otp_res = await client.post(
        "/api/v1/auth/otp/request",
        json={"phone_number": phone, "purpose": "signup"},
    )
    assert otp_res.status_code == 200
    code = otp_res.json()["dev_otp"]
    res = await client.post(
        "/api/v1/auth/signup",
        json={
            "phone_number": phone,
            "otp": code,
            "display_name": name,
            "username": username,
        },
    )
    assert res.status_code == 201
    return res.json()


def _signup_sync(tc: TestClient, phone: str, name: str, username: str) -> dict:
    otp_res = tc.post(
        "/api/v1/auth/otp/request",
        json={"phone_number": phone, "purpose": "signup"},
    )
    code = otp_res.json()["dev_otp"]
    return tc.post(
        "/api/v1/auth/signup",
        json={
            "phone_number": phone,
            "otp": code,
            "display_name": name,
            "username": username,
        },
    ).json()


@pytest.mark.asyncio
async def test_group_creation_avatar_permissions_and_member_lifecycle(client: AsyncClient):
    alice = await _signup(client, "+15554000001", "Alice", "alice_g")
    bob = await _signup(client, "+15554000002", "Bob", "bob_g")
    charlie = await _signup(client, "+15554000003", "Charlie", "charlie_g")
    dave = await _signup(client, "+15554000004", "Dave", "dave_g")

    alice_h = {"Authorization": f"Bearer {alice['access_token']}"}
    bob_h = {"Authorization": f"Bearer {bob['access_token']}"}
    charlie_h = {"Authorization": f"Bearer {charlie['access_token']}"}

    # Create group with Alice (admin) and Bob (member)
    create_resp = await client.post(
        "/api/v1/conversations/groups",
        headers=alice_h,
        json={
            "title": "Scaler Engineering",
            "description": "Backend + Frontend sync",
            "member_ids": [bob["user"]["id"]],
        },
    )
    assert create_resp.status_code == 201
    group = create_resp.json()
    group_id = group["id"]
    assert group["type"] == "group"
    assert group["title"] == "Scaler Engineering"
    roles = {m["user_id"]: m["role"] for m in group["members"]}
    assert roles == {alice["user"]["id"]: "admin", bob["user"]["id"]: "member"}

    # Non-admin Bob cannot rename group, upload avatar, or add members
    assert (
        await client.patch(
            f"/api/v1/conversations/{group_id}",
            headers=bob_h,
            json={"title": "Hacked"},
        )
    ).status_code == 403
    assert (
        await client.post(
            f"/api/v1/conversations/{group_id}/members",
            headers=bob_h,
            json={"user_ids": [charlie["user"]["id"]]},
        )
    ).status_code == 403

    # Admin Alice uploads group avatar
    png = _make_png_bytes()
    av_resp = await client.post(
        f"/api/v1/conversations/{group_id}/avatar",
        headers=alice_h,
        files={"file": ("grp.png", png, "image/png")},
    )
    assert av_resp.status_code == 200
    assert av_resp.json()["avatar_url"] is not None
    img_get = await client.get(av_resp.json()["avatar_url"])
    assert img_get.status_code == 200
    assert img_get.content == png

    # Admin Alice updates group title & adds Charlie
    upd = await client.patch(
        f"/api/v1/conversations/{group_id}",
        headers=alice_h,
        json={"title": "Scaler Core"},
    )
    assert upd.status_code == 200
    assert upd.json()["title"] == "Scaler Core"

    add_mem = await client.post(
        f"/api/v1/conversations/{group_id}/members",
        headers=alice_h,
        json={"user_ids": [charlie["user"]["id"]]},
    )
    assert add_mem.status_code == 200
    assert len(add_mem.json()["members"]) == 3

    # Cannot demote sole admin Alice
    sole_demote = await client.patch(
        f"/api/v1/conversations/{group_id}/members/{alice['user']['id']}",
        headers=alice_h,
        json={"role": "member"},
    )
    assert sole_demote.status_code == 400

    # Alice leaves group -> earliest remaining member (Bob) auto-promoted to admin
    leave_resp = await client.delete(
        f"/api/v1/conversations/{group_id}/members/{alice['user']['id']}",
        headers=alice_h,
    )
    assert leave_resp.status_code == 204

    bob_group = (
        await client.get(f"/api/v1/conversations/{group_id}", headers=bob_h)
    ).json()
    bob_roles = {m["user_id"]: m["role"] for m in bob_group["members"]}
    assert bob_roles[bob["user"]["id"]] == "admin"

    # Promoted Bob can now add Dave and re-add Alice
    readd = await client.post(
        f"/api/v1/conversations/{group_id}/members",
        headers=bob_h,
        json={"user_ids": [dave["user"]["id"], alice["user"]["id"]]},
    )
    assert readd.status_code == 200
    assert len(readd.json()["members"]) == 4

    # Bob removes Charlie
    rem = await client.delete(
        f"/api/v1/conversations/{group_id}/members/{charlie['user']['id']}",
        headers=bob_h,
    )
    assert rem.status_code == 204
    assert (
        await client.get(f"/api/v1/conversations/{group_id}/messages", headers=charlie_h)
    ).status_code == 403


def test_group_websocket_and_per_recipient_receipts(ws_app):
    with TestClient(ws_app) as tc:
        alice = _signup_sync(tc, "+15555000001", "Alice", "alice_gr")
        bob = _signup_sync(tc, "+15555000002", "Bob", "bob_gr")
        charlie = _signup_sync(tc, "+15555000003", "Charlie", "charlie_gr")
        outsider = _signup_sync(tc, "+15555000004", "Outsider", "out_gr")

        alice_h = {"Authorization": f"Bearer {alice['access_token']}"}
        bob_h = {"Authorization": f"Bearer {bob['access_token']}"}
        outsider_h = {"Authorization": f"Bearer {outsider['access_token']}"}

        group = tc.post(
            "/api/v1/conversations/groups",
            headers=alice_h,
            json={
                "title": "Project Alpha",
                "member_ids": [bob["user"]["id"], charlie["user"]["id"]],
            },
        ).json()
        group_id = group["id"]

        with (
            tc.websocket_connect(f"/api/v1/ws?token={alice['access_token']}") as ws_a,
            tc.websocket_connect(f"/api/v1/ws?token={bob['access_token']}") as ws_b,
            tc.websocket_connect(f"/api/v1/ws?token={charlie['access_token']}") as ws_c,
        ):
            # Alice sends message to group
            ws_a.send_json(
                {
                    "type": "message.send",
                    "payload": {
                        "conversation_id": group_id,
                        "client_msg_id": "grp-1",
                        "body": "Hello team!",
                    },
                }
            )

            # Drain presence/ack events until Alice, Bob, Charlie get message.new
            def _next_receipt_for_message(
                ws, message_id: str, recipient_status: str
            ) -> dict:
                for _ in range(10):
                    ev = ws.receive_json()
                    if (
                        ev["type"] == "receipt.updated"
                        and ev["payload"].get("message_id") == message_id
                        and ev["payload"].get("recipient_status") == recipient_status
                    ):
                        return ev
                raise AssertionError(
                    f"Did not receive {recipient_status} receipt.updated for message {message_id}"
                )

            def _next_of_type(ws, target_type: str) -> dict:
                for _ in range(10):
                    ev = ws.receive_json()
                    if ev["type"] == target_type:
                        return ev
                raise AssertionError(f"Did not receive {target_type}")

            msg_a = _next_of_type(ws_a, "message.new")["payload"]["message"]
            msg_b = _next_of_type(ws_b, "message.new")["payload"]["message"]
            msg_c = _next_of_type(ws_c, "message.new")["payload"]["message"]
            assert msg_a["id"] == msg_b["id"] == msg_c["id"]
            msg_id = msg_a["id"]
            msg_seq = msg_a["seq"]

            # Bob marks read -> overall status stays 'delivered' because Charlie hasn't read
            ws_b.send_json(
                {
                    "type": "receipt.read",
                    "payload": {"conversation_id": group_id, "up_to_seq": msg_seq},
                }
            )
            ev1 = _next_receipt_for_message(ws_a, msg_id, "read")["payload"]
            assert ev1["status"] == "delivered"
            assert ev1["receipts_summary"]["read_count"] == 1
            assert ev1["receipts_summary"]["total_recipients"] == 2

            # Inspect per-recipient receipt details via REST
            details = tc.get(
                f"/api/v1/messages/{msg_id}/receipts", headers=alice_h
            ).json()
            by_uid = {d["recipient_id"]: d for d in details}
            assert by_uid[bob["user"]["id"]]["read_at"] is not None
            assert by_uid[charlie["user"]["id"]]["read_at"] is None
            assert (
                tc.get(
                    f"/api/v1/messages/{msg_id}/receipts", headers=bob_h
                ).status_code
                == 403
            )

            # Non-member cannot inspect receipts
            assert (
                tc.get(
                    f"/api/v1/messages/{msg_id}/receipts", headers=outsider_h
                ).status_code
                == 403
            )

            # Charlie marks read -> overall status transitions to 'read'
            ws_c.send_json(
                {
                    "type": "receipt.read",
                    "payload": {"conversation_id": group_id, "up_to_seq": msg_seq},
                }
            )
            ev2 = _next_receipt_for_message(ws_a, msg_id, "read")["payload"]
            assert ev2["status"] == "read"
            assert ev2["receipts_summary"]["read_count"] == 2
            assert ev2["receipts_summary"]["total_recipients"] == 2
