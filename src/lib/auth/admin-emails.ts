import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * ADMIN_EMAILS (server-only env, comma separated) is the source of truth for admins.
 *
 * The list never reaches the browser and is never compared in application code to grant
 * access. Instead it is copied into private.admin_emails (RLS on, schema not exposed by
 * the Data API) through the service-role-only RPC public.sync_admin_emails(). Database
 * triggers then grant role = 'admin' / status = 'approved' only to accounts whose email
 * is CONFIRMED, and discard the sign-up password at that moment so someone who
 * pre-registered an admin's address cannot keep a working password.
 *
 * Sync runs once per server instance (instrumentation.ts) and again lazily before login
 * and email confirmation, so a fresh deploy with a changed list takes effect right away.
 * If ADMIN_EMAILS is unset the stored list is left untouched; if it is set but empty,
 * every admin is demoted to a normal user.
 */
export function parseAdminEmails(raw: string | undefined): string[] | null {
  if (raw === undefined) return null;
  return [
    ...new Set(
      raw
        .split(",")
        .map((e) => e.trim().toLowerCase())
        .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)),
    ),
  ];
}

let syncPromise: Promise<void> | null = null;

async function runSync() {
  const emails = parseAdminEmails(process.env.ADMIN_EMAILS);
  if (emails === null) return;
  const { error } = await createAdminClient().rpc("sync_admin_emails", { emails });
  if (error) throw new Error(`Admin email sync failed (${error.code ?? "unknown"})`);
}

/** Idempotent; resolves once the list is synced for this server instance. Never throws. */
export function ensureAdminEmailsSynced(): Promise<void> {
  syncPromise ??= runSync().catch((err: unknown) => {
    syncPromise = null; // retry on the next call
    console.error("[auth]", err instanceof Error ? err.message : "Admin email sync failed");
  });
  return syncPromise;
}
