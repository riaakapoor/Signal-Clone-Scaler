import { apiFetch } from "@/lib/api/client";
import type { PublicUserProfile, UserProfile, UserUpdateInput } from "@/types";

export const userApi = {
  getMe(token: string): Promise<UserProfile> {
    return apiFetch<UserProfile>("/users/me", {}, token);
  },

  updateMe(token: string, updates: UserUpdateInput): Promise<UserProfile> {
    return apiFetch<UserProfile>(
      "/users/me",
      {
        method: "PATCH",
        body: JSON.stringify(updates),
      },
      token
    );
  },

  uploadAvatar(token: string, file: File): Promise<UserProfile> {
    const formData = new FormData();
    formData.append("file", file);
    return apiFetch<UserProfile>(
      "/users/me/avatar",
      {
        method: "POST",
        body: formData,
      },
      token
    );
  },

  deleteAvatar(token: string): Promise<UserProfile> {
    return apiFetch<UserProfile>("/users/me/avatar", { method: "DELETE" }, token);
  },

  searchUsers(token: string, query: string): Promise<PublicUserProfile[]> {
    return apiFetch<PublicUserProfile[]>(
      `/users/search?q=${encodeURIComponent(query)}`,
      {},
      token
    );
  },
};
