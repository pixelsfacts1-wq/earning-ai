"use client";

import Link from "next/link";
import { useId, useRef, useEffect } from "react";
import { logoutAction } from "@/app/actions/auth";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/icon";
import { getModule, switcherItems, toolHref } from "@/lib/modules";
import { Avatar } from "./avatar";
import { MenuPanel, anchorClass, menuItemClass, panelClass } from "./menu";
import { ToolLink } from "./tool-link";
import { ToolSearch } from "./tool-search";
import { usePopover } from "./use-popover";

export type TopbarUser = {
  name: string;
  email: string;
  /** Shown under the name ("Admin" / "Member"). */
  roleLabel: string;
  isAdmin: boolean;
};

const iconButtonClass =
  "flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line bg-surface outline-none transition-colors duration-150 hover:bg-subtle focus-visible:shadow-focus-ring aria-expanded:bg-subtle";

/**
 * Figma "Topbar" (39:2170, open state 39:2546): search, notifications, profile menu and the
 * apps grid. Shared by /app and (later) /admin: pass the signed-in user from a server component.
 */
export type TopbarNotification = { id: string; title: string; body: string; href: string };

export function Topbar({
  user,
  className,
  notifications = [],
  toolWarnings = {},
  notificationsSlot,
  appsSlot,
}: {
  user: TopbarUser;
  className?: string;
  notifications?: TopbarNotification[];
  /** Replaces the bell (KPI Tracker passes its own follow-up / mention notifications). */
  notificationsSlot?: React.ReactNode;
  /** Replaces the 9-dot menu (tools can pass the LinkedIn OS–style switcher). */
  appsSlot?: React.ReactNode;
  /** Tool slug → short warning ("SalesRobot rejected its key"): an API it uses is broken or paused. */
  toolWarnings?: Record<string, string>;
}) {
  return (
    <div className={cn("relative flex h-16 w-full shrink-0 items-center gap-3 max-sm:gap-2", className)}>
      <ToolSearch isAdmin={user.isAdmin} className="flex-1 md:w-[380px] md:flex-none" />
      <div aria-hidden className="hidden min-w-0 flex-1 md:block" />
      {notificationsSlot ?? <Notifications items={notifications} />}
      <UserMenu user={user} />
      {appsSlot ?? <AppsMenu warnings={toolWarnings} />}
    </div>
  );
}

/** Bell + popover: this period's spend alerts for admins (in-app alerts on), else the empty state. */
function Notifications({ items }: { items: TopbarNotification[] }) {
  const { open, setOpen, rootRef, triggerRef, onBlur } = usePopover();
  const panelId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) panelRef.current?.focus();
  }, [open]);

  return (
    <div ref={rootRef} onBlur={onBlur} className={anchorClass}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={items.length ? `Notifications, ${items.length} spend alert${items.length === 1 ? "" : "s"}` : "Notifications"}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
        className={cn(iconButtonClass, "relative")}
      >
        <Icon name="bell" />
        {items.length ? <span aria-hidden className="absolute top-2 right-2 size-2 rounded-full border border-surface bg-warning" /> : null}
      </button>
      {open ? (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-label="Notifications"
          tabIndex={-1}
          className={cn(panelClass, "w-72 gap-1 outline-none")}
        >
          <p className="text-h3 text-primary">Notifications</p>
          {items.length ? (
            <ul className="flex flex-col">
              {items.map((n) => (
                <li key={n.id} className="border-t border-line first:border-t-0">
                  <Link href={n.href} onClick={() => setOpen(false)} className="flex flex-col gap-0.5 rounded-xs py-2 outline-none hover:bg-subtle focus-visible:shadow-focus-ring">
                    <span className="text-label text-primary">{n.title}</span>
                    <span className="text-caption text-secondary">{n.body}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-body-sm text-secondary">
              You&rsquo;re all caught up. Updates about your tools and access will show up here.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Profile pill (Avatar + name + role + caret) opening the account menu. */
function UserMenu({ user }: { user: TopbarUser }) {
  const { open, setOpen, rootRef, triggerRef, onBlur } = usePopover();
  const menuId = useId();

  return (
    <div ref={rootRef} onBlur={onBlur} className={cn(anchorClass, "min-w-0")}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Account menu for ${user.name}`}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className="flex min-w-0 cursor-pointer items-center gap-2.5 overflow-clip rounded-full border border-line bg-surface py-1 pr-3 pl-1 outline-none transition-colors duration-150 hover:bg-subtle focus-visible:shadow-focus-ring aria-expanded:bg-subtle max-sm:pr-0.75"
      >
        <Avatar name={user.name} />
        <span className="flex min-w-0 flex-col items-start text-left whitespace-nowrap max-sm:hidden">
          <span className="max-w-40 truncate text-label text-primary">{user.name}</span>
          <span className="text-caption text-secondary">{user.roleLabel}</span>
        </span>
        <Icon name="caret-down" className="max-sm:hidden" />
      </button>
      {open ? (
        <MenuPanel id={menuId} label="Account" className="w-60">
          <div className="flex flex-col pb-0.5 break-words">
            <p className="text-label text-primary">{user.name}</p>
            <p className="text-caption text-secondary">{user.email}</p>
          </div>
          <div role="separator" className="-mx-2.5 h-px bg-line" />
          {user.isAdmin ? (
            <Link href="/admin" role="menuitem" className={menuItemClass} onClick={() => setOpen(false)}>
              Admin area
            </Link>
          ) : null}
          <form action={logoutAction} className="contents">
            <button type="submit" role="menuitem" className={menuItemClass}>
              Log out
            </button>
          </form>
        </MenuPanel>
      ) : null}
    </div>
  );
}

/**
 * Figma "akar-icons:dot-grid-fill" + the open dropdown in 39:2546, as the shared app switcher
 * (same items and order as every tool's toolbar, from switcherItems() in src/lib/modules.ts):
 * the tools, API Integrations, a divider, Log out. Live tools open directly (new tab for other
 * sites); tools being set up open /app/<slug>.
 */
function AppsMenu({ warnings }: { warnings: Record<string, string> }) {
  const { open, setOpen, rootRef, triggerRef, onBlur } = usePopover();
  const menuId = useId();
  const items = switcherItems();

  return (
    <div ref={rootRef} onBlur={onBlur} className={anchorClass}>
      <button
        ref={triggerRef}
        type="button"
        aria-label="Switch app"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className="-m-2 flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full outline-none transition-colors duration-150 hover:bg-hover focus-visible:shadow-focus-ring aria-expanded:bg-hover"
      >
        <Icon name="dot-grid" size={24} />
      </button>
      {open ? (
        <MenuPanel id={menuId} label="Switch app" className="w-[194px]">
          {items.map((item) => {
            const m = getModule(item.slug);
            if (!m) return null;
            return (
              <ToolLink key={item.slug} target={toolHref(m)} role="menuitem" className={menuItemClass} onClick={() => setOpen(false)}>
                {item.name}
                {warnings[item.slug] ? (
                  <>
                    {/* Figma "Hub / Tool card · integration warning": a warning dot next to the tool. */}
                    <span aria-hidden className="ml-auto size-2 shrink-0 rounded-full bg-warning" title={warnings[item.slug]} />
                    <span className="sr-only">, needs attention: {warnings[item.slug]}</span>
                  </>
                ) : null}
              </ToolLink>
            );
          })}
          <div role="separator" className="-mx-2.5 h-px bg-line" />
          <form action={logoutAction} className="contents">
            <button type="submit" role="menuitem" className={menuItemClass}>
              Log out
            </button>
          </form>
        </MenuPanel>
      ) : null}
    </div>
  );
}
