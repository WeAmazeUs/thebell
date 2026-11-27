const FIVE_MINUTES_MS = 5 * 60 * 1000;
const REFRESH_LEAD_MS = 20_000;
const MINIMUM_DELAY_MS = 5_000;

export function msUntilRefresh(expiresAt: string, now = Date.now()): number {
  const expiry = Date.parse(expiresAt);
  if (Number.isNaN(expiry)) return FIVE_MINUTES_MS - REFRESH_LEAD_MS;
  return Math.max(MINIMUM_DELAY_MS, expiry - now - REFRESH_LEAD_MS);
}

export function normalizeOfferSdp(offerSdp: string): string {
  if (offerSdp.endsWith("\n")) return offerSdp;
  return `${offerSdp}\n`;
}

export function isStreamExtendUnsupported(status: string, message: string): boolean {
  const text = `${status} ${message}`.toLowerCase();
  return text.includes("not supported") || text.includes("cannot be extended");
}
