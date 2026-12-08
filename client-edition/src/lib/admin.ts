import "server-only";
import { cache } from "react";
import { requireAdmin } from "@/lib/auth/dal";
import { PROFILE_COLUMNS, type AccessStatus, type Profile } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";

/**
 * Server-side helpers for the admin area (Agent 3). Every function re-checks that the
 * caller is an approved admin, and all queries run as that admin through RLS, so the
 * database enforces the same rule a second time.
 */

/** Lists profiles, newest first. Optionally filtered by status. */
export async function listAccessRequests(status?: AccessStatus): Promise<Profile[]> {
  await requireAdmin();
  const supabase = await createClient();
  let query = supabase.from("profiles").select(PROFILE_COLUMNS).order("created_at", { ascending: false });
  if (status) query = query.eq("status", status);
  const { data, error } = await query.returns<Profile[]>();
  if (error) throw new Error("Could not load access requests");
  return data ?? [];
}

/**
 * Approves or rejects a user's access request through the public.decide_access_request
 * RPC (SECURITY DEFINER, checks is_admin(), refuses admins' own rows and other admins).
 * Returns the updated profile, or null if the target does not exist / is not a user.
 */
export async function decideAccessRequest(
  userId: string,
  decision: Extract<AccessStatus, "approved" | "rejected">,
): Promise<Profile | null> {
  await requireAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("decide_access_request", { target: userId, decision });
  if (error) {
    if (error.code === "P0002") return null;
    throw new Error("Could not save the decision");
  }
  return data as unknown as Profile;
}

// ---------------------------------------------------------------------------
// Admin area (/admin) read helpers. Same rules: requireAdmin() first, then RLS as the admin.
// Access requests are rows with role = 'user' (admin accounts are not requests).
// ---------------------------------------------------------------------------

/** Most rows a single list shows. Older decided rows stay in the database. */
export const LIST_LIMIT = 200;

export type AccessCounts = Record<AccessStatus, number>;

/** Real counts per status for the tabs and the sidebar badge. Memoised per request. */
export const getAccessRequestCounts = cache(async (): Promise<AccessCounts> => {
  await requireAdmin();
  const supabase = await createClient();
  const statuses: AccessStatus[] = ["pending", "approved", "rejected"];
  const results = await Promise.all(
    statuses.map((status) =>
      supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "user")
        .eq("status", status),
    ),
  );
  if (results.some((r) => r.error)) throw new Error("Could not load request counts");
  return {
    pending: results[0].count ?? 0,
    approved: results[1].count ?? 0,
    rejected: results[2].count ?? 0,
  };
});

/**
 * Requests in one status. Pending: newest request first. Approved / rejected: most recent
 * decision first.
 */
export async function listRequestsByStatus(status: AccessStatus, limit = LIST_LIMIT): Promise<Profile[]> {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("role", "user")
    .eq("status", status)
    .order(status === "pending" ? "created_at" : "decided_at", { ascending: false, nullsFirst: false })
    .limit(limit)
    .returns<Profile[]>();
  if (error) throw new Error("Could not load access requests");
  return data ?? [];
}

/** The latest approved or rejected requests ("Recently decided"). */
export async function listRecentlyDecided(limit = 5): Promise<Profile[]> {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("role", "user")
    .in("status", ["approved", "rejected"])
    .not("decided_at", "is", null)
    .order("decided_at", { ascending: false })
    .limit(limit)
    .returns<Profile[]>();
  if (error) throw new Error("Could not load recent decisions");
  return data ?? [];
}

/** Names of the admins who made decisions, keyed by id (for "by Richa"). */
export async function deciderNames(ids: string[]): Promise<Map<string, string>> {
  await requireAdmin();
  const unique = [...new Set(ids)].filter(Boolean);
  if (unique.length === 0) return new Map();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .in("id", unique)
    .returns<Pick<Profile, "id" | "full_name" | "email">[]>();
  if (error) return new Map();
  return new Map((data ?? []).map((p) => [p.id, p.full_name.trim() || p.email]));
}

/** Current admin accounts (read-only list on /admin/settings). */
export async function listAdmins(): Promise<Pick<Profile, "id" | "full_name" | "email" | "created_at">[]> {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, email, created_at")
    .eq("role", "admin")
    .eq("status", "approved")
    .order("created_at", { ascending: true })
    .returns<Pick<Profile, "id" | "full_name" | "email" | "created_at">[]>();
  if (error) throw new Error("Could not load admins");
  return data ?? [];
}
