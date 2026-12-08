import "server-only";
import { siteUrl } from "@/lib/site-url";

/**
 * Structured gateway errors: `{ error: { code, message, provider, app, fixUrl, ... } }`.
 * Messages are short, written for the person who has to fix it, and never contain keys or
 * upstream bodies (only a short, key-redacted upstream message where it helps).
 */

export const GATEWAY_ERRORS = {
  app_unauthorized: 401,
  app_rate_limited: 429,
  path_not_allowed: 403,
  host_not_allowed: 403,
  payload_too_large: 413,
  bad_request: 400,
  integration_not_connected: 409,
  app_not_enabled: 403,
  key_rejected: 502,
  rate_limited: 429,
  budget_exceeded: 402,
  timeout: 504,
  upstream_error: 502,
  internal_error: 500,
} as const;

export type GatewayErrorCode = keyof typeof GATEWAY_ERRORS;

export type GatewayErrorBody = {
  error: {
    code: GatewayErrorCode;
    message: string;
    provider: string | null;
    app: string | null;
    fixUrl: string | null;
    upstreamStatus?: number;
    upstreamMessage?: string;
    retryAfter?: number;
  };
};

/** Admin page that fixes it: the provider's drawer on API Integrations. */
export function fixUrlFor(providerKey: string | null): string {
  const base = `${siteUrl()}/admin/integrations`;
  return providerKey ? `${base}?provider=${encodeURIComponent(providerKey)}` : base;
}

/** Spend > Budgets & alerts (budget_exceeded). */
export function budgetFixUrl(): string {
  return `${siteUrl()}/admin/integrations/spend/budgets`;
}

export function gatewayError(
  code: GatewayErrorCode,
  message: string,
  ctx: {
    provider?: string | null;
    app?: string | null;
    fixUrl?: string | null;
    upstreamStatus?: number;
    upstreamMessage?: string;
    retryAfter?: number;
  } = {},
): Response {
  const body: GatewayErrorBody = {
    error: {
      code,
      message,
      provider: ctx.provider ?? null,
      app: ctx.app ?? null,
      fixUrl: ctx.fixUrl === undefined ? null : ctx.fixUrl,
      ...(ctx.upstreamStatus ? { upstreamStatus: ctx.upstreamStatus } : {}),
      ...(ctx.upstreamMessage ? { upstreamMessage: ctx.upstreamMessage } : {}),
      ...(ctx.retryAfter ? { retryAfter: ctx.retryAfter } : {}),
    },
  };
  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-ea-error": code,
  };
  if (ctx.retryAfter) headers["retry-after"] = String(ctx.retryAfter);
  if (code === "app_unauthorized") headers["www-authenticate"] = 'Bearer realm="earning-ai-gateway"';
  return new Response(JSON.stringify(body), { status: GATEWAY_ERRORS[code], headers });
}

/**
 * A short upstream error message for the app: the provider's own `error.message` (or similar),
 * whitespace-collapsed, 200 chars, with the key and anything key-shaped removed.
 */
export function upstreamMessage(body: string, key: string): string | undefined {
  let msg: unknown = null;
  try {
    const j = JSON.parse(body) as Record<string, unknown> | null;
    const err = j?.error;
    msg =
      (typeof err === "object" && err !== null ? (err as { message?: unknown }).message : err) ??
      j?.message ??
      j?.detail ??
      null;
  } catch {
    msg = null;
  }
  if (typeof msg !== "string" || !msg.trim()) return undefined;
  let s = msg.replace(/\s+/g, " ").trim();
  if (key) s = s.split(key).join("[key]");
  // Anything that looks like a credential (long token-ish runs, e.g. "sk-...", masked keys).
  s = s
    .replace(/\b(sk|rk|pk|ak|eat|re|exa|key)[-_](?=[A-Za-z_*.-]*[\d*])[A-Za-z0-9_*.-]{6,}/gi, "[key]")
    // Masked keys such as "ak_**ea78" or "sk-...abcd".
    .replace(/\b[A-Za-z0-9]{1,12}[-_]?(\*{2,}|\.{3}|…)[A-Za-z0-9]{2,8}\b/g, "[key]")
    .replace(/[A-Za-z0-9_-]{32,}/g, "[redacted]");
  return s.slice(0, 200);
}

/**
 * "ai" fallback rule: retry the same request on the next AI key (OpenRouter → direct keys) when
 * this key, its credit, its spend cap or its provider failed before answering. Not for problems
 * with the request itself (bad JSON, 400/422, too large), which every key would refuse.
 */
const FALLBACK_CODES = new Set<GatewayErrorCode>(["key_rejected", "budget_exceeded", "rate_limited", "timeout", "host_not_allowed"]);
export function shouldFallBack(code: GatewayErrorCode, httpStatus: number | null): boolean {
  if (FALLBACK_CODES.has(code)) return true;
  if (code !== "upstream_error") return false;
  return httpStatus === null || httpStatus === 402 || httpStatus === 404 || httpStatus === 408 || httpStatus >= 500;
}
