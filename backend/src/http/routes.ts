import { Router } from "express";
import { z } from "zod";
import { AppError } from "../errors.js";
import { googleConfigured } from "../config.js";
import type { AppDeps } from "../deps.js";
import { hashPassword, verifyPassword } from "../auth/passwords.js";
import { signAccessToken } from "../auth/tokens.js";
import {
  createAuthUrl,
  disconnectGoogle,
  googleConnectionStatus,
  handleOAuthCallback,
  withGoogle,
} from "../google/oauth.js";
import { executeCommand, listSdmDevices, summarizeDevice, toDeviceDto } from "../google/sdm.js";
import { isStreamExtendUnsupported, normalizeOfferSdp } from "../google/streamSession.js";
import { recordEvent, toEventDto } from "../google/ingest.js";
import { asyncHandler } from "./asyncHandler.js";
import { requireUser } from "./requireUser.js";

const credentialsSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters")
    .max(32, "Username must be at most 32 characters")
    .regex(/^[a-zA-Z0-9._-]+$/, "Username can use letters, numbers, dots, dashes, and underscores"),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters")
    .max(128, "Password must be at most 128 characters"),
});

const offerSchema = z.object({
  deviceId: z.string().min(1),
  offerSdp: z.string().min(1),
});

const sessionSchema = z.object({
  deviceId: z.string().min(1),
  mediaSessionId: z.string().min(1),
});

const simulateSchema = z.object({
  type: z.enum(["doorbell", "motion", "person"]).default("doorbell"),
  deviceId: z.string().min(1).optional(),
});

function parseBody<S extends z.ZodTypeAny>(schema: S, body: unknown): z.output<S> {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new AppError(400, result.error.issues.map((issue) => issue.message).join("; "), "validation");
  }
  return result.data;
}

const RAW_TYPE: Record<"doorbell" | "motion" | "person", string> = {
  doorbell: "sdm.devices.events.DoorbellChime.Chime",
  motion: "sdm.devices.events.CameraMotion.Motion",
  person: "sdm.devices.events.CameraPerson.Person",
};

async function syncDevices(deps: AppDeps) {
  const connected = await deps.prisma.googleToken.findUnique({ where: { id: "default" } });
  if (googleConfigured(deps.config) && connected) {
    const devices = await withGoogle(deps, (token) => listSdmDevices(deps.config, token));
    for (const device of devices) {
      const summary = summarizeDevice(device);
      await deps.prisma.device.upsert({
        where: { id: summary.id },
        create: {
          id: summary.id,
          name: summary.name,
          type: summary.type,
          traits: JSON.stringify(summary.traits),
          status: summary.status,
        },
        update: {
          name: summary.name,
          type: summary.type,
          traits: JSON.stringify(summary.traits),
          status: summary.status,
        },
      });
    }
  }
  const rows = await deps.prisma.device.findMany({ orderBy: { name: "asc" } });
  return rows.map(toDeviceDto);
}

