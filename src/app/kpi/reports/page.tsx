import { requestTime } from "@/lib/format-time";
import type { Metadata } from "next";
import { Suspense } from "react";
import { KpiIcon } from "@/components/kpi/kpi-icon";
import { Avatar, Bar, Card, CardHead, PageHeader, PillTabs } from "@/components/kpi/ui";
import { loadWorkspace } from "@/lib/kpi/data";
import { LOST_REASONS, SOURCES, SOURCE_COLOR, SOURCE_LABEL, durationText, inrShort, monthLabel } from "@/lib/kpi/model";
import { inRange, lastMonths, pctText, reached, sum } from "@/lib/kpi/views";
import { PageSkeleton } from "../skeleton";

export const metadata: Metadata = { title: "Reports" };

/** Figma "KPI · 09 Reports" (561:20887). */
export default function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Reports searchParams={searchParams} />
    </Suspense>
  );
}

async function Reports({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ws = await loadWorkspace();
  const sp = await searchParams;
  const now = requestTime();
  const DAY = 86_400_000;
  const range = sp.range === "30" || sp.range === "90" || sp.range === "365" ? Number(sp.range) : 180;
  const from = now - range * DAY;
  const leads = ws.leads.filter((l) => inRange(l.created_at, from));
  const months = lastMonths(Math.min(12, Math.max(1, Math.ceil(range / 30))), now);
  const monthly = months.map((m) => ({
    m,
    leads: ws.leads.filter((l) => l.created_at.slice(0, 7) === m).length,
    appts: ws.appointments.filter((a) => a.starts_at.slice(0, 7) === m).length,
    won: ws.leads.filter((l) => l.stage === "won" && l.updated_at.slice(0, 7) === m).length,
    earned: sum(ws.payments.filter((p) => p.status === "received" && p.received_at?.slice(0, 7) === m)),
  }));
  const maxLeads = Math.max(1, ...monthly.map((x) => x.leads));
  const src = SOURCES.map((s) => {
    const ls = leads.filter((l) => l.source === s);
    const won = ls.filter((l) => l.stage === "won");
    const replies = ls.filter((l) => l.first_reply_at).map((l) => Date.parse(l.first_reply_at!) - Date.parse(l.created_at));
    return { s, leads: ls.length, booked: ls.filter((l) => reached(l, "appointment")).length, won: won.length, value: won.reduce((a, l) => a + Number(l.expected_value ?? 0), 0), reply: replies.length ? replies.reduce((a, b) => a + b, 0) / replies.length : 0 };
  }).filter((r) => r.leads > 0);
  const lost = leads.filter((l) => l.stage === "lost");
  const reasons = [...LOST_REASONS, "Other"].map((r) => ({ r, n: lost.filter((l) => (l.lost_reason ?? "Other") === r || (r === "Other" && !LOST_REASONS.includes((l.lost_reason ?? "") as (typeof LOST_REASONS)[number]))).length })).filter((x) => x.n > 0);
  const buckets = [
    ["Under 30 min", 0, 30 * 60_000],
    ["30 min – 2 h", 30 * 60_000, 2 * 3_600_000],
    ["2 – 24 h", 2 * 3_600_000, DAY],
    ["Over 24 h", DAY, Infinity],
  ] as const;
  const speed = buckets.map(([label, a, b]) => {
    const ls = leads.filter((l) => l.first_reply_at && Date.parse(l.first_reply_at) - Date.parse(l.created_at) >= a && Date.parse(l.first_reply_at) - Date.parse(l.created_at) < b);
    return { label, n: ls.length, won: ls.filter((l) => l.stage === "won").length };
  });
  const board = ws.team
    .map((t) => {
      const ls = leads.filter((l) => l.owner_id === t.id);
      const fu = ws.followUps.filter((f) => f.owner_id === t.id && f.status === "done" && f.completed_at && inRange(f.completed_at, from));
      return {
        t,
        leads: ls.length,
        appts: ws.appointments.filter((a) => a.host_id === t.id && inRange(a.starts_at, from)).length,
        won: ls.filter((l) => l.stage === "won").length,
        earned: sum(ws.payments.filter((p) => p.status === "received" && (p.owner_id ?? p.created_by) === t.id && p.received_at && Date.parse(p.received_at) >= from)),
        onTime: pctText(fu.filter((f) => Date.parse(f.completed_at!) <= Date.parse(f.due_at) + 30 * 60_000).length, fu.length, 0),
      };
    })
    .filter((r) => r.leads || r.appts || r.earned)
    .sort((a, b) => b.earned - a.earned || b.won - a.won);

  return (
    <>
      <PageHeader
        crumb={`Reports · last ${range === 365 ? "12 months" : `${range} days`}`}
        title="Reports"
        subtitle="What is working: which source, which salesperson, how fast you reply, and why deals are lost."
        actions={
          <>
            <PillTabs
              label="Range"
              items={[
                ["30", "30 days"],
                ["90", "3 months"],
                ["180", "6 months"],
                ["365", "12 months"],
              ].map(([v, l]) => ({ href: `/kpi/reports?range=${v}`, label: l, active: range === Number(v) }))}
            />
            <a href="/kpi/export?type=leads" className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-label hover:bg-subtle">
              <KpiIcon name="download-simple" size={16} />
              Export CSV
            </a>
          </>
        }
      />
      <div className="flex gap-4 max-xl:flex-col">
        <Card className="flex-1">
          <CardHead title="Leads, appointments and orders won by month" subtitle="Bars are leads. The numbers under each month are appointments, orders won and money received." />
          <div className="flex h-[220px] items-end gap-3 border-b border-line">
            {monthly.map((x) => (
              <div key={x.m} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-label-sm">{x.leads}</span>
                <div className="w-full max-w-12 rounded-2xs bg-series-1" style={{ height: `${(x.leads / maxLeads) * 180}px` }} title={`${x.leads} leads`} />
              </div>
            ))}
          </div>
          <div className="flex gap-3">
            {monthly.map((x) => (
              <div key={x.m} className="flex flex-1 flex-col items-center gap-0.5 text-caption">
                <span className="text-primary">{monthLabel(x.m, "short")}</span>
                <span className="text-tertiary">{x.appts} appts</span>
                <span className="text-success-fg">{x.won} won</span>
                <span className="text-secondary">{inrShort(x.earned)}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card className="w-[392px] shrink-0 gap-3 max-xl:w-full">
          <CardHead title="Speed to first reply" subtitle="Faster replies win more. Lead → won rate by reply time." />
          {speed.map((b) => (
            <div key={b.label} className="flex flex-col gap-1.5">
              <div className="flex justify-between text-label">
                <span>{b.label}</span>
                <span>
                  {pctText(b.won, b.n, 0)} <span className="text-caption text-tertiary">({b.n} leads)</span>
                </span>
              </div>
              <Bar value={b.n ? b.won / b.n : 0} max={1} color="bg-success" />
            </div>
          ))}
        </Card>
      </div>
      <div className="flex gap-4 max-xl:flex-col">
        <Card className="flex-1">
          <CardHead title="Cost and value by source" subtitle="Leads, appointments, wins and order value per source." />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-body-sm">
              <thead>
                <tr className="border-b border-line text-label-sm text-tertiary">
                  {["Source", "Leads", "Booked", "Won", "Lead→won", "Order value", "Avg. reply"].map((h) => (
                    <th key={h} className="py-2.5 pr-3 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {src.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-secondary">
                      No leads in this range.
                    </td>
                  </tr>
                ) : null}
                {src.map((r) => (
                  <tr key={r.s} className="border-b border-line last:border-0">
                    <td className="py-2.5 pr-3">
                      <span className="inline-flex items-center gap-2">
                        <span className={`size-2 rounded-full ${SOURCE_COLOR[r.s]}`} />
                        {SOURCE_LABEL[r.s]}
                      </span>
                    </td>
                    <td className="pr-3 tabular-nums">{r.leads}</td>
                    <td className="pr-3 tabular-nums">{r.booked}</td>
                    <td className="pr-3 tabular-nums">{r.won}</td>
                    <td className="pr-3 tabular-nums">{pctText(r.won, r.leads)}</td>
                    <td className="pr-3 tabular-nums">{inrShort(r.value)}</td>
                    <td className="pr-3">{r.reply ? durationText(r.reply) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card className="w-[392px] shrink-0 gap-3 max-xl:w-full">
          <CardHead title="Why deals are lost" subtitle={`From “Closed lost” reasons. ${lost.length} lost deal${lost.length === 1 ? "" : "s"}.`} />
          {reasons.length === 0 ? <p className="text-body-sm text-secondary">No lost deals in this range.</p> : null}
          {reasons.map((x) => (
            <div key={x.r} className="flex flex-col gap-1.5">
              <div className="flex justify-between text-label">
                <span>{x.r}</span>
                <span>{pctText(x.n, lost.length, 0)}</span>
              </div>
              <Bar value={x.n} max={lost.length} color="bg-danger" />
            </div>
          ))}
        </Card>
      </div>
      <Card>
        <CardHead title="Team leaderboard" subtitle="Who brings in the money, and who follows up on time." />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-body-sm">
            <thead>
              <tr className="border-b border-line text-label-sm text-tertiary">
                {["Person", "Leads", "Appointments", "Won", "Earned", "Follow-ups on time"].map((h) => (
                  <th key={h} className="py-2.5 pr-3 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {board.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-secondary">
                    Nothing yet. Assign leads to see the leaderboard.
                  </td>
                </tr>
              ) : null}
              {board.map((r) => (
                <tr key={r.t.id} className="border-b border-line last:border-0">
                  <td className="py-2.5 pr-3">
                    <span className="inline-flex items-center gap-2">
                      <Avatar name={r.t.full_name || r.t.email} size={24} />
                      {r.t.full_name || r.t.email}
                    </span>
                  </td>
                  <td className="pr-3 tabular-nums">{r.leads}</td>
                  <td className="pr-3 tabular-nums">{r.appts}</td>
                  <td className="pr-3 tabular-nums">{r.won}</td>
                  <td className="pr-3 tabular-nums">{inrShort(r.earned)}</td>
                  <td className="pr-3">{r.onTime}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
