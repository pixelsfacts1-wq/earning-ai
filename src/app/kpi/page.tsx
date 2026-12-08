import { requestTime } from "@/lib/format-time";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AddLeadButton } from "@/components/kpi/dialogs";
import { KpiIcon } from "@/components/kpi/kpi-icon";
import { Avatar, Badge, Bar, Card, CardHead, Empty, PageHeader, Stat } from "@/components/kpi/ui";
import { ButtonLink } from "@/components/ui/button";
import { listPlans, loadWorkspace } from "@/lib/kpi/data";
import { STATUS_LABEL, STATUS_TONE, activePlan, planDates, planProgress } from "@/lib/kpi/plans";
import {
  APPOINTMENT_LABEL,
  SOURCES,
  SOURCE_COLOR,
  SOURCE_LABEL,
  daysLeftInMonth,
  durationText,
  fmtDate,
  fmtTime,
  followUpState,
  inrShort,
  istDay,
  istMonth,
  monthLabel,
  targetsFor,
  type AppointmentKind,
  type Source,
} from "@/lib/kpi/model";
import { deltaText, inRange, lastWeeks, pctText, pipeline, reached, receivedIn, sum, toTeamLite } from "@/lib/kpi/views";
import { PageSkeleton } from "./skeleton";

export const metadata: Metadata = { title: "Dashboard" };

