"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/components/ui/cn";
import { markNotificationsReadAction } from "@/app/kpi/actions";
import { SOURCE_COLOR, SOURCE_LABEL, type Source } from "@/lib/kpi/model";
import { KpiIcon, type KpiIconName } from "./kpi-icon";

export type NavCounts = { leads: number; followUps: number; overdue: number; appointments: number };
export type NotificationItem = { id: string; kind: "follow_up" | "mention" | "payment" | "lead" | "received" | "system"; title: string; body: string; when: string; unread: boolean; href: string; action?: string };

const NAV: { href: string; label: string; icon: KpiIconName; count?: keyof NavCounts }[] = [
  { href: "/kpi", label: "Dashboard", icon: "squares-four" },
  { href: "/kpi/leads", label: "Leads", icon: "users-three", count: "leads" },
  { href: "/kpi/follow-ups", label: "Follow-ups", icon: "bell", count: "followUps" },
  { href: "/kpi/pipeline", label: "Pipeline", icon: "kanban" },
  { href: "/kpi/earnings", label: "Earnings", icon: "trend-up" },
  { href: "/kpi/appointments", label: "Appointments", icon: "calendar-blank", count: "appointments" },
  { href: "/kpi/plans", label: "Goals & plans", icon: "target" },
  { href: "/kpi/reports", label: "Reports", icon: "chart-line-up" },
  { href: "/kpi/settings", label: "Settings", icon: "gear-six" },
];

function isActive(path: string, href: string) {
  return href === "/kpi" ? path === "/kpi" : path === href || path.startsWith(`${href}/`);
}

