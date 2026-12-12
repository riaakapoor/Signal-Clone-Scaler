/** @vitest-environment jsdom */
import React, { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MessageBubble } from "../../src/components/chat/MessageBubble";
import { MessageComposer } from "../../src/components/chat/MessageComposer";
import { InfoDrawer } from "../../src/components/layout/InfoDrawer";
import { ModalBackdrop } from "../../src/components/ui/ModalBackdrop";
import { conversationsApi } from "../../src/lib/api";
import { useAuthStore } from "../../src/store/useAuthStore";
import { useChatStore } from "../../src/store/useChatStore";
import type { AuthResponse, Conversation, MessageItem } from "../../src/types";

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

const BOB = {
  id: "bob",
  phone_number: "+15550000002",
  username: "bob",
  display_name: "Bob",
  bio: "",
  avatar_url: null,
  avatar_color: "#0D9488",
  last_seen_at: null,
};

const MESSAGE: MessageItem = {
  id: "message-1",
  conversation_id: "group-1",
  seq: 1,
  sender_id: "bob",
  client_msg_id: null,
  message_type: "text",
  body: "Original text",
  reply_to_message_id: null,
  expires_in_seconds: 0,
  expires_at: null,
  deleted_for_everyone_at: null,
  created_at: "2026-12-12T10:00:00Z",
  status: "sent",
  receipts_summary: {
    delivered_count: 0,
    read_count: 0,
    total_recipients: 1,
  },
};

const GROUP: Conversation = {
  id: "group-1",
  type: "group",
  title: "Test group",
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
      user_id: "alice",
      role: "admin",
      is_online: true,
      nickname: null,
      last_read_message_seq: 0,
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

let container: HTMLDivElement;
let root: Root;
let createObjectUrlDescriptor: PropertyDescriptor | undefined;
let revokeObjectUrlDescriptor: PropertyDescriptor | undefined;

function render(node: ReactNode): void {
  act(() => root.render(node));
}

function click(element: Element): void {
  act(() => element.dispatchEvent(new MouseEvent("click", { bubbles: true })));
}

function pointerDown(element: Element): void {
  act(() => element.dispatchEvent(new Event("pointerdown", { bubbles: true })));
}

function pointerUp(element: Element, pointerType = "touch"): void {
  const event = new Event("pointerup", { bubbles: true });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  act(() => element.dispatchEvent(event));
}

async function flushEffects(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  createObjectUrlDescriptor = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
  revokeObjectUrlDescriptor = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
    .IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  useAuthStore.setState({ user: ALICE, accessToken: "test-token" });
  useChatStore.getState().resetChatState();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useChatStore.getState().resetChatState();
  useAuthStore.getState().clearAuth();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (createObjectUrlDescriptor) {
    Object.defineProperty(URL, "createObjectURL", createObjectUrlDescriptor);
  } else {
    Reflect.deleteProperty(URL, "createObjectURL");
  }
  if (revokeObjectUrlDescriptor) {
    Object.defineProperty(URL, "revokeObjectURL", revokeObjectUrlDescriptor);
  } else {
    Reflect.deleteProperty(URL, "revokeObjectURL");
  }
});