/** Figma "KPI · 01 Dashboard" (554:19649) + "20 Dashboard v2 · earnings + follow-ups". */
export default function DashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const [ws, plans] = await Promise.all([loadWorkspace(), listPlans()]);
  const now = requestTime();
  const DAY = 86_400_000;
  const from = now - 30 * DAY;
  const prevFrom = now - 60 * DAY;
  const cur = ws.leads.filter((l) => inRange(l.created_at, from));
  const prev = ws.leads.filter((l) => inRange(l.created_at, prevFrom, from));
  const appts = ws.appointments.filter((a) => inRange(a.created_at, from));
  const apptsPrev = ws.appointments.filter((a) => inRange(a.created_at, prevFrom, from));
  const quotes = cur.filter((l) => reached(l, "quote"));
  const quotesPrev = prev.filter((l) => reached(l, "quote"));
  const won = cur.filter((l) => l.stage === "won");
  const wonPrev = prev.filter((l) => l.stage === "won");
  const wonValue = won.reduce((a, l) => a + Number(l.expected_value ?? 0), 0);
  const replies = cur.filter((l) => l.first_reply_at).map((l) => Date.parse(l.first_reply_at!) - Date.parse(l.created_at));
  const avgReply = replies.length ? replies.reduce((a, b) => a + b, 0) / replies.length : 0;
  const ym = istMonth(now);
  const targets = targetsFor(ws.settings, ym);

  const earned = sum(receivedIn(ws.payments, ym));
  const target = targets.earnings ?? targets.value ?? 0;
  const pending = ws.payments.filter((p) => p.status === "pending");
  const today = istDay(now);
  const dueWeek = pending.filter((p) => p.due_date && p.due_date <= istDay(now + 7 * DAY)).sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? "")).slice(0, 3);
  const pipe = pipeline(ws.leads);

  const mine = ws.followUps.filter((f) => f.status === "open" && (f.owner_id === ws.user.id || (!f.owner_id && f.created_by === ws.user.id)));
  const overdue = mine.filter((f) => followUpState(f, now) === "overdue").sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at));
  const dueToday = mine.filter((f) => followUpState(f, now) === "today");
  const doneToday = ws.followUps.filter((f) => f.status === "done" && f.completed_by === ws.user.id && f.completed_at && istDay(Date.parse(f.completed_at)) === today);

  const weeks = lastWeeks(8, now);
  const weekData = weeks.map((w) => ({ ...w, by: SOURCES.map((s) => ws.leads.filter((l) => l.source === s && inRange(l.created_at, w.start, w.end)).length) }));
  const weekMax = Math.max(1, ...weekData.map((w) => w.by.reduce((a, b) => a + b, 0)));
  const usedSources = SOURCES.filter((s, i) => weekData.some((w) => w.by[i] > 0));

  const funnel = [
    ["New leads", cur.length],
    ["Contacted", cur.filter((l) => reached(l, "contacted")).length],
    ["Appointment booked", cur.filter((l) => reached(l, "appointment")).length],
    ["Quote sent", quotes.length],
    ["Closed won", won.length],
  ] as const;
  const upcoming = ws.appointments.filter((a) => !a.outcome && Date.parse(a.starts_at) >= now - 2 * 3_600_000).slice(0, 5);
  const noOutcome = ws.appointments.filter((a) => !a.outcome && Date.parse(a.starts_at) < now - 2 * 3_600_000);
  const notContacted = ws.leads.filter((l) => l.stage === "new" && !l.first_reply_at && Date.parse(l.created_at) < now - DAY);
  const bookedNoQuote = ws.leads.filter((l) => l.stage === "appointment" && Date.parse(l.updated_at) < now - 3 * DAY);
  const apptsToday = ws.appointments.filter((a) => istDay(Date.parse(a.starts_at)) === today);
  const plan = activePlan(plans, today, ws.user.id);
  const planR = plan ? planProgress(plan, ws, today) : null;
  const bySource = SOURCES.map((s) => {
    const ls = cur.filter((l) => l.source === s);
    return { s, leads: ls.length, appts: ls.filter((l) => reached(l, "appointment")).length, quotes: ls.filter((l) => reached(l, "quote")).length, won: ls.filter((l) => l.stage === "won").length };
  }).filter((r) => r.leads > 0);

  return (
    <>
      <PageHeader
        crumb={`${new Date(now).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "Asia/Kolkata" })} · last 30 days`}
        title="Performance overview"
        subtitle="Leads, follow-ups, appointments and earnings from every Earning AI tool, in one place."
        actions={
          <>
            <a href="/kpi/export?type=leads" className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-label hover:bg-subtle">
              <KpiIcon name="download-simple" size={16} />
              Export
            </a>
            <AddLeadButton team={toTeamLite(ws.team)} meId={ws.user.id} />
          </>
        }
      />
      <div className="grid grid-cols-3 gap-4 max-xl:grid-cols-1">
        <Link href="/kpi/earnings" className="flex flex-col gap-2.5 rounded-lg bg-ink p-5 text-on-ink transition-colors hover:bg-ink-raised">
          <div className="flex items-center gap-2">
            <KpiIcon name="trend-up" size={18} className="text-lime" />
            <p className="flex-1 text-label-sm text-on-ink-muted">Earned in {monthLabel(ym, "long").split(" ")[0]}</p>
            <p className="text-label-sm text-lime">View earnings →</p>
          </div>
          <p className="flex items-baseline gap-2">
            <span className="text-h1">{inrShort(earned)}</span>
            {target ? <span className="text-body-sm text-on-ink-muted">of {inrShort(target)} target</span> : null}
          </p>
          <div className="h-2 overflow-hidden rounded-2xs bg-ink-raised">
            <div className="h-full rounded-2xs bg-lime" style={{ width: `${target ? Math.min(100, (earned / target) * 100) : 0}%` }} />
          </div>
          <div className="grid grid-cols-3 gap-4">
            {[
              ["Pending", inrShort(sum(pending))],
              ["Expected", inrShort(pipe.total)],
              ["Days left", String(daysLeftInMonth(now))],
            ].map(([l, v]) => (
              <div key={l}>
                <p className="text-caption text-on-ink-muted">{l}</p>
                <p className="text-label">{v}</p>
              </div>
            ))}
          </div>
        </Link>
        <Card className="gap-2.5">
          <CardHead title="Payments due this week">{pending.some((p) => p.due_date && p.due_date < today) ? <Badge tone="danger">{pending.filter((p) => p.due_date && p.due_date < today).length} overdue</Badge> : null}</CardHead>
          {dueWeek.length === 0 ? <p className="text-body-sm text-secondary">No payments due in the next 7 days.</p> : null}
          {dueWeek.map((p) => {
            const lead = ws.leadById.get(p.lead_id);
            const late = p.due_date! < today;
            return (
              <Link key={p.id} href={`/kpi/leads/${p.lead_id}`} className="flex items-center gap-2.5 hover:opacity-80">
                <Avatar name={lead?.name ?? "?"} size={24} />
                <span className="min-w-0 flex-1 truncate text-label">{lead?.name}</span>
                <span className={late ? "text-caption text-danger-fg" : "text-caption text-warning-fg"}>{late ? `Overdue ${Math.round((Date.parse(today) - Date.parse(p.due_date!)) / DAY)} days` : fmtDate(p.due_date)}</span>
                <span className="text-label tabular-nums">₹{Number(p.amount).toLocaleString("en-IN")}</span>
              </Link>
            );
          })}
        </Card>
        <Card className="gap-2.5">
          <CardHead title="Follow-ups">{overdue.length ? <Badge tone="danger">{overdue.length} overdue</Badge> : null}</CardHead>
          <div className="grid grid-cols-3 gap-4">
            {[
              ["Overdue", overdue.length, "text-danger-fg"],
              ["Today", dueToday.length, "text-primary"],
              ["Done today", doneToday.length, "text-success-fg"],
            ].map(([l, v, c]) => (
              <div key={String(l)}>
                <p className={`text-h1 ${c}`}>{v}</p>
                <p className="text-caption text-tertiary">{l}</p>
              </div>
            ))}
          </div>
          <p className="text-body-sm text-secondary">{overdue[0] ? `Oldest: ${ws.leadById.get(overdue[0].lead_id)?.name}, ${durationText(now - Date.parse(overdue[0].due_at))} late` : "Nothing overdue."}</p>
          <ButtonLink href="/kpi/follow-ups" size="sm" className="w-fit">
            <KpiIcon name="arrow-right" size={16} />
            Open follow-ups
          </ButtonLink>
        </Card>
      </div>
      {plan && planR ? (
        <Card className="gap-4" aria-labelledby="active-plan">
          <CardHead id="active-plan" title={`${plan.name} · ${plan.owner_id ? (ws.nameOf(plan.owner_id) ?? "Teammate") : "Team"}`} subtitle={`${planDates(plan)} · ${Math.round(planR.timePct * 100)}% of time gone · ${planR.daysLeft} day${planR.daysLeft === 1 ? "" : "s"} left`}>
            <div className="flex items-center gap-2">
              <Badge tone={STATUS_TONE[planR.status]}>{STATUS_LABEL[planR.status]}</Badge>
              <ButtonLink href="/kpi/plans" variant="secondary" size="sm">
                All plans
              </ButtonLink>
            </div>
          </CardHead>
          <div className="grid grid-cols-4 gap-6 max-lg:grid-cols-2 max-sm:grid-cols-1">
            {(
              [
                ["Sales amount", inrShort(planR.sales), inrShort(Number(plan.sales_goal)), planR.ratio.sales],
                ["Appointments", String(planR.appointments), String(plan.appointments_goal), planR.ratio.appointments],
                ["Sales (deals won)", String(planR.deals), String(plan.deals_goal), planR.ratio.deals],
              ] as const
            ).map(([label, cur, goal, ratio]) => (
              <div key={label} className="flex flex-col gap-1.5">
                <p className="text-caption text-secondary">{label}</p>
                <p className="text-h2 tabular-nums">
                  {cur} / {goal}
                </p>
                <Bar value={ratio ?? 0} max={1} color="bg-accent" />
                <p className="text-caption text-secondary">{ratio === null ? "No goal" : `${Math.round(ratio * 100)}%`}</p>
              </div>
            ))}
            <div className="flex flex-col gap-1.5">
              <p className="text-caption text-secondary">Gross profit</p>
              <p className={`text-h2 tabular-nums ${planR.gross < 0 ? "text-danger-fg" : ""}`}>{inrShort(planR.gross)}</p>
              <p className="text-caption text-secondary">
                {inrShort(planR.spend)} spent{planR.roi !== null ? ` · ${planR.roi.toFixed(1)}× return` : ""}
              </p>
            </div>
          </div>
        </Card>
      ) : null}
      <div className="grid grid-cols-6 gap-4 max-2xl:grid-cols-3 max-md:grid-cols-2">
        <Stat label="Total leads" value={String(cur.length)} delta={deltaText(cur.length, prev.length)} tone={cur.length >= prev.length ? "success" : "danger"} foot={`${cur.filter((l) => inRange(l.created_at, now - 7 * DAY)).length} this week`} />
        <Stat label="Appointments booked" value={String(appts.length)} delta={deltaText(appts.length, apptsPrev.length)} tone={appts.length >= apptsPrev.length ? "success" : "danger"} foot={`${pctText(appts.length, cur.length)} of leads`} />
        <Stat label="Quotes sent" value={String(quotes.length)} delta={deltaText(quotes.length, quotesPrev.length)} tone={quotes.length >= quotesPrev.length ? "success" : "danger"} foot={`${pctText(quotes.length, cur.length, 0)} of leads`} />
        <Stat label="Closed won" value={String(won.length)} delta={deltaText(won.length, wonPrev.length)} tone={won.length >= wonPrev.length ? "success" : "danger"} foot={`${inrShort(wonValue)} order value`} />
        <Stat label="Lead → won" value={pctText(won.length, cur.length)} foot={targets.won && targets.leads ? `Target ${pctText(targets.won, targets.leads)}` : "Last 30 days"} />
        <Stat label="Avg. first reply" value={replies.length ? durationText(avgReply) : "—"} foot={`Target under ${targets.first_reply_min ?? 30} min`} />
      </div>
      <div className="flex gap-4 max-xl:flex-col">
        <Card className="flex-1">
          <CardHead title="Leads by source" subtitle="New leads per week, last 8 weeks. Colour follows the source." />
          {usedSources.length === 0 ? (
            <Empty icon="chart-line-up" title="No leads yet">Add leads or import a CSV to see the trend.</Empty>
          ) : (
            <>
              <div className="flex flex-wrap gap-3 text-caption text-secondary">
                {usedSources.map((s) => (
                  <span key={s} className="flex items-center gap-1.5">
                    <span className={`size-2.5 rounded-[3px] ${SOURCE_COLOR[s]}`} />
                    {SOURCE_LABEL[s]}
                  </span>
                ))}
              </div>
              <div className="flex h-[220px] items-end gap-3 border-b border-line" role="img" aria-label={weekData.map((w) => `Week of ${w.label}: ${w.by.reduce((a, b) => a + b, 0)} leads`).join("; ")}>
                {weekData.map((w) => (
                  <div key={w.start} className="flex flex-1 flex-col items-center gap-1">
                    <div className="flex w-full max-w-10 flex-col-reverse overflow-hidden rounded-2xs" style={{ height: `${(w.by.reduce((a, b) => a + b, 0) / weekMax) * 200}px` }}>
                      {SOURCES.map((s, i) => (w.by[i] ? <div key={s} className={SOURCE_COLOR[s]} style={{ flex: w.by[i] }} title={`${SOURCE_LABEL[s]}: ${w.by[i]}`} /> : null))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="-mt-2 flex gap-3">
                {weekData.map((w) => (
                  <span key={w.start} className="flex-1 text-center text-caption text-tertiary">
                    {w.label}
                  </span>
                ))}
              </div>
            </>
          )}
        </Card>
        <Card className="w-[392px] shrink-0 gap-3 max-xl:w-full">
          <CardHead title="Lead to order funnel" subtitle="Where leads drop off, last 30 days." />
          {funnel.map(([l, v], i) => (
            <div key={l} className="flex flex-col gap-1.5">
              <div className="flex gap-2 text-label">
                <span className="flex-1">{l}</span>
                <span className="tabular-nums">{v}</span>
                <span className="w-10 text-right text-caption text-tertiary">{pctText(v, funnel[0][1], 0)}</span>
              </div>
              <Bar value={v} max={funnel[0][1]} color={i === funnel.length - 1 ? "bg-success" : "bg-accent"} />
            </div>
          ))}
        </Card>
      </div>
      <div className="flex gap-4 max-xl:flex-col">
        <Card className="flex-1">
          <CardHead title="Source performance" subtitle="Which channel brings leads that book, get a quote and buy." />
          {bySource.length === 0 ? (
            <p className="text-body-sm text-secondary">No leads in the last 30 days.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-body-sm">
                <thead>
                  <tr className="border-b border-line text-label-sm text-tertiary">
                    {["Source", "Leads", "Appts", "Quotes", "Won", "Lead→won"].map((h) => (
                      <th key={h} className="py-2.5 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bySource.map((r) => (
                    <tr key={r.s} className="border-b border-line last:border-0">
                      <td className="py-2.5">
                        <span className="inline-flex items-center gap-2">
                          <span className={`size-2 rounded-full ${SOURCE_COLOR[r.s as Source]}`} />
                          {SOURCE_LABEL[r.s as Source]}
                        </span>
                      </td>
                      <td className="tabular-nums">{r.leads}</td>
                      <td className="tabular-nums">{r.appts}</td>
                      <td className="tabular-nums">{r.quotes}</td>
                      <td className="tabular-nums">{r.won}</td>
                      <td className="tabular-nums">{pctText(r.won, r.leads)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card className="w-[392px] shrink-0 gap-3 max-xl:w-full">
          <CardHead title="Upcoming appointments">
            <Link href="/kpi/appointments" className="text-label-sm text-accent-fg hover:underline">
              View all
            </Link>
          </CardHead>
          {upcoming.length === 0 ? <p className="text-body-sm text-secondary">Nothing booked.</p> : null}
          {upcoming.map((a) => (
            <Link key={a.id} href={`/kpi/leads/${a.lead_id}`} className="flex items-center gap-3 rounded-sm hover:bg-subtle">
              <span className="flex w-12 flex-col items-center rounded-sm bg-subtle py-1">
                <span className="text-caption uppercase text-tertiary">{fmtDate(a.starts_at, { weekday: "short" })}</span>
                <span className="text-label">{fmtDate(a.starts_at, { day: "numeric" })}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-label">{ws.leadById.get(a.lead_id)?.name}</span>
                <span className="block truncate text-caption text-tertiary">
                  {fmtTime(a.starts_at)} · {ws.leadById.get(a.lead_id)?.company ?? a.location ?? ""}
                </span>
              </span>
              <Badge tone={a.kind === "meeting" ? "lime" : "neutral"}>{APPOINTMENT_LABEL[a.kind as AppointmentKind]}</Badge>
            </Link>
          ))}
        </Card>
      </div>
      <Card>
        <CardHead title="Needs attention" subtitle="Keep the numbers honest: close the loop on these." />
        <div className="grid grid-cols-4 gap-3 max-xl:grid-cols-2 max-sm:grid-cols-1">
          {[
            [noOutcome.length, "Appointments with no outcome", "Add notes: closed, lost or follow-up.", "/kpi/appointments?tab=outcome"],
            [notContacted.length, "Leads not contacted in 24 h", "New leads nobody has replied to.", "/kpi/leads?stage=new"],
            [bookedNoQuote.length, "Appointment booked, no quote yet", "Booked more than 3 days ago.", "/kpi/leads?stage=appointment"],
            [apptsToday.length, "Appointments today", `${apptsToday.filter((a) => a.kind === "meeting").length} meeting(s), ${apptsToday.filter((a) => a.kind !== "meeting").length} call(s).`, "/kpi/appointments"],
          ].map(([n, t, d, h]) => (
            <Link key={String(t)} href={String(h)} className="flex items-start gap-3 rounded-md bg-subtle p-3 hover:bg-hover">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-warning-subtle text-label text-warning-fg">{n}</span>
              <span className="min-w-0">
                <span className="block text-label">{t}</span>
                <span className="block text-caption text-secondary">{d}</span>
              </span>
            </Link>
          ))}
        </div>
      </Card>
    </>
  );
}
