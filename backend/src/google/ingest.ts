import type { Event } from "@prisma/client";
import type { AppDeps } from "../deps.js";
import { parseSdmMessage, type NormalizedEvent, type StatusUpdate } from "./events.js";
import { deviceShortName } from "./sdm.js";

export interface EventDto {
  id: string;
  deviceId: string;
  deviceName: string;
  type: string;
  rawType: string;
  timestamp: string;
  payload: unknown;
  createdAt: string;
  opensLiveStream?: boolean;
}

type EventWithDevice = Event & { device: { name: string } };

export function toEventDto(event: EventWithDevice, opensLiveStream = false): EventDto {
  let payload: unknown = {};
  try {
    payload = JSON.parse(event.payload) as unknown;
  } catch {
    payload = {};
  }
  return {
    id: event.id,
    deviceId: event.deviceId,
    deviceName: event.device.name,
    type: event.type,
    rawType: event.rawType,
    timestamp: event.timestamp.toISOString(),
    payload,
    createdAt: event.createdAt.toISOString(),
    opensLiveStream,
  };
}

function eventTime(timestamp: string): Date {
  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) return new Date();
  return parsed;
}

export async function recordStatus(deps: AppDeps, status: StatusUpdate): Promise<void> {
  const next = status.online ? "ONLINE" : "OFFLINE";
  await deps.prisma.device.upsert({
    where: { id: status.deviceName },
    create: {
      id: status.deviceName,
      name: deviceShortName(status.deviceName),
      type: "unknown",
      traits: "{}",
      status: next,
    },
    update: { status: next },
  });
  deps.io.emit("device-status", { deviceId: status.deviceName, status: next });
}

export async function recordEvent(
  deps: AppDeps,
  event: NormalizedEvent,
  deviceDisplayName?: string,
): Promise<EventDto> {
  await deps.prisma.device.upsert({
    where: { id: event.deviceName },
    create: {
      id: event.deviceName,
      name: deviceDisplayName || deviceShortName(event.deviceName),
      type: event.deviceName === "local:simulated" ? "local" : "unknown",
      traits: "{}",
      status: "UNKNOWN",
    },
    update: deviceDisplayName ? { name: deviceDisplayName } : {},
  });
  const row = await deps.prisma.event.create({
    data: {
      deviceId: event.deviceName,
      type: event.type,
      rawType: event.rawType,
      timestamp: eventTime(event.timestamp),
      payload: JSON.stringify(event.payload),
    },
    include: { device: true },
  });
  const dto = toEventDto(row, event.opensLiveStream);
  deps.io.emit("device-event", dto);
  return dto;
}

export async function ingestSdmMessage(deps: AppDeps, message: unknown): Promise<void> {
  const parsed = parseSdmMessage(message);
  if (parsed.status) await recordStatus(deps, parsed.status);
  for (const event of parsed.events) {
    await recordEvent(deps, event);
  }
}

export async function pruneEvents(deps: AppDeps): Promise<void> {
  if (deps.config.eventRetentionDays <= 0) return;
  const cutoff = new Date(Date.now() - deps.config.eventRetentionDays * 24 * 60 * 60 * 1000);
  const result = await deps.prisma.event.deleteMany({ where: { timestamp: { lt: cutoff } } });
  if (result.count > 0) deps.logger.info({ deleted: result.count }, "Pruned old doorbell events");
}
