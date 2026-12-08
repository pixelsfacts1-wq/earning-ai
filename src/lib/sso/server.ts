import "server-only";
import { randomBytes } from "node:crypto";
import { APP_SLUGS, type AppSlug } from "@/lib/integrations/catalog";
import { siteUrl } from "@/lib/site-url";
import { createAdminClient } from "@/lib/supabase/admin";
import { codeTtlSeconds, hashCode, isLocalSite, sessionStillActive } from "./validate";

/**
 * SSO storage (service role: callers are other servers or Earning AI's own route handlers; the
 * tables are not reachable through the Data API by anon/authenticated). See README "Single login".
 */

export const isAppSlug = (s: string | null): s is AppSlug => !!s && (APP_SLUGS as readonly string[]).includes(s);

export const localDev = () => isLocalSite(siteUrl());

/* ---------- registered redirect URIs (cached 30 s, like app tokens) ---------- */

const CLIENT_CACHE_MS = 30_000;
const clients = new Map<AppSlug, { uris: string[]; at: number }>();

/** The app's registered SSO callbacks; [] when the app has no active credential. */
export async function redirectUrisFor(app: AppSlug): Promise<string[]> {
  const hit = clients.get(app);
  if (hit && Date.now() - hit.at < CLIENT_CACHE_MS) return hit.uris;
  const { data, error } = await createAdminClient()
    .from("app_clients")
    .select("redirect_uris, revoked_at")
    .eq("app_slug", app)
    .maybeSingle();
  if (error) throw new Error("app_clients lookup failed");
  const uris = data && !data.revoked_at ? (data.redirect_uris ?? []) : [];
  clients.set(app, { uris, at: Date.now() });
  return uris;
}

/* ---------- one-time codes ---------- */

export type Purpose = "login" | "logout";

/** Creates a one-time code (login) or sign-out ticket (logout). Only its hash is stored. */
export async function createCode(input: { purpose: Purpose; app: AppSlug; userId: string; redirectUri?: string }): Promise<string> {
  const code = `${input.purpose === "login" ? "eac_" : "eao_"}${randomBytes(32).toString("base64url")}`;
  const now = Date.now();
  const supabase = createAdminClient();
  const { error } = await supabase.from("sso_codes").insert({
    code_hash: hashCode(code),
    purpose: input.purpose,
    app_slug: input.app,
    user_id: input.userId,
    redirect_uri: input.purpose === "login" ? input.redirectUri : null,
    created_at: new Date(now).toISOString(),
    expires_at: new Date(now + codeTtlSeconds(process.env.SSO_CODE_TTL) * 1000).toISOString(),
  });
  if (error) throw new Error("sso code insert failed");
  // Housekeeping: drop codes that expired more than a day ago (cheap, indexed).
  if (Math.random() < 0.05) {
    void supabase
      .from("sso_codes")
      .delete()
      .lt("expires_at", new Date(now - 86_400_000).toISOString())
      .then(
        () => undefined,
        () => undefined,
      );
  }
  return code;
}

/**
 * Consumes a code exactly once: a single conditional UPDATE (unused, unexpired, same purpose,
 * same app and, for login codes, the same redirect URI). A replayed, expired or foreign code
 * matches no row.
 */
export async function consumeCode(input: { purpose: Purpose; code: string; app?: AppSlug; redirectUri?: string }) {
  let q = createAdminClient()
    .from("sso_codes")
    .update({ used_at: new Date().toISOString() })
    .eq("code_hash", hashCode(input.code))
    .eq("purpose", input.purpose)
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString());
  if (input.app) q = q.eq("app_slug", input.app);
  if (input.purpose === "login") q = q.eq("redirect_uri", input.redirectUri ?? "");
  const { data, error } = await q.select("user_id, app_slug, created_at").maybeSingle();
  if (error) throw new Error("sso code lookup failed");
  return data ? { userId: data.user_id, app: data.app_slug as AppSlug, createdAt: data.created_at } : null;
}

/* ---------- users ---------- */

/** The minimum an app gets about a user. */
export type SsoUser = { id: string; email: string; full_name: string; role: "user" | "admin"; status: "pending" | "approved" | "rejected" };

export async function ssoUser(userId: string): Promise<SsoUser | null> {
  const { data, error } = await createAdminClient()
    .from("profiles")
    .select("id, email, full_name, role, status")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error("profile lookup failed");
  return data ? (data as SsoUser) : null;
}

export async function signedOutAt(userId: string): Promise<string | null> {
  const { data, error } = await createAdminClient().from("sso_user_state").select("signed_out_at").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("sso state lookup failed");
  return data?.signed_out_at ?? null;
}

/** Ends every app session of this user that started before now (see /api/sso/me). */
export async function markSignedOut(userId: string): Promise<void> {
  const { error } = await createAdminClient()
    .from("sso_user_state")
    .upsert({ user_id: userId, signed_out_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) console.error("[sso] could not record sign-out");
}

/** Approved, and the app session started after the last sign-out. */
export async function sessionActive(user: SsoUser | null, sessionStartedAt: string): Promise<boolean> {
  if (!user || user.status !== "approved") return false;
  return sessionStillActive(await signedOutAt(user.id), sessionStartedAt);
}

/* ---------- JSON helpers for /api/sso/* ---------- */

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

export function ssoJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

export function ssoError(code: string, message: string, status: number): Response {
  return ssoJson({ error: { code, message } }, status);
}
