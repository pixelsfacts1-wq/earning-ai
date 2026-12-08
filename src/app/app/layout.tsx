import { Suspense } from "react";
import { AppShell } from "@/components/app/app-shell";
import { requireApproved } from "@/lib/auth/dal";
import { toolWarnings } from "@/lib/integrations/tool-health";

/**
 * /app is for approved accounts. The proxy already bounces signed-out visitors; this gate
 * re-checks the session with Supabase and the profile status on every request, then renders
 * the shared shell (Topbar) for that user.
 * IMPORTANT: Next renders pages in parallel with layouts, so this gate does not stop a page
 * from rendering. Every page, server action and data helper must call requireApproved()
 * (or getCurrentUser()) itself.
 */
export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-canvas" aria-busy="true" />}>
      <ApprovedShell>{children}</ApprovedShell>
    </Suspense>
  );
}

async function ApprovedShell({ children }: { children: React.ReactNode }) {
  const user = await requireApproved();
  const warnings = await toolWarnings().catch(() => ({}));
  const labels = Object.fromEntries(Object.entries(warnings).map(([slug, w]) => [slug, w.label]));
  return (
    <AppShell user={user} toolWarnings={labels}>
      {children}
    </AppShell>
  );
}
