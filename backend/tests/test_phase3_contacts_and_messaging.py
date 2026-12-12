import pytest
from httpx import AsyncClient
from starlette.testclient import TestClient
from starlette.websockets import WebSocketDisconnect


async def _signup(
    client: AsyncClient,
    phone: str,
    name: str,
    username: str,
) -> dict:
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


def _signup_sync(test_client: TestClient, phone: str, name: str, username: str) -> dict:
    otp_res = test_client.post(
        "/api/v1/auth/otp/request",
        json={"phone_number": phone, "purpose": "signup"},
    )
    assert otp_res.status_code == 200
    code = otp_res.json()["dev_otp"]
    res = test_client.post(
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


@pytest.mark.asyncio
async def test_contacts_crud_and_blocking(client: AsyncClient):
    alice = await _signup(client, "+15551000001", "Alice", "alice_c")
    bob = await _signup(client, "+15551000002", "Bob", "bob_c")
    alice_h = {"Authorization": f"Bearer {alice['access_token']}"}
    bob_h = {"Authorization": f"Bearer {bob['access_token']}"}

    # Add by username
    add_resp = await client.post(
        "/api/v1/contacts",
        headers=alice_h,
        json={"username": "bob_c", "nickname": "Bobby"},
    )
    assert add_resp.status_code == 201
    assert add_resp.json()["nickname"] == "Bobby"
    assert add_resp.json()["user"]["id"] == bob["user"]["id"]

    # Duplicate rejected
    dup_resp = await client.post(
        "/api/v1/contacts",
        headers=alice_h,
        json={"phone_number": "+15551000002"},
    )
    assert dup_resp.status_code == 409

    # Self-add rejected
    self_resp = await client.post(
        "/api/v1/contacts",
        headers=alice_h,
        json={"user_id": alice["user"]["id"]},
    )
    assert self_resp.status_code == 422

    # List contacts
    list_resp = await client.get("/api/v1/contacts", headers=alice_h)
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1

    # Block contact & verify messaging is prevented
    conv_resp = await client.post(
        "/api/v1/conversations/direct",
        headers=alice_h,
        json={"recipient_id": bob["user"]["id"]},
    )
    assert conv_resp.status_code == 200
    conv_id = conv_resp.json()["id"]

    block_resp = await client.patch(
        f"/api/v1/contacts/{bob['user']['id']}",
        headers=alice_h,
        json={"is_blocked": True, "is_favorite": True},
    )
    assert block_resp.status_code == 200
    assert block_resp.json()["is_blocked"] is True
    assert block_resp.json()["is_favorite"] is True

    blocked_send = await client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        headers=bob_h,
        json={"body": "Hello?"},
    )
    assert blocked_send.status_code == 403

    # Unblock & delete contact
    await client.patch(
        f"/api/v1/contacts/{bob['user']['id']}",
        headers=alice_h,
        json={"is_blocked": False},
    )
    del_resp = await client.delete(
        f"/api/v1/contacts/{bob['user']['id']}",
        headers=alice_h,
    )
    assert del_resp.status_code == 204


