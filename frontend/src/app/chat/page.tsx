"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  CircleDashed,
  Keyboard,
  Laptop,
  LogOut,
  MessageSquare,
  Moon,
  Settings,
  Sun,
  Users,
  X,
} from "lucide-react";
import { AppBrandMark } from "@/components/branding/AppBrandMark";
import { ChatWindow } from "@/components/layout/ChatWindow";
import { InfoDrawer } from "@/components/layout/InfoDrawer";
import { Sidebar } from "@/components/layout/Sidebar";
import { ContactsModal } from "@/components/modals/ContactsModal";
import { FeaturePreviewModal, type PreviewFeature } from "@/components/modals/FeaturePreviewModal";
import { KeyboardShortcutsModal } from "@/components/modals/KeyboardShortcutsModal";
import { MessageInfoModal } from "@/components/modals/MessageInfoModal";
import { NewChatModal } from "@/components/modals/NewChatModal";
import { NewGroupModal } from "@/components/modals/NewGroupModal";
import { SettingsModal } from "@/components/modals/SettingsModal";
import { Avatar } from "@/components/ui/Avatar";
import { useWebSocket } from "@/hooks/useWebSocket";
import { useChatKeyboardShortcuts } from "@/hooks/useChatKeyboardShortcuts";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";
import type { MessageItem } from "@/types";

