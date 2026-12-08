import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { ensureAdminEmailsSynced } from "@/lib/auth/admin-emails";
import { PROFILE_COLUMNS, homeFor, type Profile } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";

const OTP_TYPES: readonly EmailOtpType[] = ["signup", "email", "recovery", "email_change", "invite", "magiclink"];

function go(request: NextRequest, path: string) {
  const res = NextResponse.redirect(new URL(path, request.nextUrl.origin));
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}

/**
 * Landing point for every Supabase Auth email link.
 *
 * Supports both link styles:
 *   - token_hash + type  (recommended templates in supabase/templates; works in any browser)
 *   - code               (Supabase default templates, PKCE; needs the browser that asked)
 *
 * Destinations are fixed paths chosen here, never taken from the URL, so the route
 * cannot be used as an open redirect.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const tokenHash = params.get("token_hash");
  const rawType = params.get("type");
  const code = params.get("code");
  const isRecovery = rawType === "recovery" || params.get("next") === "reset";

  // Supabase redirects here with ?error=... when a link is expired or already used.
  if (params.get("error") || params.get("error_code")) return go(request, "/login?notice=link_invalid");

  // Make sure the admin list is in the database before the confirmation trigger runs.
  await ensureAdminEmailsSynced();

  const supabase = await createClient();
  let ok = false;

  if (tokenHash && rawType && (OTP_TYPES as readonly string[]).includes(rawType)) {
    const { error } = await supabase.auth.verifyOtp({ type: rawType as EmailOtpType, token_hash: tokenHash });
    ok = !error;
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    ok = !error;
    // A sign-up link opened in a different browser: Supabase has already confirmed the
    // email before redirecting here, only the session could not be created.
    if (!ok && !isRecovery) return go(request, "/request-received");
  }

  if (!ok) return go(request, "/login?notice=link_invalid");

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return go(request, "/login?notice=link_invalid");

  const { data: profile } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", user.id)
    .maybeSingle<Profile>();

  // Password reset, and first sign-in of an admin (whose sign-up password was discarded
  // on confirmation; see supabase/migrations): keep the session and choose a password.
  if (isRecovery) return go(request, "/reset-password");
  if (profile?.role === "admin" && rawType !== "email_change") return go(request, "/reset-password?welcome=admin");

  const destination = profile ? homeFor(profile) : null;
  if (destination) return go(request, destination);

  // Pending or rejected: no session is kept.
  await supabase.auth.signOut({ scope: "local" });
  if (profile?.status === "rejected") return go(request, "/login?notice=rejected");

  const res = go(request, "/request-received");
  const firstName = profile?.full_name.trim().split(/\s+/)[0];
  if (firstName) {
    res.cookies.set("ea_welcome", firstName.slice(0, 40), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/request-received",
      maxAge: 600,
    });
  }
  return res;
}
