/** @vitest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useUserDirectorySearch } from "../../src/hooks/useUserDirectorySearch";
import { userApi } from "../../src/lib/api";
import type { PublicUserProfile } from "../../src/types";

const USER: PublicUserProfile = {
  id: "user-1",
  phone_number: "+15550000001",
  username: "userone",
  display_name: "User One",
  bio: "",
  avatar_url: null,
  avatar_color: "#2C6BED",
  last_seen_at: null,
};

interface SearchProbeProps {
  query: string;
  enabled?: boolean;
  debounceMs?: number;
}

function SearchProbe({
  query,
  enabled = true,
  debounceMs = 220,
}: SearchProbeProps) {
  const { results, loading, error } = useUserDirectorySearch({
    accessToken: "test-token",
    query,
    enabled,
    debounceMs,
  });

  return (
    <div>
      <span data-testid="loading">{loading ? "loading" : "idle"}</span>
      <span data-testid="error">{error ?? ""}</span>
      <ul>
        {results.map((result) => (
          <li key={result.id}>{result.display_name}</li>
        ))}
      </ul>
    </div>
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe("useUserDirectorySearch", () => {
  let container: HTMLDivElement;
  let root: Root | null;

  const renderSearch = async (
    query: string,
    options: Omit<SearchProbeProps, "query"> = {}
  ) => {
    await act(async () => {
      root?.render(<SearchProbe query={query} {...options} />);
    });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => root?.unmount());
      root = null;
    }
    container.remove();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("waits for the debounce interval before searching and reports loading", async () => {
    const request = deferred<PublicUserProfile[]>();
    const searchUsers = vi
      .spyOn(userApi, "searchUsers")
      .mockReturnValue(request.promise);

    await renderSearch("  alice  ", { debounceMs: 200 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(199);
    });
    expect(searchUsers).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(searchUsers).toHaveBeenCalledWith("test-token", "alice");
    expect(container.querySelector('[data-testid="loading"]')?.textContent).toBe(
      "loading"
    );

    await act(async () => request.resolve([USER]));
    expect(container.textContent).toContain("User One");
    expect(container.querySelector('[data-testid="loading"]')?.textContent).toBe(
      "idle"
    );
  });

  it("does not let an older request replace newer search results", async () => {
    const oldRequest = deferred<PublicUserProfile[]>();
    const newRequest = deferred<PublicUserProfile[]>();
    const searchUsers = vi.spyOn(userApi, "searchUsers").mockImplementation(
      (_token, query) => (query === "old" ? oldRequest.promise : newRequest.promise)
    );

    await renderSearch("old");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(220);
    });
    await renderSearch("new");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(220);
    });

    const newerUser = { ...USER, id: "new", display_name: "New result" };
    const olderUser = { ...USER, id: "old", display_name: "Old result" };
    await act(async () => newRequest.resolve([newerUser]));
    await act(async () => oldRequest.resolve([olderUser]));

    expect(searchUsers).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("New result");
    expect(container.textContent).not.toContain("Old result");
  });

  it("clears loading and results and exposes a failed search separately", async () => {
    vi.spyOn(userApi, "searchUsers").mockRejectedValue(new Error("offline"));

    await renderSearch("alice");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(220);
    });

    expect(container.querySelector('[data-testid="loading"]')?.textContent).toBe(
      "idle"
    );
    expect(container.querySelector('[data-testid="error"]')?.textContent).toBe(
      "Could not search users. Please try again."
    );
    expect(container.querySelector("li")).toBeNull();
  });

  it("treats a successful empty result as distinct from an error", async () => {
    vi.spyOn(userApi, "searchUsers").mockResolvedValue([]);

    await renderSearch("nobody");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(220);
    });

    expect(container.querySelector('[data-testid="loading"]')?.textContent).toBe(
      "idle"
    );
    expect(container.querySelector('[data-testid="error"]')?.textContent).toBe("");
    expect(container.querySelector("li")).toBeNull();
  });

  it("clears results and cancels a pending request when the query is cleared", async () => {
    const searchUsers = vi.spyOn(userApi, "searchUsers").mockResolvedValue([USER]);

    await renderSearch("alice");
    await renderSearch("");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(220);
    });

    expect(searchUsers).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain("User One");
    expect(container.querySelector('[data-testid="loading"]')?.textContent).toBe(
      "idle"
    );
    expect(container.querySelector('[data-testid="error"]')?.textContent).toBe("");
  });

  it("cleans up a pending debounce timer when unmounted", async () => {
    const searchUsers = vi.spyOn(userApi, "searchUsers").mockResolvedValue([USER]);

    await renderSearch("alice");
    await act(async () => {
      await root?.unmount();
    });
    root = null;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(220);
    });

    expect(searchUsers).not.toHaveBeenCalled();
  });
});
