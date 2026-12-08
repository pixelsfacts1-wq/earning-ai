"use server";

// Server actions are public POST endpoints. Next.js rejects cross-origin calls (Origin vs
// Host check), the session cookie is SameSite=Lax + HttpOnly, and every action validates
// its input and re-checks the session itself.

import { redirect } from "next/navigation";
import { z } from "zod";
import { ensureAdminEmailsSynced } from "@/lib/auth/admin-emails";
import type { AuthNotice } from "@/lib/auth/notices";
import { hasRecentEmailLinkSession } from "@/lib/auth/dal";
import { allow } from "@/lib/auth/rate-limit";
import { PROFILE_COLUMNS, homeFor, type Profile } from "@/lib/auth/types";
import { siteUrl } from "@/lib/site-url";
import { markSignedOut } from "@/lib/sso/server";
import { safeNext } from "@/lib/sso/validate";
import { createClient } from "@/lib/supabase/server";
import {
  forgotPasswordSchema,
  loginSchema,
  requestAccessSchema,
  resetPasswordSchema,
  type FieldErrors,
} from "@/lib/validation";

export type FormState =
  | {
      notice?: AuthNotice;
      fieldErrors?: FieldErrors;
      values?: Record<string, string>;
      /** Set after a successful login that resumes single login (/sso/authorize): the form does a full-page navigation there. */
      redirectTo?: string;
    }
  | undefined;

const MINUTE = 60_000;

function text(formData: FormData, key: string, max = 1000) {
  const value = formData.get(key);
  return typeof value === "string" ? value.slice(0, max) : "";
}

function isRateLimit(error: { status?: number; code?: string } | null) {
  return Boolean(error && (error.status === 429 || error.code?.startsWith("over_")));
}

// ---------------------------------------------------------------------------
// Request access
// ---------------------------------------------------------------------------
export async function requestAccessAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = {
    fullName: text(formData, "fullName"),
    email: text(formData, "email"),
    company: text(formData, "company"),
    intendedUse: text(formData, "intendedUse"),
  };
  const parsed = requestAccessSchema.safeParse({ ...values, password: text(formData, "password", 200) });
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  }
  const { fullName, email, password, company, intendedUse } = parsed.data;

  if (!(await allow("signup", [`email:${email}`], 5, 60 * MINUTE))) {
    return { notice: "rate_limited", values };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${siteUrl()}/auth/confirm`,
      // Profile details only. role/status are never read from metadata.
      data: { full_name: fullName, company: company ?? null, intended_use: intendedUse },
    },
  });

  if (error) {
    if (error.code === "weak_password") {
      return { fieldErrors: { password: ["Choose a stronger password."] }, values };
    }
    if (error.code === "email_address_invalid") {
      return { fieldErrors: { email: ["Use your work email address."] }, values };
    }
    if (isRateLimit(error)) return { notice: "rate_limited", values };
    // An existing address gets the same response as a new one (no account enumeration).
    if (error.code !== "user_already_exists" && error.code !== "email_exists") {
      console.error("[auth] signUp failed", error.code ?? error.status);
      return { notice: "error", values };
    }
  }

  redirect("/check-email");
}

// ---------------------------------------------------------------------------
// Log in
// ---------------------------------------------------------------------------
export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = text(formData, "email");
  const parsed = loginSchema.safeParse({ email, password: text(formData, "password", 200) });
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: { email } };
  }

  if (!(await allow("login", [`email:${parsed.data.email}`], 10, 15 * MINUTE))) {
    return { notice: "rate_limited", values: { email } };
  }

  await ensureAdminEmailsSynced();

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) {
    if (error?.code === "email_not_confirmed") return { notice: "unconfirmed", values: { email } };
    if (isRateLimit(error)) return { notice: "rate_limited", values: { email } };
    return { notice: "invalid", values: { email } };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", data.user.id)
    .maybeSingle<Profile>();

  const destination = profile ? homeFor(profile) : null;
  if (!profile || !destination) {
    // Only approved accounts keep a session.
    await supabase.auth.signOut({ scope: "local" });
    const notice: AuthNotice =
      profile?.status === "pending" ? "pending" : profile?.status === "rejected" ? "rejected" : "error";
    return { notice, values: { email } };
  }

  // Single login: continue to /sso/authorize (the only allowed `next`, see safeNext). A full-page
  // navigation, because that route answers with a redirect to the tool's registered callback.
  const next = safeNext(formData.get("next"));
  if (next) return { redirectTo: next };

  redirect(destination);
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

// ---------------------------------------------------------------------------
// Forgot / reset password
// ---------------------------------------------------------------------------
export async function forgotPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = text(formData, "email");
  const parsed = forgotPasswordSchema.safeParse({ email });
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: { email } };
  }
  if (!(await allow("recover", [`email:${parsed.data.email}`], 5, 15 * MINUTE))) {
    return { notice: "rate_limited", values: { email } };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${siteUrl()}/auth/confirm?next=reset`,
  });
  if (isRateLimit(error)) return { notice: "rate_limited", values: { email } };
  if (error) console.error("[auth] resetPasswordForEmail failed", error.code ?? error.status);

  // Same screen whether or not the address exists.
  redirect("/forgot-password/sent");
}

export async function resetPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = resetPasswordSchema.safeParse({
    password: text(formData, "password", 200),
    confirmPassword: text(formData, "confirmPassword", 200),
  });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user || !(await hasRecentEmailLinkSession())) {
    return { notice: "link_invalid" };
  }

  if (!(await allow("reset", [`user:${userData.user.id}`], 10, 15 * MINUTE))) {
    return { notice: "rate_limited" };
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") {
      return { fieldErrors: { password: ["Choose a password you have not used here before."] } };
    }
    if (error.code === "weak_password") {
      return { fieldErrors: { password: ["Choose a stronger password."] } };
    }
    if (isRateLimit(error)) return { notice: "rate_limited" };
    return { notice: "error" };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, status")
    .eq("id", userData.user.id)
    .maybeSingle<Pick<Profile, "role" | "status">>();
  const destination = profile ? homeFor(profile) : null;
  if (destination) redirect(destination);

  await supabase.auth.signOut({ scope: "local" });
  redirect("/login?notice=password_updated");
}
