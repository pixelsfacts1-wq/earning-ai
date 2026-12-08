import { requestTime } from "@/lib/format-time";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ButtonLink } from "@/components/ui/button";
import { AddLeadButton, BookAppointmentButton, Composer, EmailButton } from "@/components/kpi/dialogs";
import { KpiIcon } from "@/components/kpi/kpi-icon";
import { Avatar, Badge, Card, Empty, PageHeader, PillTabs, SourceChip } from "@/components/kpi/ui";
import { ImportCsvButton, LeadSelectField, LeadsTable, LogButton, NextFollowUpField, SetFollowUpHint, TagEditor, ValueField } from "@/components/kpi/widgets";
import { getLead, listActivities, listTemplates, loadWorkspace, type Workspace } from "@/lib/kpi/data";
import { SOURCES, SOURCE_LABEL, STAGES, STAGE_LABEL, STAGE_TONE, ago, durationText, fmtDate, fmtTime, followUpState, type Source, type Stage } from "@/lib/kpi/model";
import { toLeadLite, toTeamLite, toTemplateLite } from "@/lib/kpi/views";
import { PageSkeleton } from "../skeleton";

export const metadata: Metadata = { title: "Leads" };
type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Figma "KPI · 02 Leads (CRM list)" (556:19821), "21 Leads · bulk actions" and "02b quick view". */
export default function LeadsPage({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Leads searchParams={searchParams} />
    </Suspense>
  );
}

