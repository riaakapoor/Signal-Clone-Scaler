/** @vitest-environment jsdom */
import React, { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HelpSettingsPanel, PrivacySettingsPanel } from "../../src/components/modals/settings/SettingsTabPanels";
import { shareInviteLink } from "../../src/components/modals/SettingsModal";
import { contactsApi } from "../../src/lib/api";
import type { ContactItem, UserProfile } from "../../src/types";

const USER: UserProfile = {
  id: "user-1",
  phone_number: "+15550000001",
  username: "test_user",
  display_name: "Test User",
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

const BLOCKED_CONTACT: ContactItem = {
  id: "contact-1",
  contact_user_id: "blocked-user",
  nickname: null,
  is_blocked: true,
  is_favorite: false,
  is_online: false,
  user: {
    id: "blocked-user",
    phone_number: "+15550000002",
    username: "blocked_user",
    display_name: "Blocked User",
    bio: "",
    avatar_url: null,
    avatar_color: "#0D9488",
    last_seen_at: null,
  },
  created_at: "2026-12-12T10:00:00Z",
  updated_at: "2026-12-12T10:00:00Z",
};

let container: HTMLDivElement;
let root: Root;
let shareDescriptor: PropertyDescriptor | undefined;
let clipboardDescriptor: PropertyDescriptor | undefined;

function render(node: ReactNode): void {
  act(() => root.render(node));
}

function click(element: Element): void {
  act(() => element.dispatchEvent(new MouseEvent("click", { bubbles: true })));
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  shareDescriptor = Object.getOwnPropertyDescriptor(navigator, "share");
  clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  if (shareDescriptor) {
    Object.defineProperty(navigator, "share", shareDescriptor);
  } else {
    Reflect.deleteProperty(navigator, "share");
  }
  if (clipboardDescriptor) {
    Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
  } else {
    Reflect.deleteProperty(navigator, "clipboard");
  }
});

describe("Settings privacy and help", () => {
  it("opens phone privacy options and saves visibility choices", () => {
    const onUpdate = vi.fn();
    render(
      <PrivacySettingsPanel
        user={USER}
        accessToken="token"
        onUpdate={onUpdate}
      />
    );

    click(
      Array.from(container.querySelectorAll("button")).find((button) =>
        button.textContent?.includes("Phone Number")
      )!
    );
    const visibility = container.querySelector<HTMLSelectElement>(
      'select[aria-label="Who can see my number?"]'
    );
    expect(visibility).not.toBeNull();
    act(() => {
      visibility!.value = "nobody";
      visibility!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(onUpdate).toHaveBeenCalledWith({ phone_number_visibility: "nobody" });
  });

  it("persists screen preferences through the settings update callback", () => {
    const onUpdate = vi.fn();
    render(
      <PrivacySettingsPanel
        user={USER}
        accessToken="token"
        onUpdate={onUpdate}
      />
    );

    const screenLock = container.querySelector('[role="switch"][aria-label="Screen Lock"]');
    expect(screenLock?.getAttribute("aria-checked")).toBe("false");
    click(screenLock!);
    expect(onUpdate).toHaveBeenCalledWith({ screen_lock_enabled: true });
    expect(container.textContent).toContain(
      "cannot enforce device-level locking or screenshot protection"
    );
  });

  it("loads blocked contacts inside Privacy and unblocks through the existing API", async () => {
    const listSpy = vi.spyOn(contactsApi, "list").mockResolvedValue([BLOCKED_CONTACT]);
    const updateSpy = vi.spyOn(contactsApi, "update").mockResolvedValue({
      ...BLOCKED_CONTACT,
      is_blocked: false,
    });
    render(
      <PrivacySettingsPanel
        user={USER}
        accessToken="token"
        onUpdate={vi.fn()}
      />
    );

    const blockedContactsButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("Blocked Contacts")
    );
    expect(blockedContactsButton).toBeDefined();
    await act(async () => {
      blockedContactsButton!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(listSpy).toHaveBeenCalledWith("token");
    expect(container.textContent).toContain("Blocked User");

    const unblockButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "Unblock"
    );
    await act(async () => {
      unblockButton!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(updateSpy).toHaveBeenCalledWith("token", "blocked-user", {
      is_blocked: false,
    });
    expect(container.textContent).toContain("You have no blocked contacts.");
  });

  it("shows help FAQs and exposes the invite action", () => {
    const onInvite = vi.fn();
    render(<HelpSettingsPanel onInvite={onInvite} />);

    expect(container.textContent).toContain("Frequently Asked Questions");
    expect(container.textContent).toContain("does not implement end-to-end encryption");
    click(
      Array.from(container.querySelectorAll("button")).find(
        (button) => button.textContent === "Invite Friends"
      )!
    );
    expect(onInvite).toHaveBeenCalledOnce();
  });

  it("uses Web Share when available and copies the link otherwise", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: share,
    });
    expect(await shareInviteLink("https://example.test")).toBe("shared");
    expect(share).toHaveBeenCalledWith({
      title: "Signal Clone",
      text: "Join me on Signal Clone.",
      url: "https://example.test",
    });

    Reflect.deleteProperty(navigator, "share");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    expect(await shareInviteLink("https://example.test")).toBe("copied");
    expect(writeText).toHaveBeenCalledWith("https://example.test");
  });
});
