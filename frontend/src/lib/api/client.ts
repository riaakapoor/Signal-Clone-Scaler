import type { HealthResponse } from "@/types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

export const WS_BASE_URL =
  process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8000/api/v1/ws";

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

let refreshHandler: (() => Promise<string | null>) | null = null;

export function registerRefreshHandler(handler: () => Promise<string | null>): void {
  refreshHandler = handler;
}

export async function apiFetchBlob(
  path: string,
  accessToken: string,
  allowRetry = true
): Promise<Blob> {
  const backendOrigin = new URL(API_BASE_URL).origin;
  const url = new URL(path, backendOrigin);
  if (url.origin !== backendOrigin) {
    throw new ApiError(400, "Invalid attachment URL.");
  }
  const response = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: "include",
  });
  if (
    response.status === 401 &&
    allowRetry &&
    refreshHandler &&
    !path.startsWith("/auth/")
  ) {
    const refreshedToken = await refreshHandler();
    if (refreshedToken) return apiFetchBlob(path, refreshedToken, false);
  }
  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    try {
      const payload = await response.json();
      if (typeof payload?.detail === "string") detail = payload.detail;
    } catch {
      // Ignore non-JSON error responses.
    }
    throw new ApiError(response.status, detail);
  }
  return response.blob();
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  accessToken?: string | null,
  allowRetry = true
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  if (
    response.status === 401 &&
    allowRetry &&
    refreshHandler &&
    !path.startsWith("/auth/refresh") &&
    !path.startsWith("/auth/login") &&
    !path.startsWith("/auth/signup")
  ) {
    const newAccessToken = await refreshHandler();
    if (newAccessToken) {
      return apiFetch<T>(path, options, newAccessToken, false);
    }
  }

  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    try {
      const payload = await response.json();
      if (typeof payload?.detail === "string") {
        detail = payload.detail;
      } else if (Array.isArray(payload?.detail) && payload.detail[0]?.msg) {
        detail = payload.detail[0].msg;
      }
    } catch {
      // Ignore non-JSON error responses
    }
    throw new ApiError(response.status, detail);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function checkBackendHealth(): Promise<HealthResponse> {
  return apiFetch<HealthResponse>("/health", {}, null, false);
}