/** Figma KPI/Sidebar (553:19651). Ink panel; collapses into a top bar under 1024px. */
export function KpiSidebar({ counts, sources }: { counts: NavCounts; sources: [Source, number][] }) {
  const path = usePathname();
  return (
    <>
      <aside className="sticky top-4 hidden h-[calc(100dvh-32px)] w-60 shrink-0 flex-col gap-1 overflow-y-auto rounded-xl bg-ink p-4 text-on-ink lg:flex">
        <div className="mb-4 flex items-center gap-3 px-1">
          <span className="flex size-9 items-center justify-center rounded-sm bg-lime text-on-lime">
            <KpiIcon name="chart-line-up" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-h3">KPI Tracker</p>
            <p className="text-caption text-on-ink-muted">Lead CRM &amp; KPIs</p>
          </div>
        </div>
        <nav aria-label="KPI Tracker" className="flex flex-col gap-0.5">
          {NAV.map((n) => {
            const active = isActive(path, n.href);
            const count = n.count ? counts[n.count] : 0;
            const alert = n.count === "followUps" && counts.overdue > 0;
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center gap-3 rounded-full px-3 text-label outline-none transition-colors focus-visible:shadow-focus-ring",
                  active ? "bg-lime text-on-lime" : "text-on-ink-muted hover:bg-ink-raised hover:text-on-ink",
                )}
              >
                <KpiIcon name={n.icon} />
                <span className="flex-1">{n.label}</span>
                {n.count && count > 0 ? (
                  <span
                    className={cn(
                      "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-label-sm tabular-nums",
                      active ? "bg-ink text-on-ink" : alert ? "bg-danger text-on-ink" : "bg-ink-raised text-on-ink",
                    )}
                  >
                    {count}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>
        <div className="mt-5 flex flex-col gap-1 px-1">
          <p className="mb-1 text-caption uppercase text-on-ink-muted">Lead sources · 30 days</p>
          {sources.length === 0 ? <p className="text-caption text-on-ink-muted">No leads yet.</p> : null}
          {sources.map(([s, n]) => (
            <Link key={s} href={`/kpi/leads?source=${s}`} className="flex h-7 items-center gap-2 rounded-xs text-label-sm text-on-ink hover:text-lime">
              <span className={cn("size-2 rounded-full", SOURCE_COLOR[s])} />
              <span className="flex-1">{SOURCE_LABEL[s]}</span>
              <span className="text-caption text-on-ink-muted tabular-nums">{n}</span>
            </Link>
          ))}
        </div>
        <div className="flex-1" />
      </aside>

      {/* Small screens: brand + scrolling nav */}
      <div className="sticky top-0 z-20 -mx-4 -mt-4 flex flex-col gap-2 bg-ink px-4 pt-3 pb-2 text-on-ink lg:hidden">
        <div className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-xs bg-lime text-on-lime">
            <KpiIcon name="chart-line-up" size={18} />
          </span>
          <p className="flex-1 text-h3">KPI Tracker</p>
          <Link href="/app" className="text-label-sm text-lime">
            All tools
          </Link>
        </div>
        <nav aria-label="KPI Tracker" className="-mx-1 flex gap-1 overflow-x-auto pb-1">
          {NAV.map((n) => {
            const active = isActive(path, n.href);
            return (
              <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined} className={cn("flex h-9 shrink-0 items-center gap-2 rounded-full px-3 text-label-sm", active ? "bg-lime text-on-lime" : "text-on-ink-muted")}>
                <KpiIcon name={n.icon} size={16} />
                {n.label}
                {n.count === "followUps" && counts.overdue > 0 ? <span className="rounded-full bg-danger px-1.5 text-on-ink">{counts.overdue}</span> : null}
              </Link>
            );
          })}
        </nav>
      </div>
    </>
  );
}

/** Figma 25 · Notifications panel, opened from the bell in the KPI header (EA Topbar). */
export function KpiNotifications({ items }: { items: NotificationItem[] }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"all" | "follow_up" | "mention" | "payment">("all");
  const ref = useRef<HTMLDivElement>(null);
  const unread = items.filter((i) => i.unread).length;
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const shown = items.filter((i) => tab === "all" || i.kind === tab || (tab === "payment" && i.kind === "received"));
  const count = (k: string) => items.filter((i) => i.kind === k || (k === "payment" && i.kind === "received")).length;
  const tone: Record<NotificationItem["kind"], [string, KpiIconName]> = {
    follow_up: ["bg-danger-subtle text-danger-fg", "bell"],
    mention: ["bg-accent-subtle text-accent-fg", "at"],
    payment: ["bg-warning-subtle text-warning-fg", "check"],
    received: ["bg-success-subtle text-success-fg", "trend-up"],
    lead: ["bg-subtle text-secondary", "user-plus"],
    system: ["bg-subtle text-secondary", "info"],
  };
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={`Notifications${unread ? `, ${unread} new` : ""}`} aria-expanded={open} onClick={() => setOpen((o) => !o)} className="relative flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line bg-surface text-primary outline-none transition-colors duration-150 hover:bg-subtle focus-visible:shadow-focus-ring aria-expanded:bg-subtle">
        <KpiIcon name="bell" size={20} />
        {unread ? <span aria-hidden className="absolute top-2 right-2 size-2 rounded-full border border-surface bg-danger" /> : null}
      </button>
      {open ? (
        <div className="absolute top-full right-0 z-40 mt-2 flex max-h-[70dvh] w-[min(400px,calc(100vw-32px))] flex-col overflow-hidden rounded-lg bg-surface text-primary shadow-float">
          <div className="flex items-center gap-2 px-4 pt-4 pb-3">
            <p className="flex-1 text-h3">Notifications</p>
            {unread ? (
              <button type="button" onClick={() => markNotificationsReadAction()} className="cursor-pointer text-label-sm text-accent-fg hover:underline">
                Mark all read
              </button>
            ) : null}
            <Link href="/kpi/settings?tab=reminders" onClick={() => setOpen(false)} aria-label="Reminder settings" className="flex size-8 items-center justify-center rounded-full text-secondary hover:bg-hover">
              <KpiIcon name="gear-six" size={16} />
            </Link>
          </div>
          <div className="flex gap-0.5 px-4 pb-3">
            {(
              [
                ["all", `All ${items.length}`],
                ["follow_up", `Follow-ups ${count("follow_up")}`],
                ["mention", `Mentions ${count("mention")}`],
                ["payment", `Payments ${count("payment")}`],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setTab(k)} className={cn("h-7 cursor-pointer rounded-full px-2.5 text-label-sm", tab === k ? "bg-subtle text-primary" : "text-secondary")}>
                {l}
              </button>
            ))}
          </div>
          <ul className="flex-1 overflow-y-auto border-t border-line">
            {shown.length === 0 ? <li className="px-4 py-8 text-center text-body-sm text-secondary">You&apos;re all caught up.</li> : null}
            {shown.map((i) => (
              <li key={i.id} className={cn("border-b border-line last:border-0", i.unread && "bg-subtle")}>
                <Link href={i.href} onClick={() => setOpen(false)} className="flex gap-3 px-4 py-3 hover:bg-hover">
                  <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", tone[i.kind][0])}>
                    <KpiIcon name={tone[i.kind][1]} size={16} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex gap-2">
                      <span className="flex-1 text-label">{i.title}</span>
                      <span className="shrink-0 text-caption text-tertiary">{i.when}</span>
                    </span>
                    <span className="text-caption text-secondary">{i.body}</span>
                    {i.action ? <span className="mt-1 w-fit rounded-full bg-ink px-3 py-1 text-label-sm text-on-ink">{i.action}</span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
