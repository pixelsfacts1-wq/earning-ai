import { createHash } from "node:crypto";

/**
 * Pure SSO checks (no I/O), shared by the routes in src/app/sso and src/app/api/sso and unit-tested
 * in sso.test.ts.
 */

/** `state` from the app: opaque, random, URL-safe. Echoed back unchanged. */
export function isValidState(state: string | null): state is string {
  return !!state && /^[A-Za-z0-9_-]{22,128}$/.test(state);
}

/** One-time codes and sign-out tickets: "eac_" / "eao_" + 43 base64url chars (256 bits). */
export function isCodeShaped(code: unknown, purpose: "login" | "logout"): code is string {
  const prefix = purpose === "login" ? "eac_" : "eao_";
  return typeof code === "string" && code.length === 47 && code.startsWith(prefix) && /^[A-Za-z0-9_-]{43}$/.test(code.slice(4));
}

export function hashCode(code: string): string {
  return createHash("sha256").update(code, "utf8").digest("hex");
}

/**
 * A callback URL is allowed only when it is byte-for-byte one of the app's registered
 * redirect_uris (no prefix or wildcard matching) and is a plain https URL. http is accepted only
 * for localhost callbacks while Earning AI itself runs locally (`localDev`), so production never
 * hands a code to a localhost listener.
 */
export function isRedirectAllowed(uri: string | null, registered: readonly string[], localDev: boolean): uri is string {
  if (!uri || uri.length > 500 || !registered.includes(uri)) return false;
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (url.username || url.password || url.hash || url.search) return false;
  if (url.protocol === "https:") return true;
  return localDev && url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
}

/** True when SITE_URL points at this machine (local development). */
export function isLocalSite(site: string): boolean {
  try {
    const { protocol, hostname } = new URL(site);
    return protocol === "http:" && (hostname === "localhost" || hostname === "127.0.0.1");
  } catch {
    return false;
  }
}

/**
 * `next` on /login: only the SSO authorize endpoint may be resumed after logging in, so the login
 * form can never become an open redirect. Returns the path to continue to, or null.
 */
export function safeNext(next: unknown): string | null {
  if (typeof next !== "string" || next.length > 2000 || !next.startsWith("/sso/authorize?")) return null;
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return null;
  try {
    const base = "http://earning-ai.invalid";
    const url = new URL(next, base);
    if (url.origin !== base || url.pathname !== "/sso/authorize") return null;
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

/** An app session is active when it started after the user's last sign-out (if any). */
export function sessionStillActive(signedOutAt: string | null, sessionStartedAt: string): boolean {
  const started = Date.parse(sessionStartedAt);
  if (!Number.isFinite(started)) return false;
  if (!signedOutAt) return true;
  return Date.parse(signedOutAt) < started;
}

/** Code lifetime in seconds: SSO_CODE_TTL (10–60), default 60. */
export function codeTtlSeconds(raw: string | undefined): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 60;
  return Math.min(60, Math.max(10, Math.floor(n)));
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
