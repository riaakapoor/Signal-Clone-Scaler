/** @vitest-environment jsdom */
import React, { act, createRef, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FeaturePreviewModal } from "../../src/components/modals/FeaturePreviewModal";
import { KeyboardShortcutsModal } from "../../src/components/modals/KeyboardShortcutsModal";
import { SettingsModal } from "../../src/components/modals/SettingsModal";
import { Sidebar } from "../../src/components/layout/Sidebar";
import { useChatKeyboardShortcuts } from "../../src/hooks/useChatKeyboardShortcuts";
import { conversationsApi } from "../../src/lib/api";
import { useAuthStore } from "../../src/store/useAuthStore";
import { useChatStore } from "../../src/store/useChatStore";
import { useUIStore } from "../../src/store/useUIStore";
import type { Conversation, UserProfile, UserUpdateInput } from "../../src/types";

const ALICE: UserProfile = {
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

const originalSettingsActions = {
  updateProfile: useAuthStore.getState().updateProfile,
  fetchSessions: useAuthStore.getState().fetchSessions,
};

function makeConversation(
  id: string,
  title: string,
  options: Partial<Pick<Conversation, "unread_count" | "is_archived">> = {}
): Conversation {
  return {
    id,
    type: "group",
    title,
    description: null,
    avatar_url: null,
    disappearing_timer_seconds: 0,
    last_activity_at: "2026-12-12T10:00:00Z",
    is_pinned: false,
    is_archived: options.is_archived ?? false,
    muted_until: null,
    last_read_message_seq: 0,
    unread_count: options.unread_count ?? 0,
    other_user_blocked: false,
    blocked_by_other: false,
    last_message: null,
    members: [],
  };
}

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
  act(() => element.dispatchEvent(new MouseEvent("click", { bubbles: true })));
}

function setInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value"
  )?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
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
  useAuthStore.setState(originalSettingsActions);
  document.documentElement.classList.remove("dark");
  vi.restoreAllMocks();
});

describe("desktop conversation controls", () => {
  it("filters all, unread, and archived conversations and searches by name", () => {
    const allConversation = makeConversation("all", "Project North");
    const unreadConversation = makeConversation("unread", "Project South", {
      unread_count: 2,
    });
    const archivedConversation = makeConversation("archived", "Project Archive", {
      is_archived: true,
    });
    useChatStore.setState({
      conversations: [allConversation, unreadConversation, archivedConversation],
    });

    render(
      <Sidebar
        onOpenNewChat={vi.fn()}
        onOpenNewGroup={vi.fn()}
        onOpenContacts={vi.fn()}
        onOpenSettings={vi.fn()}
        searchInputRef={createRef<HTMLInputElement>()}
      />
    );

    expect(container.textContent).toContain("Project North");
    expect(container.textContent).toContain("Project South");
    expect(container.textContent).not.toContain("Project Archive");

    const filterButton = (name: string) =>
      Array.from(container.querySelectorAll("button")).find(
        (button) => button.textContent?.trim().toLowerCase() === name
      );

    click(filterButton("unread")!);
    expect(container.textContent).toContain("Project South");
    expect(container.textContent).not.toContain("Project North");

    click(filterButton("archived")!);
    expect(container.textContent).toContain("Project Archive");
    expect(container.textContent).not.toContain("Project South");

    click(filterButton("all")!);
    const search = container.querySelector<HTMLInputElement>(
      '[aria-label="Search conversations"]'
    )!;
    setInputValue(search, "north");
    expect(container.textContent).toContain("Project North");
    expect(container.textContent).not.toContain("Project South");
  });

  it("keeps profile and settings accessible from the mobile conversation list", () => {
    const onOpenSettings = vi.fn();
    render(
      <Sidebar
        onOpenNewChat={vi.fn()}
        onOpenNewGroup={vi.fn()}
        onOpenContacts={vi.fn()}
        onOpenSettings={onOpenSettings}
        searchInputRef={createRef<HTMLInputElement>()}
      />
    );

    click(container.querySelector('button[aria-label="Open profile and settings"]')!);
    expect(onOpenSettings).toHaveBeenCalledOnce();
  });

  it("persists pin, mute, archive, and unarchive preferences", async () => {
    const initial = makeConversation("group-1", "Project Alpha");
    const pinned = { ...initial, is_pinned: true };
    const muted = { ...pinned, muted_until: "2099-12-31T23:59:59.000Z" };
    const archived = { ...muted, is_archived: true };
    const unarchived = { ...archived, is_archived: false };
    const updatePreferences = vi
      .spyOn(conversationsApi, "updatePreferences")
      .mockResolvedValueOnce(pinned)
      .mockResolvedValueOnce(muted)
      .mockResolvedValueOnce(archived)
      .mockResolvedValueOnce(unarchived);

    useChatStore.setState({
      conversations: [initial],
      activeConversationId: initial.id,
    });

    await act(async () => {
      await useChatStore.getState().togglePinConversation(initial.id);
      await useChatStore.getState().toggleMuteConversation(initial.id);
      await useChatStore.getState().toggleArchiveConversation(initial.id);
      await useChatStore.getState().toggleArchiveConversation(initial.id);
    });

    expect(updatePreferences).toHaveBeenNthCalledWith(1, "test-token", "group-1", {
      is_pinned: true,
    });
    expect(updatePreferences).toHaveBeenNthCalledWith(
      2,
      "test-token",
      "group-1",
      expect.objectContaining({ muted_until: expect.any(String) })
    );
    expect(updatePreferences).toHaveBeenNthCalledWith(3, "test-token", "group-1", {
      is_archived: true,
    });
    expect(updatePreferences).toHaveBeenNthCalledWith(4, "test-token", "group-1", {
      is_archived: false,
    });
    expect(useChatStore.getState().conversations[0]).toMatchObject(unarchived);
    expect(useChatStore.getState().activeConversationId).toBeNull();
  });
});

