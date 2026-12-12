"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  Info,
  MessageSquare,
  Phone,
  Pin,
  Timer,
  Volume2,
  VolumeX,
  Video,
} from "lucide-react";
import { MessageComposer } from "@/components/chat/MessageComposer";
import { MessageTimeline } from "@/components/chat/MessageTimeline";
import { Avatar } from "@/components/ui/Avatar";
import { getConversationDisplay } from "@/lib/formatters";
import { isConversationMuted } from "@/lib/notifications";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";
import type { MessageItem } from "@/types";

interface ChatWindowProps {
  infoDrawerOpen: boolean;
  onToggleInfoDrawer: () => void;
  onInspectMessageInfo: (message: MessageItem) => void;
  onBackMobile: () => void;
  onOpenNewChat: () => void;
  onPreviewCall: (feature: "voice" | "video") => void;
}

export function ChatWindow({
  infoDrawerOpen,
  onToggleInfoDrawer,
  onInspectMessageInfo,
  onBackMobile,
  onOpenNewChat,
  onPreviewCall,
}: ChatWindowProps) {
  const user = useAuthStore((s) => s.user);
  const {
    conversations,
    activeConversationId,
    messagesByConv,
    hasMoreByConv,
    loadingMessagesByConv,
    messagesErrorByConv,
    unreadDividerSeqByConv,
    typingByConv,
    loadMessages,
    sendMessage,
    sendTyping,
    togglePinConversation,
    toggleMuteConversation,
    markConversationRead,
    pruneExpiredMessages,
    sendAttachment,
    reactToMessage,
    removeMessageReaction,
  } = useChatStore();

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [replyTarget, setReplyTarget] = useState<MessageItem | null>(null);
  const [pendingJumpMessageId, setPendingJumpMessageId] = useState<string | null>(
    null
  );
  const [replyJumpError, setReplyJumpError] = useState<string | null>(null);
  const [messageActionError, setMessageActionError] = useState<string | null>(
    null
  );

  useEffect(() => {
    setReplyTarget(null);
    setPendingJumpMessageId(null);
    setReplyJumpError(null);
    setMessageActionError(null);
  }, [activeConversationId]);

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  const messages = activeConversationId
    ? messagesByConv[activeConversationId] ?? []
    : [];
  const hasMore = activeConversationId
    ? hasMoreByConv[activeConversationId] ?? false
    : false;
  const loadingMsgs = activeConversationId
    ? loadingMessagesByConv[activeConversationId] ?? false
    : false;
  const msgsError = activeConversationId
    ? messagesErrorByConv[activeConversationId] ?? null
    : null;
  const unreadDividerSeq = activeConversationId
    ? unreadDividerSeqByConv[activeConversationId] ?? null
    : null;

  useEffect(() => {
    if (!activeConversationId) return;
    const nextExpiry = messages
      .map((message) =>
        message.expires_at ? new Date(message.expires_at).getTime() : null
      )
      .filter((expiry): expiry is number => expiry !== null && expiry > Date.now())
      .sort((a, b) => a - b)[0];
    if (nextExpiry === undefined) return;

    const timeout = setTimeout(
      () => pruneExpiredMessages(activeConversationId),
      Math.max(0, nextExpiry - Date.now() + 50)
    );
    return () => clearTimeout(timeout);
  }, [activeConversationId, messages, pruneExpiredMessages]);

  useEffect(() => {
    if (
      !pendingJumpMessageId ||
      !messages.some((msg) => msg.id === pendingJumpMessageId)
    ) {
      return;
    }
    document
      .getElementById(`message-${pendingJumpMessageId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
    setPendingJumpMessageId(null);
  }, [messages, pendingJumpMessageId]);

  const locateMessage = async (messageId: string) => {
    setReplyJumpError(null);
    if (messages.some((msg) => msg.id === messageId)) {
      document
        .getElementById(`message-${messageId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    if (!activeConversationId) return;
    setPendingJumpMessageId(messageId);
    while (useChatStore.getState().hasMoreByConv[activeConversationId]) {
      const currentLength =
        useChatStore.getState().messagesByConv[activeConversationId]?.length ?? 0;
      await loadMessages(activeConversationId, true);
      const state = useChatStore.getState();
      if (
        state.messagesByConv[activeConversationId]?.some(
          (msg) => msg.id === messageId
        )
      ) {
        return;
      }
      if (
        (state.messagesByConv[activeConversationId]?.length ?? 0) <= currentLength ||
        state.messagesErrorByConv[activeConversationId]
      ) {
        break;
      }
    }

    setPendingJumpMessageId(null);
    setReplyJumpError(
      "The original message is no longer available in this conversation."
    );
  };

  const typingNames = useMemo(() => {
    if (!activeConv || !user) return [];
    const typingIds = typingByConv[activeConv.id] ?? [];
    return typingIds
      .filter((uid) => uid !== user.id)
      .map((uid) => {
        const m = activeConv.members.find((mem) => mem.user_id === uid);
        return m?.nickname || m?.user.display_name || "Someone";
      });
  }, [activeConv, typingByConv, user]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (isNearBottom) {
      el.scrollTop = el.scrollHeight;
    }
  }, [activeConversationId, messages.length, typingNames.length, isNearBottom]);

  useEffect(() => {
    setIsNearBottom(true);
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [activeConversationId]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distanceFromBottom < 80;
    setIsNearBottom(near);

    if (near && activeConv && activeConv.unread_count > 0 && messages.length > 0) {
      markConversationRead(activeConv.id, messages[messages.length - 1].seq).catch(
        () => {}
      );
    }
  };

  const scrollToBottom = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    setIsNearBottom(true);
  };

  const runMessageAction = async (action: () => Promise<void>) => {
    setMessageActionError(null);
    try {
      await action();
    } catch (error) {
      setMessageActionError(
        error instanceof Error ? error.message : "Message action failed."
      );
    }
  };

  if (!user) return null;

  if (!activeConv) {
    return (
      <section className="flex-1 hidden md:flex flex-col items-center justify-center p-8 bg-signal-surface-light dark:bg-signal-canvas-dark text-center">
        <div className="max-w-sm space-y-4">
          <div className="mx-auto h-16 w-16 rounded-2xl bg-signal-blue/15 text-signal-blue flex items-center justify-center">
            <MessageSquare className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-semibold">Select a conversation</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Choose a 1:1 or group chat from the sidebar, or start a new message.
          </p>
          <button
            type="button"
            onClick={onOpenNewChat}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-signal-blue text-white hover:bg-signal-blue-hover transition"
          >
            Start New Message
          </button>
        </div>
      </section>
    );
  }

  const display = getConversationDisplay(activeConv, user.id);
  const isBlocked = activeConv.other_user_blocked || activeConv.blocked_by_other;
  const isMuted = isConversationMuted(activeConv.muted_until);
  const timerLabel =
    activeConv.disappearing_timer_seconds > 0
      ? activeConv.disappearing_timer_seconds < 60
        ? `${activeConv.disappearing_timer_seconds}s`
        : activeConv.disappearing_timer_seconds < 3600
          ? `${activeConv.disappearing_timer_seconds / 60}m`
          : activeConv.disappearing_timer_seconds < 86400
            ? `${activeConv.disappearing_timer_seconds / 3600}h`
            : `${activeConv.disappearing_timer_seconds / 86400}d`
      : null;

  const firstUnreadMsgId =
    unreadDividerSeq !== null
      ? messages.find(
          (m) =>
            m.seq > unreadDividerSeq &&
            m.sender_id !== user.id &&
            m.message_type !== "system"
        )?.id ?? null
      : null;

  return (
    <section className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col bg-signal-canvas-light dark:bg-signal-canvas-dark">
      {/* Top Chat Header */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-signal-border-light bg-white px-2 dark:border-signal-border-dark dark:bg-signal-sidebar-dark sm:h-16 sm:gap-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onBackMobile}
            aria-label="Back to chats"
            className="md:hidden h-10 w-10 shrink-0 rounded-lg flex items-center justify-center hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <Avatar
            name={display.name}
            avatarUrl={display.avatarUrl}
            color={display.avatarColor}
            size="md"
            online={display.isOnline}
          />

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-semibold truncate">{display.name}</h2>
              {isMuted && (
                <VolumeX
                  className="h-3.5 w-3.5 text-gray-400 shrink-0"
                  aria-label="Muted"
                />
              )}
            </div>
            <p className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 truncate">
              <span className="truncate">
                {typingNames.length > 0 ? (
                  <span className="text-signal-blue font-medium">
                    {typingNames.length === 1
                      ? `${typingNames[0]} is typing...`
                      : `${typingNames.join(", ")} are typing...`}
                  </span>
                ) : (
                  display.subtitle
                )}
              </span>
              {timerLabel && (
                <span
                  title={`Disappearing messages: ${timerLabel}`}
                  className="inline-flex shrink-0 items-center gap-1 text-signal-blue"
                >
                  <Timer className="h-3 w-3" />
                  {timerLabel}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <button
            type="button"
            onClick={() => onPreviewCall("voice")}
            title="Voice call — Coming Soon"
            aria-label="Preview voice call"
            className="hidden md:flex h-10 w-10 rounded-lg items-center justify-center text-gray-500 hover:bg-gray-100 dark:hover:bg-signal-surface-dark transition"
          >
            <Phone className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onPreviewCall("video")}
            title="Video call — Coming Soon"
            aria-label="Preview video call"
            className="hidden md:flex h-10 w-10 rounded-lg items-center justify-center text-gray-500 hover:bg-gray-100 dark:hover:bg-signal-surface-dark transition"
          >
            <Video className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => toggleMuteConversation(activeConv.id)}
            title={isMuted ? "Unmute notifications" : "Mute notifications"}
            aria-label={isMuted ? "Unmute notifications" : "Mute notifications"}
            className={`h-10 w-10 flex items-center justify-center rounded-lg transition ${
              isMuted
                ? "text-amber-500 bg-amber-50 dark:bg-amber-950/30"
                : "text-gray-500 hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
            }`}
          >
            {isMuted ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => togglePinConversation(activeConv.id)}
            title={activeConv.is_pinned ? "Unpin chat" : "Pin chat"}
            aria-label={activeConv.is_pinned ? "Unpin chat" : "Pin chat"}
            className={`h-10 w-10 flex items-center justify-center rounded-lg transition ${
              activeConv.is_pinned
                ? "text-signal-blue bg-signal-blue/10"
                : "text-gray-500 hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
            }`}
          >
            <Pin className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleInfoDrawer}
            title="Conversation info"
            aria-label="Toggle conversation info"
            className={`h-10 w-10 flex items-center justify-center rounded-lg transition ${
              infoDrawerOpen
                ? "text-signal-blue bg-signal-blue/10"
                : "text-gray-500 hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
            }`}
          >
            <Info className="h-4 w-4" />
          </button>
        </div>
      </header>

      <MessageTimeline
        conversation={activeConv}
        conversationName={display.name}
        conversationAvatarUrl={display.avatarUrl}
        conversationAvatarColor={display.avatarColor}
        messages={messages}
        currentUserId={user.id}
        typingNames={typingNames}
        scrollContainerRef={scrollContainerRef}
        hasMore={hasMore}
        loading={loadingMsgs}
        error={msgsError}
        unreadDividerMessageId={firstUnreadMsgId}
        replyJumpError={replyJumpError}
        messageActionError={messageActionError}
        onScroll={handleScroll}
        onLoadOlder={() => void loadMessages(activeConv.id, true)}
        onRetry={() => void loadMessages(activeConv.id, false)}
        onInspectInfo={onInspectMessageInfo}
        onReply={setReplyTarget}
        onLocateReply={locateMessage}
        onReact={(messageId, emoji) =>
          void runMessageAction(() => reactToMessage(messageId, emoji))
        }
        onRemoveReaction={(messageId) =>
          void runMessageAction(() => removeMessageReaction(messageId))
        }
      />

      {/* Scroll-to-bottom FAB */}
      {!isNearBottom && (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label="Scroll to latest messages"
          className="absolute bottom-20 right-5 h-9 w-9 rounded-full bg-white dark:bg-signal-sidebar-dark border border-signal-border-light dark:border-signal-border-dark shadow-md flex items-center justify-center text-gray-600 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-signal-surface-dark transition"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      )}

      {/* Composer */}
      <MessageComposer
        conversationId={activeConv.id}
        disabled={isBlocked}
        disabledReason={
          activeConv.other_user_blocked
            ? "You blocked this contact. Unblock to send messages."
            : "You cannot message this user because you are blocked."
        }
        onSend={(body, replyToMessageId) =>
          sendMessage(activeConv.id, body, replyToMessageId)
        }
        onSendAttachment={async (file, caption, replyToMessageId) => {
          await sendAttachment(activeConv.id, file, caption, replyToMessageId);
        }
        }
        onTypingChange={(isTyping) => sendTyping(activeConv.id, isTyping)}
        replyMessage={replyTarget}
        replySenderName={
          replyTarget?.sender_id === user.id
            ? "yourself"
            : replyTarget?.sender_id
              ? activeConv.members.find(
                  (member) => member.user_id === replyTarget.sender_id
                )?.user.display_name
              : null
        }
        onCancelReply={() => setReplyTarget(null)}
      />
    </section>
  );
}
