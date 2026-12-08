import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PROFILE_COLUMNS, type Profile } from "./types";

export type CurrentUser = { id: string; email: string; profile: Profile };

/**
 * Data access layer: the single place that answers "who is calling?".
 *
 * Uses supabase.auth.getUser(), which asks Supabase Auth to validate the session on every
 * request (a revoked or signed-out session fails immediately), then reads the profile
 * through RLS, so role and status are always fresh from the database. Memoised per request.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", data.user.id)
    .maybeSingle<Profile>();
  if (!profile) return null;

  return { id: data.user.id, email: data.user.email ?? profile.email, profile };
});

/** For /app: any approved account (users and admins). */
export async function requireApproved(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.profile.status !== "approved") redirect(`/login?notice=${user.profile.status}`);
  return user;
}

/** For /admin: approved admins only. Others get a 404 so the area is not advertised. */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireApproved();
  if (user.profile.role !== "admin") notFound();
  return user;
}

const EMAIL_LINK_METHODS = new Set(["otp", "recovery", "magiclink", "email/signup", "invite", "email_change"]);

/**
 * True when the current session was created by an email link (recovery / first admin
 * sign-in) within the last hour. Setting a password without the old one is only allowed
 * then, so a stolen ordinary session cannot be used to take over the account.
 */
export async function hasRecentEmailLinkSession(): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const amr = (data?.claims?.amr ?? []) as Array<{ method?: string; timestamp?: number }>;
  const cutoff = Math.floor(Date.now() / 1000) - 60 * 60;
  return amr.some((a) => EMAIL_LINK_METHODS.has(a.method ?? "") && (a.timestamp ?? 0) >= cutoff);
}
