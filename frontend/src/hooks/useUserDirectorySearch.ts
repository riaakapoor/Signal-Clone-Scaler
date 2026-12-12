import { useEffect, useState } from "react";
import { ApiError, userApi } from "@/lib/api";
import type { PublicUserProfile } from "@/types";

interface UseUserDirectorySearchOptions {
  accessToken: string | null;
  query: string;
  enabled: boolean;
  debounceMs?: number;
}

interface UserDirectorySearchState {
  results: PublicUserProfile[];
  loading: boolean;
  error: string | null;
}

const EMPTY_STATE: UserDirectorySearchState = {
  results: [],
  loading: false,
  error: null,
};

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.detail;
  return "Could not search users. Please try again.";
}

export function useUserDirectorySearch({
  accessToken,
  query,
  enabled,
  debounceMs = 220,
}: UseUserDirectorySearchOptions): UserDirectorySearchState {
  const [state, setState] = useState<UserDirectorySearchState>(EMPTY_STATE);

  useEffect(() => {
    const normalizedQuery = query.trim();
    if (!enabled || !accessToken || !normalizedQuery) {
      setState(EMPTY_STATE);
      return;
    }

    let isCurrentSearch = true;
    setState(EMPTY_STATE);

    const timer = setTimeout(() => {
      if (!isCurrentSearch) return;
      setState({ results: [], loading: true, error: null });

      userApi
        .searchUsers(accessToken, normalizedQuery)
        .then((results) => {
          if (isCurrentSearch) {
            setState({ results, loading: false, error: null });
          }
        })
        .catch((error: unknown) => {
          if (isCurrentSearch) {
            setState({
              results: [],
              loading: false,
              error: getErrorMessage(error),
            });
          }
        });
    }, debounceMs);

    return () => {
      // Ignore in-flight responses and cancel searches that have not started.
      isCurrentSearch = false;
      clearTimeout(timer);
    };
  }, [accessToken, debounceMs, enabled, query]);

  return state;
}
