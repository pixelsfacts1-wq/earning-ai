"use server";

// Server actions are public POST endpoints: every call re-checks that the caller is an
// approved admin (requireAdmin -> 404 otherwise) and re-validates its input. The database
// checks the same thing again (decide_access_request runs as the caller under RLS, plus the
// guard trigger), so a forged call from a non-admin session is refused twice.

import { refresh } from "next/cache";
import { z } from "zod";
import { decideAccessRequest } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth/dal";
import { allow } from "@/lib/auth/rate-limit";

const decisionSchema = z.object({
  userId: z.uuid(),
  decision: z.enum(["approved", "rejected"]),
});

export type DecisionInput = z.input<typeof decisionSchema>;

export type DecisionResult =
  | { ok: true; name: string; decision: "approved" | "rejected" }
  | { ok: false; error: "invalid" | "not_found" | "rate_limited" | "failed" };

export async function decideAction(input: DecisionInput): Promise<DecisionResult> {
  const admin = await requireAdmin();

  const parsed = decisionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { userId, decision } = parsed.data;

  if (!(await allow("decide", [`user:${admin.id}`], 60, 60_000))) {
    return { ok: false, error: "rate_limited" };
  }

  try {
    const row = await decideAccessRequest(userId, decision);
    if (!row) return { ok: false, error: "not_found" };
    // Re-render the current admin page (lists, tab counts, sidebar badge) in this response.
    refresh();
    return { ok: true, name: row.full_name.trim() || row.email, decision };
  } catch {
    console.error("[admin] decision failed");
    return { ok: false, error: "failed" };
  }
}
