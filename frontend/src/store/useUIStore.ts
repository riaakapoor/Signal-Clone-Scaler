import { create } from "zustand";
import type { ThemeMode } from "@/types";

interface UIState {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
}

export const useUIStore = create<UIState>((set, get) => {
  let colorScheme: MediaQueryList | null = null;

  const handleSystemThemeChange = (event: MediaQueryListEvent) => {
    if (get().theme === "system" && typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", event.matches);
    }
  };

  return {
    theme: "system",
    setTheme: (theme) => {
      set({ theme });
      if (typeof window === "undefined" || typeof document === "undefined") return;

      colorScheme ??= window.matchMedia("(prefers-color-scheme: dark)");
      const isDark = theme === "dark" || (theme === "system" && colorScheme.matches);
      document.documentElement.classList.toggle("dark", isDark);
      colorScheme.removeEventListener("change", handleSystemThemeChange);
      colorScheme.addEventListener("change", handleSystemThemeChange);
    },
  };
});
