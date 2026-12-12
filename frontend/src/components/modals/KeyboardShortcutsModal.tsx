"use client";

import { X } from "lucide-react";
import { ModalBackdrop } from "@/components/ui/ModalBackdrop";

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  ["Alt + Shift + S", "Search conversations"],
  ["Alt + Shift + C", "Start a new chat"],
  ["Alt + Shift + G", "Create a group"],
  ["Escape", "Close the topmost dialog or drawer"],
] as const;

export function KeyboardShortcutsModal({
  isOpen,
  onClose,
}: KeyboardShortcutsModalProps) {
  if (!isOpen) return null;

  return (
    <ModalBackdrop
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="keyboard-shortcuts-title"
      onClose={onClose}
    >
      <section className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-signal-border-light dark:border-signal-border-dark bg-white dark:bg-signal-sidebar-dark shadow-xl">
        <header className="flex items-center justify-between border-b border-signal-border-light dark:border-signal-border-dark px-5 py-4">
          <h2 id="keyboard-shortcuts-title" className="text-base font-semibold">
            Keyboard shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        <ul className="space-y-2 p-5">
          {SHORTCUTS.map(([keys, description]) => (
            <li
              key={keys}
              className="flex items-center justify-between gap-4 rounded-xl px-3 py-2.5 hover:bg-signal-surface-light dark:hover:bg-signal-surface-dark"
            >
              <span className="text-sm">{description}</span>
              <kbd className="shrink-0 rounded-md border border-signal-border-light dark:border-signal-border-dark bg-signal-surface-light dark:bg-signal-surface-dark px-2 py-1 text-[11px] font-medium text-gray-600 dark:text-gray-300">
                {keys}
              </kbd>
            </li>
          ))}
        </ul>
      </section>
    </ModalBackdrop>
  );
}
