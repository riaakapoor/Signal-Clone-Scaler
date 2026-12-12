/** @vitest-environment jsdom */
import React, { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatWindow } from "../../src/components/layout/ChatWindow";
import { InfoDrawer } from "../../src/components/layout/InfoDrawer";
import { MessageInfoModal } from "../../src/components/modals/MessageInfoModal";
import { NewGroupModal } from "../../src/components/modals/NewGroupModal";
import { conversationsApi } from "../../src/lib/api";
import { useAuthStore } from "../../src/store/useAuthStore";
import { useChatStore } from "../../src/store/useChatStore";
import type {
  AuthResponse,
  ContactItem,
  Conversation,
  MessageItem,
  MessageReceiptDetail,
  PublicUserProfile,
} from "../../src/types";
import { useWebSocket } from "../../src/hooks/useWebSocket";

const ALICE: AuthResponse["user"] = {
  id: "alice",
  phone_number: "+15550000001",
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
  created_at: "2026-12-12T10:00:00Z",
};

const BOB: PublicUserProfile = {
  id: "bob",
  phone_number: "+15550000002",
  username: "bob",
  display_name: "Bob Builder",
  bio: "",
  avatar_url: null,
  avatar_color: "#0D9488",
  last_seen_at: null,
};

const CHARLIE: PublicUserProfile = {
  id: "charlie",
  phone_number: "+15550000003",
  username: "charlie",
  display_name: "Charlie",
  bio: "",
  avatar_url: null,
  avatar_color: "#7C3AED",
  last_seen_at: null,
};

const GROUP: Conversation = {
  id: "group-1",
  type: "group",
  title: "Project Alpha",
  description: "Group description",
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
      user_id: "alice",
      role: "admin",
      is_online: true,
      nickname: null,
      last_read_message_seq: 1,
      joined_at: "2026-12-12T09:00:00Z",
      user: ALICE,
    },
    {
      user_id: "bob",
      role: "member",
      is_online: false,
      nickname: null,
      last_read_message_seq: 0,
      joined_at: "2026-12-12T09:01:00Z",
      user: BOB,
    },
  ],
};

const GROUP_CONTACT: ContactItem = {
  id: "contact-charlie",
  contact_user_id: "charlie",
  nickname: null,
  is_blocked: false,
  is_favorite: false,
  is_online: false,
  user: CHARLIE,
  created_at: "2026-12-12T09:00:00Z",
  updated_at: "2026-12-12T09:00:00Z",
};

const GROUP_MESSAGE: MessageItem = {
  id: "message-1",
  conversation_id: "group-1",
  seq: 2,
  sender_id: "bob",
  client_msg_id: null,
  message_type: "text",
  body: "Hello team",
  reply_to_message_id: null,
  expires_in_seconds: 0,
  expires_at: null,
  deleted_for_everyone_at: null,
  created_at: "2026-12-12T10:01:00Z",
  status: "sent",
  receipts_summary: {
    delivered_count: 0,
    read_count: 0,
    total_recipients: 1,
  },
};

const RECEIPT = (
  recipient: PublicUserProfile,
  delivered_at: string | null,
  read_at: string | null
): MessageReceiptDetail => ({
  recipient_id: recipient.id,
  user: recipient,
  delivered_at,
  read_at,
});

let container: HTMLDivElement;
let root: Root;

function render(node: ReactNode): void {
  act(() => root.render(node));
}

