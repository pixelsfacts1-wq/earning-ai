import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SESSION_MAX_AGE_S, isOwner, pinChangedAt } from "./pin";
import { PROFILE_COLUMNS, type Profile } from "./types";

export type CurrentUser = { id: string; email: string; profile: Profile };

/**
 * Data access layer: the single place that answers "who is calling?".
 *
 * Uses supabase.auth.getUser(), which asks Supabase Auth to validate the session on every
 * request (a revoked or signed-out session fails immediately), then reads the profile
 * through RLS, so role and status are always fresh from the database. Memoised per request.
 *
 * PIN edition: only the owner account counts, and a session is accepted only if its PIN login is
 * less than SESSION_MAX_AGE_S old and newer than the last PIN change or reset.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user || !isOwner(data.user)) return null;

  const { data: claims } = await supabase.auth.getClaims();
  const amr = (claims?.claims?.amr ?? []) as Array<{ method?: string; timestamp?: number }>;
  const pinLoginAt = Math.max(0, ...amr.filter((a) => a.method === "password").map((a) => a.timestamp ?? 0));
  const now = Math.floor(Date.now() / 1000);
  if (now - pinLoginAt > SESSION_MAX_AGE_S || pinLoginAt < pinChangedAt(data.user)) return null;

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
