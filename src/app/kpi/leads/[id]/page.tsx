import { requestTime } from "@/lib/format-time";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  AddFollowUpButton,
  BookAppointmentButton,
  Composer,
  EmailButton,
  LogOutcomeButton,
  PromisePaymentButton,
  RecordPaymentButton,
} from "@/components/kpi/dialogs";
import { KpiIcon, type KpiIconName } from "@/components/kpi/kpi-icon";
import { Alert, Avatar, Badge, Card, CardHead, PillTabs, SourceChip } from "@/components/kpi/ui";
import { LeadSelectField, LogButton, TagEditor, ValueField } from "@/components/kpi/widgets";
import { cn } from "@/components/ui/cn";
import { getLead, listActivities, listTemplates, loadWorkspace } from "@/lib/kpi/data";
import {
  APPOINTMENT_LABEL,
  FOLLOW_UP_LABEL,
  OUTCOME_LABEL,
  SOURCE_TOOL,
  STAGES,
  STAGE_LABEL,
  STAGE_TONE,
  durationText,
  fmtDate,
  fmtDateTime,
  fmtTime,
  followUpState,
  inr,
  type Activity,
  type AppointmentKind,
  type FollowUpType,
  type Outcome,
  type Source,
  type Stage,
} from "@/lib/kpi/model";
import { toLeadLite, toTeamLite, toTemplateLite } from "@/lib/kpi/views";
import { PageSkeleton } from "../../skeleton";

export const metadata: Metadata = { title: "Lead" };

/** Figma "KPI · 03 Lead detail" (557:20012) + "15 Lead detail · comments, email, reminder". */
export default function LeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <LeadDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const KIND: Record<string, { label: string; icon: KpiIconName; filter: string }> = {
  note: { label: "Note", icon: "plus", filter: "notes" },
  comment: { label: "Internal comment", icon: "chat-circle-dots", filter: "comments" },
  call: { label: "Call", icon: "phone", filter: "calls" },
  whatsapp: { label: "WhatsApp", icon: "chat-circle-dots", filter: "calls" },
  email: { label: "Email sent", icon: "envelope-simple", filter: "emails" },
  meeting: { label: "Meeting", icon: "users-three", filter: "calls" },
  quote: { label: "Quote sent", icon: "paper-plane-tilt", filter: "notes" },
  stage: { label: "Updated", icon: "kanban", filter: "all" },
  payment: { label: "Payment", icon: "trend-up", filter: "all" },
  follow_up: { label: "Follow-up", icon: "bell", filter: "calls" },
  appointment: { label: "Appointment booked", icon: "calendar-blank", filter: "all" },
  created: { label: "Lead created", icon: "globe-simple", filter: "all" },
};

