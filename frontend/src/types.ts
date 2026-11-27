export type EventKind = "doorbell" | "motion" | "person" | "sound" | "other";

export interface User {
  id: string;
  username: string;
}

export interface Session {
  token: string;
  user: User;
}

export interface Health {
  ok: boolean;
  simulationEnabled: boolean;
  googleConfigured: boolean;
  pubsubConfigured: boolean;
}

export interface GoogleStatus {
  connected: boolean;
  configured: boolean;
  expiresAt: string | null;
}

export interface Device {
  id: string;
  name: string;
  type: string;
  status: "ONLINE" | "OFFLINE" | "UNKNOWN";
  supportsLiveStream: boolean;
}

export interface DoorbellEvent {
  id: string;
  deviceId: string;
  deviceName: string;
  type: EventKind | string;
  rawType: string;
  timestamp: string;
  payload: unknown;
  createdAt: string;
  opensLiveStream?: boolean;
}

export interface Summary {
  lastDoorbellAt: string | null;
  lastEventAt: string | null;
}

export interface StreamSession {
  answerSdp: string;
  mediaSessionId: string;
  expiresAt: string;
}

export interface DeviceStatus {
  deviceId: string;
  status: Device["status"];
}