describe("Phase 5 messaging UI", () => {
  it("previews and sends a selected attachment with caption and reply target", async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    const onSendAttachment = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer
        conversationId="group-1"
        onSend={onSend}
        onSendAttachment={onSendAttachment}
        onTypingChange={vi.fn()}
        replyMessage={MESSAGE}
        replySenderName="Bob"
      />
    );

    const file = new File(["sample content"], "notes.txt", {
      type: "text/plain",
    });

    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(fileInput, "files", { configurable: true, value: [file] });
    act(() => fileInput.dispatchEvent(new Event("change", { bubbles: true })));

    const textarea = container.querySelector("textarea")!;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value"
      )?.set;
      setter?.call(textarea, "Please review");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.textContent).toContain("notes.txt");
    expect(container.textContent).toContain("Replying to Bob");

    const sendButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Send message"]'
    )!;
    await act(async () => {
      sendButton.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(onSendAttachment).toHaveBeenCalledWith(
      file,
      "Please review",
      "message-1"
    );
    expect(onSend).not.toHaveBeenCalled();
  });

  it("inserts a chosen emoji at the message cursor without sending", () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer
        conversationId="group-1"
        onSend={onSend}
        onTypingChange={vi.fn()}
      />
    );

    const textarea = container.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="Message"]'
    )!;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value"
      )?.set;
      setter?.call(textarea, "hello");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
    textarea.setSelectionRange(1, 4);

    click(container.querySelector('button[aria-label="Choose emoji"]')!);
    click(container.querySelector('button[aria-label="thumbs up"]')!);

    expect(textarea.value).toBe("h👍o");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("searches the full emoji collection and exposes category navigation", async () => {
    render(
      <MessageComposer
        conversationId="group-1"
        onSend={vi.fn().mockResolvedValue(undefined)}
        onTypingChange={vi.fn()}
      />
    );

    click(container.querySelector('button[aria-label="Choose emoji"]')!);
    const picker = container.querySelector('[aria-label="Choose an emoji"]')!;
    const categoryNavigation = picker.querySelector(
      '[aria-label="Category navigation"]'
    );
    expect(categoryNavigation).not.toBeNull();
    for (const category of [
      "Smileys & People",
      "Animals & Nature",
      "Food & Drink",
      "Travel & Places",
      "Activities",
      "Objects",
      "Symbols",
      "Flags",
    ]) {
      expect(
        categoryNavigation?.querySelector(`button[aria-label="${category}"]`)
      ).not.toBeNull();
    }

    const search = picker.querySelector<HTMLInputElement>(
      'input[aria-label="Search emojis"]'
    )!;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )?.set;
      setter?.call(search, "birthday cake");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    click(picker.querySelector('button[aria-label="birthday cake"]')!);
    expect(
      container.querySelector<HTMLTextAreaElement>(
        'textarea[aria-label="Message"]'
      )?.value
    ).toBe("🎂");
  });

  it("dismisses the composer emoji picker outside and with Escape", () => {
    render(
      <>
        <MessageComposer
          conversationId="group-1"
          onSend={vi.fn().mockResolvedValue(undefined)}
          onTypingChange={vi.fn()}
        />
        <button type="button" aria-label="Outside composer">
          Outside
        </button>
      </>
    );

    click(container.querySelector('button[aria-label="Choose emoji"]')!);
    const picker = container.querySelector('[aria-label="Choose an emoji"]')!;
    pointerDown(picker.querySelector('input[aria-label="Search emojis"]')!);
    expect(container.querySelector('[aria-label="Choose an emoji"]')).not.toBeNull();

    pointerDown(container.querySelector('button[aria-label="Outside composer"]')!);
    expect(container.querySelector('[aria-label="Choose an emoji"]')).toBeNull();

    click(container.querySelector('button[aria-label="Choose emoji"]')!);
    act(() =>
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
      )
    );
    expect(container.querySelector('[aria-label="Choose an emoji"]')).toBeNull();
  });

  it("closes a modal backdrop only when its empty area is pressed", () => {
    const onClose = vi.fn();
    render(
      <ModalBackdrop
        role="dialog"
        aria-label="Test modal"
        className="backdrop"
        onClose={onClose}
      >
        <div>
          <button type="button" aria-label="Inside modal">
            Inside
          </button>
        </div>
      </ModalBackdrop>
    );

    pointerDown(container.querySelector('button[aria-label="Inside modal"]')!);
    expect(onClose).not.toHaveBeenCalled();
    pointerDown(container.querySelector('[role="dialog"]')!);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("loads protected attachment previews with the signed-in user's credentials", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: async () => new Blob(["image data"], { type: "image/png" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn().mockReturnValue("blob:attachment-preview"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
    const imageMessage: MessageItem = {
      ...MESSAGE,
      message_type: "attachment",
      body: null,
      attachment: {
        id: "attachment-1",
        filename: "image.png",
        mime_type: "image/png",
        size_bytes: 10,
        download_url: "/api/v1/messages/attachments/attachment-1",
        width: 10,
        height: 10,
      },
    };

    render(
      <MessageBubble
        message={imageMessage}
        isOwn={false}
        isFirstInGroup
        isLastInGroup
      />
    );
    await flushEffects();

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/messages/attachments/attachment-1",
      expect.objectContaining({
        headers: { Authorization: "Bearer test-token" },
      })
    );
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "blob:attachment-preview"
    );
  });

  it("anchors the outgoing reaction toolbar and full picker to the bubble edge", () => {
    render(
      <MessageBubble
        message={MESSAGE}
        isOwn
        isFirstInGroup
        isLastInGroup
        onReact={vi.fn()}
      />
    );

    click(container.querySelector('button[aria-label="React to message"]')!);
    const toolbar = container.querySelector('[aria-label="Quick reactions"]');
    expect(toolbar?.parentElement?.className).toContain("absolute");
    expect(toolbar?.parentElement?.className).toContain("right-0");
    expect(toolbar?.parentElement?.parentElement?.className).toContain(
      "relative"
    );

    click(container.querySelector('button[aria-label="More reaction emojis"]')!);
    const picker = container.querySelector(
      '[aria-label="Choose a reaction emoji"]'
    );
    expect(picker?.parentElement?.className).toContain(
      "w-[min(360px,calc(100vw-2.5rem))]"
    );
    expect(picker?.parentElement?.className).toContain(
      "max-w-[calc(100vw-2.5rem)]"
    );
    expect(picker?.parentElement?.className).toContain("right-0");
    expect(picker?.parentElement?.parentElement?.className).toContain(
      "relative"
    );
  });

  it("shows message actions after a mobile tap and dismisses them outside", () => {
    render(
      <MessageBubble
        message={MESSAGE}
        isOwn={false}
        isFirstInGroup
        isLastInGroup
        onReact={vi.fn()}
        onReply={vi.fn()}
      />
    );

    const messageRow = container.querySelector(".group")!;
    const bubble = container.querySelector(".bg-signal-bubble-in-light")!;
    expect(messageRow.classList.contains("message-actions-open")).toBe(false);

    pointerUp(bubble);
    expect(messageRow.classList.contains("message-actions-open")).toBe(true);

    pointerDown(document.body);
    expect(messageRow.classList.contains("message-actions-open")).toBe(false);
  });

  it("keeps the full reaction picker inside the viewport when the bubble has no room", () => {
    const makeRect = (
      left: number,
      top: number,
      width: number,
      height: number
    ) =>
      ({
        x: left,
        y: top,
        left,
        top,
        right: left + width,
        bottom: top + height,
        width,
        height,
        toJSON: () => ({}),
      }) as DOMRect;

    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        if (this.classList.contains("overflow-y-auto")) {
          return makeRect(0, 0, 375, 300);
        }
        if (this.getAttribute("aria-label") === "Quick reactions") {
          return makeRect(12, 0, 250, 40);
        }
        if (this.className.includes("bg-signal-bubble-in-light")) {
          return makeRect(12, 120, 238, 80);
        }
        if (this.className.includes("w-[min(360px")) {
          return makeRect(12, 0, 335, 180);
        }
        return new DOMRect();
      }
    );

    render(
      <div className="overflow-y-auto">
        <MessageBubble
          message={MESSAGE}
          isOwn={false}
          isFirstInGroup
          isLastInGroup
          onReact={vi.fn()}
        />
      </div>
    );

    click(container.querySelector('button[aria-label="React to message"]')!);
    click(container.querySelector('button[aria-label="More reaction emojis"]')!);

    const picker = container.querySelector(
      '[aria-label="Choose a reaction emoji"]'
    )?.parentElement;
    expect(picker?.style.position).toBe("fixed");
    expect(picker?.style.top).toBe("8px");
  });

  it("refuses attachment URLs outside the configured API origin", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      conversationsApi.getAttachment(
        "test-token",
        "https://attacker.example/private-file"
      )
    ).rejects.toMatchObject({ status: 400 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("displays receipt reactions and lets the current user toggle theirs", () => {
    const onReact = vi.fn();
    const onRemoveReaction = vi.fn();
    const reactedMessage: MessageItem = {
      ...MESSAGE,
      reactions: [
        {
          emoji: "👍",
          count: 2,
          users: [BOB, { ...ALICE }],
        },
      ],
    };
    render(
      <MessageBubble
        message={reactedMessage}
        isOwn={false}
        isFirstInGroup
        isLastInGroup
        currentUserId="alice"
        onReact={onReact}
        onRemoveReaction={onRemoveReaction}
      />
    );

    const reaction = container.querySelector<HTMLButtonElement>(
      'button[aria-label="👍 reaction by Bob, Alice"]'
    );
    expect(reaction?.textContent).toContain("2");
    click(reaction!);
    expect(onRemoveReaction).toHaveBeenCalledWith("message-1");

    expect(container.querySelector('[aria-label="Quick reactions"]')).toBeNull();
    click(container.querySelector('button[aria-label="React to message"]')!);

    const quickReactions = container.querySelector(
      '[aria-label="Quick reactions"]'
    );
    expect(quickReactions?.parentElement?.className).toContain("absolute");
    expect(quickReactions?.parentElement?.className).toContain("left-0");
    expect(quickReactions?.className).not.toContain("bg-white");
    expect(quickReactions?.className).not.toContain("border");
    expect(quickReactions?.className).not.toContain("shadow");
    expect(quickReactions?.className).not.toContain("rounded-full");
    expect(quickReactions?.parentElement?.parentElement?.className).toContain(
      "relative"
    );
    for (const emoji of ["👍", "❤️", "😂", "😮", "😢", "🙏"]) {
      expect(
        quickReactions?.querySelector(`button[aria-label="React with ${emoji}"]`)
      ).not.toBeNull();
    }

    click(quickReactions!.querySelector('button[aria-label="React with 🙏"]')!);
    expect(onReact).toHaveBeenCalledWith("message-1", "🙏");

    click(container.querySelector('button[aria-label="React to message"]')!);
    click(container.querySelector('button[aria-label="More reaction emojis"]')!);
    const fullPicker = container.querySelector(
      '[aria-label="Choose a reaction emoji"]'
    );
    expect(fullPicker).not.toBeNull();
    expect(fullPicker?.parentElement?.className).toContain("absolute");
    expect(fullPicker?.parentElement?.className).toContain("left-0");
    expect(fullPicker?.parentElement?.parentElement?.className).toContain(
      "relative"
    );
    click(
      container.querySelector(
        '[aria-label="Choose a reaction emoji"] button[aria-label="party popper"]'
      )!
    );
    expect(onReact).toHaveBeenCalledWith("message-1", "🎉");
    expect(
      container.querySelector('[aria-label="Choose a reaction emoji"]')
    ).toBeNull();
  });

  it("keeps inside picker interactions open and closes on outside pointerdown", () => {
    render(
      <>
        <MessageBubble
          message={MESSAGE}
          isOwn={false}
          isFirstInGroup
          isLastInGroup
          onReact={vi.fn()}
        />
        <button type="button" aria-label="Outside modal">
          Outside
        </button>
      </>
    );

    click(container.querySelector('button[aria-label="React to message"]')!);
    click(container.querySelector('button[aria-label="More reaction emojis"]')!);
    const picker = container.querySelector(
      '[aria-label="Choose a reaction emoji"]'
    )!;

    pointerDown(picker.querySelector('input[aria-label="Search emojis"]')!);
    pointerDown(
      picker.querySelector(
        '[aria-label="Category navigation"] button[aria-label="Animals & Nature"]'
      )!
    );
    act(() => picker.dispatchEvent(new Event("scroll", { bubbles: true })));
    expect(
      container.querySelector('[aria-label="Choose a reaction emoji"]')
    ).not.toBeNull();

    pointerDown(container.querySelector('button[aria-label="Outside modal"]')!);
    expect(
      container.querySelector('[aria-label="Choose a reaction emoji"]')
    ).toBeNull();
  });

  it("closes the full reaction picker when Escape is pressed", () => {
    render(
      <MessageBubble
        message={MESSAGE}
        isOwn={false}
        isFirstInGroup
        isLastInGroup
        onReact={vi.fn()}
      />
    );
    click(container.querySelector('button[aria-label="React to message"]')!);
    click(container.querySelector('button[aria-label="More reaction emojis"]')!);

    act(() =>
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
      )
    );

    expect(
      container.querySelector('[aria-label="Choose a reaction emoji"]')
    ).toBeNull();
  });

  it("closes the previous message picker when another message is activated", () => {
    const secondMessage = { ...MESSAGE, id: "message-2" };
    render(
      <>
        <MessageBubble
          message={MESSAGE}
          isOwn={false}
          isFirstInGroup
          isLastInGroup
          onReact={vi.fn()}
        />
        <MessageBubble
          message={secondMessage}
          isOwn={true}
          isFirstInGroup
          isLastInGroup
          onReact={vi.fn()}
        />
      </>
    );

    const triggers = container.querySelectorAll(
      'button[aria-label="React to message"]'
    );
    click(triggers[0]);
    click(container.querySelector('button[aria-label="More reaction emojis"]')!);
    expect(
      container.querySelector('[aria-label="Choose a reaction emoji"]')
    ).not.toBeNull();

    pointerDown(triggers[1]);
    click(triggers[1]);
    expect(
      container.querySelector('[aria-label="Choose a reaction emoji"]')
    ).toBeNull();
    expect(container.querySelectorAll('[aria-label="Quick reactions"]')).toHaveLength(
      1
    );
  });

  it("removes the document listeners when the message unmounts", () => {
    const removeListener = vi.spyOn(document, "removeEventListener");
    render(
      <MessageBubble
        message={MESSAGE}
        isOwn={false}
        isFirstInGroup
        isLastInGroup
        onReact={vi.fn()}
      />
    );
    click(container.querySelector('button[aria-label="React to message"]')!);
    click(container.querySelector('button[aria-label="More reaction emojis"]')!);

    const removalsBeforeUnmount = removeListener.mock.calls.filter(
      ([eventName]) => eventName === "pointerdown"
    ).length;
    act(() => root.unmount());
    const removalsAfterUnmount = removeListener.mock.calls.filter(
      ([eventName]) => eventName === "pointerdown"
    ).length;
    expect(removalsAfterUnmount).toBeGreaterThan(removalsBeforeUnmount);
    root = createRoot(container);
  });

  it("jumps to the original message from a reply preview", () => {
    const onLocateReply = vi.fn();
    const reply: MessageItem = {
      ...MESSAGE,
      id: "reply-1",
      body: "Reply body",
      reply_to_message_id: "original-1",
      reply_preview: {
        id: "original-1",
        sender_id: "bob",
        body: "Quoted original",
        message_type: "text",
        attachment_filename: null,
      },
    };
    render(
      <MessageBubble
        message={reply}
        isOwn={false}
        isFirstInGroup
        isLastInGroup
        replySenderName="Bob"
        onLocateReply={onLocateReply}
      />
    );

    expect(container.textContent).toContain("Quoted original");
    click(container.querySelector('button[aria-label="Jump to reply from Bob"]')!);
    expect(onLocateReply).toHaveBeenCalledWith("original-1");
  });

  it("allows only group admins to configure disappearing-message timers", async () => {
    const updateDisappearingTimer = vi.fn().mockResolvedValue(GROUP);
    useChatStore.setState({ updateDisappearingTimer });
    render(<InfoDrawer conversation={GROUP} onClose={vi.fn()} />);

    const timerSelect = container.querySelector<HTMLSelectElement>(
      "#disappearing-timer-group-1"
    )!;
    act(() => {
      timerSelect.value = "300";
      timerSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flushEffects();
    expect(updateDisappearingTimer).toHaveBeenCalledWith("group-1", 300);

    const memberView: Conversation = {
      ...GROUP,
      members: GROUP.members.map((member) =>
        member.user_id === "alice" ? { ...member, role: "member" } : member
      ),
    };
    render(<InfoDrawer conversation={memberView} onClose={vi.fn()} />);
    expect(
      container.querySelector<HTMLSelectElement>(
        "#disappearing-timer-group-1"
      )?.disabled
    ).toBe(true);
  });

  it("removes expired messages and redacts expired quoted previews", () => {
    const expired: MessageItem = {
      ...MESSAGE,
      id: "expired-message",
      expires_at: new Date(Date.now() - 1000).toISOString(),
    };
    const reply: MessageItem = {
      ...MESSAGE,
      id: "reply-message",
      reply_to_message_id: expired.id,
      reply_preview: {
        id: expired.id,
        sender_id: "bob",
        body: "Secret after expiry",
        message_type: "text",
        attachment_filename: null,
      },
    };
    useChatStore.setState({
      conversations: [{ ...GROUP, last_message: expired }],
      messagesByConv: { "group-1": [expired, reply] },
    });

    useChatStore.getState().pruneExpiredMessages("group-1");

    const remaining = useChatStore.getState().messagesByConv["group-1"];
    expect(remaining.map((message) => message.id)).toEqual(["reply-message"]);
    expect(remaining[0].reply_preview?.body).toBe("Message expired");
    expect(remaining[0].reply_preview?.sender_id).toBeNull();
    expect(useChatStore.getState().conversations[0].last_message?.id).toBe(
      "reply-message"
    );
  });
});
