"use client";

import { useMemo, useState, type RefObject } from "react";
import {
  AlertCircle,
  MessageSquarePlus,
  Pin,
  RefreshCw,
  Search,
  Settings,
  UserPlus,
  Users,
  VolumeX,
  X,
} from "lucide-react";
import { ReceiptIcon } from "@/components/chat/ReceiptIcon";
import { Avatar } from "@/components/ui/Avatar";
import {
  formatConversationTimestamp,
  getConversationDisplay,
} from "@/lib/formatters";
import { isConversationMuted } from "@/lib/notifications";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";

interface SidebarProps {
  onOpenNewChat: () => void;
  onOpenNewGroup: () => void;
  onOpenContacts: () => void;
  onOpenSettings: () => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
}

export function Sidebar({
  onOpenNewChat,
  onOpenNewGroup,
  onOpenContacts,
  onOpenSettings,
  searchInputRef,
}: SidebarProps) {
  const user = useAuthStore((s) => s.user);
  const {
    conversations,
    activeConversationId,
    loadingConversations,
    conversationsError,
    typingByConv,
    wsStatus,
    fetchConversations,
    selectConversation,
  } = useChatStore();

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "unread" | "archived">("all");

  const filteredConversations = useMemo(() => {
    if (!user) return [];
    const q = query.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (filter === "archived" ? !conv.is_archived : conv.is_archived) return false;
      if (filter === "unread" && conv.unread_count === 0) return false;
      if (!q) return true;
      const display = getConversationDisplay(conv, user.id);
      const lastBody = conv.last_message?.body?.toLowerCase() ?? "";
      return display.name.toLowerCase().includes(q) || lastBody.includes(q);
    });
  }, [conversations, user, query, filter]);

  if (!user) return null;

  return (
    <aside className="w-full min-w-0 md:w-[17rem] lg:w-[19rem] xl:w-[21rem] bg-signal-sidebar-light dark:bg-signal-sidebar-dark border-r border-signal-border-light dark:border-signal-border-dark flex flex-col h-full shrink-0">
      {/* Header */}
      <div className="px-4 pt-4 pb-3 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold tracking-tight">Chats</h1>
            {wsStatus === "reconnecting" && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-medium">
                Reconnecting...
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenSettings}
              title="Profile & Settings"
              aria-label="Open profile and settings"
              className="md:hidden h-11 w-11 shrink-0 rounded-full flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-signal-surface-dark transition"
            >
              <Avatar
                name={user.display_name}
                avatarUrl={user.avatar_url}
                color={user.avatar_color}
                size="sm"
              />
            </button>
            <button
              type="button"
              onClick={onOpenContacts}
              title="Contacts"
              aria-label="Open contacts"
              className="h-11 w-11 md:h-9 md:w-9 shrink-0 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-signal-surface-dark transition"
            >
              <UserPlus className="mx-auto h-4.5 w-4.5" />
            </button>
            <button
              type="button"
              onClick={onOpenNewGroup}
              title="New group"
              aria-label="New group"
              className="h-11 w-11 md:h-9 md:w-9 shrink-0 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-signal-surface-dark transition"
            >
              <Users className="mx-auto h-4.5 w-4.5" />
            </button>
            <button
              type="button"
              onClick={onOpenNewChat}
              title="New message"
              aria-label="New message"
              className="h-11 w-11 md:h-9 md:w-9 shrink-0 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-signal-surface-dark transition"
            >
              <MessageSquarePlus className="mx-auto h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* Search input */}
        <div className="relative">
          <Search className="h-4 w-4 text-gray-400 absolute left-3 top-2.5 pointer-events-none" />
          <input
            ref={searchInputRef}
            id="conversation-search"
            type="text"
            placeholder="Search"
            aria-label="Search conversations"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full pl-9 pr-8 py-2 rounded-xl text-sm bg-signal-surface-light dark:bg-signal-surface-dark border border-transparent focus:border-signal-blue/40 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-2 text-gray-400 hover:text-gray-600"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Filter pills */}
        <div className="flex items-center gap-1.5">
          {(["all", "unread", "archived"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              aria-pressed={filter === tab}
              className={`min-h-9 px-3 rounded-full text-xs font-medium capitalize transition ${
                filter === tab
                  ? "bg-signal-blue text-white"
                  : "bg-signal-surface-light dark:bg-signal-surface-dark text-gray-600 dark:text-gray-300 hover:bg-gray-200/70 dark:hover:bg-gray-700/50"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Conversation List */}
      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
        {loadingConversations && conversations.length === 0 ? (
          <div className="space-y-2 p-2">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="flex items-center gap-3 p-2.5 rounded-xl animate-pulse"
              >
                <div className="h-11 w-11 rounded-full bg-gray-200 dark:bg-signal-surface-dark shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-2/3 rounded bg-gray-200 dark:bg-signal-surface-dark" />
                  <div className="h-3 w-4/5 rounded bg-gray-100 dark:bg-signal-surface-dark/60" />
                </div>
              </div>
            ))}
          </div>
        ) : conversationsError ? (
          <div className="p-4 m-2 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 space-y-2">
            <div className="flex items-center gap-2 font-medium">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{conversationsError}</span>
            </div>
            <button
              type="button"
              onClick={() => fetchConversations()}
              className="inline-flex items-center gap-1.5 text-signal-blue font-medium hover:underline"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : filteredConversations.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center px-6 py-12 text-xs text-gray-500 dark:text-gray-400 space-y-3">
            <p className="font-medium text-gray-700 dark:text-gray-200">
              {query || filter !== "all"
                ? "No matching conversations"
                : "No conversations yet"}
            </p>
            <p>
              {query || filter !== "all"
                ? "Try clearing your search or filter."
                : "Add a contact or start a new Signal message."}
            </p>
            {!query && filter === "all" && (
              <button
                type="button"
                onClick={onOpenNewChat}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-signal-blue text-white hover:bg-signal-blue-hover transition"
              >
                New Message
              </button>
            )}
          </div>
        ) : (
          filteredConversations.map((conv) => {
            const display = getConversationDisplay(conv, user.id);
            const isActive = conv.id === activeConversationId;
            const typingUsers = typingByConv[conv.id] ?? [];
            const lastMsg = conv.last_message;
            const isOwnLast = lastMsg?.sender_id === user.id;
            const isMuted = isConversationMuted(conv.muted_until);
            const groupSenderPrefix =
              conv.type === "group" &&
              lastMsg &&
              lastMsg.message_type !== "system" &&
              !isOwnLast
                ? (() => {
                    const m = conv.members.find(
                      (mem) => mem.user_id === lastMsg.sender_id
                    );
                    return m ? `${m.nickname || m.user.display_name}: ` : "";
                  })()
                : "";

            return (
              <button
                key={conv.id}
                type="button"
                onClick={() => selectConversation(conv.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition ${
                  isActive
                    ? "bg-signal-blue/12 dark:bg-signal-blue/20"
                    : "hover:bg-gray-100 dark:hover:bg-signal-surface-dark/70"
                }`}
              >
                <Avatar
                  name={display.name}
                  avatarUrl={display.avatarUrl}
                  color={display.avatarColor}
                  size="md"
                  online={display.isOnline}
                />

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-sm truncate ${
                        conv.unread_count > 0 ? "font-bold" : "font-semibold"
                      }`}
                    >
                      {display.name}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {isMuted && <VolumeX className="h-3 w-3 text-gray-400" />}
                      {conv.is_pinned && (
                        <Pin className="h-3 w-3 text-gray-400 rotate-45" />
                      )}
                      {lastMsg && (
                        <span
                          className={`text-[11px] ${
                            conv.unread_count > 0
                              ? "text-signal-blue font-semibold"
                              : "text-gray-400"
                          }`}
                        >
                          {formatConversationTimestamp(lastMsg.created_at)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <div className="flex items-center gap-1 min-w-0 flex-1">
                      {typingUsers.length > 0 ? (
                        <span className="text-xs text-signal-blue font-medium truncate">
                          typing...
                        </span>
                      ) : lastMsg ? (
                        <>
                          {isOwnLast && lastMsg.message_type !== "system" && (
                            <ReceiptIcon
                              status={lastMsg.status}
                              className="h-3 w-3.5 text-gray-400 shrink-0"
                            />
                          )}
                          <span
                            className={`text-xs truncate ${
                              conv.unread_count > 0
                                ? "text-gray-900 dark:text-gray-100 font-medium"
                                : "text-gray-500 dark:text-gray-400"
                            }`}
                          >
                            {groupSenderPrefix}
                            {lastMsg.body || "Attachment"}
                          </span>
                        </>
                      ) : (
                        <span className="text-xs text-gray-400 italic truncate">
                          No messages yet
                        </span>
                      )}
                    </div>

                    {conv.unread_count > 0 && (
                      <span className="px-1.5 min-w-[20px] h-5 rounded-full bg-signal-blue text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                        {conv.unread_count > 99 ? "99+" : conv.unread_count}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
