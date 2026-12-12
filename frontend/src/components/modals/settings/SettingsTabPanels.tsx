"use client";

import type { ChangeEvent, FormEvent, RefObject } from "react";
import { useState } from "react";
import { ApiError, contactsApi } from "@/lib/api";
import { Camera, ChevronDown, ChevronRight, Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { formatRelativeDateTime } from "@/lib/formatters";
import type {
  ContactItem,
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
  | "devices"
  | "help";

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
  accessToken,
  onUpdate,
}: {
  user: UserProfile;
  accessToken: string | null;
  onUpdate: (updates: UserUpdateInput) => void;
}) {
  const [phoneSettingsOpen, setPhoneSettingsOpen] = useState(false);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-signal-border-light dark:border-signal-border-dark overflow-hidden">
        <button
          type="button"
          aria-expanded={phoneSettingsOpen}
          onClick={() => setPhoneSettingsOpen((open) => !open)}
          className="w-full flex items-center justify-between gap-3 p-3 text-left hover:bg-gray-50 dark:hover:bg-signal-surface-dark transition"
        >
          <span>
            <span className="block text-sm font-medium">Phone Number</span>
            <span className="block text-xs text-gray-500 dark:text-gray-400">
              {user.phone_number}
            </span>
          </span>
          {phoneSettingsOpen ? (
            <ChevronDown className="h-4 w-4 shrink-0" />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0" />
          )}
        </button>
        {phoneSettingsOpen && (
          <div className="space-y-3 border-t border-signal-border-light dark:border-signal-border-dark p-3">
            <label className={`${preferenceClass} flex-wrap`}>
              <span>
                <span className="block text-sm font-medium">Who can see my number?</span>
                <span className="block text-xs text-gray-500 dark:text-gray-400">
                  Your number is hidden from public profiles when set to Nobody.
                </span>
              </span>
              <select
                aria-label="Who can see my number?"
                value={user.phone_number_visibility}
                onChange={(event) =>
                  onUpdate({
                    phone_number_visibility: event.target.value as
                      | "everybody"
                      | "nobody",
                  })
                }
                className={fieldClass}
              >
                <option value="everybody">Everybody</option>
                <option value="nobody">Nobody</option>
              </select>
            </label>
            <label className={`${preferenceClass} flex-wrap`}>
              <span>
                <span className="block text-sm font-medium">
                  Who can find me by my number?
                </span>
                <span className="block text-xs text-gray-500 dark:text-gray-400">
                  People can still find you by username or display name.
                </span>
              </span>
              <select
                aria-label="Who can find me by my number?"
                value={user.phone_number_discoverability}
                onChange={(event) =>
                  onUpdate({
                    phone_number_discoverability: event.target.value as
                      | "everybody"
                      | "nobody",
                  })
                }
                className={fieldClass}
              >
                <option value="everybody">Everybody</option>
                <option value="nobody">Nobody</option>
              </select>
            </label>
          </div>
        )}
      </div>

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

      <div className="space-y-3 rounded-xl border border-signal-border-light dark:border-signal-border-dark p-3">
        <div>
          <h4 className="text-sm font-semibold">App Security</h4>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            These preferences are saved to your account. This browser app cannot
            enforce device-level locking or screenshot protection.
          </p>
        </div>
        <AppSecurityToggle
          label="Screen Lock"
          description="Save your preference for an app screen lock."
          checked={user.screen_lock_enabled}
          onChange={(checked) => onUpdate({ screen_lock_enabled: checked })}
        />
        <AppSecurityToggle
          label="Screen Security"
          description="Save your preference for screen privacy."
          checked={user.screen_security_enabled}
          onChange={(checked) => onUpdate({ screen_security_enabled: checked })}
        />
      </div>

      <BlockedContactsSettingsPanel accessToken={accessToken} />
    </div>
  );
}

function AppSecurityToggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className={preferenceClass}>
      <div>
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs text-gray-500 dark:text-gray-400">{description}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-semibold transition ${
          checked
            ? "bg-signal-blue/15 text-signal-blue"
            : "bg-gray-100 text-gray-600 dark:bg-signal-surface-dark dark:text-gray-300"
        }`}
      >
        <span>{checked ? "ON" : "OFF"}</span>
        <span
          aria-hidden="true"
          className={`h-3 w-3 rounded-full ${checked ? "bg-signal-blue" : "bg-gray-400"}`}
        />
      </button>
    </div>
  );
}

function BlockedContactsSettingsPanel({
  accessToken,
}: {
  accessToken: string | null;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [blockedContacts, setBlockedContacts] = useState<ContactItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadBlockedContacts = async () => {
    if (!accessToken) {
      setErrorMessage("Sign in again to view blocked contacts.");
      return;
    }

    setIsOpen(true);
    setLoading(true);
    setErrorMessage(null);
    try {
      const contacts = await contactsApi.list(accessToken);
      setBlockedContacts(contacts.filter((contact) => contact.is_blocked));
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError ? error.detail : "Failed to load blocked contacts."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleToggle = () => {
    if (isOpen) {
      setIsOpen(false);
      setErrorMessage(null);
      return;
    }
    void loadBlockedContacts();
  };

  const handleUnblock = async (contact: ContactItem) => {
    if (!accessToken) return;
    setErrorMessage(null);
    try {
      await contactsApi.update(accessToken, contact.contact_user_id, {
        is_blocked: false,
      });
      setBlockedContacts((current) =>
        current.filter((item) => item.contact_user_id !== contact.contact_user_id)
      );
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError ? error.detail : "Failed to unblock contact."
      );
    }
  };

  return (
    <section className="rounded-xl border border-signal-border-light dark:border-signal-border-dark overflow-hidden">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={handleToggle}
        className="w-full flex items-center justify-between gap-3 p-3 text-left hover:bg-gray-50 dark:hover:bg-signal-surface-dark transition"
      >
        <span>
          <span className="block text-sm font-medium">Blocked Contacts</span>
          <span className="block text-xs text-gray-500 dark:text-gray-400">
            View and unblock people you have blocked.
          </span>
        </span>
        {isOpen ? (
          <ChevronDown className="h-4 w-4 shrink-0" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0" />
        )}
      </button>
      {isOpen && (
        <div className="space-y-2 border-t border-signal-border-light dark:border-signal-border-dark p-3">
          {errorMessage && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400">
              {errorMessage}
            </p>
          )}
          {loading ? (
            <p className="text-xs text-gray-500 dark:text-gray-400">Loading blocked contacts...</p>
          ) : blockedContacts.length === 0 ? (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              You have no blocked contacts.
            </p>
          ) : (
            blockedContacts.map((contact) => (
              <div
                key={contact.contact_user_id}
                className="flex items-center justify-between gap-3 rounded-lg bg-gray-50 dark:bg-signal-surface-dark p-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {contact.nickname || contact.user.display_name}
                  </p>
                  {contact.user.username && (
                    <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                      @{contact.user.username}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleUnblock(contact)}
                  className="shrink-0 rounded-lg border border-signal-border-light dark:border-signal-border-dark px-3 py-1.5 text-xs font-medium text-signal-blue hover:bg-signal-blue/10 transition"
                >
                  Unblock
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </section>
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

export function HelpSettingsPanel({ onInvite }: { onInvite: () => void }) {
  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <h4 className="text-sm font-semibold">Frequently Asked Questions</h4>
        <div className="space-y-3">
          <article className="rounded-xl border border-signal-border-light dark:border-signal-border-dark p-3">
            <h5 className="text-sm font-medium">How do I verify my account?</h5>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              OTP delivery is mocked in development. The code appears in the
              request response and backend console; no SMS is sent.
            </p>
          </article>
          <article className="rounded-xl border border-signal-border-light dark:border-signal-border-dark p-3">
            <h5 className="text-sm font-medium">Are my messages end-to-end encrypted?</h5>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              No. This educational clone does not implement end-to-end encryption.
            </p>
          </article>
          <article className="rounded-xl border border-signal-border-light dark:border-signal-border-dark p-3">
            <h5 className="text-sm font-medium">What do Screen Lock and Screen Security do?</h5>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              They save account preferences only. This browser app cannot lock
              your device or guarantee screenshot protection.
            </p>
          </article>
          <article className="rounded-xl border border-signal-border-light dark:border-signal-border-dark p-3">
            <h5 className="text-sm font-medium">How can I unblock someone?</h5>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Open Settings, choose Privacy, expand Blocked Contacts, then select
              Unblock beside the person.
            </p>
          </article>
        </div>
      </section>
      <section className="rounded-xl border border-signal-border-light dark:border-signal-border-dark p-3">
        <h4 className="text-sm font-semibold">Invite Friends</h4>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Share this app link with someone you would like to message.
        </p>
        <button
          type="button"
          onClick={onInvite}
          className="mt-3 rounded-lg bg-signal-blue px-3 py-2 text-xs font-semibold text-white hover:bg-signal-blue-hover transition"
        >
          Invite Friends
        </button>
      </section>
    </div>
  );
}
