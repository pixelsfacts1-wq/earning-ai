import type { ReactNode } from "react";
import type { CurrentUser } from "@/lib/auth/dal";
import { topbarUserFrom } from "./app-shell";
import { AppSidebar } from "./app-sidebar";
import { SidebarDrawer } from "./sidebar-drawer";
import { Topbar, type TopbarNotification } from "./topbar";

/**
 * Figma "App / Access requests" (9:872): 16px canvas padding, AppSidebar (240px, sticky, full
 * height) + Main (Topbar, page content) with 16px gaps. Below 1024px the sidebar becomes a
 * drawer opened from a menu button in front of the Topbar.
 * Render from a server component that has already called requireAdmin().
 */
export function AdminShell({
  user,
  pendingCount,
  notifications,
  toolWarnings,
  children,
}: {
  user: CurrentUser;
  pendingCount: number;
  notifications?: TopbarNotification[];
  toolWarnings?: Record<string, string>;
  children: ReactNode;
}) {
  const topbarUser = topbarUserFrom(user);
  const sidebarUser = { name: topbarUser.name, roleLabel: topbarUser.roleLabel };

  return (
    <div className="flex min-h-dvh items-start gap-4 bg-canvas p-4">
      <a
        href="#main"
        className="sr-only rounded-full bg-ink px-4 py-2 text-label text-on-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
      >
        Skip to content
      </a>
      <AppSidebar
        user={sidebarUser}
        pendingCount={pendingCount}
        className="sticky top-4 h-[calc(100dvh-32px)] max-lg:hidden"
      />
      <div className="flex min-h-[calc(100dvh-32px)] min-w-0 flex-1 flex-col gap-4">
        <div className="flex shrink-0 items-center gap-2">
          <SidebarDrawer user={sidebarUser} pendingCount={pendingCount} />
          <Topbar user={topbarUser} className="min-w-0 flex-1" notifications={notifications} toolWarnings={toolWarnings} />
        </div>
        <main id="main" tabIndex={-1} className="flex min-w-0 flex-1 flex-col gap-4 outline-none">
          {children}
        </main>
      </div>
    </div>
  );
}