@pytest.mark.asyncio
async def test_direct_messaging_pagination_unread_and_privacy_receipts(client: AsyncClient):
    alice = await _signup(client, "+15552000001", "Alice", "alice_m")
    bob = await _signup(client, "+15552000002", "Bob", "bob_m")
    charlie = await _signup(client, "+15552000003", "Charlie", "charlie_m")

    alice_h = {"Authorization": f"Bearer {alice['access_token']}"}
    bob_h = {"Authorization": f"Bearer {bob['access_token']}"}
    charlie_h = {"Authorization": f"Bearer {charlie['access_token']}"}

    # Direct conversation is idempotent
    c1 = await client.post(
        "/api/v1/conversations/direct",
        headers=alice_h,
        json={"recipient_id": bob["user"]["id"]},
    )
    c2 = await client.post(
        "/api/v1/conversations/direct",
        headers=bob_h,
        json={"recipient_id": alice["user"]["id"]},
    )
    assert c1.status_code == 200
    assert c1.json()["id"] == c2.json()["id"]
    conv_id = c1.json()["id"]

    # Non-member cannot read or post
    forbidden_get = await client.get(
        f"/api/v1/conversations/{conv_id}/messages", headers=charlie_h
    )
    assert forbidden_get.status_code == 403

    # Alice sends 3 messages (one with client_msg_id duplicated for idempotency)
    m1 = await client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        headers=alice_h,
        json={"body": "Msg 1", "client_msg_id": "cm-1"},
    )
    m1_dup = await client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        headers=alice_h,
        json={"body": "Msg 1", "client_msg_id": "cm-1"},
    )
    assert m1.status_code == 201
    assert m1.json()["id"] == m1_dup.json()["id"]

    other_conversation = await client.post(
        "/api/v1/conversations/direct",
        headers=alice_h,
        json={"recipient_id": charlie["user"]["id"]},
    )
    cross_conversation_reuse = await client.post(
        f"/api/v1/conversations/{other_conversation.json()['id']}/messages",
        headers=alice_h,
        json={"body": "Must not leak into another chat", "client_msg_id": "cm-1"},
    )
    assert cross_conversation_reuse.status_code == 409
    charlie_history = await client.get(
        f"/api/v1/conversations/{other_conversation.json()['id']}/messages",
        headers=charlie_h,
    )
    assert charlie_history.json()["messages"] == []

    await client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        headers=alice_h,
        json={"body": "Msg 2"},
    )
    m3 = await client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        headers=alice_h,
        json={"body": "Msg 3"},
    )
    assert m3.json()["seq"] == 3
    assert m3.json()["status"] == "sent"

    # Pagination
    page1 = await client.get(
        f"/api/v1/conversations/{conv_id}/messages?limit=2", headers=bob_h
    )
    assert page1.status_code == 200
    assert page1.json()["has_more"] is True
    assert [m["body"] for m in page1.json()["messages"]] == ["Msg 2", "Msg 3"]

    page2 = await client.get(
        f"/api/v1/conversations/{conv_id}/messages?before_seq=2&limit=2", headers=bob_h
    )
    assert page2.json()["has_more"] is False
    assert [m["body"] for m in page2.json()["messages"]] == ["Msg 1"]

    # Unread count for Bob is 3
    bob_convs = await client.get("/api/v1/conversations", headers=bob_h)
    assert bob_convs.json()[0]["unread_count"] == 3

    # Bob marks read -> unread becomes 0, Alice sees status='read'
    read_res = await client.post(
        f"/api/v1/conversations/{conv_id}/read",
        headers=bob_h,
        json={"up_to_seq": 3},
    )
    assert read_res.status_code == 200
    assert read_res.json()["last_read_message_seq"] == 3

    bob_convs_after = await client.get("/api/v1/conversations", headers=bob_h)
    assert bob_convs_after.json()[0]["unread_count"] == 0

    alice_msgs = await client.get(
        f"/api/v1/conversations/{conv_id}/messages", headers=alice_h
    )
    assert all(m["status"] == "read" for m in alice_msgs.json()["messages"])

    # Bob disables read receipts -> unread clears locally, status stops at delivered
    await client.patch(
        "/api/v1/users/me",
        headers=bob_h,
        json={"read_receipts_enabled": False},
    )
    m4 = await client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        headers=alice_h,
        json={"body": "Msg 4"},
    )
    assert m4.json()["seq"] == 4
    await client.post(
        f"/api/v1/conversations/{conv_id}/read",
        headers=bob_h,
        json={"up_to_seq": 4},
    )
    alice_msgs_4 = await client.get(
        f"/api/v1/conversations/{conv_id}/messages", headers=alice_h
    )
    last_msg = alice_msgs_4.json()["messages"][-1]
    assert last_msg["status"] == "delivered"


