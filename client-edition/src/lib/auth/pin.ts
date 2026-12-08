import "server-only";
import { createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import type { User } from "@supabase/supabase-js";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { supabaseAnonKey, supabaseUrl } from "@/lib/supabase/env";

/**
 * 6-digit PIN login for a single owner per deployment.
 *
 * The owner is one Supabase Auth user with a fixed internal email (OWNER_ACCOUNT_EMAIL, never shown
 * and never mailed). Its Supabase password is HMAC(PIN_SECRET, pin): a strong value nobody can guess
 * from the 6 digits alone, so the public Supabase Auth endpoint cannot be used to brute-force the PIN.
 * Every PIN check goes through this server, which locks the account after repeated failures.
 *
 * Lockout state and the recovery-code hash live in the user's app_metadata, which only the service
 * role can write. No extra table is needed.
 */

export const PIN_LENGTH = 6;
/** Failed PIN or recovery attempts allowed before a lockout. */
const MAX_FAILS = 5;
const BASE_LOCK_MS = 15 * 60_000;
const MAX_LOCK_MS = 24 * 60 * 60_000;
/** The PIN is asked again after this long, even if the browser stays open. */
export const SESSION_MAX_AGE_S = 12 * 60 * 60;

type PinMeta = {
  pin_owner?: boolean;
  pin_fails?: number;
  pin_lockouts?: number;
  pin_locked_until?: number;
  recovery_hash?: string;
  recovery_fails?: number;
  recovery_lockouts?: number;
  recovery_locked_until?: number;
  /** Unix seconds. Sessions started before this are no longer accepted. */
  pin_changed_at?: number;
};

function requiredEnv(name: string, minLength: number): string {
  const v = process.env[name];
  if (!v || v.length < minLength) throw new Error(`${name} is not set (at least ${minLength} characters)`);
  return v;
}

export function ownerEmail(): string {
  return (process.env.OWNER_ACCOUNT_EMAIL || "owner@example.com").trim().toLowerCase();
}

/** The Supabase password for a PIN. The suffix satisfies any Supabase character-class password rule. */
export function pinPassword(pin: string): string {
  const mac = createHmac("sha256", requiredEnv("PIN_SECRET", 32)).update(`earning-ai-pin:${pin}`).digest("base64url");
  return `${mac}!aA1`;
}

/** Timing-safe check of the deployer's OWNER_RESET_KEY. */
export function isOwnerResetKey(value: string): boolean {
  const key = requiredEnv("OWNER_RESET_KEY", 16);
  const a = Buffer.from(value.trim());
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Rejects PINs that are trivial to guess: one repeated digit or a straight run (123456, 654321). */
export function isWeakPin(pin: string): boolean {
  if (/^(\d)\1+$/.test(pin)) return true;
  const d = [...pin].map(Number);
  const step = d[1] - d[0];
  return Math.abs(step) === 1 && d.every((v, i) => i === 0 || v - d[i - 1] === step);
}

// ---------------------------------------------------------------------------
// Recovery codes: 12 characters, no look-alikes (0/O, 1/I/L), shown once as XXXX-XXXX-XXXX.
// ---------------------------------------------------------------------------
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newRecoveryCode(): string {
  const chars = Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8)}`;
}

function normalizeCode(code: string) {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function hashRecoveryCode(code: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(normalizeCode(code), salt, 32);
  return `${salt.toString("base64url")}.${hash.toString("base64url")}`;
}

function matchesRecoveryCode(code: string, stored: string | undefined): boolean {
  if (!stored) return false;
  const [salt, hash] = stored.split(".");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const actual = scryptSync(normalizeCode(code), Buffer.from(salt, "base64url"), 32);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// ---------------------------------------------------------------------------
// The owner account
// ---------------------------------------------------------------------------
function meta(user: User): PinMeta {
  return (user.app_metadata ?? {}) as PinMeta;
}

export function isOwner(user: User): boolean {
  return meta(user).pin_owner === true && (user.email ?? "").toLowerCase() === ownerEmail();
}

/** Seconds since epoch before which sessions are invalid (PIN changed or reset). */
export function pinChangedAt(user: User): number {
  return meta(user).pin_changed_at ?? 0;
}

/** The owner account, or null when no PIN has been set up on this deployment yet. */
export async function findOwner(): Promise<User | null> {
  const admin = createAdminClient();
  const email = ownerEmail();
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`Could not read the owner account (${error.code ?? error.status ?? "unknown"})`);
    const hit = data.users.find((u) => (u.email ?? "").toLowerCase() === email);
    if (hit) return meta(hit).pin_owner === true ? hit : null;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function writeMeta(user: User, patch: PinMeta, password?: string) {
  const { error } = await createAdminClient().auth.admin.updateUserById(user.id, {
    app_metadata: { ...meta(user), ...patch },
    ...(password ? { password } : {}),
  });
  if (error) throw new Error(`Could not update the owner account (${error.code ?? error.status ?? "unknown"})`);
}

/** Makes sure the owner's profile is an approved admin (RLS gives admins the admin screens). */
export async function ensureOwnerProfile(userId: string) {
  const { error } = await createAdminClient()
    .from("profiles")
    .update({ role: "admin", status: "approved", full_name: "Owner" })
    .eq("id", userId);
  if (error) throw new Error(`Could not prepare the owner profile (${error.code ?? "unknown"})`);
}

/** Creates the owner with a PIN. Returns the one-time recovery code. */
export async function createOwner(pin: string): Promise<{ user: User; recoveryCode: string }> {
  const recoveryCode = newRecoveryCode();
  const now = Math.floor(Date.now() / 1000);
  const { data, error } = await createAdminClient().auth.admin.createUser({
    email: ownerEmail(),
    password: pinPassword(pin),
    email_confirm: true,
    user_metadata: { full_name: "Owner" },
    app_metadata: { pin_owner: true, recovery_hash: hashRecoveryCode(recoveryCode), pin_changed_at: now },
  });
  if (error || !data.user) throw new Error(`Could not create the owner account (${error?.code ?? error?.status ?? "unknown"})`);
  await ensureOwnerProfile(data.user.id);
  return { user: data.user, recoveryCode };
}

// ---------------------------------------------------------------------------
// Lockout
// ---------------------------------------------------------------------------
type Kind = "pin" | "recovery";

/** Minutes left on a lockout, or 0 when attempts are allowed. */
export function lockedMinutes(user: User, kind: Kind): number {
  const until = meta(user)[`${kind}_locked_until`] ?? 0;
  const left = until - Date.now();
  return left > 0 ? Math.ceil(left / 60_000) : 0;
}

/** Records a failed attempt; returns minutes locked if this failure started a lockout. */
export async function recordFailure(user: User, kind: Kind): Promise<number> {
  const m = meta(user);
  const fails = (m[`${kind}_fails`] ?? 0) + 1;
  if (fails < MAX_FAILS) {
    await writeMeta(user, { [`${kind}_fails`]: fails });
    return 0;
  }
  const lockouts = (m[`${kind}_lockouts`] ?? 0) + 1;
  const ms = Math.min(BASE_LOCK_MS * 2 ** (lockouts - 1), MAX_LOCK_MS);
  await writeMeta(user, { [`${kind}_fails`]: 0, [`${kind}_lockouts`]: lockouts, [`${kind}_locked_until`]: Date.now() + ms });
  return Math.ceil(ms / 60_000);
}

export async function clearFailures(user: User, kind: Kind) {
  const m = meta(user);
  if (!m[`${kind}_fails`] && !m[`${kind}_lockouts`] && !m[`${kind}_locked_until`]) return;
  await writeMeta(user, { [`${kind}_fails`]: 0, [`${kind}_lockouts`]: 0, [`${kind}_locked_until`]: 0 });
}

/** Checks a PIN without creating a session (separate client, nothing stored). */
export async function pinMatches(pin: string): Promise<boolean> {
  const client = createPlainClient(supabaseUrl(), supabaseAnonKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email: ownerEmail(), password: pinPassword(pin) });
  if (error || !data.session) return false;
  await client.auth.signOut({ scope: "local" });
  return true;
}

export function recoveryCodeMatches(user: User, code: string): boolean {
  return matchesRecoveryCode(code, meta(user).recovery_hash);
}

/**
 * Sets a new PIN and a new recovery code, and ends every existing session (they started before
 * pin_changed_at). Returns the new recovery code.
 */
export async function replacePin(user: User, pin: string): Promise<string> {
  const recoveryCode = newRecoveryCode();
  await writeMeta(
    user,
    {
      recovery_hash: hashRecoveryCode(recoveryCode),
      pin_changed_at: Math.floor(Date.now() / 1000),
      pin_fails: 0,
      pin_lockouts: 0,
      pin_locked_until: 0,
      recovery_fails: 0,
      recovery_lockouts: 0,
      recovery_locked_until: 0,
    },
    pinPassword(pin),
  );
  return recoveryCode;
}

/** Issues a new recovery code (the old one stops working). */
export async function replaceRecoveryCode(user: User): Promise<string> {
  const recoveryCode = newRecoveryCode();
  await writeMeta(user, { recovery_hash: hashRecoveryCode(recoveryCode), recovery_fails: 0, recovery_lockouts: 0, recovery_locked_until: 0 });
  return recoveryCode;
}
