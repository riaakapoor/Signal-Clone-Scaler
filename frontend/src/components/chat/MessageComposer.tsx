"use client";

import { useEffect, useRef, useState } from "react";
import { Ban, Paperclip, Send, Smile, X } from "lucide-react";
import { EmojiPickerPanel } from "@/components/chat/EmojiPickerPanel";
import type { MessageItem } from "@/types";

interface MessageComposerProps {
  conversationId: string;
  disabled?: boolean;
  disabledReason?: string;
  onSend: (body: string, replyToMessageId?: string) => Promise<void>;
  onSendAttachment?: (
    file: File,
    caption: string,
    replyToMessageId?: string
  ) => Promise<void>;
  onTypingChange: (isTyping: boolean) => void;
  replyMessage?: MessageItem | null;
  replySenderName?: string | null;
  onCancelReply?: () => void;
}

export function MessageComposer({
  conversationId,
  disabled = false,
  disabledReason,
  onSend,
  onSendAttachment,
  onTypingChange,
  replyMessage = null,
  replySenderName = null,
  onCancelReply,
}: MessageComposerProps) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const emojiPickerRef = useRef<HTMLDivElement>(null);
  const emojiTriggerRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingCursorRef = useRef<number | null>(null);
  const typingActiveRef = useRef(false);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingEmitRef = useRef(0);

  useEffect(() => {
    setText("");
    setSendError(null);
    setSelectedFile(null);
    setEmojiPickerOpen(false);
    pendingCursorRef.current = null;
    typingActiveRef.current = false;
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    textareaRef.current?.focus();
  }, [conversationId]);

  useEffect(() => {
    if (!emojiPickerOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (
        emojiPickerRef.current?.contains(target) ||
        emojiTriggerRef.current?.contains(target)
      ) {
        return;
      }

      setEmojiPickerOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setEmojiPickerOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [emojiPickerOpen]);

  useEffect(() => {
    if (!selectedFile?.type.startsWith("image/")) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
    if (pendingCursorRef.current !== null) {
      el.focus();
      el.setSelectionRange(pendingCursorRef.current, pendingCursorRef.current);
      pendingCursorRef.current = null;
    }
  }, [text]);

  const stopTyping = () => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (typingActiveRef.current) {
      typingActiveRef.current = false;
      onTypingChange(false);
    }
  };

  const notifyTyping = () => {
    const now = Date.now();
    if (!typingActiveRef.current || now - lastTypingEmitRef.current > 2500) {
      typingActiveRef.current = true;
      lastTypingEmitRef.current = now;
      onTypingChange(true);
    }
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(() => {
      stopTyping();
    }, 3200);
  };

  const insertEmoji = (emoji: string) => {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? text.length;
    const end = textarea?.selectionEnd ?? text.length;
    const nextText = `${text.slice(0, start)}${emoji}${text.slice(end)}`;
    pendingCursorRef.current = start + emoji.length;
    setText(nextText);
    setEmojiPickerOpen(false);
    if (nextText.trim()) notifyTyping();
    else stopTyping();
  };

  const handleSubmit = async () => {
    const trimmed = text.trim();
    if ((!trimmed && !selectedFile) || disabled || sending) return;

    stopTyping();
    setSending(true);
    setSendError(null);
    try {
      if (selectedFile) {
        if (!onSendAttachment) throw new Error("Attachments are not available.");
        await onSendAttachment(selectedFile, trimmed, replyMessage?.id);
        setSelectedFile(null);
      } else {
        await onSend(trimmed, replyMessage?.id);
      }
      setText("");
      onCancelReply?.();
    } catch (err) {
      setSendError(err instanceof Error ? err.message : "Failed to send message.");
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  };

  if (disabled) {
    return (
      <div className="flex shrink-0 items-center justify-center gap-2 border-t border-signal-border-light bg-signal-surface-light px-2.5 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] text-xs text-gray-500 dark:border-signal-border-dark dark:bg-signal-sidebar-dark dark:text-gray-400 sm:px-4 sm:py-3">
        <Ban className="h-4 w-4 text-red-500 shrink-0" />
        <span>{disabledReason || "You cannot send messages in this conversation."}</span>
      </div>
    );
  }

  return (
    <div className="shrink-0 border-t border-signal-border-light bg-white px-2.5 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] pt-2 dark:border-signal-border-dark dark:bg-signal-sidebar-dark sm:px-4 sm:py-3">
      {sendError && (
        <div className="mb-2 text-xs text-red-600 dark:text-red-400">{sendError}</div>
      )}
      {replyMessage && (
        <div className="mb-2 flex items-center justify-between gap-3 rounded-lg bg-signal-blue/8 px-3 py-2">
          <div className="min-w-0 border-l-2 border-signal-blue pl-2">
            <p className="text-[11px] font-semibold text-signal-blue">
              Replying to {replySenderName || "message"}
            </p>
            <p className="truncate text-xs text-gray-600 dark:text-gray-300">
              {replyMessage.body || replyMessage.attachment?.filename || "Attachment"}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            aria-label="Cancel reply"
            className="shrink-0 rounded p-1 text-gray-500 hover:bg-gray-200 dark:hover:bg-signal-surface-dark"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {selectedFile && (
        <div className="mb-2 flex items-center gap-2 rounded-lg bg-signal-surface-light p-2 dark:bg-signal-surface-dark">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Attachment preview"
              className="h-12 w-12 rounded-md object-cover"
            />
          ) : (
            <Paperclip className="ml-1 h-5 w-5 shrink-0 text-signal-blue" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium">{selectedFile.name}</p>
            <p className="text-[11px] text-gray-500">
              {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
            </p>
          </div>
          <button
            type="button"
            aria-label="Remove attachment"
            onClick={() => setSelectedFile(null)}
            disabled={sending}
            className="rounded p-1 text-gray-500 hover:bg-gray-200 disabled:opacity-50 dark:hover:bg-signal-sidebar-dark"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      <div className="relative flex min-w-0 items-end gap-1.5 sm:gap-2">
        {emojiPickerOpen && (
          <div
            ref={emojiPickerRef}
            className="absolute bottom-full left-0 z-30 mb-2 w-[min(360px,calc(100vw-2.5rem))] max-w-[calc(100vw-2.5rem)]"
          >
            <EmojiPickerPanel label="Choose an emoji" onSelect={insertEmoji} />
          </div>
        )}
        <button
          ref={emojiTriggerRef}
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={sending}
          aria-label="Attach file"
          title="Attach image or file"
          className="h-10 w-10 shrink-0 rounded-full text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-signal-surface-dark"
        >
          <Paperclip className="mx-auto h-4 w-4" />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,.pdf,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              setSelectedFile(file);
              setSendError(null);
            }
            event.target.value = "";
          }}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => setEmojiPickerOpen((open) => !open)}
          disabled={sending}
          aria-label="Choose emoji"
          aria-expanded={emojiPickerOpen}
          title="Choose emoji"
          className="h-10 w-10 shrink-0 rounded-full text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-signal-surface-dark"
        >
          <Smile className="mx-auto h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1 rounded-2xl border border-signal-border-light bg-signal-surface-light px-3.5 py-2 focus-within:ring-2 focus-within:ring-signal-blue/60 dark:border-signal-border-dark dark:bg-signal-surface-dark">
          <textarea
            ref={textareaRef}
            rows={1}
            placeholder="Message"
            aria-label="Message"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (e.target.value.trim()) {
                notifyTyping();
              } else {
                stopTyping();
              }
            }}
            onBlur={stopTyping}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            className="w-full bg-transparent text-sm resize-none focus:outline-none max-h-36 leading-5"
          />
        </div>

        <button
          type="button"
          onClick={handleSubmit}
          disabled={(!text.trim() && !selectedFile) || sending}
          aria-label="Send message"
          className="h-10 w-10 rounded-full bg-signal-blue text-white flex items-center justify-center hover:bg-signal-blue-hover disabled:opacity-40 disabled:cursor-not-allowed transition shrink-0"
        >
          {sending ? (
            <span className="h-4 w-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </button>
      </div>
    </div>
  );
}
