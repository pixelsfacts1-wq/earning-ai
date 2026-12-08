import { Suspense } from "react";
import { AdminShell } from "@/components/app/admin-shell";
import { getAccessRequestCounts } from "@/lib/admin";
import { toolWarnings } from "@/lib/integrations/tool-health";
import { requireAdminOrSpendNotice } from "@/lib/spend/access";
import { spendNotifications } from "@/lib/spend/views";

/**
 * /admin is for approved admins only (non-admins get a 404).
 * IMPORTANT: Next renders pages in parallel with layouts, so this gate does not stop a page
 * from rendering. Every page, server action and data helper calls requireAdmin() itself
 * (the helpers in src/lib/admin.ts already do).
 */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-canvas" aria-busy="true" />}>
      <AdminGate>{children}</AdminGate>
    </Suspense>
  );
}

async function AdminGate({ children }: { children: React.ReactNode }) {
  const user = await requireAdminOrSpendNotice();
  const [counts, notifications, warnings] = await Promise.all([getAccessRequestCounts(), spendNotifications().catch(() => []), toolWarnings().catch(() => ({}))]);
  const labels = Object.fromEntries(Object.entries(warnings).map(([slug, w]) => [slug, w.label]));
  return (
    <AdminShell user={user} pendingCount={counts.pending} notifications={notifications} toolWarnings={labels}>
      {children}
    </AdminShell>
  );
}
