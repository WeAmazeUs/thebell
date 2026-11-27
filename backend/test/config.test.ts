import { describe, expect, test } from "vitest";
import { loadConfig } from "../src/config.js";

describe("loadConfig", () => {
  test("rejects a short JWT secret", () => {
    expect(() => loadConfig({ JWT_SECRET: "short" })).toThrow(/JWT_SECRET/);
  });

  test("enables event simulation in development unless it is turned off", () => {
    const config = loadConfig({ JWT_SECRET: "test-secret-value-123456", NODE_ENV: "development" });
    expect(config.allowEventSimulation).toBe(true);
    const disabled = loadConfig({
      JWT_SECRET: "test-secret-value-123456",
      NODE_ENV: "development",
      ALLOW_EVENT_SIMULATION: "false",
    });
    expect(disabled.allowEventSimulation).toBe(false);
  });
});
