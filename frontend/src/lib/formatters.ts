import { API_BASE_URL } from "@/lib/api";
import type { Conversation, ConversationMember } from "@/types";

const DATE_LOCALE = "en-US";

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function resolveMediaUrl(pathOrUrl: string | null | undefined): string | null {
  if (!pathOrUrl) return null;
  if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) {
    return pathOrUrl;
  }
  const backendOrigin = API_BASE_URL.replace(/\/api\/v1\/?$/, "");
  return `${backendOrigin}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
}

export function formatRelativeDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  return date.toLocaleDateString(DATE_LOCALE, { month: "short", day: "numeric" });
}

export function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString(DATE_LOCALE, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function isSameDay(aIso: string, bIso: string): boolean {
  const a = new Date(aIso);
  const b = new Date(bIso);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function formatDateDivider(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (isSameDay(date.toISOString(), now.toISOString())) return "Today";
  if (isSameDay(date.toISOString(), yesterday.toISOString())) return "Yesterday";
  return date.toLocaleDateString(DATE_LOCALE, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

export function formatConversationTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  if (isSameDay(date.toISOString(), now.toISOString())) {
    return formatMessageTime(iso);
  }
  const diffDays = Math.floor((now.getTime() - date.getTime()) / 86400000);
  if (diffDays < 7) {
    return date.toLocaleDateString(DATE_LOCALE, { weekday: "short" });
  }
  return date.toLocaleDateString(DATE_LOCALE, {
    month: "short",
    day: "numeric",
  });
}

export function getDirectPeer(
  conv: Conversation,
  currentUserId: string
): ConversationMember | null {
  if (conv.type !== "direct") return null;
  return conv.members.find((m) => m.user_id !== currentUserId) ?? null;
}

export function getConversationDisplay(
  conv: Conversation,
  currentUserId: string
): {
  name: string;
  avatarUrl: string | null;
  avatarColor: string;
  isOnline: boolean;
  subtitle: string;
} {
  if (conv.type === "direct") {
    const peer = getDirectPeer(conv, currentUserId);
    if (!peer) {
      return {
        name: "Deleted User",
        avatarUrl: null,
        avatarColor: "#6B7280",
        isOnline: false,
        subtitle: "",
      };
    }
    const name = peer.nickname || peer.user.display_name;
    let subtitle = peer.user.phone_number;
    if (peer.is_online) {
      subtitle = "Online";
    } else if (peer.user.last_seen_at) {
      subtitle = `Last seen ${formatRelativeDateTime(peer.user.last_seen_at)}`;
    }
    return {
      name,
      avatarUrl: peer.user.avatar_url,
      avatarColor: peer.user.avatar_color,
      isOnline: peer.is_online,
      subtitle,
    };
  }
  return {
    name: conv.title || "Untitled Group",
    avatarUrl: conv.avatar_url,
    avatarColor: "#3A76F0",
    isOnline: false,
    subtitle: `${conv.members.length} members`,
  };
}
