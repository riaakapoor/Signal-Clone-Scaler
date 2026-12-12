"use client";

import { useEffect, useState } from "react";
import {
  Ban,
  Check,
  Edit3,
  MessageSquare,
  Search,
  Star,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { ModalBackdrop } from "@/components/ui/ModalBackdrop";
import { ApiError } from "@/lib/api";
import { useUserDirectorySearch } from "@/hooks/useUserDirectorySearch";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";

interface ContactsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ContactsModal({ isOpen, onClose }: ContactsModalProps) {
  const accessToken = useAuthStore((s) => s.accessToken);
  const {
    contacts,
    loadingContacts,
    contactsError,
    fetchContacts,
    addContact,
    updateContact,
    deleteContact,
    openDirectConversation,
  } = useChatStore();

  const [tab, setTab] = useState<"list" | "add">("list");
  const [filterText, setFilterText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const {
    results: searchResults,
    loading: searching,
    error: searchError,
  } = useUserDirectorySearch({
    accessToken,
    query: searchQuery,
    enabled: isOpen && tab === "add",
    debounceMs: 250,
  });

  const [directInput, setDirectInput] = useState("");
  const [directNickname, setDirectNickname] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNickname, setEditNickname] = useState("");

  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setFeedback(null);
      setError(null);
      fetchContacts();
    }
  }, [isOpen, fetchContacts]);

  if (!isOpen) return null;

  const filteredContacts = contacts.filter((c) => {
    const q = filterText.trim().toLowerCase();
    if (!q) return true;
    return (
      c.user.display_name.toLowerCase().includes(q) ||
      (c.nickname ?? "").toLowerCase().includes(q) ||
      c.user.phone_number.includes(q) ||
      (c.user.username ?? "").toLowerCase().includes(q)
    );
  });

  const handleAddDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const val = directInput.trim();
    if (!val) return;
    try {
      const isPhone = /^\+?[\d\s\-().]{7,}$/.test(val);
      await addContact(
        isPhone
          ? { phone_number: val, nickname: directNickname.trim() || null }
          : { username: val, nickname: directNickname.trim() || null }
      );
      setDirectInput("");
      setDirectNickname("");
      setFeedback("Contact added.");
      setTab("list");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Could not add contact.");
    }
  };

  const handleAddFromSearch = async (userId: string) => {
    setError(null);
    setFeedback(null);
    try {
      await addContact({ user_id: userId });
      setFeedback("Contact added.");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Could not add contact.");
    }
  };

  const handleStartChat = async (userId: string) => {
    await openDirectConversation(userId);
    onClose();
  };

  const contactIds = new Set(contacts.map((c) => c.contact_user_id));

  return (
    <ModalBackdrop
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Contacts"
      onClose={onClose}
    >
      <div className="w-full max-w-lg h-[560px] max-h-[calc(100dvh-2rem)] rounded-2xl bg-white dark:bg-signal-sidebar-dark border border-signal-border-light dark:border-signal-border-dark shadow-xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-signal-border-light dark:border-signal-border-dark flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold">Contacts</h2>
            <span className="text-xs text-gray-500 dark:text-gray-400">
              ({contacts.length})
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close contacts"
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 flex gap-2 border-b border-signal-border-light dark:border-signal-border-dark pb-3">
          <button
            type="button"
            onClick={() => {
              setTab("list");
              setError(null);
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition ${
              tab === "list"
                ? "bg-signal-blue text-white"
                : "bg-signal-surface-light dark:bg-signal-surface-dark text-gray-600 dark:text-gray-300"
            }`}
          >
            My Contacts
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("add");
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition ${
              tab === "add"
                ? "bg-signal-blue text-white"
                : "bg-signal-surface-light dark:bg-signal-surface-dark text-gray-600 dark:text-gray-300"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Add Contact</span>
          </button>
        </div>

        {(feedback || error || contactsError) && (
          <div className="px-5 pt-3">
            {feedback && (
              <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                {feedback}
              </div>
            )}
            {(error || contactsError) && (
              <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {error || contactsError}
              </div>
            )}
          </div>
        )}

        {tab === "list" ? (
          <div className="flex-1 flex flex-col min-h-0 p-5 space-y-3">
            <div className="relative">
              <Search className="h-4 w-4 text-gray-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Filter saved contacts..."
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl text-sm bg-signal-surface-light dark:bg-signal-surface-dark focus:outline-none focus:ring-2 focus:ring-signal-blue/60"
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-2">
              {loadingContacts ? (
                <p className="text-xs text-gray-500 text-center py-8">
                  Loading contacts...
                </p>
              ) : filteredContacts.length === 0 ? (
                <div className="text-center py-10 space-y-2 text-xs text-gray-500">
                  <p>No contacts found.</p>
                  <button
                    type="button"
                    onClick={() => setTab("add")}
                    className="text-signal-blue font-medium hover:underline"
                  >
                    Find or add a contact
                  </button>
                </div>
              ) : (
                filteredContacts.map((c) => {
                  const displayName = c.nickname || c.user.display_name;
                  const isEditing = editingId === c.contact_user_id;

                  return (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-signal-border-light dark:border-signal-border-dark"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <Avatar
                          name={displayName}
                          avatarUrl={c.user.avatar_url}
                          color={c.user.avatar_color}
                          size="md"
                          online={c.is_online}
                        />
                        <div className="min-w-0 flex-1">
                          {isEditing ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                placeholder="Nickname"
                                value={editNickname}
                                onChange={(e) => setEditNickname(e.target.value)}
                                className="w-full px-2 py-1 rounded-lg text-xs bg-signal-surface-light dark:bg-signal-surface-dark border border-signal-border-light dark:border-signal-border-dark"
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  await updateContact(c.contact_user_id, {
                                    nickname: editNickname,
                                  });
                                  setEditingId(null);
                                }}
                                aria-label="Save nickname"
                                className="p-1 text-emerald-600"
                              >
                                <Check className="h-4 w-4" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-medium truncate">
                                {displayName}
                              </span>
                              {c.is_blocked && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-300 font-medium">
                                  Blocked
                                </span>
                              )}
                            </div>
                          )}
                          <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                            {c.user.username ? `@${c.user.username} • ` : ""}
                            {c.user.phone_number}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartChat(c.contact_user_id)}
                          title="Message"
                          aria-label={`Message ${displayName}`}
                          className="p-1.5 rounded-lg text-signal-blue hover:bg-signal-blue/10"
                        >
                          <MessageSquare className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateContact(c.contact_user_id, {
                              is_favorite: !c.is_favorite,
                            })
                          }
                          title="Favorite"
                          aria-label="Toggle favorite"
                          className={`p-1.5 rounded-lg ${
                            c.is_favorite
                              ? "text-amber-500"
                              : "text-gray-400 hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
                          }`}
                        >
                          <Star className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(c.contact_user_id);
                            setEditNickname(c.nickname ?? c.user.display_name);
                          }}
                          title="Edit nickname"
                          aria-label="Edit nickname"
                          className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateContact(c.contact_user_id, {
                              is_blocked: !c.is_blocked,
                            })
                          }
                          title={c.is_blocked ? "Unblock" : "Block"}
                          aria-label={c.is_blocked ? "Unblock" : "Block"}
                          className={`p-1.5 rounded-lg ${
                            c.is_blocked
                              ? "text-red-500 bg-red-50 dark:bg-red-950/30"
                              : "text-gray-400 hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
                          }`}
                        >
                          <Ban className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteContact(c.contact_user_id)}
                          title="Remove contact"
                          aria-label="Remove contact"
                          className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            <form onSubmit={handleAddDirect} className="space-y-3">
              <div className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                Add by Phone Number or @username
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  placeholder="+15551234567 or @username"
                  value={directInput}
                  onChange={(e) => setDirectInput(e.target.value)}
                  className="px-3 py-2 rounded-xl text-sm bg-signal-surface-light dark:bg-signal-surface-dark border border-signal-border-light dark:border-signal-border-dark focus:outline-none focus:ring-2 focus:ring-signal-blue"
                />
                <input
                  type="text"
                  placeholder="Nickname (optional)"
                  value={directNickname}
                  onChange={(e) => setDirectNickname(e.target.value)}
                  className="px-3 py-2 rounded-xl text-sm bg-signal-surface-light dark:bg-signal-surface-dark border border-signal-border-light dark:border-signal-border-dark focus:outline-none focus:ring-2 focus:ring-signal-blue"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-signal-blue text-white hover:bg-signal-blue-hover transition"
              >
                Add Contact
              </button>
            </form>

            <div className="border-t border-signal-border-light dark:border-signal-border-dark pt-4 space-y-3">
              <div className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                Search Directory
              </div>
              <div className="relative">
                <Search className="h-4 w-4 text-gray-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search by name, @username, or phone..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-xl text-sm bg-signal-surface-light dark:bg-signal-surface-dark focus:outline-none focus:ring-2 focus:ring-signal-blue"
                />
              </div>

              {searchError ? (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {searchError}
                </p>
              ) : searching ? (
                <p className="text-xs text-gray-500">Searching...</p>
              ) : searchResults.length > 0 ? (
                <div className="space-y-2">
                  {searchResults.map((u) => {
                    const already = contactIds.has(u.id);
                    return (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-signal-border-light dark:border-signal-border-dark"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar
                            name={u.display_name}
                            avatarUrl={u.avatar_url}
                            color={u.avatar_color}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">
                              {u.display_name}
                            </div>
                            <div className="text-xs text-gray-500 truncate">
                              {u.username ? `@${u.username} • ` : ""}
                              {u.phone_number}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {!already && (
                            <button
                              type="button"
                              onClick={() => handleAddFromSearch(u.id)}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-signal-border-light dark:border-signal-border-dark hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
                            >
                              Add
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleStartChat(u.id)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-signal-blue text-white hover:bg-signal-blue-hover"
                          >
                            Chat
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : searchQuery.trim() ? (
                <p className="text-xs text-gray-500">No users matched &quot;{searchQuery}&quot;.</p>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </ModalBackdrop>
  );
}
