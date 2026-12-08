import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { takeToken } from "@/lib/auth/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { APP_SLUGS, type AppSlug } from "@/lib/integrations/catalog";

/**
 * App authentication for the gateway. Every app has one random token
 * ("eat_<app-slug>_<43 base64url chars>", 256 bits) created by scripts/app-token.mjs; only its
 * SHA-256 hash is stored in public.app_clients. The token is sent as
 * `Authorization: Bearer <token>`. The hash comparison is constant-time.
 *
 * Service role: the caller is another server with no Supabase session, and token_hash must
 * not be readable through the Data API by anyone, so this narrow read (one row by app slug)
 * and the last_used_at stamp use the service role.
 *
 * Rows are cached per server instance for 30 s, so a revoke or rotation takes effect within
 * 30 s everywhere. Limits are in-memory per instance (a speed bump on serverless, like the
 * other limiters in this app): 30 failed attempts per IP per minute, then refused without a
 * lookup; GATEWAY_RATE_LIMIT_PER_MIN (default 600) requests per app per minute.
 */

const TOKEN_RE = /^eat_([a-z-]{2,40})_([A-Za-z0-9_-]{43})$/;
const CACHE_MS = 30_000;
const TOUCH_MS = 5 * 60_000;
const MAX_FAILURES_PER_MIN = 30;

type ClientRow = { hash: Buffer | null; at: number; touchedAt: number };
const cache = new Map<AppSlug, ClientRow>();
const failures = new Map<string, { count: number; resetAt: number }>();

async function loadClient(app: AppSlug): Promise<ClientRow> {
  const now = Date.now();
  const hit = cache.get(app);
  if (hit && now - hit.at < CACHE_MS) return hit;
  const { data, error } = await createAdminClient()
    .from("app_clients")
    .select("token_hash, revoked_at")
    .eq("app_slug", app)
    .maybeSingle<{ token_hash: string; revoked_at: string | null }>();
  if (error) throw new Error("app_clients lookup failed");
  const row: ClientRow = {
    hash: data && !data.revoked_at ? Buffer.from(data.token_hash, "hex") : null,
    at: now,
    touchedAt: hit?.touchedAt ?? 0,
  };
  cache.set(app, row);
  return row;
}

function touch(app: AppSlug, row: ClientRow) {
  const now = Date.now();
  if (now - row.touchedAt < TOUCH_MS) return;
  row.touchedAt = now;
  void createAdminClient()
    .from("app_clients")
    .update({ last_used_at: new Date(now).toISOString() })
    .eq("app_slug", app)
    .then(
      () => undefined,
      () => undefined,
    );
}

function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

function tooManyFailures(ip: string): boolean {
  const f = failures.get(ip);
  return !!f && f.resetAt > Date.now() && f.count >= MAX_FAILURES_PER_MIN;
}

function noteFailure(ip: string) {
  const now = Date.now();
  if (failures.size > 10_000) failures.clear();
  const f = failures.get(ip);
  if (!f || f.resetAt <= now) failures.set(ip, { count: 1, resetAt: now + 60_000 });
  else f.count += 1;
}

export type AppAuth = { ok: true; app: AppSlug } | { ok: false; reason: "missing" | "invalid" | "blocked" | "lookup_failed" };

export async function authenticateApp(req: Request): Promise<AppAuth> {
  const ip = clientIp(req);
  if (tooManyFailures(ip)) return { ok: false, reason: "blocked" };
  const fail = (reason: "missing" | "invalid"): AppAuth => {
    noteFailure(ip);
    return { ok: false, reason };
  };

  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
  if (!m) return fail("missing");
  const token = m[1];
  const app = TOKEN_RE.exec(token)?.[1];
  if (!app || !(APP_SLUGS as readonly string[]).includes(app)) return fail("invalid");

  let row: ClientRow;
  try {
    row = await loadClient(app as AppSlug);
  } catch {
    return { ok: false, reason: "lookup_failed" };
  }
  const given = createHash("sha256").update(token, "utf8").digest();
  // Compare against a dummy hash when the app has no active token, so timing does not differ.
  const expected = row.hash ?? Buffer.alloc(32);
  const equal = timingSafeEqual(given, expected);
  if (!equal || !row.hash) return fail("invalid");
  touch(app as AppSlug, row);
  return { ok: true, app: app as AppSlug };
}

export function allowAppRequest(app: AppSlug): boolean {
  const limit = Number(process.env.GATEWAY_RATE_LIMIT_PER_MIN) || 600;
  return takeToken(`gateway-app:${app}`, limit, 60_000);
}
