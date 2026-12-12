"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Info, Plus, Reply, Smile } from "lucide-react";
import { ReceiptIcon } from "@/components/chat/ReceiptIcon";
import { EmojiPickerPanel } from "@/components/chat/EmojiPickerPanel";
import { conversationsApi } from "@/lib/api";
import { formatMessageTime } from "@/lib/formatters";
import { useAuthStore } from "@/store/useAuthStore";
import type { MessageItem } from "@/types";

const QUICK_REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

interface MessageBubbleProps {
  message: MessageItem;
  isOwn: boolean;
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
  senderName?: string;
  currentUserId?: string;
  showSenderName?: boolean;
  onInspectInfo?: (message: MessageItem) => void;
  onReply?: (message: MessageItem) => void;
  onLocateReply?: (messageId: string) => void;
  replySenderName?: string;
  onReact?: (messageId: string, emoji: string) => void;
  onRemoveReaction?: (messageId: string) => void;
}

export function MessageBubble({
  message,
  isOwn,
  isFirstInGroup,
  isLastInGroup,
  senderName,
  currentUserId = "",
  showSenderName = false,
  onInspectInfo,
  onReply,
  onLocateReply,
  replySenderName,
  onReact,
  onRemoveReaction,
}: MessageBubbleProps) {
  const [reactionPickerMode, setReactionPickerMode] = useState<
    "quick" | "full" | null
  >(null);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const [fullPickerPlacement, setFullPickerPlacement] = useState<
    "above" | "below" | "fixed"
  >("above");
  const [fullPickerOffset, setFullPickerOffset] = useState(40);
  const [fixedPickerPosition, setFixedPickerPosition] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const reactionToolbarRef = useRef<HTMLDivElement>(null);
  const pickerTriggerRef = useRef<HTMLButtonElement>(null);
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [attachmentError, setAttachmentError] = useState(false);
  const messageRowRef = useRef<HTMLDivElement>(null);
  const accessToken = useAuthStore((state) => state.accessToken);
  const downloadUrl = message.attachment?.download_url;

  useEffect(() => {
    if (!mobileActionsOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || messageRowRef.current?.contains(target)) {
        return;
      }
      setMobileActionsOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    return () => document.removeEventListener("pointerdown", handlePointerDown, true);
  }, [mobileActionsOpen]);

  useLayoutEffect(() => {
    if (reactionPickerMode !== "full" || typeof window === "undefined") return;

    const bubble = bubbleRef.current;
    const picker = pickerRef.current;
    const toolbar = reactionToolbarRef.current;
    if (!bubble || !picker || !toolbar) return;

    const scrollContainer = bubble.closest<HTMLElement>(".overflow-y-auto");
    const updatePlacement = () => {
      const bubbleRect = bubble.getBoundingClientRect();
      const pickerRect = picker.getBoundingClientRect();
      const pickerHeight = pickerRect.height;
      const toolbarOffset = toolbar.getBoundingClientRect().height + 8;
      const containerRect = scrollContainer?.getBoundingClientRect();
      const topEdge = containerRect?.top ?? 0;
      const bottomEdge = containerRect?.bottom ?? window.innerHeight;
      const spaceAbove = bubbleRect.top - topEdge - toolbarOffset;
      const spaceBelow = bottomEdge - bubbleRect.bottom - 8;

      if (spaceBelow >= pickerHeight) {
        setFullPickerOffset(toolbarOffset);
        setFixedPickerPosition(null);
        setFullPickerPlacement("below");
      } else if (spaceAbove >= pickerHeight) {
        setFullPickerOffset(toolbarOffset);
        setFixedPickerPosition(null);
        setFullPickerPlacement("above");
      } else {
        const preferredTop = bubbleRect.top - pickerHeight - toolbarOffset;
        const maxTop = Math.max(8, window.innerHeight - pickerHeight - 8);
        const left = isOwn
          ? bubbleRect.right - pickerRect.width
          : bubbleRect.left;
        const maxLeft = Math.max(8, window.innerWidth - pickerRect.width - 8);
        setFixedPickerPosition({
          top: Math.min(Math.max(preferredTop, 8), maxTop),
          left: Math.min(Math.max(left, 8), maxLeft),
        });
        setFullPickerPlacement("fixed");
      }
    };

    updatePlacement();
    window.addEventListener("resize", updatePlacement);
    scrollContainer?.addEventListener("scroll", updatePlacement);
    return () => {
      window.removeEventListener("resize", updatePlacement);
      scrollContainer?.removeEventListener("scroll", updatePlacement);
    };
  }, [isOwn, reactionPickerMode]);

  useEffect(() => {
    if (!reactionPickerMode) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (
        pickerRef.current?.contains(target) ||
        reactionToolbarRef.current?.contains(target) ||
        pickerTriggerRef.current?.contains(target)
      ) {
        return;
      }

      setReactionPickerMode(null);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setReactionPickerMode(null);
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [reactionPickerMode]);

  useEffect(() => {
    if (!downloadUrl || !accessToken) {
      setAttachmentUrl(null);
      setAttachmentError(false);
      return;
    }

    let active = true;
    let objectUrl: string | null = null;
    setAttachmentUrl(null);
    setAttachmentError(false);
    conversationsApi
      .getAttachment(accessToken, downloadUrl)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setAttachmentUrl(objectUrl);
      })
      .catch(() => {
        if (active) setAttachmentError(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [downloadUrl, accessToken]);

  if (message.message_type === "system") {
    return (
      <div className="flex justify-center my-2">
        <span className="px-3 py-1 rounded-full text-[11px] bg-gray-100 dark:bg-signal-surface-dark text-gray-600 dark:text-gray-300 text-center">
          {message.body}
        </span>
      </div>
    );
  }

  const radiusClasses = isOwn
    ? `${isFirstInGroup ? "rounded-tr-2xl" : "rounded-tr-md"} ${
        isLastInGroup ? "rounded-br-sm" : "rounded-br-md"
      } rounded-l-2xl`
    : `${isFirstInGroup ? "rounded-tl-2xl" : "rounded-tl-md"} ${
        isLastInGroup ? "rounded-bl-sm" : "rounded-bl-md"
      } rounded-r-2xl`;

  const receiptBgStyle = isOwn
    ? ({ "--receipt-bg": "#3A76F0" } as CSSProperties)
    : undefined;

  const reactions = message.reactions ?? [];
  const replyPreview = message.reply_preview;
  const mediaUrl = attachmentUrl;

  return (
    <div
      ref={messageRowRef}
      className={`group relative flex w-full min-w-0 items-center gap-0 sm:gap-1.5 ${
        mobileActionsOpen ? "message-actions-open" : ""
      } ${
        isOwn ? "justify-end" : "justify-start"
      } ${isFirstInGroup ? "mt-2 sm:mt-2.5" : "mt-0.5"}`}
    >
      {isOwn && onInspectInfo && message.status !== "sending" && (
        <button
          type="button"
          onClick={() => {
            onInspectInfo(message);
            setMobileActionsOpen(false);
          }}
          title="Message info"
          aria-label="Message info"
          className="message-info-action-area h-9 w-9 flex items-center justify-center rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 dark:hover:text-gray-200 dark:hover:bg-signal-surface-dark"
        >
          <Info className="h-3.5 w-3.5" />
        </button>
      )}

      <div
        ref={bubbleRef}
        style={receiptBgStyle}
        onPointerUp={(event) => {
          if (event.pointerType !== "touch") return;
          if (
            event.target instanceof Element &&
            event.target.closest("button, a, input, textarea")
          ) {
            return;
          }
          setMobileActionsOpen((open) => !open);
        }}
        className={`relative min-w-0 max-w-[78%] sm:max-w-[68%] px-3.5 py-2 shadow-2xs break-words ${radiusClasses} ${
          isOwn
            ? "bg-signal-blue text-white"
            : "bg-signal-bubble-in-light dark:bg-signal-bubble-in-dark text-gray-900 dark:text-gray-100"
        }`}
      >
        {showSenderName && !isOwn && isFirstInGroup && senderName && (
          <div className="text-[11px] font-semibold text-signal-blue dark:text-blue-400 mb-0.5">
            {senderName}
          </div>
        )}

        {replyPreview && (
          <button
            type="button"
            onClick={() => onLocateReply?.(replyPreview.id)}
            className={`mb-2 block w-full rounded-md border-l-2 px-2 py-1 text-left ${
              isOwn
                ? "border-blue-100 bg-white/10"
                : "border-signal-blue bg-black/5 dark:bg-white/5"
            }`}
            aria-label={`Jump to reply from ${replySenderName || "message"}`}
          >
            <span className="block text-[10px] font-semibold">
              {replySenderName || "Reply"}
            </span>
            <span className="block truncate text-xs opacity-80">
              {replyPreview.body ||
                replyPreview.attachment_filename ||
                "Attachment"}
            </span>
          </button>
        )}

        {message.attachment && mediaUrl && (
          <div className="mb-1.5">
            {message.attachment.mime_type.startsWith("image/") ? (
              <a href={mediaUrl} target="_blank" rel="noreferrer">
                <img
                  src={mediaUrl}
                  alt={message.attachment.filename}
                  className="max-h-72 max-w-full rounded-lg object-contain"
                />
              </a>
            ) : (
              <a
                href={mediaUrl}
                download={message.attachment.filename}
                className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs underline ${
                  isOwn ? "bg-white/10" : "bg-black/5 dark:bg-white/5"
                }`}
              >
                <span className="min-w-0 flex-1 truncate">
                  {message.attachment.filename}
                </span>
                <span className="shrink-0">
                  {(message.attachment.size_bytes / (1024 * 1024)).toFixed(2)} MB
                </span>
              </a>
            )}
          </div>
        )}
        {message.attachment && attachmentError && (
          <p
            className={`mb-1.5 text-xs ${
              isOwn ? "text-red-100" : "text-red-600 dark:text-red-400"
            }`}
          >
            Unable to load this attachment.
          </p>
        )}

        {message.body && (
          <p className="text-[14px] leading-[1.4] whitespace-pre-wrap">{message.body}</p>
        )}

        <div
          className={`flex items-center justify-end gap-1 mt-1 text-[10px] leading-none ${
            isOwn ? "text-blue-100/90" : "text-gray-500 dark:text-gray-400"
          }`}
        >
          <span>{formatMessageTime(message.created_at)}</span>
          {isOwn && <ReceiptIcon status={message.status} className="h-3.5 w-4" />}
        </div>

        {reactions.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {reactions.map((reaction) => {
              const reactedByMe = reaction.users.some(
                (reactionUser) => reactionUser.id === currentUserId
              );
              return (
                <button
                  key={reaction.emoji}
                  type="button"
                  title={reaction.users
                    .map((reactionUser) => reactionUser.display_name)
                    .join(", ")}
                  aria-label={`${reaction.emoji} reaction by ${reaction.users
                    .map((reactionUser) => reactionUser.display_name)
                    .join(", ")}`}
                  onClick={() =>
                    reactedByMe
                      ? onRemoveReaction?.(message.id)
                      : onReact?.(message.id, reaction.emoji)
                  }
                  className={`rounded-full border px-1.5 py-0.5 text-[11px] ${
                    reactedByMe
                      ? "border-signal-blue bg-signal-blue/15"
                      : "border-gray-300/50 bg-black/5 dark:bg-white/5"
                  }`}
                >
                  {reaction.emoji} {reaction.count}
                </button>
              );
            })}
          </div>
        )}

        {reactionPickerMode && (
          <div
            className={`absolute bottom-full z-30 mb-2 ${
              isOwn ? "right-0" : "left-0"
            }`}
          >
            <div
              ref={reactionToolbarRef}
              role="group"
              aria-label="Quick reactions"
              className="flex w-max max-w-[calc(100vw-2rem)] items-center gap-1 overflow-x-auto"
            >
              {QUICK_REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    onReact?.(message.id, emoji);
                    setReactionPickerMode(null);
                    setMobileActionsOpen(false);
                  }}
                  aria-label={`React with ${emoji}`}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-lg hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
                >
                  {emoji}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  setReactionPickerMode((mode) =>
                    mode === "full" ? "quick" : "full"
                  )
                }
                aria-label="More reaction emojis"
                aria-expanded={reactionPickerMode === "full"}
                className="flex h-8 w-8 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-signal-surface-dark dark:hover:text-gray-200"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {reactionPickerMode === "full" && (
          <div
            ref={pickerRef}
            style={
              fullPickerPlacement === "fixed" && fixedPickerPosition
                ? {
                    position: "fixed",
                    top: fixedPickerPosition.top,
                    left: fixedPickerPosition.left,
                  }
                : fullPickerPlacement === "above"
                  ? { bottom: `calc(100% + ${fullPickerOffset}px)` }
                  : { top: "calc(100% + 0.5rem)" }
            }
            className={`absolute z-30 w-[min(360px,calc(100vw-2.5rem))] max-w-[calc(100vw-2.5rem)] ${
              isOwn ? "right-0" : "left-0"
            }`}
          >
            <EmojiPickerPanel
              label="Choose a reaction emoji"
              onSelect={(emoji) => {
                onReact?.(message.id, emoji);
                setReactionPickerMode(null);
                setMobileActionsOpen(false);
              }}
            />
          </div>
        )}
      </div>

      <div className="message-action-area flex items-center gap-1">
        {onReact && (
          <button
            type="button"
            ref={pickerTriggerRef}
            onClick={() =>
              setReactionPickerMode((mode) => (mode ? null : "quick"))
            }
            aria-label="React to message"
            aria-expanded={reactionPickerMode !== null}
            className="h-9 w-9 flex items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-signal-surface-dark dark:hover:text-gray-200"
          >
            <Smile className="h-3.5 w-3.5" />
          </button>
        )}
        {onReply && (
          <button
            type="button"
            onClick={() => {
              onReply(message);
              setMobileActionsOpen(false);
            }}
            aria-label="Reply to message"
            className="h-9 w-9 flex items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-signal-surface-dark dark:hover:text-gray-200"
          >
            <Reply className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

    </div>
  );
}