export function createRouter(deps: AppDeps): Router {
  const router = Router();
  const guard = requireUser(deps.config);

  router.get("/health", (_req, res) => {
    res.json({
      ok: true,
      simulationEnabled: deps.config.allowEventSimulation,
      googleConfigured: googleConfigured(deps.config),
      pubsubConfigured: Boolean(deps.config.pubsubSubscription),
    });
  });

  router.get(
    "/auth/setup",
    asyncHandler(async (_req, res) => {
      const users = await deps.prisma.user.count();
      res.json({ needsSetup: users === 0 });
    }),
  );

  router.post(
    "/auth/register",
    asyncHandler(async (req, res) => {
      const body = parseBody(credentialsSchema, req.body);
      const existing = await deps.prisma.user.count();
      if (existing > 0) throw new AppError(403, "An account already exists", "setup_complete");
      const user = await deps.prisma.user.create({
        data: { username: body.username, passwordHash: await hashPassword(body.password) },
      });
      deps.logger.info({ username: user.username }, "Household account created");
      res.status(201).json({
        token: signAccessToken(user, deps.config.jwtSecret),
        user: { id: user.id, username: user.username },
      });
    }),
  );

  router.post(
    "/auth/login",
    asyncHandler(async (req, res) => {
      const body = parseBody(credentialsSchema, req.body);
      const user = await deps.prisma.user.findUnique({ where: { username: body.username } });
      const matches = user ? await verifyPassword(body.password, user.passwordHash) : false;
      if (!user || !matches) throw new AppError(401, "Invalid username or password", "invalid_credentials");
      res.json({
        token: signAccessToken(user, deps.config.jwtSecret),
        user: { id: user.id, username: user.username },
      });
    }),
  );

  router.get(
    "/auth/me",
    guard,
    asyncHandler(async (req, res) => {
      const user = await deps.prisma.user.findUnique({ where: { id: req.user!.id } });
      if (!user) throw new AppError(401, "Sign in required", "unauthorized");
      res.json({ id: user.id, username: user.username });
    }),
  );

  router.get(
    "/google/status",
    guard,
    asyncHandler(async (_req, res) => {
      const status = await googleConnectionStatus(deps);
      res.json({ ...status, configured: googleConfigured(deps.config) });
    }),
  );

  router.get(
    "/google/auth-url",
    guard,
    asyncHandler(async (_req, res) => {
      res.json({ url: await createAuthUrl(deps) });
    }),
  );

  router.get(
    "/google/callback",
    asyncHandler(async (req, res) => {
      const frontend = deps.config.frontendUrl;
      try {
        const code = typeof req.query.code === "string" ? req.query.code : "";
        const state = typeof req.query.state === "string" ? req.query.state : "";
        if (!code || !state) throw new AppError(400, "Missing Google authorization code", "oauth_state");
        await handleOAuthCallback(deps, code, state);
        res.redirect(`${frontend}?google=connected`);
      } catch (error) {
        deps.logger.error({ err: error }, "Google callback failed");
        res.redirect(`${frontend}?google=error`);
      }
    }),
  );

  router.post(
    "/google/disconnect",
    guard,
    asyncHandler(async (_req, res) => {
      await disconnectGoogle(deps);
      res.status(204).end();
    }),
  );

  router.get(
    "/devices",
    guard,
    asyncHandler(async (_req, res) => {
      const rows = await deps.prisma.device.findMany({ orderBy: { name: "asc" } });
      res.json({ devices: rows.map(toDeviceDto) });
    }),
  );

  router.post(
    "/devices/refresh",
    guard,
    asyncHandler(async (_req, res) => {
      res.json({ devices: await syncDevices(deps) });
    }),
  );

  router.get(
    "/summary",
    guard,
    asyncHandler(async (_req, res) => {
      const lastDoorbell = await deps.prisma.event.findFirst({
        where: { type: "doorbell" },
        orderBy: { timestamp: "desc" },
      });
      const lastEvent = await deps.prisma.event.findFirst({ orderBy: { timestamp: "desc" } });
      res.json({
        lastDoorbellAt: lastDoorbell?.timestamp.toISOString() ?? null,
        lastEventAt: lastEvent?.timestamp.toISOString() ?? null,
      });
    }),
  );

  router.get(
    "/events",
    guard,
    asyncHandler(async (req, res) => {
      const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 50) || 50));
      const rows = await deps.prisma.event.findMany({
        include: { device: true },
        orderBy: { timestamp: "desc" },
        take: limit,
      });
      res.json({ events: rows.map((row) => toEventDto(row)) });
    }),
  );

  router.post(
    "/events/simulate",
    guard,
    asyncHandler(async (req, res) => {
      if (!deps.config.allowEventSimulation) {
        throw new AppError(404, "Event simulation is disabled", "not_found");
      }
      const body = parseBody(simulateSchema, req.body ?? {});
      const existing = body.deviceId
        ? await deps.prisma.device.findUnique({ where: { id: body.deviceId } })
        : await deps.prisma.device.findFirst({ orderBy: { name: "asc" } });
      const deviceId = existing?.id ?? "local:simulated";
      const event = await recordEvent(
        deps,
        {
          eventId: `sim-${Date.now()}`,
          deviceName: deviceId,
          type: body.type,
          rawType: RAW_TYPE[body.type],
          timestamp: new Date().toISOString(),
          payload: { source: "simulation" },
          opensLiveStream: body.type === "doorbell",
        },
        existing?.name ?? "Simulated doorbell",
      );
      res.status(201).json({ event });
    }),
  );

  router.post(
    "/stream/webrtc",
    guard,
    asyncHandler(async (req, res) => {
      const body = parseBody(offerSchema, req.body);
      const result = await withGoogle(deps, (token) =>
        executeCommand<{ results?: { answerSdp?: string; expiresAt?: string; mediaSessionId?: string } }>(
          deps.config,
          token,
          body.deviceId,
          "sdm.devices.commands.CameraLiveStream.GenerateWebRtcStream",
          { offerSdp: normalizeOfferSdp(body.offerSdp) },
        ),
      );
      const stream = result.results;
      if (!stream?.answerSdp || !stream.mediaSessionId || !stream.expiresAt) {
        throw new AppError(502, "The doorbell did not return a live stream", "sdm_error");
      }
      res.json({
        answerSdp: stream.answerSdp,
        mediaSessionId: stream.mediaSessionId,
        expiresAt: stream.expiresAt,
      });
    }),
  );

  router.post(
    "/stream/extend",
    guard,
    asyncHandler(async (req, res) => {
      const body = parseBody(sessionSchema, req.body);
      try {
        const result = await withGoogle(deps, (token) =>
          executeCommand<{ results?: { expiresAt?: string; mediaSessionId?: string } }>(
            deps.config,
            token,
            body.deviceId,
            "sdm.devices.commands.CameraLiveStream.ExtendWebRtcStream",
            { mediaSessionId: body.mediaSessionId },
          ),
        );
        if (!result.results?.expiresAt) {
          throw new AppError(409, "The doorbell did not extend the live stream", "stream_extend_unsupported");
        }
        res.json({
          expiresAt: result.results.expiresAt,
          mediaSessionId: result.results.mediaSessionId ?? body.mediaSessionId,
        });
      } catch (error) {
        if (error instanceof AppError && isStreamExtendUnsupported(error.code, error.message)) {
          throw new AppError(
            409,
            "This doorbell cannot extend a live stream. A new stream will start.",
            "stream_extend_unsupported",
          );
        }
        throw error;
      }
    }),
  );

  router.post(
    "/stream/stop",
    guard,
    asyncHandler(async (req, res) => {
      const body = parseBody(sessionSchema, req.body);
      try {
        await withGoogle(deps, (token) =>
          executeCommand(
            deps.config,
            token,
            body.deviceId,
            "sdm.devices.commands.CameraLiveStream.StopWebRtcStream",
            { mediaSessionId: body.mediaSessionId },
          ),
        );
      } catch (error) {
        deps.logger.warn({ err: error }, "Stop stream was rejected");
      }
      res.status(204).end();
    }),
  );

  return router;
}
