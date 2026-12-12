import { beforeEach, describe, expect, it, vi } from "vitest";
import { getInitials, resolveMediaUrl } from "../../src/lib/formatters";
import { useAuthStore } from "../../src/store/useAuthStore";
import type { AuthResponse } from "../../src/types";

const MOCK_AUTH: AuthResponse = {
  access_token: "access-123",
  token_type: "bearer",
  expires_in: 1800,
  user: {
    id: "u1",
    phone_number: "+15551234567",
    username: "alice",
    display_name: "Alice Morgan",
    bio: "Hello Signal",
    avatar_url: "/api/v1/users/avatars/sample.png",
    avatar_color: "#2C6BED",
    last_seen_at: null,
    read_receipts_enabled: true,
    typing_indicators_enabled: true,
    notifications_enabled: true,
    notification_preview: "full",
    sound_enabled: true,
    theme: "dark",
    default_disappearing_seconds: 0,
    phone_number_visibility: "everybody",
    phone_number_discoverability: "everybody",
    screen_lock_enabled: false,
    screen_security_enabled: false,
    created_at: "2026-12-12T00:00:00Z",
  },
  session: {
    id: "s1",
    device_name: "Chrome on Windows",
    ip_address: "127.0.0.1",
    is_primary: true,
    is_current: true,
    last_active_at: "2026-12-12T00:00:00Z",
    expires_at: "2027-01-11T00:00:00Z",
    created_at: "2026-12-12T00:00:00Z",
  },
};

describe("Phase 2 Formatters & Auth Store", () => {
  beforeEach(() => {
    useAuthStore.getState().clearAuth();
    vi.restoreAllMocks();
  });

  it("extracts initials properly", () => {
    expect(getInitials("Alice Morgan")).toBe("AM");
    expect(getInitials("Bob")).toBe("BO");
    expect(getInitials("  ")).toBe("?");
  });

  it("resolves backend-relative media URLs", () => {
    expect(resolveMediaUrl(null)).toBeNull();
    expect(resolveMediaUrl("https://cdn.example.com/a.png")).toBe(
      "https://cdn.example.com/a.png"
    );
    expect(resolveMediaUrl("/api/v1/users/avatars/x.png")).toBe(
      "http://localhost:8000/api/v1/users/avatars/x.png"
    );
  });

  it("sets and clears authentication state cleanly", () => {
    useAuthStore.getState().setAuth(MOCK_AUTH);
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().user?.display_name).toBe("Alice Morgan");
    expect(useAuthStore.getState().accessToken).toBe("access-123");

    useAuthStore.getState().clearAuth();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().accessToken).toBeNull();
  });
});
