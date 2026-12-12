import { apiFetch } from "@/lib/api/client";
import type { ContactItem } from "@/types";

export const contactsApi = {
  list(token: string): Promise<ContactItem[]> {
    return apiFetch<ContactItem[]>("/contacts", {}, token);
  },

  add(
    token: string,
    payload: {
      user_id?: string;
      phone_number?: string;
      username?: string;
      nickname?: string | null;
    }
  ): Promise<ContactItem> {
    return apiFetch<ContactItem>(
      "/contacts",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      token
    );
  },

  update(
    token: string,
    contactUserId: string,
    payload: {
      nickname?: string | null;
      is_blocked?: boolean;
      is_favorite?: boolean;
    }
  ): Promise<ContactItem> {
    return apiFetch<ContactItem>(
      `/contacts/${contactUserId}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      },
      token
    );
  },

  remove(token: string, contactUserId: string): Promise<void> {
    return apiFetch<void>(`/contacts/${contactUserId}`, { method: "DELETE" }, token);
  },
};