export default function ChatPage() {
  const router = useRouter();
  const { user, isAuthenticated, isInitializing, hydrateSession, updateProfile, logout } =
    useAuthStore();
  const {
    conversations,
    activeConversationId,
    wsStatus,
    toast,
    dismissToast,
    fetchConversations,
    fetchContacts,
    selectConversation,
    resetChatState,
  } = useChatStore();

  useWebSocket();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<
    "profile" | "appearance" | "privacy" | "notifications" | "devices" | "help"
  >("profile");
  const [contactsOpen, setContactsOpen] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [infoDrawerOpen, setInfoDrawerOpen] = useState(false);
  const [inspectMessage, setInspectMessage] = useState<MessageItem | null>(null);
  const [previewFeature, setPreviewFeature] = useState<PreviewFeature | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const focusConversationSearch = useCallback(() => {
    if (
      activeConversationId &&
      window.matchMedia("(max-width: 767px)").matches
    ) {
      void selectConversation(null).then(() => {
        window.requestAnimationFrame(() => searchInputRef.current?.focus());
      });
      return;
    }
    searchInputRef.current?.focus();
  }, [activeConversationId, selectConversation]);

  const closeTopmostModal = useCallback(() => {
    if (shortcutsOpen) {
      setShortcutsOpen(false);
    } else if (previewFeature) {
      setPreviewFeature(null);
    } else if (settingsOpen) {
      setSettingsOpen(false);
    } else if (inspectMessage) {
      setInspectMessage(null);
    } else if (newGroupOpen) {
      setNewGroupOpen(false);
    } else if (newChatOpen) {
      setNewChatOpen(false);
    } else if (contactsOpen) {
      setContactsOpen(false);
    } else if (infoDrawerOpen) {
      setInfoDrawerOpen(false);
    } else {
      return false;
    }
    return true;
  }, [
    shortcutsOpen,
    previewFeature,
    settingsOpen,
    inspectMessage,
    newGroupOpen,
    newChatOpen,
    contactsOpen,
    infoDrawerOpen,
  ]);

  const openNewChatShortcut = useCallback(() => setNewChatOpen(true), []);
  const openNewGroupShortcut = useCallback(() => setNewGroupOpen(true), []);
  useChatKeyboardShortcuts({
    onSearch: focusConversationSearch,
    onNewChat: openNewChatShortcut,
    onNewGroup: openNewGroupShortcut,
    onEscape: closeTopmostModal,
  });

  useEffect(() => {
    hydrateSession().then((ok) => {
      if (!ok) {
        router.replace("/auth");
      }
    });
  }, [hydrateSession, router]);

  useEffect(() => {
    if (isAuthenticated) {
      fetchConversations();
      fetchContacts();
    }
  }, [isAuthenticated, fetchConversations, fetchContacts]);

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  useEffect(() => {
    if (!activeConv) {
      setInfoDrawerOpen(false);
    }
  }, [activeConv]);

  const totalUnread = useMemo(
    () => conversations.reduce((sum, c) => sum + c.unread_count, 0),
    [conversations]
  );

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.title =
        totalUnread > 0 ? `(${totalUnread}) Private Messenger` : "Private Messenger";
    }
  }, [totalUnread]);

  if (isInitializing || !isAuthenticated || !user) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-signal-canvas-light dark:bg-signal-canvas-dark">
        <div className="flex items-center gap-2 text-sm text-gray-500">
          <div className="h-5 w-5 rounded-full border-2 border-signal-blue border-t-transparent animate-spin" />
          <span>Connecting...</span>
        </div>
      </div>
    );
  }

  const handleQuickThemeToggle = () => {
    const nextTheme = user.theme === "dark" ? "light" : "dark";
    updateProfile({ theme: nextTheme }).catch(() => {});
  };

  const handleLogout = async () => {
    resetChatState();
    await logout();
    router.replace("/auth");
  };

  return (
    <div className="h-[100dvh] w-full min-w-0 overflow-hidden flex bg-signal-canvas-light dark:bg-signal-canvas-dark relative">
      {/* Far-left Signal Navigation Rail */}
      <nav
        aria-label="Primary Navigation"
        className="hidden md:flex w-14 lg:w-16 bg-signal-rail-light dark:bg-signal-rail-dark border-r border-signal-border-light dark:border-signal-border-dark flex-col items-center justify-between py-4 shrink-0"
      >
        <div className="flex flex-col items-center gap-4">
          <AppBrandMark className="h-8 w-8" />
          <button
            type="button"
            onClick={() => {
              setSettingsTab("profile");
              setSettingsOpen(true);
            }}
            title="Profile & Settings"
            className="rounded-full ring-2 ring-transparent hover:ring-signal-blue transition relative"
          >
            <Avatar
              name={user.display_name}
              avatarUrl={user.avatar_url}
              color={user.avatar_color}
              size="md"
              online={wsStatus === "connected"}
            />
          </button>

          <button
            type="button"
            onClick={() => selectConversation(null)}
            aria-label="Chats"
            title="Chats"
            className="relative h-10 w-10 rounded-xl bg-signal-blue/15 text-signal-blue flex items-center justify-center"
          >
            <MessageSquare className="h-5 w-5" />
            {totalUnread > 0 && (
              <span className="absolute -top-1 -right-1 px-1 min-w-[18px] h-[18px] rounded-full bg-signal-blue text-white text-[10px] font-bold flex items-center justify-center">
                {totalUnread > 99 ? "99+" : totalUnread}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setContactsOpen(true)}
            aria-label="Contacts"
            title="Contacts"
            className={`h-10 w-10 rounded-xl flex items-center justify-center transition ${
              contactsOpen
                ? "bg-signal-blue/15 text-signal-blue"
                : "text-gray-600 dark:text-gray-300 hover:bg-gray-200/70 dark:hover:bg-signal-surface-dark"
            }`}
          >
            <Users className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => setPreviewFeature("stories")}
            aria-label="Stories — Coming Soon"
            title="Stories — Coming Soon"
            className={`h-10 w-10 rounded-xl flex items-center justify-center transition ${
              previewFeature === "stories"
                ? "bg-signal-blue/15 text-signal-blue"
                : "text-gray-600 dark:text-gray-300 hover:bg-gray-200/70 dark:hover:bg-signal-surface-dark"
            }`}
          >
            <CircleDashed className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={handleQuickThemeToggle}
            aria-label="Toggle theme"
            title="Toggle Light/Dark Theme"
            className="h-10 w-10 rounded-xl text-gray-600 dark:text-gray-300 hover:bg-gray-200/70 dark:hover:bg-signal-surface-dark flex items-center justify-center transition"
          >
            {user.theme === "dark" ? (
              <Sun className="h-5 w-5" />
            ) : (
              <Moon className="h-5 w-5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setSettingsTab("devices");
              setSettingsOpen(true);
            }}
            aria-label="Linked Devices"
            title="Linked Devices"
            className={`h-10 w-10 rounded-xl flex items-center justify-center transition ${
              settingsOpen && settingsTab === "devices"
                ? "bg-signal-blue/15 text-signal-blue"
                : "text-gray-600 dark:text-gray-300 hover:bg-gray-200/70 dark:hover:bg-signal-surface-dark"
            }`}
          >
            <Laptop className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setSettingsTab("profile");
              setSettingsOpen(true);
            }}
            aria-label="Settings"
            title="Settings"
            className={`h-10 w-10 rounded-xl flex items-center justify-center transition ${
              settingsOpen && settingsTab !== "devices"
                ? "bg-signal-blue/15 text-signal-blue"
                : "text-gray-600 dark:text-gray-300 hover:bg-gray-200/70 dark:hover:bg-signal-surface-dark"
            }`}
          >
            <Settings className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts"
            className={`h-10 w-10 rounded-xl flex items-center justify-center transition ${
              shortcutsOpen
                ? "bg-signal-blue/15 text-signal-blue"
                : "text-gray-600 dark:text-gray-300 hover:bg-gray-200/70 dark:hover:bg-signal-surface-dark"
            }`}
          >
            <Keyboard className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            title="Sign out"
            className="h-10 w-10 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center justify-center transition"
          >
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </nav>

      {/* Responsive Workspace: Sidebar + Chat + Info Drawer */}
      <div className="flex h-full min-h-0 min-w-0 flex-1">
        <div
          className={`${
            activeConversationId ? "hidden md:flex" : "flex w-full md:w-auto"
          } h-full min-h-0 min-w-0`}
        >
          <Sidebar
            onOpenNewChat={() => setNewChatOpen(true)}
            onOpenNewGroup={() => setNewGroupOpen(true)}
            onOpenContacts={() => setContactsOpen(true)}
            onOpenSettings={() => {
              setSettingsTab("profile");
              setSettingsOpen(true);
            }}
            searchInputRef={searchInputRef}
          />
        </div>

        <div
          className={`${
            activeConversationId ? "flex flex-1" : "hidden md:flex md:flex-1"
          } h-full min-h-0 min-w-0`}
        >
          <ChatWindow
            infoDrawerOpen={infoDrawerOpen}
            onToggleInfoDrawer={() => setInfoDrawerOpen((v) => !v)}
            onInspectMessageInfo={(msg) => setInspectMessage(msg)}
            onBackMobile={() => selectConversation(null)}
            onOpenNewChat={() => setNewChatOpen(true)}
            onPreviewCall={setPreviewFeature}
          />

          {infoDrawerOpen && activeConv && (
            <div className="hidden lg:flex h-full">
              <InfoDrawer
                conversation={activeConv}
                onClose={() => setInfoDrawerOpen(false)}
                onPreviewCall={setPreviewFeature}
              />
            </div>
          )}
        </div>
      </div>

      {/* Tablet/Mobile Slide-Over Info Drawer */}
      {infoDrawerOpen && activeConv && (
        <div
          className="lg:hidden fixed inset-0 z-40 flex justify-end bg-black/40"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) {
              setInfoDrawerOpen(false);
            }
          }}
        >
          <InfoDrawer
            conversation={activeConv}
            onClose={() => setInfoDrawerOpen(false)}
            onPreviewCall={setPreviewFeature}
          />
        </div>
      )}

      {/* In-app Notification Toast */}
      {toast && (
        <div className="fixed top-4 right-4 z-50 w-[calc(100%-2rem)] sm:w-80 rounded-xl bg-white dark:bg-signal-sidebar-dark border border-signal-border-light dark:border-signal-border-dark shadow-lg p-3 flex items-start gap-3">
          <div className="h-8 w-8 rounded-full bg-signal-blue/15 text-signal-blue flex items-center justify-center shrink-0">
            <Bell className="h-4 w-4" />
          </div>
          <button
            type="button"
            onClick={() => {
              if (toast.conversationId) {
                selectConversation(toast.conversationId);
              }
              dismissToast();
            }}
            className="flex-1 min-w-0 text-left"
          >
            <div className="text-xs font-semibold truncate">{toast.title}</div>
            <div className="text-xs text-gray-500 dark:text-gray-400 truncate mt-0.5">
              {toast.body}
            </div>
          </button>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss notification"
            className="p-1 text-gray-400 hover:text-gray-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <ContactsModal
        isOpen={contactsOpen}
        onClose={() => setContactsOpen(false)}
      />

      <NewChatModal
        isOpen={newChatOpen}
        onClose={() => setNewChatOpen(false)}
        onOpenContacts={() => setContactsOpen(true)}
      />

      <NewGroupModal
        isOpen={newGroupOpen}
        onClose={() => setNewGroupOpen(false)}
      />

      <MessageInfoModal
        message={inspectMessage}
        onClose={() => setInspectMessage(null)}
      />

      <SettingsModal
        isOpen={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        onLoggedOut={() => {
          resetChatState();
          router.replace("/auth");
        }}
      />
      <FeaturePreviewModal
        feature={previewFeature}
        onClose={() => setPreviewFeature(null)}
      />
      <KeyboardShortcutsModal
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}
