"use client";

import { useEffect, useRef, useState } from "react";
import {
  Ban,
  Camera,
  Check,
  Edit3,
  Phone,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { ApiError, userApi } from "@/lib/api";
import {
  ConversationPreferences,
  GroupMembersSection,
} from "@/components/layout/InfoDrawerSections";
import { getConversationDisplay, getDirectPeer } from "@/lib/formatters";
import { isConversationMuted } from "@/lib/notifications";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";
import type { Conversation, PublicUserProfile } from "@/types";

interface InfoDrawerProps {
  conversation: Conversation;
  onClose: () => void;
  onPreviewCall?: (feature: "voice" | "video") => void;
}

export function InfoDrawer({
  conversation,
  onClose,
  onPreviewCall,
}: InfoDrawerProps) {
  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const {
    contacts,
    addContact,
    updateContact,
    togglePinConversation,
    toggleMuteConversation,
    toggleArchiveConversation,
    updateGroup,
    uploadGroupAvatar,
    deleteGroupAvatar,
    addGroupMembers,
    updateGroupMemberRole,
    removeOrLeaveGroupMember,
    updateDisappearingTimer,
  } = useChatStore();

  const [editingGroup, setEditingGroup] = useState(false);
  const [titleInput, setTitleInput] = useState(conversation.title ?? "");
  const [descInput, setDescInput] = useState(conversation.description ?? "");
  const [showAddMember, setShowAddMember] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [searchResults, setSearchResults] = useState<PublicUserProfile[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTitleInput(conversation.title ?? "");
    setDescInput(conversation.description ?? "");
    setEditingGroup(false);
    setShowAddMember(false);
    setError(null);
    setSearchError(null);
  }, [conversation.id, conversation.title, conversation.description]);

  useEffect(() => {
    if (!showAddMember || !accessToken) return;
    const q = memberSearch.trim();
    if (!q) {
      setSearchResults([]);
      setSearchError(null);
      return;
    }
    setSearchError(null);
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const res = await userApi.searchUsers(accessToken, q);
        if (active) {
          setSearchResults(res);
          setSearchError(null);
        }
      } catch (err) {
        if (active) {
          setSearchResults([]);
          setSearchError(
            err instanceof ApiError ? err.detail : "Could not search for users."
          );
        }
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [showAddMember, memberSearch, accessToken]);

  if (!user) return null;

  const display = getConversationDisplay(conversation, user.id);
  const directPeer = getDirectPeer(conversation, user.id);
  const myMember = conversation.members.find((m) => m.user_id === user.id);
  const isAdmin = conversation.type === "group" && myMember?.role === "admin";
  const isMuted = isConversationMuted(conversation.muted_until);
  const canEditTimer = conversation.type === "direct" || isAdmin;

  const handleTimerChange = async (seconds: number) => {
    setBusy(true);
    setError(null);
    try {
      await updateDisappearingTimer(conversation.id, seconds);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.detail
          : "Failed to update disappearing-message timer."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveToggle = async () => {
    setBusy(true);
    setError(null);
    try {
      await toggleArchiveConversation(conversation.id);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to update archive.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveGroupMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleInput.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await updateGroup(conversation.id, {
        title: titleInput.trim(),
        description: descInput.trim() || null,
      });
      setEditingGroup(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to update group.");
    } finally {
      setBusy(false);
    }
  };

  const handleGroupAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await uploadGroupAvatar(conversation.id, file);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Avatar upload failed.");
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleToggleBlock = async () => {
    if (!directPeer || busy) return;
    setBusy(true);
    setError(null);
    try {
      const existing = contacts.find((c) => c.contact_user_id === directPeer.user_id);
      if (!existing) {
        await addContact({ user_id: directPeer.user_id });
      }
      await updateContact(directPeer.user_id, {
        is_blocked: !conversation.other_user_blocked,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to update contact block.");
    } finally {
      setBusy(false);
    }
  };

  const handleMuteToggle = async () => {
    setBusy(true);
    setError(null);
    try {
      await toggleMuteConversation(conversation.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to update notifications.");
    } finally {
      setBusy(false);
    }
  };

  const handlePinToggle = async () => {
    setBusy(true);
    setError(null);
    try {
      await togglePinConversation(conversation.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to update pinned status.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteGroupAvatar = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteGroupAvatar(conversation.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to remove group photo.");
    } finally {
      setBusy(false);
    }
  };

  const handleGroupAction = async (
    action: () => Promise<unknown>,
    fallbackError: string,
    afterSuccess?: () => void
  ) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      afterSuccess?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : fallbackError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="w-80 max-w-full border-l border-signal-border-light dark:border-signal-border-dark bg-white dark:bg-signal-sidebar-dark flex flex-col h-full shrink-0">
      <div className="h-16 px-4 border-b border-signal-border-light dark:border-signal-border-dark flex items-center justify-between shrink-0">
        <h3 className="text-sm font-semibold">
          {conversation.type === "group" ? "Group Info" : "Conversation Info"}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close info drawer"
          className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {error && (
          <div
            role="alert"
            className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {/* Header Profile Card */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="relative">
            <Avatar
              name={display.name}
              avatarUrl={display.avatarUrl}
              color={display.avatarColor}
              size="xl"
              online={display.isOnline}
            />
            {isAdmin && (
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                title="Change group photo"
                aria-label="Change group photo"
                className="absolute bottom-0 right-0 h-7 w-7 rounded-full bg-signal-blue text-white flex items-center justify-center shadow hover:bg-signal-blue-hover"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleGroupAvatarChange}
              className="hidden"
            />
          </div>

          {editingGroup && isAdmin ? (
            <form onSubmit={handleSaveGroupMeta} className="w-full space-y-2 pt-1">
              <input
                type="text"
                required
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg text-sm bg-signal-surface-light dark:bg-signal-surface-dark border border-signal-border-light dark:border-signal-border-dark"
              />
              <textarea
                rows={2}
                placeholder="Group description"
                value={descInput}
                onChange={(e) => setDescInput(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg text-xs bg-signal-surface-light dark:bg-signal-surface-dark border border-signal-border-light dark:border-signal-border-dark resize-none"
              />
              <div className="flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingGroup(false)}
                  className="px-2.5 py-1 rounded-lg text-xs border border-signal-border-light dark:border-signal-border-dark"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-signal-blue text-white"
                >
                  <Check className="h-3 w-3" />
                  <span>Save</span>
                </button>
              </div>
            </form>
          ) : (
            <div>
              <div className="flex items-center justify-center gap-1.5">
                <h4 className="text-base font-semibold">{display.name}</h4>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setEditingGroup(true)}
                    aria-label="Edit group details"
                    className="p-1 rounded text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {display.subtitle}
              </p>
              {conversation.type === "group" && conversation.description && (
                <p className="text-xs text-gray-600 dark:text-gray-300 mt-1.5">
                  {conversation.description}
                </p>
              )}
              {directPeer?.user.bio && (
                <p className="text-xs text-gray-600 dark:text-gray-300 mt-1.5">
                  {directPeer.user.bio}
                </p>
              )}
              {isAdmin && conversation.avatar_url && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDeleteGroupAvatar}
                  className="mt-1 inline-flex items-center gap-1 text-[11px] text-red-500 hover:underline"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Remove group photo</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <ConversationPreferences
            conversation={conversation}
            isMuted={isMuted}
            canEditTimer={canEditTimer}
            busy={busy}
            onToggleMute={handleMuteToggle}
            onTogglePin={handlePinToggle}
            onToggleArchive={handleArchiveToggle}
            onTimerChange={handleTimerChange}
          />
          <div className="grid grid-cols-2 gap-2 px-1 pt-2">
            <button
              type="button"
              onClick={() => onPreviewCall?.("voice")}
              className="flex flex-col items-center gap-1 rounded-xl border border-signal-border-light dark:border-signal-border-dark px-2 py-2 text-[11px] font-medium hover:bg-gray-100 dark:hover:bg-signal-surface-dark transition"
            >
              <Phone className="h-4 w-4 text-signal-blue" />
              <span>Voice · Coming Soon</span>
            </button>
            <button
              type="button"
              onClick={() => onPreviewCall?.("video")}
              className="flex flex-col items-center gap-1 rounded-xl border border-signal-border-light dark:border-signal-border-dark px-2 py-2 text-[11px] font-medium hover:bg-gray-100 dark:hover:bg-signal-surface-dark transition"
            >
              <Video className="h-4 w-4 text-signal-blue" />
              <span>Video · Coming Soon</span>
            </button>
          </div>
          {directPeer && (
            <button
              type="button"
              disabled={busy}
              onClick={handleToggleBlock}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition"
            >
              <Ban className="h-4 w-4" />
              <span>
                {conversation.other_user_blocked ? "Unblock Contact" : "Block Contact"}
              </span>
            </button>
          )}
        </div>

        {conversation.type === "group" && (
          <GroupMembersSection
            conversation={conversation}
            userId={user.id}
            isAdmin={isAdmin}
            showAddMember={showAddMember}
            memberSearch={memberSearch}
            searchResults={searchResults}
            searchError={searchError}
            addableContacts={contacts}
            busy={busy}
            onToggleAddMember={() => setShowAddMember((value) => !value)}
            onSearchChange={setMemberSearch}
            onAddMember={(memberId) =>
              handleGroupAction(
                () => addGroupMembers(conversation.id, [memberId]),
                "Could not add member.",
                () => setMemberSearch("")
              )
            }
            onUpdateRole={(memberId, role) =>
              handleGroupAction(
                () => updateGroupMemberRole(conversation.id, memberId, role),
                "Role update failed."
              )
            }
            onRemoveMember={(memberId) =>
              handleGroupAction(
                () => removeOrLeaveGroupMember(conversation.id, memberId),
                "Could not remove member."
              )
            }
            onLeaveGroup={() =>
              handleGroupAction(
                () => removeOrLeaveGroupMember(conversation.id, user.id),
                "Could not leave the group."
              )
            }
          />
        )}
      </div>
    </aside>
  );
}
