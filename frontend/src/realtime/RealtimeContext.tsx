import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { io, type Socket } from "socket.io-client";
import { useAuth } from "../auth/AuthContext";
import { useSettings } from "../settings/SettingsContext";
import type { DeviceStatus, DoorbellEvent } from "../types";

interface RealtimeValue {
  connected: boolean;
  subscribe: (listener: (event: DoorbellEvent) => void) => () => void;
  subscribeStatus: (listener: (status: DeviceStatus) => void) => () => void;
}

const RealtimeContext = createContext<RealtimeValue | null>(null);

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const { apiBase } = useSettings();
  const [connected, setConnected] = useState(false);
  const eventListeners = useRef(new Set<(event: DoorbellEvent) => void>());
  const statusListeners = useRef(new Set<(status: DeviceStatus) => void>());

  useEffect(() => {
    if (!token) {
      setConnected(false);
      return;
    }
    const socket: Socket = io(apiBase || undefined, {
      path: "/socket.io",
      auth: { token },
      transports: ["websocket", "polling"],
    });
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("device-event", (event: DoorbellEvent) => {
      eventListeners.current.forEach((listener) => listener(event));
    });
    socket.on("device-status", (status: DeviceStatus) => {
      statusListeners.current.forEach((listener) => listener(status));
    });
    return () => {
      socket.close();
      setConnected(false);
    };
  }, [token, apiBase]);

  const subscribe = useCallback((listener: (event: DoorbellEvent) => void) => {
    eventListeners.current.add(listener);
    return () => eventListeners.current.delete(listener);
  }, []);

  const subscribeStatus = useCallback((listener: (status: DeviceStatus) => void) => {
    statusListeners.current.add(listener);
    return () => statusListeners.current.delete(listener);
  }, []);

  return (
    <RealtimeContext.Provider value={{ connected, subscribe, subscribeStatus }}>{children}</RealtimeContext.Provider>
  );
}

export function useRealtime(): RealtimeValue {
  const value = useContext(RealtimeContext);
  if (!value) throw new Error("RealtimeProvider is missing");
  return value;
}
