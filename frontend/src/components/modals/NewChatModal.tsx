"use client";

import { useEffect, useState } from "react";
import { Search, UserPlus, X } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { ModalBackdrop } from "@/components/ui/ModalBackdrop";
import { useUserDirectorySearch } from "@/hooks/useUserDirectorySearch";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";

interface NewChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenContacts: () => void;
}

export function NewChatModal({
  isOpen,
  onClose,
  onOpenContacts,
}: NewChatModalProps) {
  const accessToken = useAuthStore((s) => s.accessToken);
  const { contacts, fetchContacts, openDirectConversation } = useChatStore();

  const [query, setQuery] = useState("");
  const {
    results: directoryResults,
    loading: searching,
    error: searchError,
  } = useUserDirectorySearch({
    accessToken,
    query,
    enabled: isOpen,
  });

  useEffect(() => {
    if (isOpen) {
      setQuery("");
      fetchContacts();
    }
  }, [isOpen, fetchContacts]);

  if (!isOpen) return null;

  const qLower = query.trim().toLowerCase();
  const matchingContacts = contacts.filter((c) => {
    if (!qLower) return true;
    return (
      c.user.display_name.toLowerCase().includes(qLower) ||
      (c.nickname ?? "").toLowerCase().includes(qLower) ||
      c.user.phone_number.includes(qLower) ||
      (c.user.username ?? "").toLowerCase().includes(qLower)
    );
  });

  const contactIds = new Set(contacts.map((c) => c.contact_user_id));
  const extraUsers = directoryResults.filter((u) => !contactIds.has(u.id));

  const startChat = async (userId: string) => {
    await openDirectConversation(userId);
    onClose();
  };

  return (
    <ModalBackdrop
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="New Message"
      onClose={onClose}
    >
      <div className="w-full max-w-md h-[480px] max-h-[calc(100dvh-2rem)] rounded-2xl bg-white dark:bg-signal-sidebar-dark border border-signal-border-light dark:border-signal-border-dark shadow-xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-signal-border-light dark:border-signal-border-dark flex items-center justify-between">
          <h2 className="text-base font-semibold">New Message</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new message"
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 border-b border-signal-border-light dark:border-signal-border-dark">
          <div className="relative">
            <Search className="h-4 w-4 text-gray-400 absolute left-3 top-2.5" />
            <input
              type="text"
              autoFocus
              placeholder="Search name, @username, or phone number..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl text-sm bg-signal-surface-light dark:bg-signal-surface-dark focus:outline-none focus:ring-2 focus:ring-signal-blue"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {matchingContacts.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                Contacts
              </div>
              {matchingContacts.map((c) => {
                const name = c.nickname || c.user.display_name;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => startChat(c.contact_user_id)}
                    className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-gray-100 dark:hover:bg-signal-surface-dark text-left transition"
                  >
                    <Avatar
                      name={name}
                      avatarUrl={c.user.avatar_url}
                      color={c.user.avatar_color}
                      size="md"
                      online={c.is_online}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{name}</div>
                      <div className="text-xs text-gray-500 truncate">
                        {c.user.username ? `@${c.user.username} • ` : ""}
                        {c.user.phone_number}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {extraUsers.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                Directory
              </div>
              {extraUsers.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => startChat(u.id)}
                  className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-gray-100 dark:hover:bg-signal-surface-dark text-left transition"
                >
                  <Avatar
                    name={u.display_name}
                    avatarUrl={u.avatar_url}
                    color={u.avatar_color}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{u.display_name}</div>
                    <div className="text-xs text-gray-500 truncate">
                      {u.username ? `@${u.username} • ` : ""}
                      {u.phone_number}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {searchError && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400 text-center py-4">
              {searchError}
            </p>
          )}

          {!searchError && searching && (
            <p className="text-xs text-gray-500 text-center py-4">Searching...</p>
          )}

          {!searchError &&
            !searching &&
            matchingContacts.length === 0 &&
            extraUsers.length === 0 && (
              <div className="text-center py-10 space-y-2 text-xs text-gray-500">
                <p>
                  {query.trim()
                    ? `No users found for "${query.trim()}".`
                    : "You have no saved contacts yet."}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenContacts();
                  }}
                  className="inline-flex items-center gap-1.5 text-signal-blue font-medium hover:underline"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Manage Contacts</span>
                </button>
              </div>
            )}
        </div>
      </div>
    </ModalBackdrop>
  );
}
