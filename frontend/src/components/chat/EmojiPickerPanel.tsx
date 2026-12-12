"use client";

import EmojiPicker, {
  Categories,
  EmojiStyle,
  Theme,
} from "emoji-picker-react";
import { useUIStore } from "@/store/useUIStore";

interface EmojiPickerPanelProps {
  label: string;
  onSelect: (emoji: string) => void;
}

const categories = [
  Categories.SMILEYS_PEOPLE,
  Categories.ANIMALS_NATURE,
  Categories.FOOD_DRINK,
  Categories.TRAVEL_PLACES,
  Categories.ACTIVITIES,
  Categories.OBJECTS,
  Categories.SYMBOLS,
  Categories.FLAGS,
];

export function EmojiPickerPanel({ label, onSelect }: EmojiPickerPanelProps) {
  const themeMode = useUIStore((state) => state.theme);
  const theme =
    themeMode === "dark"
      ? Theme.DARK
      : themeMode === "light"
        ? Theme.LIGHT
        : Theme.AUTO;

  return (
    <div
      role="group"
      aria-label={label}
      className="w-full overflow-hidden rounded-xl border border-signal-border-light bg-white shadow-lg dark:border-signal-border-dark dark:bg-signal-sidebar-dark"
    >
      <EmojiPicker
        width="100%"
        height="min(360px, 60dvh)"
        theme={theme}
        emojiStyle={EmojiStyle.NATIVE}
        categories={categories}
        searchPlaceholder="Search emojis"
        searchLabel="Search emojis"
        previewConfig={{ showPreview: false }}
        onEmojiClick={({ emoji }) => onSelect(emoji)}
      />
    </div>
  );
}
