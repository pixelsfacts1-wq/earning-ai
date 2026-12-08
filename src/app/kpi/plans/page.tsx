import type { Metadata } from "next";
import { Suspense } from "react";
import { PlanButton } from "@/components/kpi/plans";
import { Badge, Bar, Card, CardHead, Empty, PageHeader, PillTabs, Stat } from "@/components/kpi/ui";
import { requestTime } from "@/lib/format-time";
import { listPlans, loadWorkspace } from "@/lib/kpi/data";
import { inrShort, istDay } from "@/lib/kpi/model";
import { PERIOD_LABEL, STATUS_LABEL, STATUS_TONE, activePlan, perWeek, planDates, planProgress, toPlanLite, type PlanPeriod } from "@/lib/kpi/plans";
import { toTeamLite } from "@/lib/kpi/views";
import { PageSkeleton } from "../skeleton";

export const metadata: Metadata = { title: "Goals & plans" };

/** Figma "KPI · 28 Goals & plans" (Design v3). */
export default function PlansPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Plans searchParams={searchParams} />
    </Suspense>
  );
}


const pct = (r: number | null) => (r === null ? "No goal" : `${Math.round(r * 100)}%`);
const roiText = (r: number | null) => (r === null ? "" : `${r.toFixed(1)}×`);