def test_websocket_realtime_messaging_typing_presence_and_receipts(ws_app):
    with TestClient(ws_app) as tc:
        alice = _signup_sync(tc, "+15553000001", "Alice WS", "alice_ws")
        bob = _signup_sync(tc, "+15553000002", "Bob WS", "bob_ws")
        alice_h = {"Authorization": f"Bearer {alice['access_token']}"}

        # Unauthorized WS rejected
        with pytest.raises(WebSocketDisconnect):
            with tc.websocket_connect("/api/v1/ws?token=invalid"):
                pass

        # Create direct conversation
        conv = tc.post(
            "/api/v1/conversations/direct",
            headers=alice_h,
            json={"recipient_id": bob["user"]["id"]},
        ).json()
        conv_id = conv["id"]

        with tc.websocket_connect(
            f"/api/v1/ws?token={alice['access_token']}"
        ) as ws_alice:
            ws_alice.send_json({"type": "ping", "payload": {}})
            pong = ws_alice.receive_json()
            assert pong["type"] == "pong"

            ws_alice.send_json(
                {
                    "type": "message.send",
                    "payload": {"conversation_id": conv_id, "body": "x" * 10001},
                }
            )
            rejected = ws_alice.receive_json()
            assert rejected["type"] == "error"
            assert rejected["payload"]["code"] == "invalid_event"

            with tc.websocket_connect(
                f"/api/v1/ws?token={bob['access_token']}"
            ) as ws_bob:
                # Alice gets Bob's online presence update
                presence = ws_alice.receive_json()
                assert presence["type"] == "presence.updated"
                assert presence["payload"]["user_id"] == bob["user"]["id"]
                assert presence["payload"]["is_online"] is True

                # Typing indicator
                ws_alice.send_json(
                    {"type": "typing.start", "payload": {"conversation_id": conv_id}}
                )
                typing_ev = ws_bob.receive_json()
                assert typing_ev["type"] == "typing.updated"
                assert typing_ev["payload"]["is_typing"] is True

                # Real-time message send
                ws_alice.send_json(
                    {
                        "type": "message.send",
                        "payload": {
                            "conversation_id": conv_id,
                            "client_msg_id": "ws-msg-1",
                            "body": "Hello over WebSocket!",
                        },
                    }
                )
                ack = ws_alice.receive_json()
                assert ack["type"] == "message.ack"
                assert ack["payload"]["client_msg_id"] == "ws-msg-1"

                alice_new = ws_alice.receive_json()
                bob_new = ws_bob.receive_json()
                assert alice_new["type"] == "message.new"
                assert bob_new["type"] == "message.new"
                msg_id = bob_new["payload"]["message"]["id"]
                msg_seq = bob_new["payload"]["message"]["seq"]

                # Bob acknowledges delivered & read
                ws_bob.send_json(
                    {
                        "type": "receipt.delivered",
                        "payload": {"conversation_id": conv_id, "message_ids": [msg_id]},
                    }
                )
                deliv_ev = ws_alice.receive_json()
                assert deliv_ev["type"] == "receipt.updated"
                assert deliv_ev["payload"]["status"] == "delivered"

                ws_bob.send_json(
                    {
                        "type": "receipt.read",
                        "payload": {"conversation_id": conv_id, "up_to_seq": msg_seq},
                    }
                )
                read_ev = ws_alice.receive_json()
                assert read_ev["type"] == "receipt.updated"
                assert read_ev["payload"]["status"] == "read"


def test_revoking_session_closes_its_websocket(ws_app):
    with TestClient(ws_app) as tc:
        alice = _signup_sync(tc, "+15553000003", "Alice Session", "alice_sess_ws")
        headers = {"Authorization": f"Bearer {alice['access_token']}"}

        with tc.websocket_connect(
            f"/api/v1/ws?token={alice['access_token']}"
        ) as websocket:
            response = tc.post("/api/v1/auth/logout", headers=headers)
            assert response.status_code == 204
            with pytest.raises(WebSocketDisconnect):
                websocket.receive_json()
