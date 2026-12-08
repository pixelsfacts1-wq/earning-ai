"use server";

// Server actions are public POST endpoints. Next.js rejects cross-origin calls (Origin vs
// Host check), the session cookie is SameSite=Lax + HttpOnly, and every action validates
// its input and re-checks the session itself.
//
// PIN edition: one owner per deployment, who logs in with a 6-digit PIN (src/lib/auth/pin.ts).

import { redirect } from "next/navigation";
import { z } from "zod";
import type { AuthNotice } from "@/lib/auth/notices";
import { requireAdmin } from "@/lib/auth/dal";
import {
  clearFailures,
  createOwner,
  ensureOwnerProfile,
  findOwner,
  isOwnerResetKey,
  isWeakPin,
  lockedMinutes,
  ownerEmail,
  pinMatches,
  pinPassword,
  recordFailure,
  recoveryCodeMatches,
  replacePin,
  replaceRecoveryCode,
} from "@/lib/auth/pin";
import { allow } from "@/lib/auth/rate-limit";
import { markSignedOut } from "@/lib/sso/server";
import { safeNext } from "@/lib/sso/validate";
import { createClient } from "@/lib/supabase/server";
import {
  changePinSchema,
  confirmPinSchema,
  pinLoginSchema,
  recoverPinSchema,
  setupPinSchema,
  type FieldErrors,
} from "@/lib/validation";

export type FormState =
  | {
      notice?: AuthNotice;
      /** Minutes left when notice is "locked". */
      lockedFor?: number;
      fieldErrors?: FieldErrors;
      /** Set after a successful login that resumes single login (/sso/authorize): the form does a full-page navigation there. */
      redirectTo?: string;
      /** A new recovery code, shown once. */
      recoveryCode?: string;
      /** Set by the Settings forms when the change worked. */
      done?: boolean;
    }
  | undefined;

const MINUTE = 60_000;
const WEAK_PIN = "Pick a PIN that is harder to guess (not 111111 or 123456).";

function text(formData: FormData, key: string, max = 200) {
  const value = formData.get(key);
  return typeof value === "string" ? value.slice(0, max) : "";
}

function fieldErrors(error: z.ZodError): FieldErrors {
  return z.flattenError(error).fieldErrors as FieldErrors;
}

/** Starts the owner's session in this browser. */
async function signInOwner(pin: string): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: ownerEmail(), password: pinPassword(pin) });
  return !error && Boolean(data.user);
}

