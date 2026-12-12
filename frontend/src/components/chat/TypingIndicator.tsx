"use client";

interface TypingIndicatorProps {
  names: string[];
}

export function TypingIndicator({ names }: TypingIndicatorProps) {
  if (names.length === 0) return null;

  const label =
    names.length === 1
      ? `${names[0]} is typing`
      : names.length === 2
      ? `${names[0]} and ${names[1]} are typing`
      : `${names[0]} and ${names.length - 1} others are typing`;

  return (
    <div className="flex items-center gap-2 px-1 py-1.5" aria-live="polite">
      <div className="inline-flex items-center gap-1 rounded-2xl rounded-bl-sm px-3.5 py-2.5 bg-signal-bubble-in-light dark:bg-signal-bubble-in-dark">
        <span className="h-1.5 w-1.5 rounded-full bg-gray-500 dark:bg-gray-300 animate-bounce [animation-delay:-0.25s]" />
        <span className="h-1.5 w-1.5 rounded-full bg-gray-500 dark:bg-gray-300 animate-bounce [animation-delay:-0.12s]" />
        <span className="h-1.5 w-1.5 rounded-full bg-gray-500 dark:bg-gray-300 animate-bounce" />
      </div>
      <span className="text-[11px] text-gray-500 dark:text-gray-400">{label}</span>
    </div>
  );
}
