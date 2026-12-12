import { describe, expect, it } from "vitest";
import { API_BASE_URL, WS_BASE_URL, ApiError } from "../../src/lib/api";

describe("Phase 1 Frontend Foundation", () => {
  it("provides default API and WebSocket URLs", () => {
    expect(API_BASE_URL).toContain("/api/v1");
    expect(WS_BASE_URL).toContain("/api/v1/ws");
  });

  it("constructs ApiError with status and detail", () => {
    const err = new ApiError(401, "Unauthorized");
    expect(err.status).toBe(401);
    expect(err.detail).toBe("Unauthorized");
    expect(err.message).toBe("Unauthorized");
  });
});
