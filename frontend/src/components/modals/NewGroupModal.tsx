"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Check, Search, Users, X } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { ModalBackdrop } from "@/components/ui/ModalBackdrop";
import { ApiError } from "@/lib/api";
import { useUserDirectorySearch } from "@/hooks/useUserDirectorySearch";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";
import type { PublicUserProfile } from "@/types";

interface NewGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function NewGroupModal({ isOpen, onClose }: NewGroupModalProps) {
  const accessToken = useAuthStore((s) => s.accessToken);
  const { contacts, fetchContacts, createGroup } = useChatStore();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [selectedUsers, setSelectedUsers] = useState<Record<string, PublicUserProfile>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const {
    results: searchResults,
    loading: searching,
    error: searchError,
  } = useUserDirectorySearch({
    accessToken,
    query: searchQuery,
    enabled: isOpen,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTitle("");
      setDescription("");
      setAvatarFile(null);
      setAvatarPreview(null);
      setSelectedUsers({});
      setSearchQuery("");
      setError(null);
      fetchContacts();
    }
  }, [isOpen, fetchContacts]);

  useEffect(() => {
    return () => {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    };
  }, [avatarPreview]);

  if (!isOpen) return null;

  const toggleUser = (u: PublicUserProfile) => {
    setSelectedUsers((prev) => {
      const next = { ...prev };
      if (next[u.id]) {
        delete next[u.id];
      } else {
        next[u.id] = u;
      }
      return next;
    });
  };

  const handleAvatarSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const memberIds = Object.keys(selectedUsers);
    if (!title.trim()) {
      setError("Please enter a group name.");
      return;
    }
    if (memberIds.length === 0) {
      setError("Select at least one member.");
      return;
    }

    setSubmitting(true);
    try {
      await createGroup({
        title: title.trim(),
        description: description.trim() || null,
        memberIds,
        avatarFile,
      });
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to create group.");
    } finally {
      setSubmitting(false);
    }
  };

  const selectedList = Object.values(selectedUsers);
  const qLower = searchQuery.trim().toLowerCase();
  const filteredContacts = contacts.filter((c) => {
    if (!qLower) return true;
    return (
      c.user.display_name.toLowerCase().includes(qLower) ||
      (c.nickname ?? "").toLowerCase().includes(qLower) ||
      c.user.phone_number.includes(qLower) ||
      (c.user.username ?? "").toLowerCase().includes(qLower)
    );
  });

  const contactIdSet = new Set(contacts.map((c) => c.contact_user_id));
  const extraResults = searchResults.filter((u) => !contactIdSet.has(u.id));

  return (
    <ModalBackdrop
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="New Group"
      onClose={onClose}
    >
      <form
        onSubmit={handleCreate}
        className="w-full max-w-lg h-[600px] max-h-[calc(100dvh-2rem)] rounded-2xl bg-white dark:bg-signal-sidebar-dark border border-signal-border-light dark:border-signal-border-dark shadow-xl flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-signal-border-light dark:border-signal-border-dark flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4.5 w-4.5 text-signal-blue" />
            <h2 className="text-base font-semibold">New Group</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new group"
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 border-b border-signal-border-light dark:border-signal-border-dark">
          {error && (
            <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Set group photo"
              className="h-14 w-14 rounded-full bg-signal-surface-light dark:bg-signal-surface-dark border border-signal-border-light dark:border-signal-border-dark flex items-center justify-center overflow-hidden shrink-0 hover:opacity-80 transition"
            >
              {avatarPreview ? (
                <img
                  src={avatarPreview}
                  alt="Group preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <Camera className="h-5 w-5 text-gray-500" />
              )}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleAvatarSelect}
              className="hidden"
            />
            <div className="flex-1 space-y-2">
              <input
                type="text"
                required
                maxLength={120}
                placeholder="Group name"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-sm bg-signal-surface-light dark:bg-signal-surface-dark border border-signal-border-light dark:border-signal-border-dark focus:outline-none focus:ring-2 focus:ring-signal-blue"
              />
              <input
                type="text"
                maxLength={500}
                placeholder="Description (optional)"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-1.5 rounded-xl text-xs bg-signal-surface-light dark:bg-signal-surface-dark border border-signal-border-light dark:border-signal-border-dark focus:outline-none focus:ring-2 focus:ring-signal-blue"
              />
            </div>
          </div>

          {selectedList.length > 0 && (
            <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
              {selectedList.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => toggleUser(u)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-signal-blue/15 text-signal-blue font-medium hover:bg-signal-blue/25"
                >
                  <span>{u.display_name}</span>
                  <X className="h-3 w-3" />
                </button>
              ))}
            </div>
          )}

          <div className="relative">
            <Search className="h-4 w-4 text-gray-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search contacts or users to add..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl text-sm bg-signal-surface-light dark:bg-signal-surface-dark focus:outline-none focus:ring-2 focus:ring-signal-blue"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          {filteredContacts.map((c) => {
            const checked = Boolean(selectedUsers[c.contact_user_id]);
            const name = c.nickname || c.user.display_name;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => toggleUser(c.user)}
                className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl hover:bg-gray-100 dark:hover:bg-signal-surface-dark text-left transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    name={name}
                    avatarUrl={c.user.avatar_url}
                    color={c.user.avatar_color}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{name}</div>
                    <div className="text-xs text-gray-500 truncate">
                      {c.user.phone_number}
                    </div>
                  </div>
                </div>
                <span
                  className={`h-5 w-5 rounded-full border flex items-center justify-center shrink-0 ${
                    checked
                      ? "bg-signal-blue border-signal-blue text-white"
                      : "border-gray-300 dark:border-gray-600"
                  }`}
                >
                  {checked && <Check className="h-3 w-3" />}
                </span>
              </button>
            );
          })}

          {searching && (
            <p className="text-xs text-gray-500 text-center py-3">Searching...</p>
          )}
          {searchError && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400 text-center py-3">
              {searchError}
            </p>
          )}
          {extraResults.map((u) => {
            const checked = Boolean(selectedUsers[u.id]);
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => toggleUser(u)}
                className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl hover:bg-gray-100 dark:hover:bg-signal-surface-dark text-left transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    name={u.display_name}
                    avatarUrl={u.avatar_url}
                    color={u.avatar_color}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{u.display_name}</div>
                    <div className="text-xs text-gray-500 truncate">
                      {u.username ? `@${u.username} • ` : ""}
                      {u.phone_number}
                    </div>
                  </div>
                </div>
                <span
                  className={`h-5 w-5 rounded-full border flex items-center justify-center shrink-0 ${
                    checked
                      ? "bg-signal-blue border-signal-blue text-white"
                      : "border-gray-300 dark:border-gray-600"
                  }`}
                >
                  {checked && <Check className="h-3 w-3" />}
                </span>
              </button>
            );
          })}

          {!searching &&
            !searchError &&
            filteredContacts.length === 0 &&
            extraResults.length === 0 && (
            <p className="text-xs text-gray-500 text-center py-8">
              Search by phone number, @username, or name to select members.
            </p>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-signal-border-light dark:border-signal-border-dark flex items-center justify-between">
          <span className="text-xs text-gray-500">
            {selectedList.length} member{selectedList.length === 1 ? "" : "s"} selected
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-medium border border-signal-border-light dark:border-signal-border-dark hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !title.trim() || selectedList.length === 0}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-signal-blue text-white hover:bg-signal-blue-hover disabled:opacity-50 transition"
            >
              {submitting ? "Creating..." : "Create Group"}
            </button>
          </div>
        </div>
      </form>
    </ModalBackdrop>
  );
}
