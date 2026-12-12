"use client";

import { useEffect, useRef } from "react";
import { WS_BASE_URL } from "@/lib/api";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";
import type { WSIncomingEvent } from "@/types";

export function useWebSocket(): void {
  const accessToken = useAuthStore((s) => s.accessToken);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const setWsStatus = useChatStore((s) => s.setWsStatus);
  const setWsSender = useChatStore((s) => s.setWsSender);
  const handleWsEvent = useChatStore((s) => s.handleWsEvent);
  const fetchConversations = useChatStore((s) => s.fetchConversations);
  const loadMessages = useChatStore((s) => s.loadMessages);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const attemptRef = useRef(0);

  useEffect(() => {
    if (!isAuthenticated || !accessToken) {
      setWsStatus("disconnected");
      setWsSender(null);
      return;
    }

    let disposed = false;

    const cleanupTimers = () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (heartbeatRef.current) {
        clearInterval(heartbeatRef.current);
        heartbeatRef.current = null;
      }
    };

    const connect = () => {
      if (disposed) return;
      setWsStatus(attemptRef.current > 0 ? "reconnecting" : "connecting");
      const url = `${WS_BASE_URL}?token=${encodeURIComponent(accessToken)}`;
      const socket = new WebSocket(url);
      wsRef.current = socket;

      socket.onopen = () => {
        if (disposed) {
          socket.close();
          return;
        }
        const wasReconnect = attemptRef.current > 0;
        attemptRef.current = 0;
        setWsStatus("connected");
        setWsSender((type, payload) => {
          if (socket.readyState !== WebSocket.OPEN) return false;
          socket.send(JSON.stringify({ type, payload }));
          return true;
        });

        heartbeatRef.current = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "ping", payload: {} }));
          }
        }, 25000);

        if (wasReconnect) {
          fetchConversations().catch(() => {});
          const activeId = useChatStore.getState().activeConversationId;
          if (activeId) {
            loadMessages(activeId, false).catch(() => {});
          }
        }
      };

      socket.onmessage = (msgEvent) => {
        try {
          const parsed = JSON.parse(msgEvent.data) as WSIncomingEvent;
          handleWsEvent(parsed);
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onclose = () => {
        cleanupTimers();
        if (wsRef.current === socket) {
          wsRef.current = null;
        }
        setWsSender(null);
        if (disposed) {
          setWsStatus("disconnected");
          return;
        }
        attemptRef.current += 1;
        const delayMs = Math.min(1000 * 2 ** (attemptRef.current - 1), 15000);
        setWsStatus("reconnecting");
        reconnectTimerRef.current = setTimeout(connect, delayMs);
      };

      socket.onerror = () => {
        socket.close();
      };
    };

    connect();

    const handleVisibilityChange = () => {
      if (document.hidden) return;
      const state = useChatStore.getState();
      const activeId = state.activeConversationId;
      if (!activeId) return;
      state.markVisibleConversationRead(activeId).catch(() => {});
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      cleanupTimers();
      setWsSender(null);
      setWsStatus("disconnected");
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [
    isAuthenticated,
    accessToken,
    setWsStatus,
    setWsSender,
    handleWsEvent,
    fetchConversations,
    loadMessages,
  ]);
}
