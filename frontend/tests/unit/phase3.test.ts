import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  formatDateDivider,
  formatMessageTime,
  getConversationDisplay,
} from "../../src/lib/formatters";
import { useAuthStore } from "../../src/store/useAuthStore";
import { useChatStore } from "../../src/store/useChatStore";
import type { AuthResponse, Conversation, MessageItem } from "../../src/types";

const ALICE_AUTH: AuthResponse = {
  access_token: "tok-alice",
  token_type: "bearer",
  expires_in: 1800,
  user: {
    id: "u-alice",
    phone_number: "+15551000001",
    username: "alice",
    display_name: "Alice",
    bio: "",
    avatar_url: null,
    avatar_color: "#2C6BED",
    last_seen_at: null,
    read_receipts_enabled: true,
    typing_indicators_enabled: true,
    notifications_enabled: true,
    notification_preview: "full",
    sound_enabled: true,
    theme: "light",
    default_disappearing_seconds: 0,
    phone_number_visibility: "everybody",
    phone_number_discoverability: "everybody",
    screen_lock_enabled: false,
    screen_security_enabled: false,
    created_at: "2026-12-12T00:00:00Z",
  },
  session: {
    id: "s1",
    device_name: "Chrome",
    ip_address: "127.0.0.1",
    is_primary: true,
    is_current: true,
    last_active_at: "2026-12-12T00:00:00Z",
    expires_at: "2027-01-11T00:00:00Z",
    created_at: "2026-12-12T00:00:00Z",
  },
};

const CONV_1: Conversation = {
  id: "conv-1",
  type: "direct",
  title: null,
  description: null,
  avatar_url: null,
  disappearing_timer_seconds: 0,
  last_activity_at: "2026-12-12T10:00:00Z",
  is_pinned: false,
  is_archived: false,
  muted_until: null,
  last_read_message_seq: 0,
  unread_count: 0,
  other_user_blocked: false,
  blocked_by_other: false,
  last_message: null,
  members: [
    {
      user_id: "u-alice",
      role: "member",
      is_online: true,
      nickname: null,
      last_read_message_seq: 0,
      joined_at: "2026-12-12T09:00:00Z",
      user: {
        id: "u-alice",
        phone_number: "+15551000001",
        username: "alice",
        display_name: "Alice",
        bio: "",
        avatar_url: null,
        avatar_color: "#2C6BED",
        last_seen_at: null,
      },
    },
    {
      user_id: "u-bob",
      role: "member",
      is_online: false,
      nickname: "Bobby",
      last_read_message_seq: 0,
      joined_at: "2026-12-12T09:00:00Z",
      user: {
        id: "u-bob",
        phone_number: "+15551000002",
        username: "bob",
        display_name: "Bob",
        bio: "",
        avatar_url: null,
        avatar_color: "#0D9488",
        last_seen_at: null,
      },
    },
  ],
};

