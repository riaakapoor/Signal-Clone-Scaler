import { useEffect } from "react";

interface ChatKeyboardShortcutsOptions {
  onSearch: () => void;
  onNewChat: () => void;
  onNewGroup: () => void;
  onEscape: () => boolean;
}

export function useChatKeyboardShortcuts({
  onSearch,
  onNewChat,
  onNewGroup,
  onEscape,
}: ChatKeyboardShortcutsOptions): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (onEscape()) event.preventDefault();
        return;
      }

      if (
        event.isComposing ||
        isTypingTarget(event.target) ||
        isTypingTarget(document.activeElement) ||
        !event.altKey ||
        !event.shiftKey ||
        event.ctrlKey ||
        event.metaKey
      ) {
        return;
      }

      const key = event.key.toLowerCase();
      const action =
        key === "s"
          ? onSearch
          : key === "c"
            ? onNewChat
            : key === "g"
              ? onNewGroup
              : null;
      if (!action) return;

      event.preventDefault();
      action();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onSearch, onNewChat, onNewGroup, onEscape]);
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target.isContentEditable ||
    target.closest('[contenteditable="true"], [contenteditable=""]') !== null
  );
}
