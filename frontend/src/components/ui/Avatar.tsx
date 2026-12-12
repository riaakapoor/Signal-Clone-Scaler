"use client";

import { useState } from "react";
import { getInitials, resolveMediaUrl } from "@/lib/formatters";

interface AvatarProps {
  name: string;
  avatarUrl?: string | null;
  color?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  online?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps["size"]>, string> = {
  xs: "h-6 w-6 text-[10px]",
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-12 w-12 text-base",
  xl: "h-20 w-20 text-2xl",
};

export function Avatar({
  name,
  avatarUrl,
  color = "#3A76F0",
  size = "md",
  online = false,
  className = "",
}: AvatarProps) {
  const [imgError, setImgError] = useState(false);
  const resolved = resolveMediaUrl(avatarUrl);

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {resolved && !imgError ? (
        <img
          src={resolved}
          alt={name}
          onError={() => setImgError(true)}
          className={`${SIZE_CLASSES[size]} rounded-full object-cover border border-black/5 dark:border-white/10`}
        />
      ) : (
        <div
          style={{ backgroundColor: color }}
          className={`${SIZE_CLASSES[size]} rounded-full flex items-center justify-center font-semibold text-white select-none`}
        >
          {getInitials(name)}
        </div>
      )}
      {online && (
        <span
          aria-label="Online"
          className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-signal-sidebar-dark"
        />
      )}
    </div>
  );
}