async function flushEffects(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function click(element: Element): void {
  act(() => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

function changeInput(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value"
  )?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function buttons(): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll("button"));
}

function mountInfoDrawer(conversation: Conversation): void {
  render(<InfoDrawer conversation={conversation} onClose={vi.fn()} />);
}

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
    .IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  useAuthStore.setState({
    user: ALICE,
    accessToken: "test-token",
    currentSession: null,
    sessions: [],
    isInitializing: false,
    isAuthenticated: true,
  });
  useChatStore.getState().resetChatState();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useChatStore.getState().resetChatState();
  useAuthStore.getState().clearAuth();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Phase 4 group and receipt UI", () => {
  it("creates a group with selected members from the group modal", async () => {
    const createGroup = vi.fn().mockResolvedValue(GROUP);
    useChatStore.setState({
      contacts: [GROUP_CONTACT],
      fetchContacts: vi.fn().mockResolvedValue(undefined),
      createGroup,
    });
    const onClose = vi.fn();

    render(<NewGroupModal isOpen onClose={onClose} />);
    await flushEffects();

    const titleInput = container.querySelector<HTMLInputElement>(
      'input[placeholder="Group name"]'
    );
    expect(titleInput).not.toBeNull();
    changeInput(titleInput!, "Project Alpha");

    const charlieContact = buttons().find((button) =>
      button.textContent?.includes("Charlie")
    );
    expect(charlieContact).toBeDefined();
    click(charlieContact!);

    const createButton = buttons().find((button) =>
      button.textContent?.includes("Create Group")
    );
    expect(createButton?.disabled).toBe(false);
    click(createButton!);
    await flushEffects();

    expect(createGroup).toHaveBeenCalledWith({
      title: "Project Alpha",
      description: null,
      memberIds: ["charlie"],
      avatarFile: null,
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("exposes member-management actions to admins only", async () => {
    const addGroupMembers = vi.fn().mockResolvedValue(GROUP);
    const updateGroupMemberRole = vi.fn().mockResolvedValue(GROUP);
    const removeOrLeaveGroupMember = vi.fn().mockResolvedValue(undefined);
    useChatStore.setState({
      contacts: [GROUP_CONTACT],
      addGroupMembers,
      updateGroupMemberRole,
      removeOrLeaveGroupMember,
    });

    mountInfoDrawer(GROUP);
    const addMembersButton = buttons().find(
      (button) => button.textContent?.trim() === "Add"
    );
    expect(addMembersButton).toBeDefined();
    click(addMembersButton!);

    const addCharlieButton = buttons().find(
      (button) =>
        button.textContent?.includes("Charlie") &&
        button.textContent.includes("+ Add")
    );
    expect(addCharlieButton).toBeDefined();
    click(addCharlieButton!);
    await flushEffects();
    expect(addGroupMembers).toHaveBeenCalledWith("group-1", ["charlie"]);

    const promoteBobButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Make group admin"]'
    );
    expect(promoteBobButton).not.toBeNull();
    click(promoteBobButton!);
    await flushEffects();
    expect(updateGroupMemberRole).toHaveBeenCalledWith("group-1", "bob", "admin");

    const removeBobButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove Bob Builder"]'
    );
    expect(removeBobButton).not.toBeNull();
    click(removeBobButton!);
    await flushEffects();
    expect(removeOrLeaveGroupMember).toHaveBeenCalledWith("group-1", "bob");
  });

  it("hides group-management actions from non-admin members", () => {
    useAuthStore.setState({ user: { ...ALICE, id: "bob", display_name: "Bob" } });
    const nonAdminGroup: Conversation = {
      ...GROUP,
      members: GROUP.members.map((member) =>
        member.user_id === "bob"
          ? { ...member, user: { ...member.user, display_name: "Bob" } }
          : member
      ),
    };

    mountInfoDrawer(nonAdminGroup);

    expect(container.querySelector('button[aria-label="Edit group details"]')).toBeNull();
    expect(container.querySelector('button[aria-label="Change group photo"]')).toBeNull();
    expect(container.querySelector('button[aria-label="Make group admin"]')).toBeNull();
    expect(container.querySelector('button[aria-label="Remove Alice"]')).toBeNull();
    expect(buttons().some((button) => button.textContent?.trim() === "Add")).toBe(false);
    expect(container.textContent).toContain("Leave Group");
  });

  it("shows a visible error when a conversation preference update fails", async () => {
    useChatStore.setState({
      togglePinConversation: vi.fn().mockRejectedValue(new Error("network unavailable")),
    });

    mountInfoDrawer(GROUP);
    const pinButton = buttons().find((button) =>
      button.textContent?.includes("Pin Chat")
    );
    expect(pinButton).toBeDefined();
    click(pinButton!);
    await flushEffects();

    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "Failed to update pinned status."
    );
  });

  it("shows unread divider after a hidden-tab message is read on visibility", async () => {
    class MockWebSocket {
      static readonly OPEN = 1;
      readyState = MockWebSocket.OPEN;
      onopen: (() => void) | null = null;
      onclose: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onmessage: (() => void) | null = null;

      constructor() {
        queueMicrotask(() => this.onopen?.());
      }

      send(): void {}

      close(): void {
        this.readyState = 3;
        this.onclose?.();
      }
    }

    vi.stubGlobal("WebSocket", MockWebSocket);
    useAuthStore.setState({ accessToken: "test-token", isAuthenticated: true });
    useChatStore.setState({
      conversations: [{ ...GROUP, unread_count: 0, last_read_message_seq: 1 }],
      activeConversationId: "group-1",
      messagesByConv: {
        "group-1": [{ ...GROUP_MESSAGE, seq: 1, sender_id: "alice", body: "Earlier" }],
      },
    });
    Object.defineProperty(document, "hidden", { configurable: true, value: true });

    function WebSocketAndChat(): React.ReactElement {
      useWebSocket();
      return (
        <ChatWindow
          infoDrawerOpen={false}
          onToggleInfoDrawer={vi.fn()}
          onInspectMessageInfo={vi.fn()}
          onBackMobile={vi.fn()}
          onOpenNewChat={vi.fn()}
          onPreviewCall={vi.fn()}
        />
      );
    }

    render(<WebSocketAndChat />);
    await flushEffects();

    act(() => {
      useChatStore.getState().handleWsEvent({
        type: "message.new",
        payload: {
          message: { ...GROUP_MESSAGE, id: "incoming-1", sender_id: "bob", seq: 2 },
        },
      });
    });
    expect(useChatStore.getState().conversations[0].unread_count).toBe(1);

    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await flushEffects();

    expect(useChatStore.getState().unreadDividerSeqByConv["group-1"]).toBe(1);
    expect(useChatStore.getState().conversations[0].unread_count).toBe(0);
    expect(container.textContent).toContain("Unread messages");
  });

  it("refreshes per-recipient receipt details on matching WebSocket receipt updates", async () => {
    const getReceipts = vi
      .spyOn(conversationsApi, "getMessageReceipts")
      .mockResolvedValueOnce([
        RECEIPT(BOB, null, null),
        RECEIPT(CHARLIE, null, null),
      ])
      .mockResolvedValueOnce([
        RECEIPT(BOB, "2026-12-12T10:02:00Z", null),
        RECEIPT(CHARLIE, "2026-12-12T10:02:00Z", "2026-12-12T10:03:00Z"),
      ]);

    render(<MessageInfoModal message={GROUP_MESSAGE} onClose={vi.fn()} />);
    await flushEffects();
    expect(container.textContent).toContain("Read by (0)");
    expect(container.textContent).toContain("Sent (2)");

    act(() => {
      useChatStore.getState().handleWsEvent({
        type: "receipt.updated",
        payload: {
          conversation_id: "group-1",
          message_id: GROUP_MESSAGE.id,
          status: "delivered",
          receipts_summary: {
            delivered_count: 2,
            read_count: 1,
            total_recipients: 2,
          },
        },
      });
    });
    await flushEffects();

    expect(getReceipts).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("Read by (1)");
    expect(container.textContent).toContain("Delivered to (1)");
    expect(container.textContent).toContain("Charlie");
    expect(container.textContent).toContain("Bob Builder");
  });
});
