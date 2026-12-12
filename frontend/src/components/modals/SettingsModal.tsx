"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bell,
  CircleHelp,
  Laptop,
  LogOut,
  Palette,
  Shield,
  User as UserIcon,
  X,
} from "lucide-react";
import { ApiError } from "@/lib/api";
import { ModalBackdrop } from "@/components/ui/ModalBackdrop";
import {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
} from "@/lib/notifications";
import { useAuthStore } from "@/store/useAuthStore";
import {
  AppearanceSettingsPanel,
  HelpSettingsPanel,
  LinkedDevicesPanel,
  NotificationsSettingsPanel,
  ProfileSettingsPanel,
  PrivacySettingsPanel,
  type SettingsTab,
} from "@/components/modals/settings/SettingsTabPanels";
import type { ThemeMode } from "@/types";

interface SettingsModalProps {
  isOpen: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
  onLoggedOut: () => void;
}

export async function shareInviteLink(
  inviteUrl: string
): Promise<"shared" | "copied" | "cancelled"> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({
        title: "Signal Clone",
        text: "Join me on Signal Clone.",
        url: inviteUrl,
      });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return "cancelled";
      }
    }
  }

  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(inviteUrl);
  } else {
    const input = document.createElement("textarea");
    input.value = inviteUrl;
    input.setAttribute("readonly", "");
    input.style.position = "fixed";
    input.style.opacity = "0";
    document.body.appendChild(input);
    input.select();
    const copied = document.execCommand("copy");
    input.remove();
    if (!copied) throw new Error("Clipboard access is unavailable.");
  }
  return "copied";
}

