import type { NotificationPreviewMode } from "@/types";

export interface NotificationContent {
  title: string;
  body: string;
}

export function formatNotificationContent(
  previewMode: NotificationPreviewMode,
  senderName: string,
  conversationTitle: string | null,
  messageBody: string | null
): NotificationContent {
  if (previewMode === "none") {
    return { title: "Private Messenger", body: "New message" };
  }
  const sourceTitle = conversationTitle
    ? `${senderName} in ${conversationTitle}`
    : senderName;
  if (previewMode === "name_only") {
    return { title: sourceTitle, body: "New message" };
  }
  return {
    title: sourceTitle,
    body: messageBody || "Sent a message",
  };
}

export function isConversationMuted(mutedUntil: string | null): boolean {
  if (!mutedUntil) return false;
  const expiry = new Date(mutedUntil).getTime();
  return !Number.isNaN(expiry) && expiry > Date.now();
}

export function playNotificationChime(): void {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
    osc.onended = () => {
      ctx.close().catch(() => {});
    };
  } catch {
    // Browser autoplay policies may block audio prior to user gesture
  }
}

export function getBrowserNotificationPermission():
  | NotificationPermission
  | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<
  NotificationPermission | "unsupported"
> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  if (Notification.permission === "granted" || Notification.permission === "denied") {
    return Notification.permission;
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function triggerBrowserNotification(
  content: NotificationContent,
  tag: string,
  onClick?: () => void
): void {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  try {
    const notif = new Notification(content.title, {
      body: content.body,
      tag,
      silent: true,
    });
    notif.onclick = () => {
      window.focus();
      onClick?.();
      notif.close();
    };
  } catch {
    // Ignore environments that restrict Notification constructor
  }
}
