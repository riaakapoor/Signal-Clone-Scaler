"use client";

import { CircleDashed, Phone, Video, X } from "lucide-react";
import { ModalBackdrop } from "@/components/ui/ModalBackdrop";

export type PreviewFeature = "voice" | "video" | "stories";

interface FeaturePreviewModalProps {
  feature: PreviewFeature | null;
  onClose: () => void;
}

const PREVIEW_CONTENT: Record<
  PreviewFeature,
  { title: string; description: string; icon: typeof Phone }
> = {
  voice: {
    title: "Voice calls",
    description:
      "Voice calling is not implemented. This preview does not start a call or request microphone access.",
    icon: Phone,
  },
  video: {
    title: "Video calls",
    description:
      "Video calling is not implemented. This preview does not start a call or request camera access.",
    icon: Video,
  },
  stories: {
    title: "Stories",
    description:
      "Stories are not implemented. This preview does not publish or load story content.",
    icon: CircleDashed,
  },
};

export function FeaturePreviewModal({
  feature,
  onClose,
}: FeaturePreviewModalProps) {
  if (!feature) return null;

  const preview = PREVIEW_CONTENT[feature];
  const Icon = preview.icon;

  return (
    <ModalBackdrop
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feature-preview-title"
      onClose={onClose}
    >
      <section className="w-full max-w-sm overflow-hidden rounded-2xl border border-signal-border-light dark:border-signal-border-dark bg-white dark:bg-signal-sidebar-dark shadow-xl">
        <header className="flex items-center justify-between border-b border-signal-border-light dark:border-signal-border-dark px-5 py-4">
          <h2 id="feature-preview-title" className="text-base font-semibold">
            {preview.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-signal-surface-dark"
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="flex flex-col items-center px-6 py-8 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-signal-blue/10 text-signal-blue">
            <Icon className="h-7 w-7" aria-hidden="true" />
          </div>
          <span className="rounded-full bg-signal-blue/10 px-3 py-1 text-xs font-semibold text-signal-blue">
            Coming Soon
          </span>
          <p className="mt-4 text-sm leading-6 text-gray-600 dark:text-gray-300">
            {preview.description}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="mt-6 rounded-xl bg-signal-blue px-4 py-2 text-sm font-semibold text-white transition hover:bg-signal-blue-hover"
          >
            Got it
          </button>
        </div>
      </section>
    </ModalBackdrop>
  );
}
