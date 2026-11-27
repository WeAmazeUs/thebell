import pino from "pino";
import type { AppConfig } from "./config.js";

export function createLogger(config: Pick<AppConfig, "nodeEnv">) {
  return pino({
    level: config.nodeEnv === "production" ? "info" : "debug",
    redact: {
      paths: [
        "req.headers.authorization",
        "accessToken",
        "refreshToken",
        "password",
        "passwordHash",
        "offerSdp",
        "answerSdp",
        "client_secret",
      ],
      censor: "[redacted]",
    },
    transport:
      config.nodeEnv === "development"
        ? { target: "pino-pretty", options: { colorize: true } }
        : undefined,
  });
}

export type Logger = ReturnType<typeof createLogger>;
