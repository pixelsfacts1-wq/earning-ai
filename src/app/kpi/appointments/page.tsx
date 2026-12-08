import { requestTime } from "@/lib/format-time";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BookAppointmentButton, LogOutcomeButton } from "@/components/kpi/dialogs";
import { Alert, Badge, Card, CardHead, Empty, PageHeader, PillTabs, Stat } from "@/components/kpi/ui";
import { cn } from "@/components/ui/cn";
import { loadWorkspace } from "@/lib/kpi/data";
import { APPOINTMENT_KINDS, APPOINTMENT_LABEL, OUTCOME_LABEL, fmtDate, fmtTime, istDay, type AppointmentKind, type Outcome } from "@/lib/kpi/model";
import { inRange, pctText, toLeadLite, toTeamLite } from "@/lib/kpi/views";
import { PageSkeleton } from "../skeleton";

export const metadata: Metadata = { title: "Appointments" };

/** Figma "KPI · 07 Appointments" (560:20630). */
export default function AppointmentsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Appointments searchParams={searchParams} />
    </Suspense>
  );
}

async function Appointments({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ws = await loadWorkspace();
  const sp = await searchParams;
  const now = requestTime();
  const DAY = 86_400_000;
  const tab = sp.tab === "outcome" || sp.tab === "past" ? sp.tab : "upcoming";
  const kind = typeof sp.kind === "string" && (APPOINTMENT_KINDS as readonly string[]).includes(sp.kind) ? sp.kind : "";
  const all = ws.appointments.filter((a) => !kind || a.kind === kind);
  const upcoming = all.filter((a) => Date.parse(a.starts_at) >= now - 2 * 3_600_000 && !a.outcome);
  const missing = all.filter((a) => !a.outcome && Date.parse(a.starts_at) < now - 2 * 3_600_000);
  const past = all.filter((a) => a.outcome).reverse();
  const list = tab === "outcome" ? missing : tab === "past" ? past.slice(0, 100) : upcoming;
  const today = all.filter((a) => istDay(Date.parse(a.starts_at)) === istDay(now));
  const week = all.filter((a) => inRange(a.starts_at, now, now + 7 * DAY));
  const last30 = all.filter((a) => inRange(a.starts_at, now - 30 * DAY, now) && a.outcome);
  const showed = last30.filter((a) => a.outcome !== "no_show");
  const leads = ws.leads.map(toLeadLite);
  const team = toTeamLite(ws.team);
  const href = (t: string) => `/kpi/appointments?${new URLSearchParams({ tab: t, ...(kind ? { kind } : {}) })}`;

  const days = Array.from({ length: 7 }, (_, i) => istDay(now + i * DAY));
  const byDay = new Map(days.map((d) => [d, all.filter((a) => istDay(Date.parse(a.starts_at)) === d && !a.outcome)]));

  return (
    <>
      <PageHeader
        crumb={`Appointments · ${week.length} this week`}
        title="Appointments"
        subtitle="Every booked meeting and call, and how each one went."
        actions={<BookAppointmentButton leads={leads} team={team} meId={ws.user.id} variant="primary" />}
      />
      {missing.length ? (
        <Alert tone="warning" icon="info" title={`${missing.length} appointment${missing.length === 1 ? " has" : "s have"} no outcome logged yet`}>
          Add notes so the funnel stays honest. <Link href={href("outcome")} className="underline">Log them now</Link>
        </Alert>
      ) : null}
      <div className="grid grid-cols-4 gap-4 max-xl:grid-cols-2">
        <Stat label="Today" value={String(today.length)} foot={`${today.filter((a) => a.kind === "meeting").length} meeting(s)`} />
        <Stat label="Next 7 days" value={String(week.length)} foot={`${week.filter((a) => a.kind === "meeting").length} meeting(s)`} />
        <Stat label="Outcome missing" value={String(missing.length)} tone="warning" delta={missing.length ? "Log notes" : undefined} foot="Older than 2 hours" />
        <Stat label="Show-up rate" value={pctText(showed.length, last30.length, 0)} foot="Last 30 days" />
      </div>
      <Card>
        <CardHead title="This week" subtitle="Open appointments by day (India time)." />
        <div className="grid grid-cols-7 gap-2 max-lg:grid-cols-2">
          {days.map((d) => (
            <div key={d} className={cn("flex min-h-[120px] flex-col gap-1.5 rounded-md p-2", d === days[0] ? "bg-lime-subtle" : "bg-subtle")}>
              <p className="text-label-sm">{new Date(`${d}T12:00:00+05:30`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", timeZone: "Asia/Kolkata" })}</p>
              {(byDay.get(d) ?? []).map((a) => (
                <Link key={a.id} href={`/kpi/leads/${a.lead_id}`} className={cn("rounded-xs p-1.5 text-caption", a.kind === "meeting" ? "bg-lime text-on-lime" : "bg-accent-subtle text-accent-fg")}>
                  <span className="block font-medium">{fmtTime(a.starts_at)}</span>
                  <span className="block truncate">{ws.leadById.get(a.lead_id)?.name}</span>
                </Link>
              ))}
            </div>
          ))}
        </div>
      </Card>
      <Card className="gap-0">
        <div className="flex flex-wrap items-center gap-3 pb-3">
          <h2 className="flex-1 text-h3">Appointments</h2>
          <PillTabs
            label="Type"
            items={[{ href: `/kpi/appointments?tab=${tab}`, label: "All types", active: !kind }, ...APPOINTMENT_KINDS.map((k) => ({ href: `/kpi/appointments?tab=${tab}&kind=${k}`, label: APPOINTMENT_LABEL[k], active: kind === k }))]}
          />
          <PillTabs
            label="When"
            items={[
              { href: href("upcoming"), label: "Upcoming", count: upcoming.length, active: tab === "upcoming" },
              { href: href("outcome"), label: "Outcome missing", count: missing.length, active: tab === "outcome" },
              { href: href("past"), label: "Done", count: past.length, active: tab === "past" },
            ]}
          />
        </div>
        {list.length === 0 ? (
          <Empty icon="calendar-blank" title="Nothing here">Book an appointment from a lead or with the button above.</Empty>
        ) : (
          <ul>
            {list.map((a) => {
              const lead = ws.leadById.get(a.lead_id);
              return (
                <li key={a.id} className="flex flex-wrap items-center gap-3 border-t border-line py-3">
                  <span className="flex w-14 flex-col items-center rounded-sm bg-subtle py-1">
                    <span className="text-caption uppercase text-tertiary">{fmtDate(a.starts_at, { weekday: "short" })}</span>
                    <span className="text-h3">{fmtDate(a.starts_at, { day: "numeric" })}</span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/kpi/leads/${a.lead_id}`} className="text-label hover:underline">
                      {lead?.name ?? "Lead"}
                    </Link>
                    <p className="text-caption text-tertiary">
                      {fmtTime(a.starts_at)} · {a.duration_min} min · {a.location ?? lead?.company ?? "—"} · Host {ws.nameOf(a.host_id) ?? "—"}
                    </p>
                    {a.outcome_note ? <p className="mt-1 line-clamp-2 text-body-sm text-secondary">{a.outcome_note}</p> : null}
                  </div>
                  <Badge tone={a.kind === "meeting" ? "lime" : "neutral"}>{APPOINTMENT_LABEL[a.kind as AppointmentKind]}</Badge>
                  {a.outcome ? (
                    <Badge tone={a.outcome === "won" ? "success" : a.outcome === "lost" ? "danger" : "warning"}>{OUTCOME_LABEL[a.outcome as Outcome]}</Badge>
                  ) : (
                    <LogOutcomeButton appointmentId={a.id} leadName={lead?.name ?? "Lead"} kind={a.kind} size="sm" variant={Date.parse(a.starts_at) < now ? "primary" : "secondary"} />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