async function LeadDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ws = await loadWorkspace();
  const lead = await getLead(id);
  if (!lead) notFound();
  const [acts, templates] = await Promise.all([listActivities(id), listTemplates()]);
  const now = requestTime();
  const team = toTeamLite(ws.team);
  const lite = toLeadLite(lead);
  const filter = typeof sp.f === "string" ? sp.f : "all";
  const shown = filter === "all" ? acts : acts.filter((a) => KIND[a.kind]?.filter === filter);
  const followUps = ws.followUps.filter((f) => f.lead_id === id);
  const open = followUps.filter((f) => f.status === "open");
  const overdue = open.find((f) => followUpState(f, now) === "overdue");
  const payments = ws.payments.filter((p) => p.lead_id === id);
  const appts = ws.appointments.filter((a) => a.lead_id === id);
  const pendingAppt = appts.find((a) => !a.outcome);
  const lastAppt = appts[appts.length - 1];
  const me = ws.team.find((t) => t.id === ws.user.id);
  const stageIdx = STAGES.indexOf(lead.stage as Stage);
  const stageDates = new Map<string, string>();
  stageDates.set("new", lead.created_at);
  for (const a of [...acts].reverse()) if (a.kind === "stage" && (a.meta as { to?: string })?.to) stageDates.set((a.meta as { to: string }).to, a.created_at);
  const count = (f: string) => acts.filter((a) => KIND[a.kind]?.filter === f).length;

  return (
    <>
      <nav aria-label="Breadcrumb" className="font-mono text-mono-sm uppercase text-accent-fg">
        <Link href="/kpi/leads" className="hover:underline">
          Leads
        </Link>{" "}
        / {lead.name}
      </nav>
      <Card className="flex-row flex-wrap items-center gap-4">
        <Avatar name={lead.name} size={56} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-h2">{lead.name}</h1>
            <Badge tone={STAGE_TONE[lead.stage as Stage]}>{STAGE_LABEL[lead.stage as Stage]}</Badge>
            <SourceChip source={lead.source as Source} />
          </div>
          <p className="text-body-sm text-secondary">{[lead.title, lead.company, lead.location, lead.service ? `Wants ${lead.service}` : null].filter(Boolean).join(" · ") || "—"}</p>
          <div className="flex flex-wrap gap-4 text-caption text-secondary">
            {lead.phone ? (
              <a href={`tel:${lead.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1.5 hover:text-primary">
                <KpiIcon name="phone" size={14} /> {lead.phone}
              </a>
            ) : null}
            {lead.email ? (
              <span className="inline-flex items-center gap-1.5">
                <KpiIcon name="envelope-simple" size={14} /> {lead.email}
              </span>
            ) : null}
            {lead.website ? (
              <span className="inline-flex items-center gap-1.5">
                <KpiIcon name="globe-simple" size={14} /> {lead.website}
              </span>
            ) : null}
          </div>
        </div>
        <div id="book" className="flex flex-wrap items-center gap-2">
          {lead.email ? <EmailButton lead={lite} templates={toTemplateLite(templates)} myName={me?.full_name ?? ""} signature={ws.settings?.signature} followUpDays={ws.settings?.auto_follow_up_days ?? 2} /> : null}
          <BookAppointmentButton leads={[lite]} team={team} meId={ws.user.id} leadId={lead.id} />
          {pendingAppt ? <LogOutcomeButton appointmentId={pendingAppt.id} leadName={lead.name} kind={pendingAppt.kind} /> : <AddFollowUpButton leads={[lite]} team={team} meId={ws.user.id} leadId={lead.id} />}
        </div>
      </Card>
      {overdue ? (
        <Alert title={`Follow-up overdue · ${durationText(now - Date.parse(overdue.due_at))}`} actions={<LogButton item={{ id: overdue.id, leadName: lead.name, title: overdue.title, dueAt: overdue.due_at, type: overdue.type }} />}>
          {overdue.title}. Reminding {ws.nameOf(overdue.owner_id) ?? "the owner"} every {ws.settings?.reminder_interval_min ?? 5} min until it is logged.
        </Alert>
      ) : null}
      <ol aria-label="Stage" className="flex gap-2 overflow-x-auto rounded-lg bg-surface p-3">
        {STAGES.filter((s) => s !== "lost").map((s, i) => {
          const done = lead.stage !== "lost" && i < stageIdx;
          const cur = s === lead.stage || (lead.stage === "lost" && s === "won");
          return (
            <li key={s} className={cn("flex min-w-[140px] flex-1 items-center gap-2.5 rounded-full px-3 py-2", cur ? (lead.stage === "lost" ? "bg-danger-subtle" : "bg-lime") : done ? "bg-success-subtle" : "bg-subtle")}>
              <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-label-sm", done ? "bg-success text-on-ink" : cur ? "bg-ink text-on-ink" : "bg-surface text-secondary")}>
                {done || cur ? <KpiIcon name={lead.stage === "lost" && cur ? "x" : "check"} size={14} /> : i + 1}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-label-sm">{s === "won" ? (lead.stage === "lost" ? "Lost" : "Won / Lost") : STAGE_LABEL[s]}</span>
                {stageDates.get(s) && (done || cur) ? <span className="text-caption text-secondary">{fmtDate(stageDates.get(s))}</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="flex gap-4 max-xl:flex-col">
        <Card className="flex-1">
          <CardHead title="Notes & activity">
            <PillTabs
              label="Filter activity"
              items={[
                ["all", "All", acts.length],
                ["notes", "Notes", count("notes")],
                ["calls", "Calls", count("calls")],
                ["comments", "Comments", count("comments")],
                ["emails", "Emails", count("emails")],
              ].map(([k, l, c]) => ({ href: `/kpi/leads/${id}${k === "all" ? "" : `?f=${k}`}`, label: String(l), count: Number(c) || undefined, active: filter === k }))}
            />
          </CardHead>
          <Composer leadId={lead.id} team={team} meId={ws.user.id} overdue={Boolean(overdue)} />
          <ol className="flex flex-col">
            {shown.length === 0 ? <li className="py-6 text-center text-body-sm text-secondary">Nothing here yet.</li> : null}
            {shown.map((a) => (
              <TimelineItem key={a.id} a={a} author={ws.nameOf(a.author_id)} team={ws.team} />
            ))}
          </ol>
        </Card>
        <div className="flex w-[392px] shrink-0 flex-col gap-4 max-xl:w-full">
          <Card className="gap-3">
            <CardHead title="Lead management" />
            <div className="flex gap-3">
              <LeadSelectField key={`o-${lead.owner_id}`} leadId={lead.id} field="owner_id" value={lead.owner_id ?? ""} team={team} label="Owner" />
              <LeadSelectField key={`s-${lead.stage}`} leadId={lead.id} field="stage" value={lead.stage} label="Stage" />
            </div>
            <ValueField key={`v-${lead.expected_value}`} leadId={lead.id} value={lead.expected_value === null ? null : Number(lead.expected_value)} />
            <TagEditor key={lead.tags.join("|")} leadId={lead.id} tags={lead.tags} />
            {lead.stage === "lost" && lead.lost_reason ? <p className="text-body-sm text-danger-fg">Lost: {lead.lost_reason}</p> : null}
          </Card>
          <Card className="gap-3">
            <CardHead title="Follow-ups">
              <AddFollowUpButton leads={[lite]} team={team} meId={ws.user.id} leadId={lead.id} label="Add" variant="ghost" size="sm" />
            </CardHead>
            {open.length === 0 ? <p className="text-body-sm text-secondary">No follow-up set. Add one so nobody forgets.</p> : null}
            {open.map((f) => {
              const st = followUpState(f, now);
              return (
                <div key={f.id} className="flex items-center gap-2 border-t border-line pt-3 first:border-0 first:pt-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-label-sm">{f.title}</p>
                    <p className={cn("text-caption", st === "overdue" ? "text-danger-fg" : "text-tertiary")}>
                      {FOLLOW_UP_LABEL[f.type as FollowUpType]} · {st === "overdue" ? `overdue ${durationText(now - Date.parse(f.due_at))}` : fmtDateTime(f.due_at)} · {ws.nameOf(f.owner_id) ?? "—"}
                    </p>
                  </div>
                  <LogButton label="Log" item={{ id: f.id, leadName: lead.name, title: f.title, dueAt: f.due_at, type: f.type }} />
                </div>
              );
            })}
          </Card>
          <Card className="gap-3">
            <CardHead title="Payments">
              <PromisePaymentButton leads={[lite]} team={team} meId={ws.user.id} leadId={lead.id} size="sm" variant="secondary" />
            </CardHead>
            {payments.length === 0 ? <p className="text-body-sm text-secondary">No payments yet.</p> : null}
            {payments.map((p) => (
              <div key={p.id} className="flex items-center gap-2 border-t border-line pt-3 first:border-0 first:pt-0">
                <div className="min-w-0 flex-1">
                  <p className="text-label">{inr(Number(p.amount))}</p>
                  <p className="text-caption text-tertiary">{p.status === "received" ? `Received ${fmtDate(p.received_at)} · ${p.method ?? ""}` : `${p.service ?? "Payment"} · due ${p.due_date ? fmtDate(p.due_date) : "—"}`}</p>
                </div>
                {p.status === "received" ? (
                  <Badge tone="success">Received</Badge>
                ) : (
                  <RecordPaymentButton size="sm" variant="secondary" label="Mark received" leads={[lite]} payment={{ id: p.id, leadId: lead.id, leadName: lead.name, service: p.service, amount: Number(p.amount), due_date: p.due_date }} />
                )}
              </div>
            ))}
          </Card>
          {lastAppt ? (
            <Card className="gap-3">
              <CardHead title={APPOINTMENT_LABEL[lastAppt.kind as AppointmentKind]}>
                <Badge tone={lastAppt.outcome ? (lastAppt.outcome === "won" ? "success" : lastAppt.outcome === "lost" ? "danger" : "warning") : "accent"}>
                  {lastAppt.outcome ? OUTCOME_LABEL[lastAppt.outcome as Outcome] : Date.parse(lastAppt.starts_at) > now ? "Scheduled" : "Outcome missing"}
                </Badge>
              </CardHead>
              <dl className="grid grid-cols-[120px_1fr] gap-y-2 text-body-sm">
                <dt className="text-secondary">When</dt>
                <dd>{fmtDateTime(lastAppt.starts_at)}</dd>
                {lastAppt.location ? (
                  <>
                    <dt className="text-secondary">Where</dt>
                    <dd>{lastAppt.location}</dd>
                  </>
                ) : null}
                <dt className="text-secondary">Hosted by</dt>
                <dd>{ws.nameOf(lastAppt.host_id) ?? "—"}</dd>
                {lastAppt.next_step ? (
                  <>
                    <dt className="text-secondary">Next step</dt>
                    <dd>
                      {lastAppt.next_step}
                      {lastAppt.next_step_date ? ` · by ${fmtDate(lastAppt.next_step_date)}` : ""}
                    </dd>
                  </>
                ) : null}
              </dl>
              {lastAppt.outcome_note ? <p className="rounded-sm bg-subtle p-3 text-body-sm">{lastAppt.outcome_note}</p> : null}
            </Card>
          ) : null}
          <Card className="gap-3">
            <CardHead title="Source & attribution">
              <SourceChip source={lead.source as Source} />
            </CardHead>
            <dl className="grid grid-cols-[120px_1fr] gap-y-2 text-body-sm">
              <dt className="text-secondary">Tool</dt>
              <dd>{SOURCE_TOOL[lead.source as Source] ?? "Added by hand"}</dd>
              {lead.source_detail ? (
                <>
                  <dt className="text-secondary">Detail</dt>
                  <dd className="break-words">{lead.source_detail}</dd>
                </>
              ) : null}
              <dt className="text-secondary">First touch</dt>
              <dd>{fmtDateTime(lead.created_at)}</dd>
              <dt className="text-secondary">First reply</dt>
              <dd>{lead.first_reply_at ? `${durationText(Date.parse(lead.first_reply_at) - Date.parse(lead.created_at))} after` : "Not yet"}</dd>
              <dt className="text-secondary">Added by</dt>
              <dd>{ws.nameOf(lead.created_by) ?? "—"}</dd>
            </dl>
          </Card>
        </div>
      </div>
    </>
  );
}

function TimelineItem({ a, author, team }: { a: Activity; author: string | null; team: { id: string; full_name: string }[] }) {
  const k = KIND[a.kind] ?? KIND.note;
  const meta = (a.meta ?? {}) as Record<string, unknown>;
  let title = k.label;
  let badge: { tone: "warning" | "accent" | "success" | "danger" | "sky"; text: string } | null = null;
  if (a.kind === "stage") {
    if (meta.to) title = `Moved to ${STAGE_LABEL[meta.to as Stage] ?? meta.to}`;
    else if ("owner_to" in meta) title = `Owner changed to ${team.find((t) => t.id === meta.owner_to)?.full_name ?? "Unassigned"}`;
    if (meta.reason) badge = { tone: "danger", text: String(meta.reason) };
  }
  if (a.kind === "visit" || a.kind === "meeting") {
    if (meta.outcome) badge = { tone: meta.outcome === "won" ? "success" : meta.outcome === "lost" ? "danger" : "warning", text: OUTCOME_LABEL[meta.outcome as Outcome] ?? String(meta.outcome) };
  }
  if (a.kind === "appointment" && meta.starts_at) {
    title = `${APPOINTMENT_LABEL[(meta.kind as AppointmentKind) ?? "meeting"]} booked`;
    badge = { tone: "accent", text: fmtDateTime(String(meta.starts_at)) };
  }
  if (a.kind === "follow_up" && meta.outcome) badge = { tone: "warning", text: String(meta.outcome) };
  if (a.kind === "created") badge = { tone: "sky", text: "New" };
  const body = a.body;
  const mentionNames = a.kind === "comment" ? team.filter((t) => a.mentions.includes(t.id)).map((t) => `@${t.full_name.split(" ")[0]}`) : [];
  return (
    <li className="flex gap-3 border-t border-line py-4 first:border-0">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-subtle text-secondary">
        <KpiIcon name={k.icon} size={16} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-label">{title}</p>
          {badge ? <Badge tone={badge.tone}>{badge.text}</Badge> : null}
        </div>
        <p className="text-caption text-tertiary">
          {fmtDate(a.created_at)}, {fmtTime(a.created_at)}
          {author ? ` · ${author}` : ""}
          {a.kind === "comment" ? " · team only" : ""}
        </p>
        {body ? <p className="whitespace-pre-line rounded-sm bg-subtle px-3 py-2.5 text-body-sm">{highlight(body, mentionNames)}</p> : null}
      </div>
    </li>
  );
}

function highlight(text: string, tokens: string[]) {
  if (!tokens.length) return text;
  const parts = text.split(new RegExp(`(${tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g"));
  return parts.map((p, i) =>
    tokens.includes(p) ? (
      <span key={i} className="text-accent-fg">
        {p}
      </span>
    ) : (
      p
    ),
  );
}