async function Leads({ searchParams }: { searchParams: Promise<SP> }) {
  const ws = await loadWorkspace();
  const sp = await searchParams;
  const now = requestTime();
  const q = one(sp.q).trim().toLowerCase();
  const stage = one(sp.stage) as Stage | "";
  const source = one(sp.source) as Source | "";
  const owner = one(sp.owner);
  const days = Number(one(sp.days)) || 0;
  const leadId = one(sp.lead);

  const filtered = ws.leads.filter((l) => {
    if (source && l.source !== source) return false;
    if (owner && (owner === "none" ? l.owner_id : l.owner_id !== owner)) return false;
    if (days && Date.parse(l.created_at) < now - days * 86_400_000) return false;
    if (q && ![l.name, l.company, l.phone, l.email, l.service, ...l.tags].some((x) => x?.toLowerCase().includes(q))) return false;
    return true;
  });
  const list = stage ? filtered.filter((l) => l.stage === stage) : filtered;
  const base = { ...(q ? { q } : {}), ...(source ? { source } : {}), ...(owner ? { owner } : {}), ...(days ? { days: String(days) } : {}) };
  const query = new URLSearchParams({ ...base, ...(stage ? { stage } : {}) }).toString();
  const stageHref = (s: string) => `/kpi/leads?${new URLSearchParams({ ...base, ...(s ? { stage: s } : {}) })}`;
  const openFollow = new Map<string, (typeof ws.followUps)[number]>();
  for (const f of ws.followUps) if (f.status === "open" && !openFollow.has(f.lead_id)) openFollow.set(f.lead_id, f);
  const nextAppt = new Map<string, (typeof ws.appointments)[number]>();
  for (const a of ws.appointments) if (!a.outcome && Date.parse(a.starts_at) > now - 86_400_000 && !nextAppt.has(a.lead_id)) nextAppt.set(a.lead_id, a);
  const team = toTeamLite(ws.team);

  const rows = list.slice(0, 300).map((l) => {
    const f = openFollow.get(l.id);
    const fs = f ? followUpState(f, now) : null;
    const a = nextAppt.get(l.id);
    const ownerName = ws.nameOf(l.owner_id);
    return {
      id: l.id,
      name: l.name,
      cells: (
        <>
          <td className="py-3 pr-3">
            <div className="flex items-center gap-2.5">
              <Avatar name={l.name} size={32} />
              <div className="min-w-0">
                <Link href={`/kpi/leads/${l.id}`} className="block truncate text-label hover:underline">
                  {l.name}
                </Link>
                <p className="truncate text-caption text-tertiary">{[l.company, l.location].filter(Boolean).join(" · ") || l.phone || l.email}</p>
              </div>
            </div>
          </td>
          <td className="py-3 pr-3">
            <SourceChip source={l.source as Source} />
            <p className="mt-1 max-w-[180px] truncate text-caption text-tertiary">{l.service ?? l.source_detail ?? ""}</p>
          </td>
          <td className="py-3 pr-3">
            <Badge tone={STAGE_TONE[l.stage as Stage]}>{STAGE_LABEL[l.stage as Stage]}</Badge>
          </td>
          <td className="py-3 pr-3 text-body-sm">
            {f ? (
              <span className={fs === "overdue" ? "text-danger-fg" : "text-primary"}>
                {fs === "overdue" ? `Overdue ${durationText(now - Date.parse(f.due_at))}` : `${fmtDate(f.due_at)}, ${fmtTime(f.due_at)}`}
                <span className="block truncate text-caption text-tertiary">{f.title}</span>
              </span>
            ) : a ? (
              <span>
                {fmtDate(a.starts_at)}, {fmtTime(a.starts_at)}
                <span className="block text-caption text-tertiary">Appointment</span>
              </span>
            ) : (
              <span className="text-tertiary">None set</span>
            )}
          </td>
          <td className="py-3 pr-3 text-body-sm tabular-nums">{l.expected_value ? `₹${Number(l.expected_value).toLocaleString("en-IN")}` : <span className="text-tertiary">—</span>}</td>
          <td className="py-3 pr-3">{ownerName ? <Avatar name={ownerName} size={24} tone="ink" /> : <span className="text-caption text-tertiary">—</span>}</td>
          <td className="py-3 pr-3 text-caption text-secondary">{ago(l.last_activity_at, now)}</td>
        </>
      ),
    };
  });

  return (
    <>
      <PageHeader
        crumb={`Lead CRM · ${ws.leads.length} leads`}
        title="Leads"
        subtitle="Every lead from your website, IndiaMART, LinkedIn, Meta and YouTube, with its source and stage."
        actions={
          <>
            <ImportCsvButton />
            <BookAppointmentButton leads={ws.leads.map(toLeadLite)} team={team} meId={ws.user.id} />
            <AddLeadButton team={team} meId={ws.user.id} />
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <PillTabs
          label="Stage"
          items={[
            { href: stageHref(""), label: "All", count: filtered.length, active: !stage },
            ...STAGES.map((s) => ({ href: stageHref(s), label: STAGE_LABEL[s], count: filtered.filter((l) => l.stage === s).length, active: stage === s })),
          ]}
        />
        <span className="flex-1" />
        <Link href="/kpi/pipeline" className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface px-3 text-label-sm text-secondary hover:text-primary">
          <KpiIcon name="kanban" size={16} />
          Board
        </Link>
      </div>
      <form action="/kpi/leads" className="flex flex-wrap items-center gap-2">
        {stage ? <input type="hidden" name="stage" value={stage} /> : null}
        <label className="relative min-w-[240px] flex-1 max-w-[320px]">
          <span className="sr-only">Search leads</span>
          <KpiIcon name="magnifying-glass" size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-secondary" />
          <input name="q" defaultValue={q} placeholder="Search name, company, phone or city" className="h-10 w-full rounded-full border border-line-strong bg-surface pr-3 pl-9 text-body outline-none focus:border-accent focus:shadow-focus-accent" />
        </label>
        <FilterSelect name="source" value={source} label="Source" options={[["", "Source: All"], ...SOURCES.map((s) => [s, SOURCE_LABEL[s]] as [string, string])]} />
        <FilterSelect name="owner" value={owner} label="Owner" options={[["", "Owner: Anyone"], ["none", "Unassigned"], ...ws.team.map((t) => [t.id, t.full_name || t.email] as [string, string])]} />
        <FilterSelect name="days" value={days ? String(days) : ""} label="Created" options={[["", "Created: Any time"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"]]} />
        <button type="submit" className="h-10 cursor-pointer rounded-full bg-ink px-4 text-label text-on-ink">
          Apply
        </button>
        {q || source || owner || days ? (
          <Link href={stageHref(stage)} className="text-label-sm text-accent-fg hover:underline">
            Clear filters
          </Link>
        ) : null}
      </form>
      <Card className="gap-2 p-4">
        {list.length === 0 ? (
          <Empty icon="users-three" title={ws.leads.length ? "No leads match these filters" : "No leads yet"}>
            {ws.leads.length ? "Try clearing a filter." : "Add your first lead, or import a CSV with Name, Phone, Email, Company and Source columns."}
          </Empty>
        ) : (
          <LeadsTable
            rows={rows}
            team={team}
            isAdmin={ws.isAdmin}
            activeId={leadId}
            query={query}
            header={
              <>
                <th className="py-3 pr-3 font-medium">Lead</th>
                <th className="py-3 pr-3 font-medium">Source</th>
                <th className="py-3 pr-3 font-medium">Stage</th>
                <th className="py-3 pr-3 font-medium">Next follow-up</th>
                <th className="py-3 pr-3 font-medium">Value</th>
                <th className="py-3 pr-3 font-medium">Owner</th>
                <th className="py-3 pr-3 font-medium">Last activity</th>
              </>
            }
          />
        )}
        <p className="pt-2 text-caption text-tertiary">
          Showing {Math.min(list.length, 300)} of {list.length} lead{list.length === 1 ? "" : "s"}
          {list.length > 300 ? ". Narrow with filters to see the rest." : ""}
        </p>
      </Card>
      {leadId ? (
        <Suspense fallback={null}>
          <QuickView ws={ws} id={leadId} closeHref={`/kpi/leads${query ? `?${query}` : ""}`} ids={list.map((l) => l.id)} query={query} />
        </Suspense>
      ) : null}
    </>
  );
}

function FilterSelect({ name, value, label, options }: { name: string; value: string; label: string; options: [string, string][] }) {
  return (
    <label className="relative">
      <span className="sr-only">{label}</span>
      <select name={name} defaultValue={value} className="h-10 cursor-pointer appearance-none rounded-full border border-line-strong bg-surface pr-8 pl-3 text-label-sm outline-none focus:border-accent">
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      <KpiIcon name="caret-down" size={14} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-secondary" />
    </label>
  );
}

/** Figma "KPI · 02b Leads · quick view": panel docked on the right; the list stays usable. */
async function QuickView({ ws, id, closeHref, ids, query }: { ws: Workspace; id: string; closeHref: string; ids: string[]; query: string }) {
  const lead = await getLead(id);
  if (!lead) return null;
  const [acts, templates] = await Promise.all([listActivities(id), listTemplates()]);
  const now = requestTime();
  const overdue = ws.followUps.find((f) => f.lead_id === id && f.status === "open" && followUpState(f, now) === "overdue");
  const nextF = ws.followUps.find((f) => f.lead_id === id && f.status === "open");
  const team = toTeamLite(ws.team);
  const i = ids.indexOf(id);
  const nav = (j: number) => (j >= 0 && j < ids.length ? `/kpi/leads?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(query)), lead: ids[j] })}` : null);
  const prev = nav(i - 1);
  const next = nav(i + 1);
  const notes = acts.filter((a) => a.body).slice(0, 2);
  const me = ws.team.find((t) => t.id === ws.user.id);
  return (
    <aside aria-label={`Lead quick view: ${lead.name}`} className="fixed inset-y-4 right-4 z-40 flex w-[min(480px,calc(100vw-32px))] flex-col overflow-hidden rounded-xl bg-surface shadow-drawer">
      <div className="flex flex-col gap-3 px-5 pt-5 pb-4">
        <div className="flex items-start gap-3">
          <Avatar name={lead.name} size={56} />
          <div className="min-w-0 flex-1">
            <h2 className="text-h3">{lead.name}</h2>
            <p className="text-body-sm text-secondary">{[lead.title, lead.company, lead.location].filter(Boolean).join(" · ") || "No company yet"}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <Badge tone={STAGE_TONE[lead.stage as Stage]}>{STAGE_LABEL[lead.stage as Stage]}</Badge>
              <SourceChip source={lead.source as Source} />
            </div>
          </div>
          <Link href={`/kpi/leads/${lead.id}`} aria-label="Open full lead" className="flex size-8 items-center justify-center rounded-full text-secondary hover:bg-hover">
            <KpiIcon name="arrow-up-right" size={16} />
          </Link>
          <Link href={closeHref} scroll={false} aria-label="Close quick view" className="flex size-8 items-center justify-center rounded-full text-secondary hover:bg-hover">
            <KpiIcon name="x" size={16} />
          </Link>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {lead.phone ? <QuickAction href={`tel:${lead.phone.replace(/[^\d+]/g, "")}`} icon="phone" label="Call" /> : <QuickAction icon="phone" label="Call" />}
          {lead.phone ? <QuickAction href={`https://wa.me/${lead.phone.replace(/\D/g, "")}`} icon="chat-circle-dots" label="WhatsApp" /> : <QuickAction icon="chat-circle-dots" label="WhatsApp" />}
          {lead.email ? <QuickAction href={`mailto:${lead.email}`} icon="envelope-simple" label="Email" /> : <QuickAction icon="envelope-simple" label="Email" />}
          <QuickAction href={`/kpi/leads/${lead.id}#book`} icon="calendar-blank" label="Book" />
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto border-t border-line p-5">
        {overdue ? (
          <div className="flex items-center gap-2.5 rounded-md bg-danger-subtle p-3">
            <KpiIcon name="bell" size={18} className="text-danger-fg" />
            <div className="min-w-0 flex-1">
              <p className="text-label-sm text-danger-fg">Follow-up overdue · {durationText(now - Date.parse(overdue.due_at))}</p>
              <p className="truncate text-caption text-primary">{overdue.title}</p>
            </div>
            <LogButton label="Log" item={{ id: overdue.id, leadName: lead.name, title: overdue.title, dueAt: overdue.due_at, type: overdue.type }} />
          </div>
        ) : null}
        <ul className="flex flex-col gap-2 text-body-sm">
          {lead.phone ? <ContactRow icon="phone" text={lead.phone} /> : null}
          {lead.email ? <ContactRow icon="envelope-simple" text={lead.email} /> : null}
          {lead.website ? <ContactRow icon="globe-simple" text={lead.website} /> : null}
          {lead.location ? <ContactRow icon="map-pin" text={lead.location} /> : null}
        </ul>
        <hr className="border-0 border-t border-line" />
        <p className="text-label">Lead management</p>
        <div className="flex gap-3">
          <LeadSelectField key={`o-${lead.owner_id}`} leadId={lead.id} field="owner_id" value={lead.owner_id ?? ""} team={team} label="Owner" />
          <LeadSelectField key={`s-${lead.stage}`} leadId={lead.id} field="stage" value={lead.stage} label="Stage" />
        </div>
        <div className="flex gap-3">
          <ValueField key={`v-${lead.expected_value}`} leadId={lead.id} value={lead.expected_value === null ? null : Number(lead.expected_value)} />
          <NextFollowUpField
            key={nextF?.id ?? "none"}
            lead={toLeadLite(lead)}
            team={team}
            meId={ws.user.id}
            label={nextF ? `${fmtDate(nextF.due_at)}, ${fmtTime(nextF.due_at)}` : "Not set"}
            next={nextF ? { id: nextF.id, leadName: lead.name, title: nextF.title, dueAt: nextF.due_at, type: nextF.type } : null}
          />
        </div>
        <TagEditor key={lead.tags.join("|")} leadId={lead.id} tags={lead.tags} />
        <hr className="border-0 border-t border-line" />
        <p className="text-label">Notes &amp; comments</p>
        <Composer
          compact
          leadId={lead.id}
          team={team}
          meId={ws.user.id}
          overdue={Boolean(overdue)}
          afterSave={nextF ? undefined : <SetFollowUpHint lead={toLeadLite(lead)} team={team} meId={ws.user.id} />}
          email={
            lead.email ? (
              <EmailButton lead={toLeadLite(lead)} templates={toTemplateLite(templates)} myName={me?.full_name ?? ""} signature={ws.settings?.signature} followUpDays={ws.settings?.auto_follow_up_days ?? 2} variant="ghost" size="sm" />
            ) : null
          }
        />
        {notes.map((a) => (
          <div key={a.id} className="flex flex-col gap-1 rounded-sm bg-subtle p-3">
            <div className="flex gap-2">
              <p className="flex-1 text-label-sm">
                {ws.nameOf(a.author_id) ?? "Someone"} · {a.kind === "comment" ? "comment" : a.kind}
              </p>
              <p className="text-caption text-tertiary">{ago(a.created_at, now)}</p>
            </div>
            <p className="line-clamp-3 whitespace-pre-line text-body-sm">{a.body}</p>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 border-t border-line px-5 py-3">
        {prev ? (
          <Link href={prev} scroll={false} className="h-8 rounded-full px-3 text-label-sm leading-8 text-secondary hover:bg-hover">
            Previous
          </Link>
        ) : null}
        {next ? (
          <Link href={next} scroll={false} className="h-8 rounded-full px-3 text-label-sm leading-8 text-secondary hover:bg-hover">
            Next lead
          </Link>
        ) : null}
        <span className="flex-1" />
        <ButtonLink href={`/kpi/leads/${lead.id}`} variant="secondary" size="sm">
          <KpiIcon name="arrow-right" size={16} />
          Open full lead
        </ButtonLink>
      </div>
    </aside>
  );
}

function QuickAction({ href, icon, label }: { href?: string; icon: "phone" | "chat-circle-dots" | "envelope-simple" | "calendar-blank"; label: string }) {
  const cls = "flex flex-col items-center gap-1 rounded-md bg-subtle px-2 py-2.5 text-label-sm";
  if (!href)
    return (
      <span aria-disabled className={`${cls} text-tertiary`}>
        <KpiIcon name={icon} size={18} />
        {label}
      </span>
    );
  return (
    <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" className={`${cls} text-primary hover:bg-hover`}>
      <KpiIcon name={icon} size={18} />
      {label}
    </a>
  );
}

function ContactRow({ icon, text }: { icon: "phone" | "envelope-simple" | "globe-simple" | "map-pin"; text: string }) {
  return (
    <li className="flex items-center gap-2.5">
      <KpiIcon name={icon} size={16} className="text-tertiary" />
      <span className="truncate">{text}</span>
    </li>
  );
}
