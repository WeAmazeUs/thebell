import type { Device } from "@prisma/client";
import { AppError } from "../errors.js";
import type { AppConfig } from "../config.js";
import { readCustomName, readOnline } from "./events.js";

const SDM_BASE = "https://smartdevicemanagement.googleapis.com/v1";

export interface SdmDevice {
  name: string;
  type: string;
  traits: Record<string, unknown>;
}

export interface DeviceDto {
  id: string;
  name: string;
  type: string;
  status: "ONLINE" | "OFFLINE" | "UNKNOWN";
  supportsLiveStream: boolean;
}

export function deviceShortName(resourceName: string): string {
  return resourceName.split("/").filter(Boolean).pop() || resourceName;
}

export function summarizeDevice(device: SdmDevice): DeviceDto & { traits: Record<string, unknown> } {
  const online = readOnline(device.traits);
  const supportsLiveStream = Boolean(device.traits["sdm.devices.traits.CameraLiveStream"]);
  return {
    id: device.name,
    name: readCustomName(device.traits, deviceShortName(device.name)),
    type: device.type,
    status: online === null ? "UNKNOWN" : online ? "ONLINE" : "OFFLINE",
    supportsLiveStream,
    traits: device.traits,
  };
}

export function parseStoredTraits(raw: string): Record<string, unknown> {
  try {
    const value = JSON.parse(raw) as unknown;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    return {};
  }
  return {};
}

export function toDeviceDto(device: Device): DeviceDto {
  const traits = parseStoredTraits(device.traits);
  const status = device.status === "ONLINE" || device.status === "OFFLINE" ? device.status : "UNKNOWN";
  return {
    id: device.id,
    name: device.name,
    type: device.type,
    status,
    supportsLiveStream:
      Boolean(traits["sdm.devices.traits.CameraLiveStream"]) ||
      device.type === "sdm.devices.types.DOORBELL" ||
      device.id === "local:simulated",
  };
}

interface GoogleErrorBody {
  error?: { message?: string; status?: string; code?: number };
}

export function readGoogleError(body: unknown): { message: string; status: string } {
  if (body && typeof body === "object" && "error" in body) {
    const error = (body as GoogleErrorBody).error;
    return {
      message: error?.message || "Google request failed",
      status: error?.status || "",
    };
  }
  return { message: "Google request failed", status: "" };
}

export async function sdmFetch<T>(config: AppConfig, token: string, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${SDM_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const text = await response.text();
  let body: unknown = {};
  if (text) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      body = {};
    }
  }
  if (!response.ok) {
    const google = readGoogleError(body);
    const code = response.status === 401 ? "UNAUTHENTICATED" : google.status || "sdm_error";
    throw new AppError(502, `Smart Device Management: ${google.message}`, code);
  }
  return body as T;
}

export async function listSdmDevices(config: AppConfig, token: string): Promise<SdmDevice[]> {
  const body = await sdmFetch<{ devices?: SdmDevice[] }>(
    config,
    token,
    `/enterprises/${encodeURIComponent(config.googleProjectId)}/devices`,
  );
  return (body.devices ?? []).map((device) => ({
    name: device.name,
    type: device.type,
    traits: device.traits ?? {},
  }));
}

export async function executeCommand<T>(
  config: AppConfig,
  token: string,
  deviceName: string,
  command: string,
  params: Record<string, string>,
): Promise<T> {
  const resource = deviceName.replace(/^\/+/, "");
  return sdmFetch<T>(config, token, `/${resource}:executeCommand`, {
    method: "POST",
    body: JSON.stringify({ command, params }),
  });
}