async function Plans({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [ws, plans, sp] = await Promise.all([loadWorkspace(), listPlans(), searchParams]);
  const today = istDay(requestTime());
  const team = toTeamLite(ws.team);
  const rows = plans.map((p) => ({ p, r: planProgress(p, ws, today) }));
  const running = rows.filter(({ p }) => p.starts_on <= today && p.ends_on >= today);
  const finished = rows.filter(({ p }) => p.ends_on < today);
  const tab = sp.tab === "running" || sp.tab === "finished" ? sp.tab : "all";
  const shown = tab === "running" ? running : tab === "finished" ? finished : rows;
  const featured = activePlan(plans, today, ws.user.id);
  const f = featured ? rows.find((x) => x.p.id === featured.id)! : null;

  return (
    <>
      <PageHeader
        crumb={`Goals & plans · ${plans.length} plan${plans.length === 1 ? "" : "s"} · ${running.length} running`}
        title="Goals & plans"
        subtitle="Set sales, appointment and deal goals for any month, quarter, year or dates."
        actions={ws.isAdmin ? <PlanButton team={team} /> : undefined}
      />
      {f ? <p className="-mb-2 text-label text-secondary">Running now: <span className="text-primary">{f.p.name}</span> · {f.p.owner_id ? (ws.nameOf(f.p.owner_id) ?? "Teammate") : "Whole team"}</p> : null}
      {f ? (
        <div className="grid grid-cols-5 gap-4 max-xl:grid-cols-3 max-md:grid-cols-1">
          <Stat
            label={`Sales amount · goal ${inrShort(Number(f.p.sales_goal))}`}
            value={inrShort(f.r.sales)}
            delta={f.r.ratio.sales === null ? undefined : `${pct(f.r.ratio.sales)} done`}
            tone={(f.r.ratio.sales ?? 1) >= f.r.timePct * 0.9 ? "success" : "warning"}
            foot={f.r.daysLeft && Number(f.p.sales_goal) > f.r.sales ? `Need ${inrShort(perWeek(Number(f.p.sales_goal) - f.r.sales, f.r.daysLeft))} a week to finish` : "Goal reached"}
          />
          <Stat
            label="Appointments"
            value={`${f.r.appointments} of ${f.p.appointments_goal}`}
            delta={f.r.ratio.appointments === null ? undefined : `${pct(f.r.ratio.appointments)} done`}
            tone={(f.r.ratio.appointments ?? 1) >= f.r.timePct * 0.9 ? "success" : "warning"}
            foot={f.r.daysLeft && f.p.appointments_goal > f.r.appointments ? `Need ${Math.ceil(perWeek(f.p.appointments_goal - f.r.appointments, f.r.daysLeft))} a week` : "Goal reached"}
          />
          <Stat
            label="Sales (deals won)"
            value={`${f.r.deals} of ${f.p.deals_goal}`}
            delta={f.r.ratio.deals === null ? undefined : `${pct(f.r.ratio.deals)} done`}
            tone={(f.r.ratio.deals ?? 1) >= f.r.timePct * 0.9 ? "success" : "warning"}
            foot={f.r.daysLeft && f.p.deals_goal > f.r.deals ? `Need ${Math.ceil(perWeek(f.p.deals_goal - f.r.deals, f.r.daysLeft))} a week` : "Goal reached"}
          />
          <Stat
            label="Time gone"
            value={`${Math.round(f.r.timePct * 100)}%`}
            delta={STATUS_LABEL[f.r.status] === "Behind" ? "Behind pace" : STATUS_LABEL[f.r.status]}
            tone={STATUS_TONE[f.r.status]}
            foot={`${planDates(f.p)} · ${f.r.daysLeft} day${f.r.daysLeft === 1 ? "" : "s"} left`}
          />
          <Stat
            label="Gross profit"
            value={inrShort(f.r.gross)}
            delta={f.r.roi === null ? undefined : `${roiText(f.r.roi)} return`}
            tone={f.r.gross >= 0 ? "success" : "danger"}
            foot={`${inrShort(f.r.sales)} sales − ${inrShort(f.r.spend)} spends`}
          />
        </div>
      ) : null}
      <Card className="gap-0">
        <CardHead title="Plans" subtitle="Gross profit = sales received − ads spend − other spends, between each plan's dates.">
          <PillTabs
            label="Plan status"
            items={[
              { href: "/kpi/plans", label: "All", count: rows.length, active: tab === "all" },
              { href: "/kpi/plans?tab=running", label: "Running", count: running.length, active: tab === "running" },
              { href: "/kpi/plans?tab=finished", label: "Finished", count: finished.length, active: tab === "finished" },
            ]}
          />
        </CardHead>
        {!ws.isAdmin ? <p className="mt-1 text-caption text-tertiary">Sales and gross profit count the payments you can see. Only admins can add or change plans.</p> : null}
        {shown.length === 0 ? (
          <div className="pt-4">
            <Empty icon="target" title={rows.length ? "No plans here" : "No plans yet"}>
              {ws.isAdmin ? "Add a plan for a month, quarter, year or your own dates to track sales, appointments, deals and gross profit." : "An admin can add a plan for a month, quarter or year."}
            </Empty>
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[960px] text-left">
              <thead>
                <tr className="border-b border-line text-label-sm text-tertiary">
                  <th className="py-2.5 pr-4 font-medium">Plan</th>
                  <th className="w-[15%] py-2.5 pr-4 font-medium">Sales amount</th>
                  <th className="w-[15%] py-2.5 pr-4 font-medium">Appointments</th>
                  <th className="w-[15%] py-2.5 pr-4 font-medium">Sales (deals won)</th>
                  <th className="w-[18%] py-2.5 pr-4 font-medium">Spend → Gross profit</th>
                  <th className="w-28 py-2.5 font-medium">Status</th>
                  {ws.isAdmin ? <th className="w-16 py-2.5" /> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map(({ p, r }) => (
                  <tr key={p.id} className="border-b border-line align-middle last:border-0">
                    <td className="py-3 pr-4">
                      <p className="text-label">
                        {p.name} · {p.owner_id ? (ws.nameOf(p.owner_id) ?? "Teammate") : "Team"}
                      </p>
                      <p className="text-caption text-secondary">
                        {PERIOD_LABEL[p.period as PlanPeriod] ?? "Custom dates"} · {planDates(p)}
                      </p>
                    </td>
                    <Metric cur={inrShort(r.sales)} goal={inrShort(Number(p.sales_goal))} ratio={r.ratio.sales} />
                    <Metric cur={String(r.appointments)} goal={String(p.appointments_goal)} ratio={r.ratio.appointments} />
                    <Metric cur={String(r.deals)} goal={String(p.deals_goal)} ratio={r.ratio.deals} />
                    <td className="py-3 pr-4">
                      <p className="text-caption text-secondary">{inrShort(r.spend)} spent</p>
                      <p className={`text-label tabular-nums ${r.gross < 0 ? "text-danger-fg" : ""}`}>{inrShort(r.gross)} gross profit</p>
                      <p className="text-caption text-secondary">{[r.costPerSale !== null ? `${inrShort(r.costPerSale)} per sale` : null, r.roi !== null ? roiText(r.roi) : null].filter(Boolean).join(" · ") || "No spends added"}</p>
                    </td>
                    <td className="py-3">
                      <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                    </td>
                    {ws.isAdmin ? (
                      <td className="py-3 text-right">
                        <PlanButton plan={toPlanLite(p)} team={team} variant="ghost" size="sm" />
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function Metric({ cur, goal, ratio }: { cur: string; goal: string; ratio: number | null }) {
  return (
    <td className="py-3 pr-4">
      <p className="text-label tabular-nums">
        {cur} / {goal}
      </p>
      <Bar value={ratio ?? 0} max={1} className="my-1.5" color="bg-accent" />
      <p className="text-caption text-secondary">{pct(ratio)}</p>
    </td>
  );
}
