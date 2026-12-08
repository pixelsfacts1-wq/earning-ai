import { requestTime } from "@/lib/format-time";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmailButton, PromisePaymentButton, RecordPaymentButton } from "@/components/kpi/dialogs";
import { KpiIcon } from "@/components/kpi/kpi-icon";
import { Avatar, Badge, Bar, Card, CardHead, Empty, PageHeader, PillTabs, Stat } from "@/components/kpi/ui";
import { cn } from "@/components/ui/cn";
import { listTemplates, loadWorkspace } from "@/lib/kpi/data";
import { daysLeftInMonth, fmtDate, inr, inrShort, istDay, istMonth, monthLabel, targetsFor } from "@/lib/kpi/model";
import { deltaText, lastMonths, pipeline, sum, toLeadLite, toTeamLite, toTemplateLite } from "@/lib/kpi/views";
import { PageSkeleton } from "../skeleton";

export const metadata: Metadata = { title: "Earnings" };

/** Figma "KPI · 14 Earnings" (617:21523). */
export default function EarningsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Earnings searchParams={searchParams} />
    </Suspense>
  );
}

const SERIES = ["bg-series-1", "bg-series-2", "bg-series-3", "bg-series-4", "bg-series-5"];

async function Earnings({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ws = await loadWorkspace();
  const templates = await listTemplates();
  const sp = await searchParams;
  const now = requestTime();
  const thisMonth = istMonth(now);
  const ym = typeof sp.m === "string" && /^\d{4}-\d{2}$/.test(sp.m) && sp.m <= thisMonth ? sp.m : thisMonth;
  const tab = sp.tab === "pending" || sp.tab === "received" ? sp.tab : "all";
  const months = lastMonths(6, Date.parse(`${ym}-15T00:00:00+05:30`));
  const prevYm = months[months.length - 2];

  const received = ws.payments.filter((p) => p.status === "received" && p.received_at);
  const recIn = (m: string) => received.filter((p) => p.received_at!.slice(0, 7) === m);
  const pending = ws.payments.filter((p) => p.status === "pending");
  const today = istDay(now);
  const overdue = pending.filter((p) => p.due_date && p.due_date < today);
  const pendIn = (m: string) => pending.filter((p) => (p.due_date ?? p.created_at.slice(0, 10)).slice(0, 7) === m);
  const earned = sum(recIn(ym));
  const earnedPrev = sum(recIn(prevYm));
  const target = targetsFor(ws.settings, ym).earnings ?? targetsFor(ws.settings, ym).value ?? 0;
  const pipe = pipeline(ws.leads);
  const isCurrent = ym === thisMonth;

  const chart = months.map((m) => ({ m, rec: sum(recIn(m)), pend: sum(pendIn(m)) }));
  const maxY = Math.max(target, ...chart.map((c) => c.rec + c.pend), 1) * 1.1;

  const byService = new Map<string, number>();
  for (const p of recIn(ym)) byService.set(p.service ?? ws.leadById.get(p.lead_id)?.service ?? "Other", (byService.get(p.service ?? ws.leadById.get(p.lead_id)?.service ?? "Other") ?? 0) + Number(p.amount));
  const services = [...byService.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const byOwner = new Map<string, { amount: number; deals: Set<string> }>();
  for (const p of recIn(ym)) {
    const k = p.owner_id ?? p.created_by ?? "none";
    const cur = byOwner.get(k) ?? { amount: 0, deals: new Set<string>() };
    cur.amount += Number(p.amount);
    cur.deals.add(p.lead_id);
    byOwner.set(k, cur);
  }
  const owners = [...byOwner.entries()].sort((a, b) => b[1].amount - a[1].amount);

  const rows = (tab === "pending" ? pending : tab === "received" ? recIn(ym) : [...pending, ...recIn(ym)]).sort((a, b) => {
    const ka = a.status === "pending" ? `0${a.due_date ?? "9999"}` : `1${b.received_at}`;
    const kb = b.status === "pending" ? `0${b.due_date ?? "9999"}` : `1${a.received_at}`;
    return ka.localeCompare(kb);
  });
  const leads = ws.leads.map(toLeadLite);
  const team = toTeamLite(ws.team);
  const tpl = toTemplateLite(templates.filter((t) => t.used_for === "payment"));
  const me = ws.team.find((t) => t.id === ws.user.id);
  const href = (q: Record<string, string>) => `/kpi/earnings?${new URLSearchParams({ ...(ym !== thisMonth ? { m: ym } : {}), ...q })}`;

  return (
    <>
      <PageHeader
        crumb={`Earnings · ${monthLabel(ym)}`}
        title="Earnings"
        subtitle={ws.isAdmin ? "What the team has earned, what is still owed, and what the pipeline can still bring in." : "What you have earned, what is still owed to you, and what your pipeline can bring in."}
        actions={
          <>
            <nav aria-label="Month" className="flex items-center gap-1 rounded-full border border-line-strong bg-surface p-1">
              <Link href={`/kpi/earnings?m=${months[months.length - 2]}`} aria-label="Previous month" className="flex size-8 items-center justify-center rounded-full hover:bg-subtle">
                <KpiIcon name="caret-down" size={16} className="rotate-90" />
              </Link>
              <span className="flex items-center gap-2 px-2 text-label">
                <KpiIcon name="calendar-blank" size={16} />
                {monthLabel(ym)}
              </span>
              {isCurrent ? (
                <span className="size-8" />
              ) : (
                <Link href={`/kpi/earnings?m=${lastMonths(1, Date.parse(`${ym}-15T00:00:00+05:30`) + 31 * 86_400_000)[0]}`} aria-label="Next month" className="flex size-8 items-center justify-center rounded-full hover:bg-subtle">
                  <KpiIcon name="caret-down" size={16} className="-rotate-90" />
                </Link>
              )}
            </nav>
            <a href={`/kpi/export?type=payments`} className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-label hover:bg-subtle">
              <KpiIcon name="download-simple" size={16} />
              Export
            </a>
            <PromisePaymentButton leads={leads} team={team} meId={ws.user.id} />
            <RecordPaymentButton leads={leads} />
          </>
        }
      />
      <div className="grid grid-cols-4 gap-4 max-xl:grid-cols-2">
        <Stat label="Earned (received)" value={inrShort(earned)} delta={`${deltaText(earned, earnedPrev)} vs ${monthLabel(prevYm, "short")}`} tone={earned >= earnedPrev ? "success" : "danger"} foot={`${recIn(ym).length} payment${recIn(ym).length === 1 ? "" : "s"} in ${monthLabel(ym, "short")}`} />
        <Stat label="Pending payments" value={inrShort(sum(pending))} delta={overdue.length ? `${overdue.length} overdue` : undefined} tone="danger" foot={`${pending.length} payment${pending.length === 1 ? "" : "s"} promised`} />
        <Stat label="Expected from pipeline" value={inrShort(pipe.total)} foot={`Weighted by stage: ${inrShort(pipe.weighted)}`} />
        <Stat
          label={`${monthLabel(ym, "short")} target`}
          value={target ? `${Math.round((earned / target) * 100)}%` : "—"}
          delta={target ? (earned >= target ? "Target reached" : `${inrShort(target - earned)} to go`) : undefined}
          tone={earned >= target ? "success" : "warning"}
          foot={target ? `Target ${inrShort(target)}${isCurrent ? ` · ${daysLeftInMonth(now)} days left` : ""}` : ws.isAdmin ? "Set it in Settings → Targets" : "No target set"}
        />
      </div>
      <div className="flex gap-4 max-xl:flex-col">
        <Card className="flex-1">
          <CardHead title="Earnings by month" subtitle={`Received vs still pending.${target ? " The dashed line is the monthly target." : ""}`}>
            <div className="flex items-center gap-3 text-caption text-secondary">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-[3px] bg-series-1" />
                Received
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-[3px] bg-series-2" />
                Pending
              </span>
            </div>
          </CardHead>
          <div className="relative h-[220px] pl-12" role="img" aria-label={chart.map((c) => `${monthLabel(c.m, "short")}: received ${inrShort(c.rec)}, pending ${inrShort(c.pend)}`).join("; ")}>
            {[0, 0.33, 0.66, 1].map((g) => (
              <div key={g} className="absolute right-0 left-12 border-t border-line" style={{ bottom: `${24 + g * 176}px` }}>
                <span className="absolute -top-2 -left-12 w-10 text-right text-caption text-tertiary">{inrShort(maxY * g)}</span>
              </div>
            ))}
            {target ? (
              <div className="absolute right-0 left-12 border-t-[1.5px] border-dashed border-danger" style={{ bottom: `${24 + (target / maxY) * 176}px` }}>
                <span className="absolute right-0 -top-5 text-caption text-danger-fg">Target {inrShort(target)}</span>
              </div>
            ) : null}
            <div className="absolute right-0 bottom-0 left-12 flex h-full items-end">
              {chart.map((c) => (
                <div key={c.m} className="flex flex-1 flex-col items-center gap-0.5">
                  {c.m === ym ? <span className="mb-1 text-label-sm">{inrShort(c.rec + c.pend)}</span> : null}
                  <div className="w-9 rounded-2xs bg-series-2" style={{ height: `${(c.pend / maxY) * 176}px` }} title={`Pending ${inr(c.pend)}`} />
                  <div className="w-9 rounded-2xs bg-series-1" style={{ height: `${(c.rec / maxY) * 176}px` }} title={`Received ${inr(c.rec)}`} />
                  <span className={cn("mt-2 h-4 text-caption", c.m === ym ? "text-primary" : "text-tertiary")}>{monthLabel(c.m, "short")}</span>
                </div>
              ))}
            </div>
          </div>
        </Card>
        <Card className="w-[360px] shrink-0 gap-3 max-xl:w-full">
          <CardHead title="Earned by service" subtitle={`${monthLabel(ym)}, received only.`} />
          {services.length === 0 ? <p className="text-body-sm text-secondary">No payments received this month yet.</p> : null}
          {services.map(([s, v], i) => (
            <div key={s} className="flex flex-col gap-1.5">
              <div className="flex justify-between gap-2 text-label">
                <span className="truncate">{s}</span>
                <span>{inrShort(v)}</span>
              </div>
              <Bar value={v} max={services[0][1]} color={SERIES[i]} />
            </div>
          ))}
        </Card>
      </div>
      <div className="flex gap-4 max-xl:flex-col">
        <Card className="flex-1 gap-0">
          <CardHead title="Payments" subtitle="Every promised payment gets a due date, so the follow-up reminder can chase it.">
            <PillTabs
              label="Payment status"
              items={[
                { href: href({}), label: "All", active: tab === "all" },
                { href: href({ tab: "pending" }), label: "Pending", count: pending.length, active: tab === "pending" },
                { href: href({ tab: "received" }), label: "Received", count: recIn(ym).length, active: tab === "received" },
              ]}
            />
          </CardHead>
          {rows.length === 0 ? (
            <div className="pt-4">
              <Empty icon="trend-up" title="No payments here">
                Add a pending payment when a client promises to pay, or record one when the money arrives.
              </Empty>
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left">
                <thead>
                  <tr className="border-b border-line text-label-sm text-tertiary">
                    <th className="py-2.5 font-medium">Client</th>
                    <th className="w-24 py-2.5 font-medium">Amount</th>
                    <th className="w-36 py-2.5 font-medium">Due / paid</th>
                    <th className="w-32 py-2.5 font-medium">Status</th>
                    <th className="w-36 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => {
                    const lead = ws.leadById.get(p.lead_id);
                    const late = p.status === "pending" && p.due_date && p.due_date < today;
                    const soon = p.status === "pending" && p.due_date && !late && p.due_date <= istDay(now + 86_400_000);
                    const status = p.status === "received" ? ["Received", "success"] : late ? [`Overdue ${Math.round((Date.parse(today) - Date.parse(p.due_date!)) / 86_400_000)} days`, "danger"] : soon ? [p.due_date === today ? "Due today" : "Due tomorrow", "warning"] : ["Upcoming", "neutral"];
                    return (
                      <tr key={p.id} className="border-b border-line last:border-0">
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-2.5">
                            <Avatar name={lead?.name ?? "?"} size={32} />
                            <div className="min-w-0">
                              <Link href={`/kpi/leads/${p.lead_id}`} className="block truncate text-label hover:underline">
                                {lead?.name ?? "Lead"}
                              </Link>
                              <p className="truncate text-caption text-tertiary">{p.service ?? lead?.service ?? "—"}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-label tabular-nums">{inr(Number(p.amount))}</td>
                        <td className="py-2.5 pr-3 text-body-sm text-secondary">{p.status === "received" ? `Paid ${fmtDate(p.received_at)}` : p.due_date ? fmtDate(p.due_date, { weekday: "short", day: "numeric", month: "short" }) : "No date"}</td>
                        <td className="py-2.5 pr-3">
                          <Badge tone={status[1] as "success"}>{status[0]}</Badge>
                        </td>
                        <td className="py-2.5 text-right">
                          {p.status === "pending" ? (
                            late && lead?.email ? (
                              <EmailButton lead={toLeadLite(lead)} templates={tpl} myName={me?.full_name ?? ""} signature={ws.settings?.signature} followUpDays={0} label="Send reminder" size="sm" />
                            ) : (
                              <RecordPaymentButton size="sm" variant={late ? "primary" : "secondary"} label="Mark received" leads={leads} payment={{ id: p.id, leadId: p.lead_id, leadName: lead?.name ?? "Lead", service: p.service, amount: Number(p.amount), due_date: p.due_date }} />
                            )
                          ) : (
                            <span className="text-caption text-tertiary">{p.method ?? ""}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card className="w-[360px] shrink-0 gap-3 max-xl:w-full">
          <CardHead title={ws.isAdmin ? "Earned by teammate" : "Your earnings"} subtitle={`Received in ${monthLabel(ym)}. Admins see everyone; members see their own.`} />
          {owners.length === 0 ? <p className="text-body-sm text-secondary">Nothing received yet.</p> : null}
          {owners.map(([id, v]) => {
            const name = ws.nameOf(id) ?? "Unassigned";
            const role = ws.team.find((t) => t.id === id)?.role === "admin" ? "Admin" : "Sales";
            return (
              <div key={id} className="flex items-center gap-3 border-t border-line pt-3 first:border-0 first:pt-0">
                <Avatar name={name} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-label">{name}</p>
                  <p className="text-caption text-tertiary">
                    {role} · {v.deals.size} won
                  </p>
                </div>
                <p className="text-label tabular-nums">{inrShort(v.amount)}</p>
              </div>
            );
          })}
        </Card>
      </div>
    </>
  );
}
