"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { logoutAction } from "@/app/actions/auth";
import { cn } from "@/components/ui/cn";
import { Icon, type IconName } from "@/components/ui/icon";
import { Logo } from "@/components/ui/logo";
import { MODULES, toolHref } from "@/lib/modules";
import { Avatar } from "./avatar";
import { ToolLink } from "./tool-link";

export type SidebarUser = { name: string; roleLabel: string };

/** Sidebar icon per tool (muted, from the Figma AppSidebar instance). */
const NAV_ICON: Record<string, IconName> = {
  "linkedin-os": "nav/linkedin-logo",
  "prospect-os": "nav/users-three",
  "api-integrations": "nav/plugs-connected",
  "kpi-tracker": "nav/chart-line-up",
  "seo-os": "nav/globe-simple",
  "youtube-automation": "nav/video-camera",
  "carousel-maker": "nav/stack",
};

/**
 * Figma "NavItem" (7:102) on the ink panel: 40px pill, 12px gap, Label/Default.
 * Active = lime pill + filled icon. Hover / focus states are not in Figma (built to match).
 */
const navItemClass =
  "flex h-10 w-full shrink-0 items-center gap-3 rounded-full pr-2.5 pl-3 text-label outline-none transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime";
const idleClass = "text-on-ink-muted hover:bg-ink-raised hover:text-on-ink";
const activeClass = "bg-lime text-on-lime";

function NavLabel({ icon, children, trailing }: { icon: IconName; children: ReactNode; trailing?: ReactNode }) {
  return (
    <>
      <Icon name={icon} />
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {trailing}
    </>
  );
}

/**
 * Figma "EA/AppSidebar" (19:1767) as used in "App / Access requests" (9:872): brand, tools,
 * divider, admin nav (Access requests + pending count, Settings), spacer, profile + log out.
 * 240px wide on desktop; the same component fills the small-screen drawer.
 */
export function AppSidebar({
  user,
  pendingCount,
  onNavigate,
  header,
  className,
}: {
  user: SidebarUser;
  pendingCount: number;
  /** Called after a nav link is followed (closes the drawer). */
  onNavigate?: () => void;
  /** Replaces the brand row (the drawer adds its close button there). */
  header?: ReactNode;
  className?: string;
}) {
  const pathname = usePathname();
  const onSettings = pathname === "/admin/settings" || pathname.startsWith("/admin/settings/");
  const onRequests = pathname === "/admin" && !onSettings;
  const onIntegrations = pathname === "/admin/integrations" || pathname.startsWith("/admin/integrations/");

  return (
    <div
      className={cn(
        "flex w-60 shrink-0 flex-col gap-1 overflow-y-auto rounded-xl bg-ink px-4 pt-5 pb-4",
        className,
      )}
    >
      <div className="flex w-full shrink-0 items-center px-1 pb-4">
        {header ?? (
          <Link
            href="/app"
            onClick={onNavigate}
            aria-label="Earning AI, all tools"
            className="rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
          >
            <Logo tone="ink" />
          </Link>
        )}
      </div>

      <nav aria-label="Main" className="flex w-full flex-col gap-1">
        <ul className="flex w-full flex-col gap-0.5">
          <li>
            <Link href="/app" onClick={onNavigate} className={cn(navItemClass, idleClass)}>
              <NavLabel icon="nav/squares-four">All tools</NavLabel>
            </Link>
          </li>
          {MODULES.map((m) =>
            m.slug === "api-integrations" ? (
              // The sidebar is admin-only, so API Integrations opens the admin version directly.
              <li key={m.slug}>
                <Link
                  href="/admin/integrations"
                  onClick={onNavigate}
                  aria-current={onIntegrations ? "page" : undefined}
                  className={cn(navItemClass, onIntegrations ? activeClass : idleClass)}
                >
                  <NavLabel icon={onIntegrations ? "nav/plugs-connected-active" : "nav/plugs-connected"}>{m.name}</NavLabel>
                </Link>
              </li>
            ) : (
              <li key={m.slug}>
                <ToolLink target={toolHref(m)} onClick={onNavigate} className={cn(navItemClass, idleClass)}>
                  <NavLabel icon={NAV_ICON[m.slug] ?? "nav/squares-four"}>{m.name}</NavLabel>
                </ToolLink>
              </li>
            ),
          )}
        </ul>

        <div aria-hidden className="flex w-full flex-col px-2 py-3">
          <div className="h-px w-full bg-line-on-ink" />
        </div>

        <ul aria-label="Manage" className="flex w-full flex-col gap-0.5">
          <li>
            <Link
              href="/admin"
              onClick={onNavigate}
              aria-current={onRequests ? "page" : undefined}
              className={cn(navItemClass, onRequests ? activeClass : idleClass)}
            >
              <NavLabel
                icon={onRequests ? "nav/shield-check-fill" : "nav/shield-check-fill-muted"}
                trailing={
                  pendingCount > 0 ? (
                    <span className="flex h-5 shrink-0 items-center justify-center rounded-full bg-ink px-2 text-label-sm text-on-ink">
                      {pendingCount}
                      <span className="sr-only"> waiting</span>
                    </span>
                  ) : null
                }
              >
                Access requests
              </NavLabel>
            </Link>
          </li>
          <li>
            <Link
              href="/admin/settings"
              onClick={onNavigate}
              aria-current={onSettings ? "page" : undefined}
              className={cn(navItemClass, onSettings ? activeClass : idleClass)}
            >
              <NavLabel icon={onSettings ? "nav/gear-six-active" : "nav/gear-six"}>Settings</NavLabel>
            </Link>
          </li>
        </ul>
      </nav>

      <div aria-hidden className="min-h-4 w-full flex-1" />

      <div className="flex w-full shrink-0 items-center gap-2.5 overflow-clip rounded-md bg-ink-raised p-2.5">
        <Avatar name={user.name} />
        <div className="flex min-w-0 flex-1 flex-col items-start">
          <p className="w-full truncate text-label text-on-ink">{user.name}</p>
          <p className="w-full truncate text-caption text-on-ink-muted">{user.roleLabel}</p>
        </div>
        <form action={logoutAction} className="contents">
          <button
            type="submit"
            aria-label="Log out"
            title="Log out"
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-ink outline-none transition-colors duration-150 hover:bg-line-on-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
          >
            <Icon name="sign-out" size={16} />
          </button>
        </form>
      </div>
    </div>
  );
}
