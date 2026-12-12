import { apiFetch } from "@/lib/api/client";
import type { AuthResponse, OTPRequestResponse, OtpPurpose, SessionInfo } from "@/types";

export const authApi = {
  requestOtp(phone_number: string, purpose: OtpPurpose): Promise<OTPRequestResponse> {
    return apiFetch<OTPRequestResponse>(
      "/auth/otp/request",
      {
        method: "POST",
        body: JSON.stringify({ phone_number, purpose }),
      },
      null,
      false
    );
  },

  signup(payload: {
    phone_number: string;
    otp: string;
    display_name: string;
    username?: string | null;
    device_name?: string;
  }): Promise<AuthResponse> {
    return apiFetch<AuthResponse>(
      "/auth/signup",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      null,
      false
    );
  },

  login(payload: {
    phone_number: string;
    otp: string;
    device_name?: string;
  }): Promise<AuthResponse> {
    return apiFetch<AuthResponse>(
      "/auth/login",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      null,
      false
    );
  },

  refresh(): Promise<AuthResponse> {
    return apiFetch<AuthResponse>("/auth/refresh", { method: "POST" }, null, false);
  },

  logout(token: string): Promise<void> {
    return apiFetch<void>("/auth/logout", { method: "POST" }, token, false);
  },

  listSessions(token: string): Promise<SessionInfo[]> {
    return apiFetch<SessionInfo[]>("/auth/sessions", {}, token);
  },

  revokeSession(token: string, sessionId: string): Promise<void> {
    return apiFetch<void>(`/auth/sessions/${sessionId}`, { method: "DELETE" }, token);
  },
};
