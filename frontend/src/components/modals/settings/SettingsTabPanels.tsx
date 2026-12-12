"use client";

import type { ChangeEvent, FormEvent, RefObject } from "react";
import { Camera, Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { formatRelativeDateTime } from "@/lib/formatters";
import type {
  NotificationPreviewMode,
  SessionInfo,
  ThemeMode,
  UserProfile,
  UserUpdateInput,
} from "@/types";

export type SettingsTab =
  | "profile"
  | "appearance"
  | "privacy"
  | "notifications"
  | "devices";

const DISAPPEARING_OPTIONS = [
  { label: "Off", value: 0 },
  { label: "30 seconds", value: 30 },
  { label: "5 minutes", value: 300 },
  { label: "1 hour", value: 3600 },
  { label: "24 hours", value: 86400 },
  { label: "7 days", value: 604800 },
];

const fieldClass =
  "w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-signal-surface-dark border border-signal-border-light dark:border-signal-border-dark";
const preferenceClass =
  "flex items-center justify-between gap-4 p-3 rounded-xl border border-signal-border-light dark:border-signal-border-dark";

interface ProfileSettingsPanelProps {
  user: UserProfile;
  displayName: string;
  username: string;
  bio: string;
  saving: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onDisplayNameChange: (value: string) => void;
  onUsernameChange: (value: string) => void;
  onBioChange: (value: string) => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onAvatarChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onRemoveAvatar: () => void;
}

export function ProfileSettingsPanel({
  user,
  displayName,
  username,
  bio,
  saving,
  fileInputRef,
  onDisplayNameChange,
  onUsernameChange,
  onBioChange,
  onSave,
  onAvatarChange,
  onRemoveAvatar,
}: ProfileSettingsPanelProps) {
  return (
    <form onSubmit={onSave} className="space-y-5">
      <div className="flex items-center gap-4">
        <Avatar
          name={user.display_name}
          avatarUrl={user.avatar_url}
          color={user.avatar_color}
          size="xl"
        />
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-signal-blue text-white hover:bg-signal-blue-hover disabled:opacity-50 transition"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Upload Photo</span>
            </button>
            {user.avatar_url && (
              <button
                type="button"
                disabled={saving}
                onClick={onRemoveAvatar}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-signal-border-light dark:border-signal-border-dark hover:bg-gray-100 dark:hover:bg-signal-surface-dark disabled:opacity-50 transition"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove</span>
              </button>
            )}
          </div>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            PNG, JPEG, WEBP, or GIF up to 5 MB.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={onAvatarChange}
            className="hidden"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
          Phone Number
        </label>
        <input
          type="text"
          value={user.phone_number}
          disabled
          className={`${fieldClass} bg-gray-100 dark:bg-signal-surface-dark/60 text-gray-500 cursor-not-allowed`}
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
          Display Name
        </label>
        <input
          type="text"
          required
          maxLength={100}
          value={displayName}
          onChange={(event) => onDisplayNameChange(event.target.value)}
          className={`${fieldClass} focus:outline-none focus:ring-2 focus:ring-signal-blue`}
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
          Username (optional)
        </label>
        <div className="relative">
          <span className="absolute left-3 top-2 text-sm text-gray-400">@</span>
          <input
            type="text"
            maxLength={30}
            placeholder="username"
            value={username}
            onChange={(event) => onUsernameChange(event.target.value)}
            className={`pl-7 ${fieldClass} focus:outline-none focus:ring-2 focus:ring-signal-blue`}
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
          About / Bio
        </label>
        <textarea
          rows={2}
          maxLength={255}
          placeholder="Write a short status or bio..."
          value={bio}
          onChange={(event) => onBioChange(event.target.value)}
          className={`${fieldClass} focus:outline-none focus:ring-2 focus:ring-signal-blue resize-none`}
        />
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 rounded-lg text-sm font-medium bg-signal-blue text-white hover:bg-signal-blue-hover disabled:opacity-50 transition"
        >
          {saving ? "Saving..." : "Save Profile"}
        </button>
      </div>
    </form>
  );
}

export function AppearanceSettingsPanel({
  theme,
  onThemeChange,
}: {
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
}) {
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 dark:text-gray-400">
        Choose how this app looks on your account.
      </p>
      <div className="grid grid-cols-3 gap-3">
        {(["light", "dark", "system"] as ThemeMode[]).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => onThemeChange(mode)}
            className={`p-3 rounded-xl border text-left capitalize transition ${
              theme === mode
                ? "border-signal-blue bg-signal-blue/10 text-signal-blue font-semibold"
                : "border-signal-border-light dark:border-signal-border-dark hover:bg-gray-50 dark:hover:bg-signal-surface-dark"
            }`}
          >
            <div className="text-sm">{mode}</div>
            <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
              {mode === "system" ? "Match OS" : `${mode} palette`}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

export function PrivacySettingsPanel({
  user,
  onUpdate,
}: {
  user: UserProfile;
  onUpdate: (updates: UserUpdateInput) => void;
}) {
  return (
    <div className="space-y-4">
      <label className={`${preferenceClass} cursor-pointer`}>
        <div>
          <div className="text-sm font-medium">Read Receipts</div>
          <div className="text-xs text-gray-500 dark:text-gray-400">
            If disabled, you won&apos;t send read receipts to others.
          </div>
        </div>
        <input
          type="checkbox"
          checked={user.read_receipts_enabled}
          onChange={(event) =>
            onUpdate({ read_receipts_enabled: event.target.checked })
          }
          className="h-4 w-4 accent-signal-blue"
        />
      </label>

      <label className={`${preferenceClass} cursor-pointer`}>
        <div>
          <div className="text-sm font-medium">Typing Indicators</div>
          <div className="text-xs text-gray-500 dark:text-gray-400">
            See and share when someone is typing a message.
          </div>
        </div>
        <input
          type="checkbox"
          checked={user.typing_indicators_enabled}
          onChange={(event) =>
            onUpdate({ typing_indicators_enabled: event.target.checked })
          }
          className="h-4 w-4 accent-signal-blue"
        />
      </label>

      <div className="p-3 rounded-xl border border-signal-border-light dark:border-signal-border-dark">
        <div className="text-sm font-medium mb-1">
          Default Disappearing Messages Timer
        </div>
        <select
          value={user.default_disappearing_seconds}
          onChange={(event) =>
            onUpdate({ default_disappearing_seconds: Number(event.target.value) })
          }
          className={`mt-1 ${fieldClass}`}
        >
          {DISAPPEARING_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export function NotificationsSettingsPanel({
  user,
  browserPermission,
  onUpdate,
  onRequestPermission,
}: {
  user: UserProfile;
  browserPermission: NotificationPermission | "unsupported";
  onUpdate: (updates: UserUpdateInput) => void;
  onRequestPermission: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="p-3 rounded-xl border border-signal-border-light dark:border-signal-border-dark flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-medium">Browser Desktop Permission</div>
          <div className="text-xs text-gray-500 dark:text-gray-400">
            Status:{" "}
            <span className="font-semibold capitalize">{browserPermission}</span>
          </div>
        </div>
        {browserPermission === "default" && (
          <button
            type="button"
            onClick={onRequestPermission}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-signal-blue text-white hover:bg-signal-blue-hover transition shrink-0"
          >
            Allow Notifications
          </button>
        )}
      </div>

      <label className={`${preferenceClass} cursor-pointer`}>
        <div>
          <div className="text-sm font-medium">Desktop Notifications</div>
          <div className="text-xs text-gray-500 dark:text-gray-400">
            Show alerts for incoming messages.
          </div>
        </div>
        <input
          type="checkbox"
          checked={user.notifications_enabled}
          onChange={(event) => onUpdate({ notifications_enabled: event.target.checked })}
          className="h-4 w-4 accent-signal-blue"
        />
      </label>

      <label className={`${preferenceClass} cursor-pointer`}>
        <div>
          <div className="text-sm font-medium">Message Sounds</div>
          <div className="text-xs text-gray-500 dark:text-gray-400">
            Play a subtle sound on incoming messages.
          </div>
        </div>
        <input
          type="checkbox"
          checked={user.sound_enabled}
          onChange={(event) => onUpdate({ sound_enabled: event.target.checked })}
          className="h-4 w-4 accent-signal-blue"
        />
      </label>

      <div className="p-3 rounded-xl border border-signal-border-light dark:border-signal-border-dark">
        <div className="text-sm font-medium mb-1">Show in Notifications</div>
        <select
          value={user.notification_preview}
          onChange={(event) =>
            onUpdate({
              notification_preview: event.target.value as NotificationPreviewMode,
            })
          }
          className={`mt-1 ${fieldClass}`}
        >
          <option value="full">Name and message</option>
          <option value="name_only">Name only</option>
          <option value="none">No name or message</option>
        </select>
      </div>
    </div>
  );
}

export function LinkedDevicesPanel({
  sessions,
  onRevokeSession,
}: {
  sessions: SessionInfo[];
  onRevokeSession: (session: SessionInfo) => void;
}) {
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 dark:text-gray-400">
        Signed-in sessions for this account. QR pairing and device-to-device linking are not implemented.
      </p>
      <div className="space-y-2">
        {sessions.map((session) => (
          <div
            key={session.id}
            className="flex items-center justify-between gap-3 p-3 rounded-xl border border-signal-border-light dark:border-signal-border-dark"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium truncate">
                  {session.device_name}
                </span>
                {session.is_current && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-signal-blue/15 text-signal-blue">
                    This device
                  </span>
                )}
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Last active {formatRelativeDateTime(session.last_active_at)}
                {session.ip_address ? ` • ${session.ip_address}` : ""}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onRevokeSession(session)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition shrink-0"
            >
              {session.is_current ? "Sign Out" : "Unlink"}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