describe("desktop shortcuts and previews", () => {
  it("uses only the browser-safe Alt+Shift shortcuts", () => {
    const searchInputRef = createRef<HTMLInputElement>();
    const onSearch = vi.fn(() => searchInputRef.current?.focus());
    const onNewChat = vi.fn();
    const onNewGroup = vi.fn();
    const onEscape = vi.fn(() => true);

    function Harness() {
      useChatKeyboardShortcuts({
        onSearch,
        onNewChat,
        onNewGroup,
        onEscape,
      });
      return <input ref={searchInputRef} aria-label="Shortcut search target" />;
    }

    render(<Harness />);

    const dispatch = (key: string, modifiers: Partial<KeyboardEvent> = {}) => {
      const event = new KeyboardEvent("keydown", {
        key,
        cancelable: true,
        bubbles: true,
        ...modifiers,
      });
      act(() => window.dispatchEvent(event));
      return event;
    };

    expect(dispatch("k", { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(dispatch("n", { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(dispatch("N", { ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(
      false
    );
    dispatch("s", { metaKey: true });
    dispatch("c", { metaKey: true });
    dispatch("g", { metaKey: true, shiftKey: true });
    expect(onSearch).not.toHaveBeenCalled();
    expect(onNewChat).not.toHaveBeenCalled();
    expect(onNewGroup).not.toHaveBeenCalled();

    expect(dispatch("s", { altKey: true, shiftKey: true }).defaultPrevented).toBe(
      true
    );
    expect(document.activeElement).toBe(searchInputRef.current);
    searchInputRef.current?.blur();
    dispatch("c", { altKey: true, shiftKey: true });
    dispatch("g", { altKey: true, shiftKey: true });
    expect(onNewChat).toHaveBeenCalledOnce();
    expect(onNewGroup).toHaveBeenCalledOnce();
  });

  it("does not run shortcuts in editable fields but still handles Escape", () => {
    const searchInputRef = createRef<HTMLInputElement>();
    const onSearch = vi.fn();
    const onNewChat = vi.fn();
    const onNewGroup = vi.fn();
    const onEscape = vi.fn(() => true);

    function Harness() {
      useChatKeyboardShortcuts({
        onSearch,
        onNewChat,
        onNewGroup,
        onEscape,
      });
      return (
        <div>
          <input aria-label="Text input" />
          <textarea aria-label="Text area" />
          <div
            aria-label="Editable content"
            contentEditable
            suppressContentEditableWarning
          >
            Edit me
          </div>
          <input ref={searchInputRef} aria-label="Shortcut search target" />
        </div>
      );
    }

    render(<Harness />);

    const dispatch = (key: string) => {
      const event = new KeyboardEvent("keydown", {
        key,
        altKey: true,
        shiftKey: true,
        cancelable: true,
        bubbles: true,
      });
      act(() => window.dispatchEvent(event));
      return event;
    };

    const textInput = container.querySelector<HTMLInputElement>(
      '[aria-label="Text input"]'
    )!;
    const textArea = container.querySelector<HTMLTextAreaElement>(
      '[aria-label="Text area"]'
    )!;
    const editable = container.querySelector<HTMLElement>(
      '[aria-label="Editable content"]'
    )!;

    textInput.focus();
    dispatch("c");
    textArea.focus();
    dispatch("g");
    editable.focus();
    dispatch("s");

    expect(onSearch).not.toHaveBeenCalled();
    expect(onNewChat).not.toHaveBeenCalled();
    expect(onNewGroup).not.toHaveBeenCalled();

    textInput.focus();
    expect(dispatch("Escape").defaultPrevented).toBe(true);
    expect(onEscape).toHaveBeenCalledOnce();
  });

  it("lists keyboard shortcuts in the help dialog", () => {
    const onClose = vi.fn();
    render(<KeyboardShortcutsModal isOpen onClose={onClose} />);

    expect(container.textContent).toContain("Search conversations");
    expect(container.textContent).toContain("Alt + Shift + S");
    expect(container.textContent).toContain("Alt + Shift + C");
    expect(container.textContent).toContain("Alt + Shift + G");
    click(container.querySelector('[aria-label="Close keyboard shortcuts"]')!);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("labels voice, video, and stories previews as non-functional", () => {
    const onClose = vi.fn();
    render(<FeaturePreviewModal feature="video" onClose={onClose} />);
    expect(container.textContent).toContain("Coming Soon");
    expect(container.textContent).toContain("does not start a call");
    expect(container.textContent).toContain("request camera access");

    render(<FeaturePreviewModal feature="stories" onClose={onClose} />);
    expect(container.textContent).toContain("Stories are not implemented");
    expect(container.textContent).toContain("does not publish or load story content");
  });
});

describe("appearance preferences", () => {
  it("shows a visible error when linked-device loading fails", async () => {
    const fetchSessions = vi
      .fn()
      .mockRejectedValue(new Error("network unavailable"));
    useAuthStore.setState({ fetchSessions });

    render(
      <SettingsModal
        isOpen
        initialTab="devices"
        onClose={vi.fn()}
        onLoggedOut={vi.fn()}
      />
    );
    await flushEffects();

    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "Failed to load linked devices."
    );
  });

  it("keeps theme feedback in Appearance and clears it on tab changes", async () => {
    const pendingUpdates: Array<() => void> = [];
    const updateProfile = vi.fn(async (updates: UserUpdateInput) => {
      const updatedUser = { ...useAuthStore.getState().user!, ...updates };
      useAuthStore.setState({ user: updatedUser });
      await new Promise<void>((resolve) => pendingUpdates.push(resolve));
      return updatedUser;
    });
    const fetchSessions = vi.fn().mockResolvedValue([]);
    useAuthStore.setState({ updateProfile, fetchSessions });

    render(
      <SettingsModal
        isOpen
        initialTab="devices"
        onClose={vi.fn()}
        onLoggedOut={vi.fn()}
      />
    );
    await flushEffects();
    click(container.querySelector('[aria-label="Appearance"]')!);

    const themeButton = (mode: string) =>
      Array.from(container.querySelectorAll("button")).find((button) =>
        button.textContent?.includes(`${mode} palette`)
      )!;

    click(themeButton("dark"));
    await flushEffects();
    expect(container.textContent).toContain("Choose how this app looks");
    expect(container.textContent).not.toContain("Signed-in sessions");

    const resolveThemeUpdate = pendingUpdates.shift()!;
    await act(async () => {
      resolveThemeUpdate();
      await Promise.resolve();
    });
    await flushEffects();
    expect(container.textContent).toContain("Theme updated.");

    click(container.querySelector('[aria-label="Linked Devices"]')!);
    expect(container.textContent).toContain("Signed-in sessions");
    expect(container.textContent).not.toContain("Theme updated.");
    click(container.querySelector('[aria-label="Privacy"]')!);
    expect(container.textContent).not.toContain("Theme updated.");
    click(container.querySelector('[aria-label="Profile"]')!);
    expect(container.textContent).not.toContain("Theme updated.");

    click(container.querySelector('[aria-label="Appearance"]')!);
    click(themeButton("light"));
    await flushEffects();
    click(container.querySelector('[aria-label="Linked Devices"]')!);
    const resolveLateUpdate = pendingUpdates.shift()!;
    await act(async () => {
      resolveLateUpdate();
      await Promise.resolve();
    });
    await flushEffects();
    expect(container.textContent).not.toContain("Theme updated.");
  });

  it("tracks operating-system theme changes while system mode is selected", () => {
    let changeListener: ((event: MediaQueryListEvent) => void) | null = null;
    const mediaQuery = {
      matches: false,
      media: "(prefers-color-scheme: dark)",
      onchange: null,
      addEventListener: vi.fn((_type: string, listener: typeof changeListener) => {
        changeListener = listener;
      }),
      removeEventListener: vi.fn(),
    } as unknown as MediaQueryList;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => mediaQuery),
    });

    act(() => useUIStore.getState().setTheme("system"));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    act(() => changeListener?.({ matches: true } as MediaQueryListEvent));
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    act(() => useUIStore.getState().setTheme("light"));
    act(() => changeListener?.({ matches: true } as MediaQueryListEvent));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });
});
