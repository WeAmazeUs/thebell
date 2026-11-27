import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1).default("file:../data/thebell.db"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
  CORS_ORIGINS: z.string().default("http://localhost:5173,http://localhost:8080"),
  FRONTEND_URL: z.string().default("http://localhost:5173"),
  GOOGLE_CLIENT_ID: z.string().default(""),
  GOOGLE_CLIENT_SECRET: z.string().default(""),
  GOOGLE_PROJECT_ID: z.string().default(""),
  GOOGLE_REDIRECT_URI: z.string().default("http://localhost:3000/api/google/callback"),
  PUBSUB_SUBSCRIPTION: z.string().default(""),
  ALLOW_EVENT_SIMULATION: z.string().optional(),
  EVENT_RETENTION_DAYS: z.coerce.number().int().nonnegative().default(90),
  SSL_CERT_PATH: z.string().default(""),
  SSL_KEY_PATH: z.string().default(""),
});

export interface AppConfig {
  nodeEnv: "development" | "test" | "production";
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  corsOrigins: string[];
  frontendUrl: string;
  googleClientId: string;
  googleClientSecret: string;
  googleProjectId: string;
  googleRedirectUri: string;
  pubsubSubscription: string;
  allowEventSimulation: boolean;
  eventRetentionDays: number;
  sslCertPath: string;
  sslKeyPath: string;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(parsed.error.issues.map((issue) => issue.message).join("; "));
  }
  const value = parsed.data;
  const allowEventSimulation =
    value.ALLOW_EVENT_SIMULATION === "true" ||
    (value.ALLOW_EVENT_SIMULATION !== "false" && value.NODE_ENV === "development");

  return {
    nodeEnv: value.NODE_ENV,
    port: value.PORT,
    databaseUrl: value.DATABASE_URL,
    jwtSecret: value.JWT_SECRET,
    corsOrigins: value.CORS_ORIGINS.split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
    frontendUrl: value.FRONTEND_URL.replace(/\/$/, ""),
    googleClientId: value.GOOGLE_CLIENT_ID.trim(),
    googleClientSecret: value.GOOGLE_CLIENT_SECRET.trim(),
    googleProjectId: value.GOOGLE_PROJECT_ID.trim(),
    googleRedirectUri: value.GOOGLE_REDIRECT_URI.trim(),
    pubsubSubscription: value.PUBSUB_SUBSCRIPTION.trim(),
    allowEventSimulation,
    eventRetentionDays: value.EVENT_RETENTION_DAYS,
    sslCertPath: value.SSL_CERT_PATH.trim(),
    sslKeyPath: value.SSL_KEY_PATH.trim(),
  };
}

export function googleConfigured(config: AppConfig): boolean {
  return Boolean(
    config.googleClientId &&
      config.googleClientSecret &&
      config.googleProjectId &&
      config.googleRedirectUri,
  );
}
