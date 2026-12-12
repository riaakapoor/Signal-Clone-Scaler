"use client";

import type { RefObject } from "react";
import { AlertCircle, Lock, RefreshCw, ShieldCheck } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { MessageBubble } from "@/components/chat/MessageBubble";
import { TypingIndicator } from "@/components/chat/TypingIndicator";
import { formatDateDivider, isSameDay } from "@/lib/formatters";
import type { Conversation, MessageItem } from "@/types";

interface MessageTimelineProps {
  conversation: Conversation;
  conversationName: string;
  conversationAvatarUrl: string | null;
  conversationAvatarColor: string;
  messages: MessageItem[];
  currentUserId: string;
  typingNames: string[];
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  hasMore: boolean;
  loading: boolean;
  error: string | null;
  unreadDividerMessageId: string | null;
  replyJumpError: string | null;
  messageActionError: string | null;
  onScroll: () => void;
  onLoadOlder: () => void;
  onRetry: () => void;
  onInspectInfo: (message: MessageItem) => void;
  onReply: (message: MessageItem) => void;
  onLocateReply: (messageId: string) => void;
  onReact: (messageId: string, emoji: string) => void;
  onRemoveReaction: (messageId: string) => void;
}

export function MessageTimeline({
  conversation,
  conversationName,
  conversationAvatarUrl,
  conversationAvatarColor,
  messages,
  currentUserId,
  typingNames,
  scrollContainerRef,
  hasMore,
  loading,
  error,
  unreadDividerMessageId,
  replyJumpError,
  messageActionError,
  onScroll,
  onLoadOlder,
  onRetry,
  onInspectInfo,
  onReply,
  onLocateReply,
  onReact,
  onRemoveReaction,
}: MessageTimelineProps) {
  return (
    <div
      ref={scrollContainerRef}
      onScroll={onScroll}
      className="flex-1 min-h-0 min-w-0 overscroll-contain overflow-x-hidden overflow-y-auto px-2 py-2 sm:px-4 sm:py-4 space-y-0.5"
    >
      {replyJumpError && (
        <p role="status" className="mb-2 text-center text-xs text-amber-600">
          {replyJumpError}
        </p>
      )}
      {messageActionError && (
        <p role="alert" className="mb-2 text-center text-xs text-red-600">
          {messageActionError}
        </p>
      )}
      {hasMore && (
        <div className="flex justify-center pb-3">
          <button
            type="button"
            disabled={loading}
            onClick={onLoadOlder}
            className="px-3 py-1.5 rounded-full text-xs font-medium bg-signal-surface-light dark:bg-signal-surface-dark hover:bg-gray-200/70 dark:hover:bg-gray-700/60 disabled:opacity-50 transition"
          >
            {loading ? "Loading..." : "Load older messages"}
          </button>
        </div>
      )}

      {loading && messages.length === 0 ? (
        <div className="flex items-center justify-center h-full">
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <div className="h-4 w-4 rounded-full border-2 border-signal-blue border-t-transparent animate-spin" />
            <span>Loading messages...</span>
          </div>
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center h-full text-center space-y-2">
          <AlertCircle className="h-6 w-6 text-red-500" />
          <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-signal-blue hover:underline"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : messages.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-full text-center space-y-3 px-4">
          <Avatar
            name={conversationName}
            avatarUrl={conversationAvatarUrl}
            color={conversationAvatarColor}
            size="xl"
          />
          <div>
            <p className="text-sm font-semibold">{conversationName}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 flex items-center justify-center gap-1">
              <Lock className="h-3 w-3" />
              <span>Send a message to start this conversation</span>
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-signal-surface-light dark:bg-signal-surface-dark text-[11px] text-gray-500 dark:text-gray-400">
            <ShieldCheck className="h-3.5 w-3.5 text-signal-blue" />
            <span>Real-time WebSocket channel ready</span>
          </div>
        </div>
      ) : (
        messages.map((message, index) => {
          const previous = index > 0 ? messages[index - 1] : null;
          const next = index < messages.length - 1 ? messages[index + 1] : null;
          const showDateDivider =
            !previous || !isSameDay(previous.created_at, message.created_at);
          const showUnreadDivider = unreadDividerMessageId === message.id;

          const isFirstInGroup =
            !previous ||
            showDateDivider ||
            showUnreadDivider ||
            previous.sender_id !== message.sender_id ||
            previous.message_type === "system";
          const isLastInGroup =
            !next ||
            !isSameDay(message.created_at, next.created_at) ||
            next.sender_id !== message.sender_id ||
            next.message_type === "system";

          const senderMember = conversation.members.find(
            (member) => member.user_id === message.sender_id
          );
          const replySenderName =
            message.reply_preview?.sender_id === currentUserId
              ? "You"
              : conversation.members.find(
                    (member) =>
                      member.user_id === message.reply_preview?.sender_id
                  )?.user.display_name;

          return (
            <div key={message.id} id={`message-${message.id}`} className="min-w-0">
              {showDateDivider && (
              <div className="my-3 flex justify-center sm:my-4">
                  <span className="px-3 py-1 rounded-full text-[11px] font-medium bg-signal-surface-light dark:bg-signal-surface-dark text-gray-500 dark:text-gray-400">
                    {formatDateDivider(message.created_at)}
                  </span>
                </div>
              )}

              {showUnreadDivider && (
                <div
                  role="separator"
                  aria-label="Unread messages"
                  className="my-2 flex items-center gap-3 sm:my-3"
                >
                  <div className="flex-1 h-px bg-signal-blue/40" />
                  <span className="px-3 py-0.5 rounded-full text-[11px] font-semibold bg-signal-blue/12 text-signal-blue">
                    Unread messages
                  </span>
                  <div className="flex-1 h-px bg-signal-blue/40" />
                </div>
              )}

              <MessageBubble
                message={message}
                isOwn={message.sender_id === currentUserId}
                isFirstInGroup={isFirstInGroup}
                isLastInGroup={isLastInGroup}
                showSenderName={conversation.type === "group"}
                senderName={
                  senderMember?.nickname || senderMember?.user.display_name
                }
                currentUserId={currentUserId}
                onInspectInfo={onInspectInfo}
                onReply={onReply}
                replySenderName={replySenderName}
                onLocateReply={onLocateReply}
                onReact={onReact}
                onRemoveReaction={onRemoveReaction}
              />
            </div>
          );
        })
      )}

      <TypingIndicator names={typingNames} />
    </div>
  );
}
