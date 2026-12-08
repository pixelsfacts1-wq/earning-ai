import { requestTime } from "@/lib/format-time";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AddFollowUpButton } from "@/components/kpi/dialogs";
import { Alert, Avatar, Badge, Card, CardHead, Empty, PageHeader, PillTabs, Stat } from "@/components/kpi/ui";
import { FollowUpActions, LogButton, SettingSegment, SettingToggle } from "@/components/kpi/widgets";
import { loadWorkspace } from "@/lib/kpi/data";
import { FOLLOW_UP_LABEL, SOURCE_LABEL, durationText, fmtDate, fmtTime, followUpState, istDay, type FollowUpType, type Source } from "@/lib/kpi/model";
import { toLeadLite, toTeamLite } from "@/lib/kpi/views";
import { PageSkeleton } from "../skeleton";

export const metadata: Metadata = { title: "Follow-ups" };
const TABS = ["overdue", "today", "upcoming", "done"] as const;

/** Figma "KPI · 11 Follow-ups" (615:21242). */
export default function FollowUpsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FollowUps searchParams={searchParams} />
    </Suspense>
  );
}

async function FollowUps({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ws = await loadWorkspace();
  const sp = await searchParams;
  const scope = sp.scope === "team" ? "team" : "mine";
  const now = requestTime();
  const mine = (f: { owner_id: string | null; created_by: string | null }) => f.owner_id === ws.user.id || (!f.owner_id && f.created_by === ws.user.id);
  const list = ws.followUps.filter((f) => scope === "team" || mine(f));
  const state = (f: (typeof list)[number]) => followUpState(f, now);
  const overdue = list.filter((f) => state(f) === "overdue").sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at));
  const today = list.filter((f) => state(f) === "today");
  const upcoming = list.filter((f) => state(f) === "upcoming" || state(f) === "snoozed");
  const doneToday = list.filter((f) => f.status === "done" && f.completed_at && istDay(Date.parse(f.completed_at)) === istDay(now));
  const doneOnTime = doneToday.filter((f) => Date.parse(f.completed_at!) <= Date.parse(f.due_at) + 30 * 60_000);
  const next7 = list.filter((f) => f.status === "open" && Date.parse(f.due_at) > now && Date.parse(f.due_at) < now + 7 * 86_400_000);
  const tabParam = typeof sp.tab === "string" && (TABS as readonly string[]).includes(sp.tab) ? (sp.tab as (typeof TABS)[number]) : overdue.length ? "overdue" : "today";
  const shown = { overdue, today, upcoming, done: list.filter((f) => f.status === "done").sort((a, b) => Date.parse(b.completed_at ?? b.due_at) - Date.parse(a.completed_at ?? a.due_at)).slice(0, 50) }[tabParam];
  const owners = new Set(next7.map((f) => f.owner_id));
  const s = ws.settings;
  const leads = ws.leads.map(toLeadLite);
  const team = toTeamLite(ws.team);
  const href = (tab: string) => `/kpi/follow-ups?${new URLSearchParams({ tab, ...(scope === "team" ? { scope } : {}) })}`;
  const oldest = overdue[0];
  const todayNext = [...overdue, ...today].filter((f) => Date.parse(f.due_at) > now).slice(0, 6);
  const upNext = today.slice(0, 6);

  return (
    <>
      <PageHeader
        crumb={`Follow-ups · ${new Date(now).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}`}
        title="Follow-ups"
        subtitle="Every promised call, email and meeting. Reminders keep nudging until you log what happened."
        actions={<AddFollowUpButton leads={leads} team={team} meId={ws.user.id} />}
      />
      {oldest ? (
        <Alert
          title={`${overdue.length} follow-up${overdue.length === 1 ? " is" : "s are"} overdue`}
          actions={
            <LogButton
              label="Log the oldest"
              item={{ id: oldest.id, leadName: ws.leadById.get(oldest.lead_id)?.name ?? "Lead", title: oldest.title, dueAt: oldest.due_at, type: oldest.type }}
            />
          }
        >
          The reminder pops up again every {s?.reminder_interval_min ?? 5} min for the owner until the follow-up is logged, snoozed or the lead is closed.
        </Alert>
      ) : null}
      <div className="grid grid-cols-4 gap-4 max-xl:grid-cols-2">
        <Stat label="Overdue" value={String(overdue.length)} delta={overdue.length ? "Needs action" : undefined} tone="danger" foot={oldest ? `Oldest is ${durationText(now - Date.parse(oldest.due_at))} late` : "Nothing late. Nice."} />
        <Stat label="Due today" value={String(today.length + overdue.filter((f) => istDay(Date.parse(f.due_at)) === istDay(now)).length)} foot={today[0] ? `Next at ${fmtTime(today[0].due_at)} · ${ws.leadById.get(today[0].lead_id)?.name ?? ""}` : "Nothing else today"} />
        <Stat label="Done today" value={String(doneToday.length)} delta={doneToday.length ? `${Math.round((doneOnTime.length / doneToday.length) * 100)}% on time` : undefined} tone="success" foot="Logged with a comment" />
        <Stat label="Next 7 days" value={String(next7.length)} foot={`Across ${owners.size} owner${owners.size === 1 ? "" : "s"}`} />
      </div>
      <div className="flex gap-4 max-xl:flex-col">
        <Card className="flex-1 gap-1">
          <div className="flex flex-wrap items-center gap-3 pb-3">
            <h2 className="flex-1 text-h3">Follow-up queue</h2>
            <PillTabs
              label="Whose follow-ups"
              items={[
                { href: `/kpi/follow-ups?tab=${tabParam}`, label: "Mine", active: scope === "mine" },
                { href: `/kpi/follow-ups?tab=${tabParam}&scope=team`, label: "Team", active: scope === "team" },
              ]}
            />
            <PillTabs
              label="Follow-up status"
              items={[
                { href: href("overdue"), label: "Overdue", count: overdue.length, active: tabParam === "overdue" },
                { href: href("today"), label: "Today", count: today.length, active: tabParam === "today" },
                { href: href("upcoming"), label: "Upcoming", count: upcoming.length, active: tabParam === "upcoming" },
                { href: href("done"), label: "Done", active: tabParam === "done" },
              ]}
            />
          </div>
          {shown.length === 0 ? (
            <Empty icon="check" title={tabParam === "overdue" ? "No overdue follow-ups" : "Nothing here"}>
              Add a follow-up from a lead, or with the button above. You&apos;ll be reminded at the time you pick.
            </Empty>
          ) : (
            <ul>
              {shown.map((f) => {
                const lead = ws.leadById.get(f.lead_id);
                const st = state(f);
                const late = now - Date.parse(f.due_at);
                const badge =
                  st === "overdue" ? <Badge tone="danger">Overdue {durationText(late)}</Badge>
                  : st === "today" ? <Badge tone="warning">Today {fmtTime(f.due_at)}</Badge>
                  : st === "snoozed" ? <Badge tone="neutral">Snoozed until {fmtTime(f.snoozed_until!)}</Badge>
                  : st === "done" ? <Badge tone="success">{f.outcome ?? "Done"}</Badge>
                  : <Badge tone="neutral">{fmtDate(f.due_at, { weekday: "short", day: "numeric", month: "short" })} {fmtTime(f.due_at)}</Badge>;
                return (
                  <li key={f.id} className="flex flex-wrap items-center gap-3 border-t border-line py-3">
                    <Avatar name={lead?.name ?? "?"} size={40} />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <a href={`/kpi/leads/${f.lead_id}`} className="text-label hover:underline">
                          {lead?.name ?? "Lead"}
                        </a>
                        {badge}
                        <Badge tone="neutral">{FOLLOW_UP_LABEL[f.type as FollowUpType]}</Badge>
                      </div>
                      <p className="text-body-sm text-primary">{st === "done" && f.comment ? f.comment : f.title}</p>
                      <p className="text-caption text-tertiary">
                        {[lead?.tags[0], lead ? SOURCE_LABEL[lead.source as Source] : null, `Owner ${ws.nameOf(f.owner_id) ?? "—"}`].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <FollowUpActions done={f.status !== "open"} phone={lead?.phone ?? null} email={lead?.email ?? null} item={{ id: f.id, leadName: lead?.name ?? "Lead", leadMeta: lead?.company ?? undefined, title: f.title, dueAt: f.due_at, type: f.type }} />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <div className="flex w-[340px] shrink-0 flex-col gap-4 max-xl:w-full">
          <Card className="gap-3">
            <CardHead title="Reminder rules" subtitle={ws.isAdmin ? "What happens when a follow-up time passes." : "Set by your admin."} />
            <SettingSegment field="reminder_interval_min" label="Repeat the reminder every" options={[2, 5, 10, 15] as const} value={(s?.reminder_interval_min ?? 5) as 2 | 5 | 10 | 15} canEdit={ws.isAdmin} labels={["2 min", "5 min", "10 min", "15 min"]} />
            <div>
              <SettingToggle field="sound" label="Sound" hint="Soft chime with each repeat" value={s?.sound ?? true} canEdit={ws.isAdmin} />
              <SettingToggle field="browser_notify" label="Browser notification" hint="When the KPI Tracker tab is in the background" value={s?.browser_notify ?? true} canEdit={ws.isAdmin} />
              <SettingToggle field="notify_admin" label="Tell the admin" hint="After 2 h overdue" value={s?.notify_admin ?? false} canEdit={ws.isAdmin} />
            </div>
            <p className="rounded-sm bg-subtle p-3 text-caption text-secondary">
              The pop-up stays on screen until you act. Reminders stop when you log the follow-up with a comment, snooze it, or close the lead. Each lead&apos;s reminder is separate.
            </p>
          </Card>
          <Card className="gap-3">
            <CardHead title="Next up today" />
            {(upNext.length ? upNext : todayNext).length === 0 ? <p className="text-body-sm text-secondary">Nothing else today.</p> : null}
            {(upNext.length ? upNext : todayNext).map((f) => (
              <div key={f.id} className="flex items-center gap-3">
                <span className="w-16 font-mono text-mono-sm text-secondary">{fmtTime(f.due_at)}</span>
                <span className="min-w-0 flex-1 truncate text-label">{ws.leadById.get(f.lead_id)?.name}</span>
                <Badge>{FOLLOW_UP_LABEL[f.type as FollowUpType]}</Badge>
              </div>
            ))}
          </Card>
        </div>
      </div>
    </>
  );
}