describe("Phase 3 Chat Store & Formatters", () => {
  beforeEach(() => {
    useAuthStore.getState().setAuth(ALICE_AUTH);
    useChatStore.getState().resetChatState();
    useChatStore.setState({ conversations: [CONV_1] });
  });

  it("derives direct conversation display name using contact nickname", () => {
    const display = getConversationDisplay(CONV_1, "u-alice");
    expect(display.name).toBe("Bobby");
    expect(display.isOnline).toBe(false);
    expect(formatDateDivider(new Date().toISOString())).toBe("Today");
  });

  it("uses a stable locale for message timestamps", () => {
    expect(formatMessageTime("2026-12-12T10:00:00Z")).toMatch(
      /^\d{1,2}:\d{2} [AP]M$/
    );
  });

  it("reconciles optimistic message via WS ack and prevents duplicates", async () => {
    const sentFrames: Array<{ type: string; payload: Record<string, unknown> }> = [];
    useChatStore.getState().setWsSender((type, payload) => {
      sentFrames.push({ type, payload });
      return true;
    });

    await useChatStore.getState().sendMessage("conv-1", "Hi Bob!");
    expect(sentFrames).toHaveLength(1);
    const clientMsgId = String(sentFrames[0].payload.client_msg_id);

    let msgs = useChatStore.getState().messagesByConv["conv-1"];
    expect(msgs).toHaveLength(1);
    expect(msgs[0].status).toBe("sending");

    useChatStore.getState().handleWsEvent({
      type: "message.ack",
      payload: {
        client_msg_id: clientMsgId,
        message_id: "msg-server-1",
        conversation_id: "conv-1",
        seq: 1,
        created_at: "2026-12-12T10:01:00Z",
      },
    });

    msgs = useChatStore.getState().messagesByConv["conv-1"];
    expect(msgs[0].id).toBe("msg-server-1");
    expect(msgs[0].status).toBe("sent");

    // Server echo arrives; should not duplicate
    const serverEcho: MessageItem = {
      ...msgs[0],
      status: "sent",
    };
    useChatStore.getState().handleWsEvent({
      type: "message.new",
      payload: { message: serverEcho },
    });
    expect(useChatStore.getState().messagesByConv["conv-1"]).toHaveLength(1);

    // Receipt updates transition sent -> delivered -> read and never downgrade
    useChatStore.getState().handleWsEvent({
      type: "receipt.updated",
      payload: { conversation_id: "conv-1", message_id: "msg-server-1", status: "read" },
    });
    useChatStore.getState().handleWsEvent({
      type: "receipt.updated",
      payload: {
        conversation_id: "conv-1",
        message_id: "msg-server-1",
        status: "delivered",
      },
    });
    expect(useChatStore.getState().messagesByConv["conv-1"][0].status).toBe("read");
  });

  it("removes a rejected optimistic message and surfaces the WebSocket error", async () => {
    const sentFrames: Array<{ type: string; payload: Record<string, unknown> }> = [];
    useChatStore.getState().setWsSender((type, payload) => {
      sentFrames.push({ type, payload });
      return true;
    });

    await useChatStore.getState().sendMessage("conv-1", "This will be rejected");
    const clientMsgId = String(sentFrames[0].payload.client_msg_id);

    useChatStore.getState().handleWsEvent({
      type: "error",
      payload: {
        code: 409,
        message: "Message ID already used",
        client_msg_id: clientMsgId,
      },
    });

    expect(useChatStore.getState().messagesByConv["conv-1"]).toEqual([]);
    expect(useChatStore.getState().toast).toMatchObject({
      title: "Message not sent",
      body: "Message ID already used",
      conversationId: "conv-1",
    });
  });

  it("increments unread count for inactive chat and updates typing & presence", () => {
    const wsMock = vi.fn(() => true);
    useChatStore.getState().setWsSender(wsMock);

    useChatStore.getState().handleWsEvent({
      type: "typing.updated",
      payload: { conversation_id: "conv-1", user_id: "u-bob", is_typing: true },
    });
    expect(useChatStore.getState().typingByConv["conv-1"]).toEqual(["u-bob"]);

    useChatStore.getState().handleWsEvent({
      type: "message.new",
      payload: {
        message: {
          id: "msg-from-bob",
          conversation_id: "conv-1",
          seq: 1,
          sender_id: "u-bob",
          client_msg_id: null,
          message_type: "text",
          body: "Hey Alice",
          reply_to_message_id: null,
          expires_in_seconds: 0,
          expires_at: null,
          deleted_for_everyone_at: null,
          created_at: "2026-12-12T10:02:00Z",
          status: "sent",
          receipts_summary: { delivered_count: 0, read_count: 0, total_recipients: 1 },
        },
      },
    });

    expect(useChatStore.getState().conversations[0].unread_count).toBe(1);
    expect(useChatStore.getState().typingByConv["conv-1"]).toEqual([]);
    expect(wsMock).toHaveBeenCalledWith("receipt.delivered", {
      conversation_id: "conv-1",
      message_ids: ["msg-from-bob"],
    });

    useChatStore.getState().handleWsEvent({
      type: "presence.updated",
      payload: { user_id: "u-bob", is_online: true, last_seen_at: null },
    });
    const bobMember = useChatStore
      .getState()
      .conversations[0].members.find((m) => m.user_id === "u-bob");
    expect(bobMember?.is_online).toBe(true);
  });
});
