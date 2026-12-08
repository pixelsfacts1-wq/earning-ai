import type { ReactNode } from "react";
import type { CurrentUser } from "@/lib/auth/dal";
import { Topbar, type TopbarUser } from "./topbar";

/** Only what the topbar shows is sent to the browser (no ids, status or audit fields). */
export function topbarUserFrom(user: CurrentUser): TopbarUser {
  const isAdmin = user.profile.role === "admin";
  return {
    name: user.profile.full_name.trim() || user.email,
    email: "Signed in with PIN",
    roleLabel: isAdmin ? "Owner" : "Member",
    isAdmin,
  };
}

/**
 * Figma "App / All tools" frame (9:484): 16px canvas padding, then Topbar and the page content
 * stacked with 16px gaps. Render it from a server component that has already called
 * requireApproved()/requireAdmin() and pass that user in. Reused by /admin (Agent 3).
 */
export function AppShell({ user, children, toolWarnings }: { user: CurrentUser; children: ReactNode; toolWarnings?: Record<string, string> }) {
  return (
    <div className="flex min-h-dvh flex-col gap-4 bg-canvas p-4">
      <a
        href="#main"
        className="sr-only rounded-full bg-ink px-4 py-2 text-label text-on-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
      >
        Skip to content
      </a>
      <Topbar user={topbarUserFrom(user)} toolWarnings={toolWarnings} />
      <main id="main" tabIndex={-1} className="flex min-w-0 flex-1 flex-col gap-4 outline-none">
        {children}
      </main>
    </div>
  );
}
