import { requestTime } from "@/lib/format-time";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AddLeadButton } from "@/components/kpi/dialogs";
import { KpiIcon } from "@/components/kpi/kpi-icon";
import { Avatar, PageHeader, SourceChip } from "@/components/kpi/ui";
import { LeadSelectField } from "@/components/kpi/widgets";
import { cn } from "@/components/ui/cn";
import { loadWorkspace } from "@/lib/kpi/data";
import { STAGES, STAGE_LABEL, durationText, fmtDate, followUpState, inrShort, type Source, type Stage } from "@/lib/kpi/model";
import { pipeline, toTeamLite } from "@/lib/kpi/views";
import { PageSkeleton } from "../skeleton";

export const metadata: Metadata = { title: "Pipeline" };

/** Figma "KPI · 04 Pipeline (board)" (558:20175) with KPI/LeadCard (558:20152). */
export default function PipelinePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Pipeline />
    </Suspense>
  );
}

const DOT: Record<Stage, string> = { new: "bg-sky", contacted: "bg-series-other", appointment: "bg-accent", quote: "bg-warning", won: "bg-success", lost: "bg-danger" };

async function Pipeline() {
  const ws = await loadWorkspace();
  const now = requestTime();
  const pipe = pipeline(ws.leads);
  const team = toTeamLite(ws.team);
  const openF = new Map<string, (typeof ws.followUps)[number]>();
  for (const f of ws.followUps) if (f.status === "open" && !openF.has(f.lead_id)) openF.set(f.lead_id, f);
  return (
    <>
      <PageHeader
        crumb={`Pipeline · ${inrShort(pipe.total)} open · ${pipe.open.length} active leads`}
        title="Pipeline"
        subtitle="Every lead by stage. Change a card's stage to move it. Closing a deal as lost asks for a reason."
        actions={<AddLeadButton team={team} meId={ws.user.id} />}
      />
      <div className="flex gap-3 overflow-x-auto pb-4">
        {STAGES.map((s) => {
          const col = ws.leads.filter((l) => l.stage === s);
          const value = col.reduce((a, l) => a + Number(l.expected_value ?? 0), 0);
          return (
            <section key={s} aria-label={STAGE_LABEL[s]} className="flex w-[236px] shrink-0 flex-col gap-2 rounded-lg bg-subtle p-2">
              <header className="flex items-center gap-2 px-2 pt-1.5 pb-1">
                <span className={cn("size-2 rounded-full", DOT[s])} />
                <h2 className="flex-1 truncate text-label">{STAGE_LABEL[s]}</h2>
                <span className="rounded-full bg-surface px-2 text-label-sm text-secondary">{col.length}</span>
              </header>
              <p className="px-2 text-caption text-tertiary">{value ? inrShort(value) : "No value yet"}</p>
              <div className="flex max-h-[calc(100dvh-260px)] flex-col gap-2 overflow-y-auto">
                {col.length === 0 ? <p className="rounded-md border border-dashed border-line-strong px-3 py-6 text-center text-caption text-tertiary">No leads</p> : null}
                {col.slice(0, 100).map((l) => {
                  const f = openF.get(l.id);
                  const late = f && followUpState(f, now) === "overdue";
                  const owner = ws.nameOf(l.owner_id);
                  return (
                    <article key={l.id} className="flex flex-col gap-2 rounded-md bg-surface p-3 shadow-soft">
                      <div className="flex items-start gap-2">
                        <Link href={`/kpi/leads?lead=${l.id}`} className="min-w-0 flex-1">
                          <p className="truncate text-label hover:underline">{l.name}</p>
                          <p className="truncate text-caption text-tertiary">{l.company ?? l.service ?? l.phone}</p>
                        </Link>
                        {owner ? <Avatar name={owner} size={24} tone="ink" /> : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <SourceChip source={l.source as Source} />
                        {l.expected_value ? <span className="text-label-sm">{inrShort(Number(l.expected_value))}</span> : null}
                      </div>
                      {f ? (
                        <p className={cn("flex items-center gap-1 text-caption", late ? "text-danger-fg" : "text-secondary")}>
                          <KpiIcon name="bell" size={12} />
                          {late ? `Overdue ${durationText(now - Date.parse(f.due_at))}` : `Follow-up ${fmtDate(f.due_at)}`}
                        </p>
                      ) : null}
                      <LeadSelectField key={`${l.id}-${l.stage}`} leadId={l.id} field="stage" value={l.stage} label="" />
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
