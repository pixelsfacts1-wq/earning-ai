import { requestTime } from "@/lib/format-time";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AppSwitcher, type SwitcherEntry } from "@/components/kpi/app-switcher";
import { KpiNotifications, KpiSidebar, type NotificationItem } from "@/components/kpi/sidebar";
import { topbarUserFrom } from "@/components/app/app-shell";
import { Topbar } from "@/components/app/topbar";
import type { Workspace } from "@/lib/kpi/data";
import { getModule, switcherItems, toolHref } from "@/lib/modules";
import { ReminderCenter } from "@/components/kpi/reminders";
import { listNotifications, loadWorkspace } from "@/lib/kpi/data";
import { SOURCES, ago, durationText, followUpState, inr, istDay, type Source } from "@/lib/kpi/model";

export const metadata: Metadata = { title: { default: "KPI Tracker", template: "%s · KPI Tracker" } };

/**
 * KPI Tracker lives inside Earning AI at /kpi, so it shares the single login. The proxy bounces
 * signed-out visitors; this layout re-checks the session (requireApproved inside loadWorkspace).
 * Pages render in parallel with layouts, so every page and action checks access itself too.
 */
export default function KpiLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas p-4">
      <div className="mx-auto flex max-w-[1680px] gap-4 max-lg:flex-col">
        <Suspense fallback={<div className="hidden h-[calc(100dvh-32px)] w-60 shrink-0 rounded-xl bg-ink lg:block" aria-busy="true" />}>
          <Shell />
        </Suspense>
        <main className="flex min-w-0 flex-1 flex-col gap-4 px-2 pb-2 lg:px-6 lg:pb-6">
          <Suspense fallback={<div className="h-16" />}>
            <Toolbar />
          </Suspense>
          {children}
        </main>
      </div>
    </div>
  );
}

async function Shell() {
  const ws = await loadWorkspace();
  const now = requestTime();
  const mine = (ownerId: string | null, createdBy: string | null) => ownerId === ws.user.id || (!ownerId && createdBy === ws.user.id);
  const openMine = ws.followUps.filter((f) => f.status === "open" && mine(f.owner_id, f.created_by));
  const overdue = openMine.filter((f) => followUpState(f, now) === "overdue");
  const dueToday = openMine.filter((f) => ["overdue", "today"].includes(followUpState(f, now)));
  const since = now - 30 * 86_400_000;
  const bySource = new Map<Source, number>();
  for (const l of ws.leads) if (Date.parse(l.created_at) >= since) bySource.set(l.source as Source, (bySource.get(l.source as Source) ?? 0) + 1);
  const sources = SOURCES.filter((s) => bySource.has(s)).map((s) => [s, bySource.get(s)!] as [Source, number]).sort((a, b) => b[1] - a[1]);
  const upcoming = ws.appointments.filter((a) => Date.parse(a.starts_at) >= now - 86_400_000 && !a.outcome);


  return (
    <>
      <KpiSidebar
        counts={{ leads: ws.leads.length, followUps: dueToday.length, overdue: overdue.length, appointments: upcoming.length }}
        sources={sources}
      />
      <ReminderCenter />
    </>
  );
}

/** Same list and order as every tool's 9-dot menu (switcherItems in src/lib/modules.ts). */
function switcherEntries(current: string): SwitcherEntry[] {
  return switcherItems().flatMap((i) => {
    const m = getModule(i.slug);
    if (!m) return [];
    const target = toolHref(m);
    return [{ slug: i.slug, name: i.name, kind: i.kind, href: target.href, external: target.external, live: i.status === "live", current: i.slug === current, icon: m.cardIcon }];
  });
}

/**
 * Header = Earning AI Topbar (Figma "Linkedin OS v2" EA · Property 1=Topbar, 552:4084): search,
 * bell, profile pill, 9-dot switcher, 64px tall with 12px gaps, as in LinkedIn OS. The bell and
 * the 9-dot menu are KPI Tracker's own (follow-up/mention notifications, LinkedIn OS–style menu).
 */
async function Toolbar() {
  const ws = await loadWorkspace();
  const items = await notificationItems(ws, requestTime());
  return (
    <Topbar
      user={topbarUserFrom(ws.user)}
      notificationsSlot={<KpiNotifications items={items} />}
      appsSlot={<AppSwitcher items={switcherEntries("kpi-tracker")} />}
    />
  );
}

/** Bell items for the header: my overdue follow-ups, mentions and other notices, payments due. */
async function notificationItems(ws: Workspace, now: number): Promise<NotificationItem[]> {
  const notifications = await listNotifications();
  const overdue = ws.followUps.filter(
    (f) => f.status === "open" && (f.owner_id === ws.user.id || (!f.owner_id && f.created_by === ws.user.id)) && followUpState(f, now) === "overdue",
  );
  return [
    ...overdue.slice(0, 10).map((f) => ({
      id: `f-${f.id}`,
      kind: "follow_up" as const,
      title: `Follow-up overdue · ${ws.leadById.get(f.lead_id)?.name ?? "Lead"}`,
      body: `${f.title}. ${durationText(now - Date.parse(f.due_at))} late.`,
      when: "now",
      unread: true,
      href: `/kpi/follow-ups`,
      action: "Log follow-up",
    })),
    ...notifications.map((n) => ({
      id: n.id,
      kind: (n.kind === "mention" ? "mention" : n.kind === "payment" ? "payment" : n.kind === "lead" ? "lead" : "system") as NotificationItem["kind"],
      title: n.title,
      body: n.body ?? "",
      when: ago(n.created_at, now),
      unread: !n.read_at,
      href: n.lead_id ? `/kpi/leads/${n.lead_id}` : "/kpi",
    })),
    // Payments due soon. Admins hear about every payment 3 days ahead; others the day before.
    ...ws.payments
      .filter((p) => p.status === "pending" && p.due_date && p.due_date <= istDay(now + (ws.isAdmin ? 3 : 1) * 86_400_000))
      .sort((a, b) => a.due_date!.localeCompare(b.due_date!))
      .slice(0, 10)
      .map((p) => {
        const today = istDay(now);
        const late = p.due_date! < today;
        const days = Math.round((Date.parse(p.due_date!) - Date.parse(today)) / 86_400_000);
        const when = late ? "Payment overdue" : days === 0 ? "Payment due today" : days === 1 ? "Payment due tomorrow" : `Payment due in ${days} days`;
        const owner = ws.isAdmin ? ws.nameOf(p.owner_id) : null;
        const due = new Date(`${p.due_date}T12:00:00+05:30`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
        return {
          id: `p-${p.id}`,
          kind: "payment" as const,
          title: `${when} · ${ws.leadById.get(p.lead_id)?.name ?? "Lead"}`,
          body: `${inr(Number(p.amount))}${p.service ? ` for ${p.service}` : ""}, due ${due}.${owner ? ` Owner: ${owner}.` : ""}`,
          when: late ? "late" : days === 0 ? "today" : `in ${days} d`,
          unread: true,
          href: `/kpi/leads/${p.lead_id}`,
        };
      }),
  ];
}
