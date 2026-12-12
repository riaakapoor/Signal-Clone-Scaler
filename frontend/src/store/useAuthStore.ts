import { create } from "zustand";
import { authApi, registerRefreshHandler, userApi } from "@/lib/api";
import { useUIStore } from "@/store/useUIStore";
import type { AuthResponse, SessionInfo, UserProfile, UserUpdateInput } from "@/types";

interface AuthState {
  user: UserProfile | null;
  accessToken: string | null;
  currentSession: SessionInfo | null;
  sessions: SessionInfo[];
  isInitializing: boolean;
  isAuthenticated: boolean;

  setAuth: (auth: AuthResponse) => void;
  clearAuth: () => void;
  hydrateSession: () => Promise<boolean>;
  logout: () => Promise<void>;
  updateProfile: (updates: UserUpdateInput) => Promise<UserProfile>;
  uploadAvatar: (file: File) => Promise<UserProfile>;
  deleteAvatar: () => Promise<UserProfile>;
  fetchSessions: () => Promise<SessionInfo[]>;
  revokeSession: (sessionId: string) => Promise<void>;
}

let inflightRefresh: Promise<AuthResponse | null> | null = null;

async function performSingleFlightRefresh(): Promise<AuthResponse | null> {
  if (!inflightRefresh) {
    inflightRefresh = authApi
      .refresh()
      .catch(() => null)
      .finally(() => {
        inflightRefresh = null;
      });
  }
  return inflightRefresh;
}

export const useAuthStore = create<AuthState>((set, get) => {
  registerRefreshHandler(async () => {
    const refreshed = await performSingleFlightRefresh();
    if (!refreshed) {
      get().clearAuth();
      return null;
    }
    get().setAuth(refreshed);
    return refreshed.access_token;
  });

  return {
    user: null,
    accessToken: null,
    currentSession: null,
    sessions: [],
    isInitializing: true,
    isAuthenticated: false,

    setAuth: (auth) => {
      useUIStore.getState().setTheme(auth.user.theme);
      set({
        user: auth.user,
        accessToken: auth.access_token,
        currentSession: auth.session,
        isAuthenticated: true,
        isInitializing: false,
      });
    },

    clearAuth: () => {
      set({
        user: null,
        accessToken: null,
        currentSession: null,
        sessions: [],
        isAuthenticated: false,
        isInitializing: false,
      });
    },

    hydrateSession: async () => {
      const existingToken = get().accessToken;
      if (existingToken && get().user) {
        set({ isInitializing: false, isAuthenticated: true });
        return true;
      }

      const refreshed = await performSingleFlightRefresh();
      if (refreshed) {
        get().setAuth(refreshed);
        return true;
      }
      get().clearAuth();
      return false;
    },

    logout: async () => {
      const token = get().accessToken;
      try {
        if (token) {
          await authApi.logout(token);
        }
      } finally {
        get().clearAuth();
      }
    },

    updateProfile: async (updates) => {
      const token = get().accessToken;
      if (!token) throw new Error("Not authenticated");
      const updatedUser = await userApi.updateMe(token, updates);
      if (updates.theme) {
        useUIStore.getState().setTheme(updatedUser.theme);
      }
      set({ user: updatedUser });
      return updatedUser;
    },

    uploadAvatar: async (file) => {
      const token = get().accessToken;
      if (!token) throw new Error("Not authenticated");
      const updatedUser = await userApi.uploadAvatar(token, file);
      set({ user: updatedUser });
      return updatedUser;
    },

    deleteAvatar: async () => {
      const token = get().accessToken;
      if (!token) throw new Error("Not authenticated");
      const updatedUser = await userApi.deleteAvatar(token);
      set({ user: updatedUser });
      return updatedUser;
    },

    fetchSessions: async () => {
      const token = get().accessToken;
      if (!token) return [];
      const sessions = await authApi.listSessions(token);
      set({ sessions });
      return sessions;
    },

    revokeSession: async (sessionId) => {
      const token = get().accessToken;
      if (!token) throw new Error("Not authenticated");
      await authApi.revokeSession(token, sessionId);
      const current = get().currentSession;
      if (current && current.id === sessionId) {
        get().clearAuth();
        return;
      }
      set((state) => ({
        sessions: state.sessions.filter((s) => s.id !== sessionId),
      }));
    },
  };
});
