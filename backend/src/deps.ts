import type { PrismaClient } from "@prisma/client";
import type { AppConfig } from "./config.js";
import type { Logger } from "./logger.js";

export interface EventBus {
  emit(event: string, payload: unknown): void;
}

export interface AppDeps {
  config: AppConfig;
  logger: Logger;
  prisma: PrismaClient;
  io: EventBus;
}
