import { execSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { Express } from "express";
import { loadConfig } from "../src/config.js";
import { createLogger } from "../src/logger.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = mkdtempSync(path.join(tmpdir(), "thebell-"));
const dbFile = path.join(dir, "test.db").replace(/\\/g, "/");

process.env.DATABASE_URL = `file:${dbFile}`;
process.env.JWT_SECRET = "test-secret-value-123456";
process.env.NODE_ENV = "test";
process.env.ALLOW_EVENT_SIMULATION = "true";
process.env.CORS_ORIGINS = "http://localhost:5173";
process.env.FRONTEND_URL = "http://localhost:5173";
process.env.GOOGLE_CLIENT_ID = "";
process.env.GOOGLE_CLIENT_SECRET = "";
process.env.GOOGLE_PROJECT_ID = "";
process.env.PUBSUB_SUBSCRIPTION = "";

execSync("npx prisma migrate deploy", {
  cwd: root,
  env: process.env,
  stdio: "pipe",
});

describe("household API", () => {
  let app: Express;
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const { createApp } = await import("../src/http/app.js");
    const config = loadConfig();
    app = createApp({
      config,
      logger: createLogger(config),
      prisma,
      io: { emit() {} },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  test("registers one account, stores a ring, and rejects a second account", async () => {
    const health = await request(app).get("/api/health");
    expect(health.status).toBe(200);
    expect(health.body.simulationEnabled).toBe(true);

    const setup = await request(app).get("/api/auth/setup");
    expect(setup.body.needsSetup).toBe(true);

    const created = await request(app).post("/api/auth/register").send({ username: "ada", password: "correct-horse" });
    expect(created.status).toBe(201);
    const token = created.body.token as string;

    const again = await request(app).post("/api/auth/register").send({ username: "ada", password: "correct-horse" });
    expect(again.status).toBe(403);

    const denied = await request(app).post("/api/auth/login").send({ username: "ada", password: "wrong-password" });
    expect(denied.status).toBe(401);

    const signedIn = await request(app).post("/api/auth/login").send({ username: "ada", password: "correct-horse" });
    expect(signedIn.status).toBe(200);

    const me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    expect(me.body.username).toBe("ada");

    const missing = await request(app).get("/api/devices");
    expect(missing.status).toBe(401);

    const ring = await request(app)
      .post("/api/events/simulate")
      .set("Authorization", `Bearer ${token}`)
      .send({ type: "doorbell" });
    expect(ring.status).toBe(201);
    expect(ring.body.event.opensLiveStream).toBe(true);

    const events = await request(app).get("/api/events").set("Authorization", `Bearer ${token}`);
    expect(events.body.events).toHaveLength(1);
    expect(events.body.events[0].type).toBe("doorbell");

    const summary = await request(app).get("/api/summary").set("Authorization", `Bearer ${token}`);
    expect(summary.body.lastDoorbellAt).toBeTruthy();
  });
});
