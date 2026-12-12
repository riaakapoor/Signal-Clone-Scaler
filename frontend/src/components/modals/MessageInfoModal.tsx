"use client";

import { useEffect, useRef, useState } from "react";
import { Check, CheckCheck, Clock, X } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { ModalBackdrop } from "@/components/ui/ModalBackdrop";
import { ApiError, conversationsApi } from "@/lib/api";
import { formatMessageTime } from "@/lib/formatters";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";
import type { MessageItem, MessageReceiptDetail } from "@/types";

interface MessageInfoModalProps {
  message: MessageItem | null;
  onClose: () => void;
}

export function MessageInfoModal({ message, onClose }: MessageInfoModalProps) {
  const accessToken = useAuthStore((s) => s.accessToken);
  const receiptUpdateVersion = useChatStore(
    (s) => s.receiptUpdateVersions[message?.id ?? ""] ?? 0
  );
  const [receipts, setReceipts] = useState<MessageReceiptDetail[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    if (!message || !accessToken) {
      setReceipts([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    conversationsApi
      .getMessageReceipts(accessToken, message.id)
      .then((nextReceipts) => {
        if (requestId === requestIdRef.current) setReceipts(nextReceipts);
      })
      .catch((err) => {
        if (requestId === requestIdRef.current) {
          setError(err instanceof ApiError ? err.detail : "Failed to load receipt info.");
        }
      })
      .finally(() => {
        if (requestId === requestIdRef.current) setLoading(false);
      });

    return () => {
      requestIdRef.current += 1;
    };
  }, [message?.id, accessToken, receiptUpdateVersion]);

  if (!message) return null;

  const readBy = receipts.filter((r) => r.read_at !== null);
  const deliveredOnly = receipts.filter(
    (r) => r.read_at === null && r.delivered_at !== null
  );
  const pending = receipts.filter(
    (r) => r.read_at === null && r.delivered_at === null
  );

  return (
    <ModalBackdrop
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Message Info"
      onClose={onClose}
    >
      <div className="w-full max-w-md max-h-[calc(100dvh-2rem)] rounded-2xl bg-white dark:bg-signal-sidebar-dark border border-signal-border-light dark:border-signal-border-dark shadow-xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-signal-border-light dark:border-signal-border-dark flex items-center justify-between">
          <h2 className="text-base font-semibold">Message Info</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close message info"
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {/* Message Preview */}
          <div className="rounded-xl bg-signal-blue text-white px-3.5 py-2.5 text-sm">
            <p className="whitespace-pre-wrap break-words">{message.body}</p>
            <div className="text-[10px] text-blue-100 mt-1 text-right">
              Sent {formatMessageTime(message.created_at)}
            </div>
          </div>

          {loading ? (
            <p className="text-xs text-gray-500 text-center py-6">
              Loading delivery receipts...
            </p>
          ) : error ? (
            <p className="text-xs text-red-500 text-center py-4">{error}</p>
          ) : (
            <div className="space-y-4">
              {/* Read By */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-signal-blue">
                  <CheckCheck className="h-4 w-4" />
                  <span>Read by ({readBy.length})</span>
                </div>
                {readBy.length === 0 ? (
                  <p className="text-xs text-gray-400 pl-5">No read receipts yet</p>
                ) : (
                  <div className="space-y-2">
                    {readBy.map((r) => (
                      <div
                        key={r.recipient_id}
                        className="flex items-center justify-between gap-2 pl-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            name={r.user.display_name}
                            avatarUrl={r.user.avatar_url}
                            color={r.user.avatar_color}
                            size="sm"
                          />
                          <span className="text-xs font-medium truncate">
                            {r.user.display_name}
                          </span>
                        </div>
                        <span className="text-[11px] text-gray-500 shrink-0">
                          {r.read_at ? formatMessageTime(r.read_at) : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Delivered To */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-600 dark:text-gray-300">
                  <Check className="h-4 w-4" />
                  <span>Delivered to ({deliveredOnly.length})</span>
                </div>
                {deliveredOnly.length === 0 ? (
                  <p className="text-xs text-gray-400 pl-5">None pending read</p>
                ) : (
                  <div className="space-y-2">
                    {deliveredOnly.map((r) => (
                      <div
                        key={r.recipient_id}
                        className="flex items-center justify-between gap-2 pl-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            name={r.user.display_name}
                            avatarUrl={r.user.avatar_url}
                            color={r.user.avatar_color}
                            size="sm"
                          />
                          <span className="text-xs font-medium truncate">
                            {r.user.display_name}
                          </span>
                        </div>
                        <span className="text-[11px] text-gray-500 shrink-0">
                          {r.delivered_at ? formatMessageTime(r.delivered_at) : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Pending */}
              {pending.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-400">
                    <Clock className="h-3.5 w-3.5" />
                    <span>Sent ({pending.length})</span>
                  </div>
                  <div className="space-y-2">
                    {pending.map((r) => (
                      <div
                        key={r.recipient_id}
                        className="flex items-center gap-2.5 pl-2"
                      >
                        <Avatar
                          name={r.user.display_name}
                          avatarUrl={r.user.avatar_url}
                          color={r.user.avatar_color}
                          size="sm"
                        />
                        <span className="text-xs text-gray-500 truncate">
                          {r.user.display_name}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </ModalBackdrop>
  );
}
