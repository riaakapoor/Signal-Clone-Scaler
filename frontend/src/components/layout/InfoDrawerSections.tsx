"use client";

import {
  Archive,
  LogOut,
  Pin,
  Search,
  Shield,
  Timer,
  UserMinus,
  UserPlus,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import type { ContactItem, Conversation } from "@/types";

export function ConversationPreferences({
  conversation,
  isMuted,
  canEditTimer,
  busy,
  onToggleMute,
  onTogglePin,
  onToggleArchive,
  onTimerChange,
}: {
  conversation: Conversation;
  isMuted: boolean;
  canEditTimer: boolean;
  busy: boolean;
  onToggleMute: () => void;
  onTogglePin: () => void;
  onToggleArchive: () => void;
  onTimerChange: (seconds: number) => void;
}) {
  return (
    <div className="space-y-1.5 border-t border-signal-border-light dark:border-signal-border-dark pt-4">
      <button
        type="button"
        onClick={onToggleMute}
        disabled={busy}
        className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium hover:bg-gray-100 dark:hover:bg-signal-surface-dark transition disabled:opacity-50"
      >
        <span className="flex items-center gap-2">
          {isMuted ? (
            <VolumeX className="h-4 w-4 text-amber-500" />
          ) : (
            <Volume2 className="h-4 w-4 text-gray-500" />
          )}
          <span>{isMuted ? "Unmute Notifications" : "Mute Notifications"}</span>
        </span>
        <span className="text-[11px] text-gray-400">{isMuted ? "Muted" : "On"}</span>
      </button>

      <button
        type="button"
        onClick={onTogglePin}
        disabled={busy}
        className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium hover:bg-gray-100 dark:hover:bg-signal-surface-dark transition disabled:opacity-50"
      >
        <span className="flex items-center gap-2">
          <Pin className="h-4 w-4 text-gray-500" />
          <span>{conversation.is_pinned ? "Unpin Chat" : "Pin Chat"}</span>
        </span>
      </button>

      <button
        type="button"
        onClick={onToggleArchive}
        disabled={busy}
        className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium hover:bg-gray-100 dark:hover:bg-signal-surface-dark transition disabled:opacity-50"
      >
        <span className="flex items-center gap-2">
          <Archive className="h-4 w-4 text-gray-500" />
          <span>{conversation.is_archived ? "Unarchive Chat" : "Archive Chat"}</span>
        </span>
      </button>

      <div className="px-3 py-2 rounded-xl bg-signal-surface-light dark:bg-signal-surface-dark">
        <label
          htmlFor={`disappearing-timer-${conversation.id}`}
          className="flex items-center gap-2 text-xs font-medium"
        >
          <Timer className="h-4 w-4 text-signal-blue" />
          <span>Disappearing messages</span>
        </label>
        <select
          id={`disappearing-timer-${conversation.id}`}
          value={conversation.disappearing_timer_seconds}
          disabled={!canEditTimer || busy}
          onChange={(event) => onTimerChange(Number(event.target.value))}
          className="mt-2 w-full px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-signal-sidebar-dark border border-signal-border-light dark:border-signal-border-dark disabled:opacity-70"
        >
          <option value={0}>Off</option>
          <option value={30}>30 seconds</option>
          <option value={300}>5 minutes</option>
          <option value={3600}>1 hour</option>
          <option value={86400}>24 hours</option>
          <option value={604800}>7 days</option>
        </select>
        {conversation.disappearing_timer_seconds > 0 && (
          <p className="mt-1 text-[11px] text-signal-blue">
            New messages disappear after the selected time.
          </p>
        )}
      </div>
    </div>
  );
}

export function GroupMembersSection({
  conversation,
  userId,
  isAdmin,
  showAddMember,
  memberSearch,
  searchResults,
  searchError,
  addableContacts,
  busy,
  onToggleAddMember,
  onSearchChange,
  onAddMember,
  onUpdateRole,
  onRemoveMember,
  onLeaveGroup,
}: {
  conversation: Conversation;
  userId: string;
  isAdmin: boolean;
  showAddMember: boolean;
  memberSearch: string;
  searchResults: Array<Conversation["members"][number]["user"]>;
  searchError: string | null;
  addableContacts: ContactItem[];
  busy: boolean;
  onToggleAddMember: () => void;
  onSearchChange: (query: string) => void;
  onAddMember: (memberId: string) => void;
  onUpdateRole: (memberId: string, role: "admin" | "member") => void;
  onRemoveMember: (memberId: string) => void;
  onLeaveGroup: () => void;
}) {
  const memberIds = new Set(conversation.members.map((member) => member.user_id));
  const addableSearchResults = searchResults.filter((profile) => !memberIds.has(profile.id));
  const addOptions = memberSearch.trim()
    ? addableSearchResults.map((profile) => ({
        id: profile.id,
        name: profile.display_name,
      }))
    : addableContacts
        .filter((contact) => !memberIds.has(contact.contact_user_id))
        .map((contact) => ({
          id: contact.contact_user_id,
          name: contact.user.display_name,
        }));

  return (
    <div className="border-t border-signal-border-light dark:border-signal-border-dark pt-4 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">
          Members ({conversation.members.length})
        </span>
        {isAdmin && (
          <button
            type="button"
            onClick={onToggleAddMember}
            className="inline-flex items-center gap-1 text-xs font-medium text-signal-blue hover:underline"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>{showAddMember ? "Done" : "Add"}</span>
          </button>
        )}
      </div>

      {showAddMember && isAdmin && (
        <div className="p-2.5 rounded-xl bg-signal-surface-light dark:bg-signal-surface-dark space-y-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-gray-400 absolute left-2.5 top-2" />
            <input
              type="text"
              placeholder="Search user to add..."
              value={memberSearch}
              onChange={(event) => onSearchChange(event.target.value)}
              className="w-full pl-8 pr-2 py-1.5 rounded-lg text-xs bg-white dark:bg-signal-sidebar-dark border border-signal-border-light dark:border-signal-border-dark focus:outline-none"
            />
          </div>
          {searchError && <p role="alert" className="text-xs text-red-600">{searchError}</p>}
          <div className="max-h-36 overflow-y-auto space-y-1">
            {addOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                disabled={busy}
                onClick={() => onAddMember(option.id)}
                className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-gray-200/70 dark:hover:bg-signal-sidebar-dark text-left text-xs disabled:opacity-50"
              >
                <span className="truncate font-medium">{option.name}</span>
                <span className="text-signal-blue font-semibold shrink-0">+ Add</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2">
        {conversation.members.map((member) => {
          const isSelf = member.user_id === userId;
          const name = member.nickname || member.user.display_name;
          return (
            <div key={member.user_id} className="flex items-center justify-between gap-2 py-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar
                  name={name}
                  avatarUrl={member.user.avatar_url}
                  color={member.user.avatar_color}
                  size="sm"
                  online={member.is_online}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium truncate">{isSelf ? "You" : name}</span>
                    {member.role === "admin" && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-signal-blue/12 text-signal-blue">
                        Admin
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-gray-400 truncate">
                    {member.user.phone_number}
                  </p>
                </div>
              </div>

              {isAdmin && !isSelf && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onUpdateRole(
                        member.user_id,
                        member.role === "admin" ? "member" : "admin"
                      )
                    }
                    title={member.role === "admin" ? "Remove admin" : "Make group admin"}
                    aria-label={member.role === "admin" ? "Remove admin" : "Make group admin"}
                    className={`p-1 rounded-lg ${
                      member.role === "admin"
                        ? "text-signal-blue bg-signal-blue/10"
                        : "text-gray-400 hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
                    }`}
                  >
                    <Shield className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRemoveMember(member.user_id)}
                    title="Remove from group"
                    aria-label={`Remove ${name}`}
                    className="p-1 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={onLeaveGroup}
        className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/50 transition mt-2 disabled:opacity-50"
      >
        <LogOut className="h-4 w-4" />
        <span>Leave Group</span>
      </button>
    </div>
  );
}
