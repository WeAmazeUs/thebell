import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";
import { Server } from "socket.io";
import { verifyAccessToken } from "./auth/tokens.js";
import { loadConfig } from "./config.js";
import type { AppDeps } from "./deps.js";
import { ingestSdmMessage, pruneEvents } from "./google/ingest.js";
import { getAccessToken } from "./google/oauth.js";
import { createPubSubTokenProvider, startPubSubLoop } from "./google/pubsub.js";
import { createApp } from "./http/app.js";
import { createLogger } from "./logger.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(here, "..");
const repoRoot = path.resolve(here, "../..");
dotenv.config({ path: path.join(repoRoot, ".env") });
dotenv.config({ path: path.join(backendRoot, ".env"), override: true });

const config = loadConfig();
const logger = createLogger(config);
const prisma = new PrismaClient();
const deps: AppDeps = { config, logger, prisma, io: { emit() {} } };
const app = createApp(deps);

const server =
  config.sslCertPath && config.sslKeyPath
    ? https.createServer(
        {
          cert: fs.readFileSync(config.sslCertPath),
          key: fs.readFileSync(config.sslKeyPath),
        },
        app,
      )
    : http.createServer(app);

const io = new Server(server, {
  cors: { origin: config.corsOrigins },
});
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (typeof token !== "string" || !token) {
    next(new Error("unauthorized"));
    return;
  }
  try {
    verifyAccessToken(token, config.jwtSecret);
    next();
  } catch {
    next(new Error("unauthorized"));
  }
});
deps.io = io;

const stopPubSub = config.pubsubSubscription
  ? startPubSubLoop({
      subscription: config.pubsubSubscription,
      logger,
      getAccessToken: createPubSubTokenProvider(),
      onMessage: (message) => ingestSdmMessage(deps, message),
    })
  : () => {};

const retentionTimer = setInterval(() => {
  void pruneEvents(deps).catch((error: unknown) => logger.error({ err: error }, "Event prune failed"));
}, 12 * 60 * 60 * 1000);

const tokenTimer = setInterval(() => {
  void getAccessToken(deps).catch((error: unknown) => {
    logger.warn({ err: error }, "Scheduled Google token refresh skipped");
  });
}, 12 * 60 * 60 * 1000);

server.listen(config.port, () => {
  logger.info(
    {
      port: config.port,
      google: Boolean(config.googleClientId && config.googleProjectId),
      pubsub: Boolean(config.pubsubSubscription),
      simulation: config.allowEventSimulation,
      https: Boolean(config.sslCertPath && config.sslKeyPath),
    },
    "Nest doorbell API listening",
  );
  void getAccessToken(deps).catch(() => {});
  void pruneEvents(deps).catch((error: unknown) => logger.error({ err: error }, "Event prune failed"));
});

function shutdown() {
  stopPubSub();
  clearInterval(retentionTimer);
  clearInterval(tokenTimer);
  server.close(() => {
    void prisma.$disconnect().finally(() => process.exit(0));
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