export function SettingsModal({
  isOpen,
  initialTab = "profile",
  onClose,
  onLoggedOut,
}: SettingsModalProps) {
  const {
    user,
    accessToken,
    sessions,
    updateProfile,
    uploadAvatar,
    deleteAvatar,
    fetchSessions,
    revokeSession,
    logout,
  } = useAuthStore();
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | "unsupported">(
    "default"
  );
  const fileInputRef = useRef<HTMLInputElement>(null);
  const tabChangeVersionRef = useRef(0);

  useEffect(() => {
    if (!isOpen) return;
    tabChangeVersionRef.current += 1;
    setActiveTab(initialTab);
    setStatusMsg(null);
    setErrorMsg(null);
    setBrowserPerm(getBrowserNotificationPermission());
    let active = true;
    fetchSessions().catch((error: unknown) => {
      if (!active) return;
      setErrorMsg(
        error instanceof ApiError
          ? error.detail
          : "Failed to load linked devices."
      );
    });
    return () => {
      active = false;
    };
  }, [isOpen, initialTab, fetchSessions]);

  useEffect(() => {
    if (!isOpen || !user) return;
    setDisplayName(user.display_name);
    setUsername(user.username ?? "");
    setBio(user.bio ?? "");
  }, [isOpen, user]);

  if (!isOpen || !user) return null;

  const handleSaveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const requestVersion = tabChangeVersionRef.current;
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await updateProfile({
        display_name: displayName.trim(),
        username: username.trim() === "" ? "" : username.trim(),
        bio: bio.trim(),
      });
      if (tabChangeVersionRef.current === requestVersion) {
        setStatusMsg("Profile updated.");
      }
    } catch (error) {
      if (tabChangeVersionRef.current === requestVersion) {
        setErrorMsg(error instanceof ApiError ? error.detail : "Failed to update profile.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const requestVersion = tabChangeVersionRef.current;
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await uploadAvatar(file);
      if (tabChangeVersionRef.current === requestVersion) {
        setStatusMsg("Avatar updated.");
      }
    } catch (error) {
      if (tabChangeVersionRef.current === requestVersion) {
        setErrorMsg(error instanceof ApiError ? error.detail : "Avatar upload failed.");
      }
    } finally {
      setSaving(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemoveAvatar = async () => {
    const requestVersion = tabChangeVersionRef.current;
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await deleteAvatar();
      if (tabChangeVersionRef.current === requestVersion) {
        setStatusMsg("Avatar removed.");
      }
    } catch (error) {
      if (tabChangeVersionRef.current === requestVersion) {
        setErrorMsg(error instanceof ApiError ? error.detail : "Failed to remove avatar.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleQuickSetting = async (
    updates: Parameters<typeof updateProfile>[0],
    feedback = "Preference saved."
  ) => {
    const requestVersion = tabChangeVersionRef.current;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await updateProfile(updates);
      if (tabChangeVersionRef.current === requestVersion) {
        setStatusMsg(feedback);
      }
    } catch (error) {
      if (tabChangeVersionRef.current === requestVersion) {
        setErrorMsg(error instanceof ApiError ? error.detail : "Failed to save setting.");
      }
    }
  };

  const handleRequestPermission = async () => {
    const permission = await requestBrowserNotificationPermission();
    setBrowserPerm(permission);
  };

  const handleInviteFriends = async () => {
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const result = await shareInviteLink(window.location.origin);
      if (result === "shared") setStatusMsg("Invite shared.");
      if (result === "copied") setStatusMsg("Invite link copied.");
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : "Unable to share or copy the invite link."
      );
    }
  };

  const handleRevokeSession = async (session: (typeof sessions)[number]) => {
    try {
      await revokeSession(session.id);
      if (session.is_current) {
        onClose();
        onLoggedOut();
      }
    } catch (error) {
      setErrorMsg(error instanceof ApiError ? error.detail : "Failed to unlink device.");
    }
  };

  const handleLogout = async () => {
    await logout();
    onClose();
    onLoggedOut();
  };

  const tabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: "profile", label: "Profile", icon: <UserIcon className="h-4 w-4" /> },
    { id: "appearance", label: "Appearance", icon: <Palette className="h-4 w-4" /> },
    { id: "privacy", label: "Privacy", icon: <Shield className="h-4 w-4" /> },
    { id: "notifications", label: "Notifications", icon: <Bell className="h-4 w-4" /> },
    { id: "devices", label: "Linked Devices", icon: <Laptop className="h-4 w-4" /> },
    { id: "help", label: "Help", icon: <CircleHelp className="h-4 w-4" /> },
  ];

  return (
    <ModalBackdrop
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      onClose={onClose}
    >
      <div className="w-full max-w-2xl h-[540px] max-h-[calc(100dvh-2rem)] rounded-2xl bg-white dark:bg-signal-sidebar-dark border border-signal-border-light dark:border-signal-border-dark shadow-xl flex overflow-hidden">
        <aside className="w-14 sm:w-48 bg-signal-rail-light dark:bg-signal-rail-dark border-r border-signal-border-light dark:border-signal-border-dark p-1.5 sm:p-3 flex flex-col items-center sm:items-stretch justify-between shrink-0">
          <div>
            <h2 className="hidden sm:block px-3 py-2 text-sm font-semibold text-gray-800 dark:text-gray-100">
              Settings
            </h2>
            <nav className="space-y-1 mt-1">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-label={tab.label}
                  title={tab.label}
                  onClick={() => {
                    tabChangeVersionRef.current += 1;
                    setActiveTab(tab.id);
                    setStatusMsg(null);
                    setErrorMsg(null);
                  }}
                  className={`w-full flex items-center justify-center sm:justify-start gap-2.5 px-2 sm:px-3 py-2 rounded-lg text-sm font-medium transition ${
                    activeTab === tab.id
                      ? "bg-signal-blue text-white"
                      : "text-gray-700 dark:text-gray-300 hover:bg-gray-200/70 dark:hover:bg-signal-surface-dark"
                  }`}
                >
                  {tab.icon}
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              ))}
            </nav>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            title="Sign out"
            className="w-full flex items-center justify-center sm:justify-start gap-2.5 px-2 sm:px-3 py-2 rounded-lg text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </aside>

        <div className="flex-1 flex flex-col min-w-0">
          <div className="flex items-center justify-between px-6 py-4 border-b border-signal-border-light dark:border-signal-border-dark">
            <h3 className="text-base font-semibold capitalize">
              {tabs.find((tab) => tab.id === activeTab)?.label}
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-signal-surface-dark transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-5">
            {statusMsg && (
              <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                {statusMsg}
              </div>
            )}
            {errorMsg && (
              <div role="alert" className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {errorMsg}
              </div>
            )}

            {activeTab === "profile" && (
              <ProfileSettingsPanel
                user={user}
                displayName={displayName}
                username={username}
                bio={bio}
                saving={saving}
                fileInputRef={fileInputRef}
                onDisplayNameChange={setDisplayName}
                onUsernameChange={setUsername}
                onBioChange={setBio}
                onSave={handleSaveProfile}
                onAvatarChange={handleAvatarChange}
                onRemoveAvatar={handleRemoveAvatar}
              />
            )}
            {activeTab === "appearance" && (
              <AppearanceSettingsPanel
                theme={user.theme}
                onThemeChange={(theme: ThemeMode) =>
                  handleQuickSetting({ theme }, "Theme updated.")
                }
              />
            )}
            {activeTab === "privacy" && (
              <PrivacySettingsPanel
                user={user}
                accessToken={accessToken}
                onUpdate={(updates) => handleQuickSetting(updates)}
              />
            )}
            {activeTab === "notifications" && (
              <NotificationsSettingsPanel
                user={user}
                browserPermission={browserPerm}
                onUpdate={(updates) => handleQuickSetting(updates)}
                onRequestPermission={handleRequestPermission}
              />
            )}
            {activeTab === "devices" && (
              <LinkedDevicesPanel
                sessions={sessions}
                onRevokeSession={handleRevokeSession}
              />
            )}
            {activeTab === "help" && (
              <HelpSettingsPanel onInvite={handleInviteFriends} />
            )}
          </div>
        </div>
      </div>
    </ModalBackdrop>
  );
}
