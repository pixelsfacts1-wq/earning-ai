import "server-only";
import { takeToken } from "@/lib/auth/rate-limit";
import { authenticateApp } from "@/lib/gateway/app-auth";
import type { AppSlug } from "@/lib/integrations/catalog";
import { ssoError } from "./server";

/**
 * Server-to-server SSO calls (/api/sso/token, /me, /logout, /apps): `Authorization: Bearer <app
 * token>`, checked exactly like the API gateway (hash in app_clients, constant-time compare,
 * 30 failed attempts per IP per minute). Plus a per-app limit for each endpoint.
 */
export async function appFromRequest(req: Request, endpoint: string, perMinute: number): Promise<AppSlug | Response> {
  const auth = await authenticateApp(req);
  if (!auth.ok) {
    if (auth.reason === "lookup_failed") return ssoError("internal_error", "Earning AI could not check the app token.", 500);
    if (auth.reason === "blocked") return ssoError("app_rate_limited", "Too many failed attempts. Try again in a minute.", 429);
    return ssoError("app_unauthorized", "Missing or invalid app token.", 401);
  }
  if (!takeToken(`sso-${endpoint}:${auth.app}`, perMinute, 60_000)) {
    return ssoError("app_rate_limited", "Too many requests. Try again in a minute.", 429);
  }
  return auth.app;
}

/** Parses a small JSON body (≤ 4 KB). */
export async function smallJson(req: Request): Promise<Record<string, unknown> | null> {
  const text = await req.text().catch(() => "");
  if (!text || text.length > 4096) return null;
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
