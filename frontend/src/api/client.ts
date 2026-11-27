import type {
  Device,
  DoorbellEvent,
  GoogleStatus,
  Health,
  Session,
  StreamSession,
  Summary,
  User,
} from "../types";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface ApiOptions {
  apiBase: string;
  getToken: () => string | null;
  onUnauthorized: () => void;
}

async function parseError(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as { error?: string; code?: string };
    return new ApiError(body.error || "Request failed", response.status, body.code);
  } catch {
    return new ApiError("Request failed", response.status);
  }
}

export function createApi({ apiBase, getToken, onUnauthorized }: ApiOptions) {
  const root = apiBase.replace(/\/$/, "");

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const headers = new Headers(init?.headers);
    if (init?.body) headers.set("Content-Type", "application/json");
    const token = getToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);

    let response: Response;
    try {
      response = await fetch(`${root}${path}`, { ...init, headers });
    } catch {
      throw new ApiError(
        "Cannot reach the backend. Check the backend URL, and use HTTPS when this page is served over HTTPS.",
        0,
        "network",
      );
    }

    if (response.status === 401) {
      const error = await parseError(response);
      if (error.code === "unauthorized") onUnauthorized();
      throw error;
    }
    if (!response.ok) throw await parseError(response);
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  return {
    health: () => request<Health>("/api/health"),
    setup: () => request<{ needsSetup: boolean }>("/api/auth/setup"),
    register: (username: string, password: string) =>
      request<Session>("/api/auth/register", { method: "POST", body: JSON.stringify({ username, password }) }),
    login: (username: string, password: string) =>
      request<Session>("/api/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }),
    me: () => request<User>("/api/auth/me"),
    googleStatus: () => request<GoogleStatus>("/api/google/status"),
    googleAuthUrl: () => request<{ url: string }>("/api/google/auth-url"),
    disconnectGoogle: () => request<void>("/api/google/disconnect", { method: "POST" }),
    devices: () => request<{ devices: Device[] }>("/api/devices"),
    refreshDevices: () => request<{ devices: Device[] }>("/api/devices/refresh", { method: "POST" }),
    summary: () => request<Summary>("/api/summary"),
    events: () => request<{ events: DoorbellEvent[] }>("/api/events"),
    simulate: (type: "doorbell" | "motion" | "person") =>
      request<{ event: DoorbellEvent }>("/api/events/simulate", {
        method: "POST",
        body: JSON.stringify({ type }),
      }),
    startStream: (deviceId: string, offerSdp: string) =>
      request<StreamSession>("/api/stream/webrtc", {
        method: "POST",
        body: JSON.stringify({ deviceId, offerSdp }),
      }),
    extendStream: (deviceId: string, mediaSessionId: string) =>
      request<{ expiresAt: string; mediaSessionId: string }>("/api/stream/extend", {
        method: "POST",
        body: JSON.stringify({ deviceId, mediaSessionId }),
      }),
    stopStream: (deviceId: string, mediaSessionId: string) =>
      request<void>("/api/stream/stop", {
        method: "POST",
        body: JSON.stringify({ deviceId, mediaSessionId }),
      }),
  };
}

export type ApiClient = ReturnType<typeof createApi>;
