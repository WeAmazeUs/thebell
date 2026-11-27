import { randomBytes } from "node:crypto";
import { AppError } from "../errors.js";
import { googleConfigured } from "../config.js";
import type { AppDeps } from "../deps.js";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SDM_SCOPE = "https://www.googleapis.com/auth/sdm.service";
const TOKEN_ROW_ID = "default";
const REFRESH_SKEW_MS = 60_000;

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

let refreshInFlight: Promise<string> | null = null;

export function buildAuthUrl(projectId: string, clientId: string, redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SDM_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://nestservices.google.com/partnerconnections/${encodeURIComponent(projectId)}/auth?${params.toString()}`;
}

async function requestToken(body: URLSearchParams): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const payload = (await response.json()) as TokenResponse;
  if (!response.ok || !payload.access_token) {
    const detail = payload.error_description || payload.error || "token exchange failed";
    throw new AppError(502, `Google OAuth: ${detail}`, "oauth_error");
  }
  return payload;
}

async function saveToken(deps: AppDeps, payload: TokenResponse, refreshToken: string): Promise<void> {
  const expiresIn = payload.expires_in ?? 3600;
  await deps.prisma.googleToken.upsert({
    where: { id: TOKEN_ROW_ID },
    create: {
      id: TOKEN_ROW_ID,
      accessToken: payload.access_token!,
      refreshToken,
      expiryDate: new Date(Date.now() + expiresIn * 1000),
      scope: payload.scope,
    },
    update: {
      accessToken: payload.access_token!,
      refreshToken,
      expiryDate: new Date(Date.now() + expiresIn * 1000),
      scope: payload.scope,
    },
  });
}

export async function createAuthUrl(deps: AppDeps): Promise<string> {
  if (!googleConfigured(deps.config)) {
    throw new AppError(409, "Google OAuth is not configured on the server", "google_not_configured");
  }
  await deps.prisma.oauthState.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  const state = randomBytes(24).toString("hex");
  await deps.prisma.oauthState.create({
    data: { state, expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
  });
  return buildAuthUrl(
    deps.config.googleProjectId,
    deps.config.googleClientId,
    deps.config.googleRedirectUri,
    state,
  );
}

export async function handleOAuthCallback(deps: AppDeps, code: string, state: string): Promise<void> {
  if (!googleConfigured(deps.config)) {
    throw new AppError(409, "Google OAuth is not configured on the server", "google_not_configured");
  }
  const saved = await deps.prisma.oauthState.findUnique({ where: { state } });
  await deps.prisma.oauthState.deleteMany({ where: { state } });
  if (!saved || saved.expiresAt.getTime() < Date.now()) {
    throw new AppError(400, "Google sign-in expired. Try connecting again.", "oauth_state");
  }

  const payload = await requestToken(
    new URLSearchParams({
      client_id: deps.config.googleClientId,
      client_secret: deps.config.googleClientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: deps.config.googleRedirectUri,
    }),
  );
  if (!payload.refresh_token) {
    throw new AppError(502, "Google did not return a refresh token. Revoke app access and connect again.", "oauth_error");
  }
  await saveToken(deps, payload, payload.refresh_token);
  deps.logger.info("Google account connected");
}

async function refreshAccessToken(deps: AppDeps, refreshToken: string): Promise<string> {
  const payload = await requestToken(
    new URLSearchParams({
      client_id: deps.config.googleClientId,
      client_secret: deps.config.googleClientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  );
  await saveToken(deps, payload, payload.refresh_token || refreshToken);
  return payload.access_token!;
}

export async function getAccessToken(deps: AppDeps, force = false): Promise<string> {
  const row = await deps.prisma.googleToken.findUnique({ where: { id: TOKEN_ROW_ID } });
  if (!row) throw new AppError(409, "Google account is not connected", "google_not_connected");
  if (!force && row.expiryDate.getTime() - Date.now() > REFRESH_SKEW_MS) return row.accessToken;
  if (!refreshInFlight) {
    refreshInFlight = refreshAccessToken(deps, row.refreshToken).finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export async function withGoogle<T>(deps: AppDeps, run: (token: string) => Promise<T>): Promise<T> {
  try {
    return await run(await getAccessToken(deps));
  } catch (error) {
    if (error instanceof AppError && error.code === "UNAUTHENTICATED") {
      return run(await getAccessToken(deps, true));
    }
    throw error;
  }
}

export async function googleConnectionStatus(deps: AppDeps): Promise<{ connected: boolean; expiresAt: string | null }> {
  const row = await deps.prisma.googleToken.findUnique({ where: { id: TOKEN_ROW_ID } });
  return { connected: Boolean(row), expiresAt: row ? row.expiryDate.toISOString() : null };
}

export async function disconnectGoogle(deps: AppDeps): Promise<void> {
  await deps.prisma.googleToken.deleteMany({ where: { id: TOKEN_ROW_ID } });
}
