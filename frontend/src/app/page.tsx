"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AppBrandMark } from "@/components/branding/AppBrandMark";
import { useAuthStore } from "@/store/useAuthStore";

export default function HomePage() {
  const router = useRouter();
  const { hydrateSession } = useAuthStore();

  useEffect(() => {
    hydrateSession().then((authenticated) => {
      router.replace(authenticated ? "/chat" : "/auth");
    });
  }, [hydrateSession, router]);

  return (
    <main className="min-h-[100dvh] flex flex-col items-center justify-center gap-3 bg-signal-surface-light dark:bg-signal-canvas-dark">
      <AppBrandMark className="h-12 w-12 shadow-sm" />
      <p className="text-sm text-gray-500 dark:text-gray-400">Loading your chats...</p>
    </main>
  );
}
