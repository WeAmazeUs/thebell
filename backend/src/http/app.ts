import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { AppError } from "../errors.js";
import type { AppDeps } from "../deps.js";
import type { Logger } from "../logger.js";
import { createRouter } from "./routes.js";

function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, _next) => {
    if (err instanceof AppError) {
      if (err.status >= 500) logger.error({ err, path: req.path }, err.message);
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    logger.error({ err, path: req.path }, "Unhandled error");
    res.status(500).json({ error: "Something went wrong", code: "internal" });
  };
}

export function createApp(deps: AppDeps) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
  );
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || deps.config.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  app.use((req, res, next) => {
    if (req.path === "/api/health") {
      next();
      return;
    }
    const started = Date.now();
    const requestPath = req.originalUrl.split("?")[0];
    res.on("finish", () => {
      deps.logger.info(
        { method: req.method, path: requestPath, status: res.statusCode, ms: Date.now() - started },
        "request",
      );
    });
    next();
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many attempts. Try again later.", code: "rate_limited" },
  });
  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests. Try again later.", code: "rate_limited" },
  });

  app.get("/", (_req, res) => {
    res.json({ service: "thebell", health: "/api/health" });
  });
  app.use("/api/auth", authLimiter);
  app.use("/api", apiLimiter, createRouter(deps));
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found", code: "not_found" });
  });
  app.use(errorHandler(deps.logger));
  return app;
}