// ---------------------------------------------------------------------------
// First visit: set the PIN
// ---------------------------------------------------------------------------
export async function setupPinAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = setupPinSchema.safeParse({
    pin: text(formData, "pin"),
    confirmPin: text(formData, "confirmPin"),
    ownerKey: text(formData, "ownerKey"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  if (isWeakPin(parsed.data.pin)) return { fieldErrors: { pin: [WEAK_PIN] } };
  if (!(await allow("setup", [], 10, 15 * MINUTE))) return { notice: "rate_limited" };

  try {
    if (await findOwner()) return { notice: "already_set" };
    // The owner key stops a stranger from claiming a freshly deployed site before its owner does.
    if (!isOwnerResetKey(parsed.data.ownerKey)) return { fieldErrors: { ownerKey: ["That owner key is not right."] } };
    const { recoveryCode } = await createOwner(parsed.data.pin);
    if (!(await signInOwner(parsed.data.pin))) return { notice: "error" };
    return { recoveryCode };
  } catch (err) {
    console.error("[pin] setup failed", err instanceof Error ? err.message : "unknown");
    return { notice: "error" };
  }
}

// ---------------------------------------------------------------------------
// Log in with the PIN
// ---------------------------------------------------------------------------
export async function pinLoginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = pinLoginSchema.safeParse({ pin: text(formData, "pin") });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  if (!(await allow("login", [], 10, 15 * MINUTE))) return { notice: "rate_limited" };

  let owner;
  try {
    owner = await findOwner();
  } catch (err) {
    console.error("[pin] login failed", err instanceof Error ? err.message : "unknown");
    return { notice: "error" };
  }
  if (!owner) redirect("/setup");

  const locked = lockedMinutes(owner, "pin");
  if (locked) return { notice: "locked", lockedFor: locked };

  if (!(await signInOwner(parsed.data.pin))) {
    const lockedFor = await recordFailure(owner, "pin").catch(() => 0);
    return lockedFor ? { notice: "locked", lockedFor } : { notice: "invalid" };
  }
  await clearFailures(owner, "pin").catch(() => undefined);
  await ensureOwnerProfile(owner.id).catch(() => undefined);

  // Single login: continue to /sso/authorize (the only allowed `next`, see safeNext). A full-page
  // navigation, because that route answers with a redirect to the tool's registered callback.
  const next = safeNext(formData.get("next"));
  if (next) return { redirectTo: next };
  redirect("/app");
}

// ---------------------------------------------------------------------------
// Forgot PIN: recovery code (or the deployer's owner key) + a new PIN
// ---------------------------------------------------------------------------
export async function recoverPinAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = recoverPinSchema.safeParse({
    code: text(formData, "code"),
    pin: text(formData, "pin"),
    confirmPin: text(formData, "confirmPin"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  if (isWeakPin(parsed.data.pin)) return { fieldErrors: { pin: [WEAK_PIN] } };
  if (!(await allow("recover", [], 10, 15 * MINUTE))) return { notice: "rate_limited" };

  try {
    const owner = await findOwner();
    if (!owner) redirect("/setup");

    // The owner key (set by whoever deployed the site) always works; the recovery code is
    // limited by the lockout so it cannot be guessed.
    const byKey = isOwnerResetKey(parsed.data.code);
    if (!byKey) {
      const locked = lockedMinutes(owner, "recovery");
      if (locked) return { notice: "locked", lockedFor: locked };
      if (!recoveryCodeMatches(owner, parsed.data.code)) {
        const lockedFor = await recordFailure(owner, "recovery");
        return lockedFor ? { notice: "locked", lockedFor } : { notice: "bad_code" };
      }
    }

    const recoveryCode = await replacePin(owner, parsed.data.pin);
    await markSignedOut(owner.id).catch(() => undefined);
    await ensureOwnerProfile(owner.id);
    if (!(await signInOwner(parsed.data.pin))) return { notice: "error" };
    return { recoveryCode };
  } catch (err) {
    if (err && typeof err === "object" && "digest" in err) throw err; // redirect()
    console.error("[pin] recovery failed", err instanceof Error ? err.message : "unknown");
    return { notice: "error" };
  }
}

// ---------------------------------------------------------------------------
// Settings (signed in): change the PIN, get a new recovery code
// ---------------------------------------------------------------------------
async function checkCurrentPin(ownerId: string, pin: string): Promise<FormState | null> {
  if (!(await allow("confirm-pin", [`user:${ownerId}`], 10, 15 * MINUTE))) return { notice: "rate_limited" };
  const owner = await findOwner();
  if (!owner || owner.id !== ownerId) return { notice: "error" };
  const locked = lockedMinutes(owner, "pin");
  if (locked) return { notice: "locked", lockedFor: locked };
  if (await pinMatches(pin)) {
    await clearFailures(owner, "pin").catch(() => undefined);
    return null;
  }
  const lockedFor = await recordFailure(owner, "pin").catch(() => 0);
  return lockedFor ? { notice: "locked", lockedFor } : { fieldErrors: { currentPin: ["That is not your current PIN."] } };
}

export async function changePinAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const parsed = changePinSchema.safeParse({
    currentPin: text(formData, "currentPin"),
    pin: text(formData, "pin"),
    confirmPin: text(formData, "confirmPin"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  if (isWeakPin(parsed.data.pin)) return { fieldErrors: { pin: [WEAK_PIN] } };

  try {
    const failed = await checkCurrentPin(me.id, parsed.data.currentPin);
    if (failed) return failed;
    const owner = await findOwner();
    if (!owner) return { notice: "error" };
    const recoveryCode = await replacePin(owner, parsed.data.pin);
    // Other devices and tools are signed out; this browser gets a fresh session.
    await markSignedOut(owner.id).catch(() => undefined);
    if (!(await signInOwner(parsed.data.pin))) redirect("/login");
    return { done: true, recoveryCode };
  } catch (err) {
    if (err && typeof err === "object" && "digest" in err) throw err;
    console.error("[pin] change failed", err instanceof Error ? err.message : "unknown");
    return { notice: "error" };
  }
}

export async function newRecoveryCodeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const parsed = confirmPinSchema.safeParse({ currentPin: text(formData, "currentPin") });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  try {
    const failed = await checkCurrentPin(me.id, parsed.data.currentPin);
    if (failed) return failed;
    const owner = await findOwner();
    if (!owner) return { notice: "error" };
    return { done: true, recoveryCode: await replaceRecoveryCode(owner) };
  } catch (err) {
    console.error("[pin] new recovery code failed", err instanceof Error ? err.message : "unknown");
    return { notice: "error" };
  }
}

// ---------------------------------------------------------------------------
// Log out
// ---------------------------------------------------------------------------
export async function logoutAction() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  // Logout means everywhere: every device (global) and every tool opened through single login
  // (their sessions end at the next /api/sso/me check, within 5 minutes).
  if (data.user) await markSignedOut(data.user.id);
  await supabase.auth.signOut({ scope: "global" });
  redirect("/login?notice=signed_out");
}
