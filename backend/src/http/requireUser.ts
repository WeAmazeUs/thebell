import type { RequestHandler } from "express";
import type { AppConfig } from "../config.js";
import { AppError } from "../errors.js";
import { verifyAccessToken } from "../auth/tokens.js";

export function requireUser(config: AppConfig): RequestHandler {
  return (req, _res, next) => {
    const header = req.header("authorization");
    if (!header?.toLowerCase().startsWith("bearer ")) {
      next(new AppError(401, "Sign in required", "unauthorized"));
      return;
    }
    try {
      req.user = verifyAccessToken(header.slice(7).trim(), config.jwtSecret);
      next();
    } catch (error) {
      next(error instanceof AppError ? error : new AppError(401, "Sign in required", "unauthorized"));
    }
  };
}
