export type EventKind = "doorbell" | "motion" | "person" | "sound" | "other";

export interface NormalizedEvent {
  eventId: string;
  deviceName: string;
  type: EventKind;
  rawType: string;
  timestamp: string;
  payload: Record<string, unknown>;
  opensLiveStream: boolean;
}

export interface StatusUpdate {
  deviceName: string;
  online: boolean;
}

export interface ParsedSdmMessage {
  events: NormalizedEvent[];
  status: StatusUpdate | null;
}

const TYPE_MAP: Record<string, { type: EventKind; opensLiveStream: boolean }> = {
  "sdm.devices.events.DoorbellChime.Chime": { type: "doorbell", opensLiveStream: true },
  "sdm.devices.events.CameraMotion.Motion": { type: "motion", opensLiveStream: false },
  "sdm.devices.events.CameraPerson.Person": { type: "person", opensLiveStream: false },
  "sdm.devices.events.CameraSound.Sound": { type: "sound", opensLiveStream: false },
};

export function readOnline(traits: Record<string, unknown>): boolean | null {
  const connectivity = traits["sdm.devices.traits.Connectivity"];
  if (!connectivity || typeof connectivity !== "object") return null;
  const status = (connectivity as { status?: unknown }).status;
  if (status === "ONLINE") return true;
  if (status === "OFFLINE") return false;
  return null;
}

export function readCustomName(traits: Record<string, unknown>, fallback: string): string {
  const info = traits["sdm.devices.traits.Info"];
  if (!info || typeof info !== "object") return fallback;
  const customName = (info as { customName?: unknown }).customName;
  if (typeof customName === "string" && customName.trim()) return customName.trim();
  return fallback;
}

export function parseSdmMessage(message: unknown): ParsedSdmMessage {
  const result: ParsedSdmMessage = { events: [], status: null };
  if (!message || typeof message !== "object") return result;

  const root = message as Record<string, unknown>;
  const update = root.resourceUpdate;
  if (!update || typeof update !== "object") return result;

  const resource = update as Record<string, unknown>;
  const deviceName = typeof resource.name === "string" ? resource.name : "";
  if (!deviceName) return result;

  const timestamp = typeof root.timestamp === "string" ? root.timestamp : new Date().toISOString();
  const rootEventId = typeof root.eventId === "string" ? root.eventId : "";

  if (resource.traits && typeof resource.traits === "object") {
    const online = readOnline(resource.traits as Record<string, unknown>);
    if (online !== null) result.status = { deviceName, online };
  }

  if (resource.events && typeof resource.events === "object") {
    for (const [rawType, payload] of Object.entries(resource.events as Record<string, unknown>)) {
      const mapped = TYPE_MAP[rawType] ?? { type: "other" as const, opensLiveStream: false };
      const body = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
      const nestedId = typeof body.eventId === "string" ? body.eventId : "";
      result.events.push({
        eventId: nestedId || rootEventId || `${deviceName}:${rawType}:${timestamp}`,
        deviceName,
        type: mapped.type,
        rawType,
        timestamp,
        payload: body,
        opensLiveStream: mapped.opensLiveStream,
      });
    }
  }

  return result;
}
