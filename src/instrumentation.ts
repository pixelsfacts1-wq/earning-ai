// Runs once per server instance. Syncs ADMIN_EMAILS into the database without blocking
// startup; login and email confirmation also await the sync, so nothing depends on timing.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) return;
  const { ensureAdminEmailsSynced } = await import("@/lib/auth/admin-emails");
  void ensureAdminEmailsSynced();
}
