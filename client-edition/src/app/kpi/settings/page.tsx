import { requestTime } from "@/lib/format-time";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { KpiIcon } from "@/components/kpi/kpi-icon";
import { SignatureForm, TargetsForm, TemplateButton } from "@/components/kpi/settings-forms";
import { Badge, Card, CardHead, PageHeader } from "@/components/kpi/ui";
import { BrowserNotifyButton, ImportCsvButton, QuietHours, SettingSegment, SettingToggle } from "@/components/kpi/widgets";
import { cn } from "@/components/ui/cn";
import { listTemplates, loadWorkspace } from "@/lib/kpi/data";
import { SOURCES, SOURCE_LABEL, SOURCE_TOOL, ago, istMonth, monthLabel, type MonthlyTargets } from "@/lib/kpi/model";
import { lastMonths } from "@/lib/kpi/views";
import { PageSkeleton } from "../skeleton";

export const metadata: Metadata = { title: "Settings" };

const TABS = [
  ["sources", "Lead sources"],
  ["routing", "Assignment & routing"],
  ["targets", "Targets"],
  ["reminders", "Reminder rules"],
  ["email", "Email & templates"],
  ["import", "Import & export"],
] as const;

/** Figma "KPI · 10 Settings" (561:21295), "26 Settings · Reminder rules", "27 Settings · Email & templates". */
export default function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Settings searchParams={searchParams} />
    </Suspense>
  );
}

async function Settings({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ws = await loadWorkspace();
  const sp = await searchParams;
  const tab = (TABS.find(([k]) => k === sp.tab)?.[0] ?? "sources") as (typeof TABS)[number][0];
  const s = ws.settings;
  const edit = ws.isAdmin;
  const now = requestTime();
  const templates = tab === "email" ? await listTemplates() : [];
  const months = [istMonth(now), ...lastMonths(3, now).reverse().slice(1), lastMonths(1, now + 31 * 86_400_000)[0]].filter((v, i, a) => a.indexOf(v) === i);

  return (
    <>
      <PageHeader crumb={`Settings${edit ? " · admin" : ""}`} title={TABS.find(([k]) => k === tab)?.[1] ?? "Settings"} subtitle={edit ? "Where leads come from, what the team must record, reminders, targets and email." : "Set by your admin. You can see them here."} />
      <div className="flex gap-4 max-lg:flex-col">
        <nav aria-label="Settings" className="flex h-fit w-[168px] shrink-0 flex-col gap-0.5 rounded-lg bg-surface p-2 max-lg:w-full max-lg:flex-row max-lg:overflow-x-auto">
          {TABS.map(([k, l]) => (
            <Link key={k} href={`/kpi/settings?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={cn("shrink-0 rounded-sm px-2.5 py-2 text-caption", tab === k ? "bg-subtle text-primary" : "text-secondary hover:text-primary")}>
              {l}
            </Link>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          {tab === "sources" ? (
            <Card className="gap-0">
              <CardHead title="Lead sources" subtitle="Every source drops leads into the CRM with its tag, so reports can tell them apart." />
              <ul className="mt-3">
                {SOURCES.map((src) => {
                  const ls = ws.leads.filter((l) => l.source === src);
                  const last = ls[0];
                  return (
                    <li key={src} className="flex flex-wrap items-center gap-3 border-t border-line py-3">
                      <span className="flex size-9 items-center justify-center rounded-sm bg-subtle text-secondary">
                        <KpiIcon name={src === "manual" ? "download-simple" : src === "website" ? "globe-simple" : "users-three"} size={18} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 text-label">
                          {SOURCE_LABEL[src]}
                          <Badge tone={src === "manual" ? "neutral" : ls.length ? "success" : "warning"}>{src === "manual" ? "Always on" : ls.length ? "Receiving leads" : "Not connected yet"}</Badge>
                        </p>
                        <p className="text-caption text-tertiary">{src === "manual" ? "Walk-ins, calls, trade fairs, referrals and CSV imports" : `${SOURCE_TOOL[src] ?? "Earning AI tool"} sends leads here, tagged with the source.`}</p>
                      </div>
                      <p className="text-caption text-tertiary">{last ? `Last lead ${ago(last.created_at, now)} · ${ls.length} total` : "No leads yet"}</p>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-2 flex flex-wrap items-center gap-3 rounded-md bg-sky-subtle p-3">
                <p className="min-w-0 flex-1 text-body-sm text-sky-fg">API keys for IndiaMART, Meta and other sources live in Earning AI → API Integrations. The KPI Tracker never stores them.</p>
                <Link href="/app/api-integrations" className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 text-label-sm">
                  <KpiIcon name="arrow-up-right" size={14} />
                  Open API Integrations
                </Link>
              </div>
            </Card>
          ) : null}

          {tab === "routing" ? (
            <Card className="gap-1">
              <CardHead title="Required notes & routing" subtitle="Rules that keep the data honest." />
              <SettingToggle field="require_close_reason" label="Ask for outcome + reason when closing" hint="Closed won needs order value. Closed lost needs a reason." value={s?.require_close_reason ?? true} canEdit={edit} />
              <SettingToggle field="remind_missing_outcome" label="Remind the owner if an outcome is missing after 24 h" hint="Shows under Needs attention and in Appointments." value={s?.remind_missing_outcome ?? true} canEdit={edit} />
              <SettingToggle field="round_robin" label="Assign new leads round-robin" hint="Shares new leads evenly across the team." value={s?.round_robin ?? false} canEdit={edit} />
              <SettingToggle field="merge_duplicates" label="Warn about duplicates by phone number" hint="Adding a lead with a known phone asks first." value={s?.merge_duplicates ?? true} canEdit={edit} />
            </Card>
          ) : null}

          {tab === "targets" ? (
            <Card className="max-w-xl gap-3">
              <CardHead title="Monthly targets" subtitle="Shown as pace lines on the Dashboard, Earnings and Reports." />
              <TargetsForm months={months.map((m) => ({ value: m, label: monthLabel(m) }))} initial={(s?.monthly_targets ?? {}) as Record<string, MonthlyTargets>} canEdit={edit} />
            </Card>
          ) : null}

          {tab === "reminders" ? (
            <div className="flex gap-4 max-xl:flex-col">
              <Card className="flex-1 gap-3">
                <CardHead title="Follow-up reminders" subtitle="When a follow-up time passes, the owner sees a pop-up that keeps coming back." />
                <SettingSegment field="reminder_interval_min" label="Repeat the pop-up every" options={[2, 5, 10, 15] as const} value={(s?.reminder_interval_min ?? 5) as 5} canEdit={edit} labels={["2 min", "5 min", "10 min", "15 min"]} />
                <SettingSegment field="remind_offset_min" label="Start reminding" options={[-10, 0, 5] as const} value={(s?.remind_offset_min ?? 0) as 0} canEdit={edit} labels={["10 min before", "At the time", "5 min after"]} />
                <QuietHours start={String(s?.quiet_start ?? "21:00").slice(0, 5)} end={String(s?.quiet_end ?? "09:00").slice(0, 5)} canEdit={edit} />
                <div>
                  <div className="flex items-center gap-3 border-t border-line py-3">
                    <div className="flex-1">
                      <p className="text-label">Pop-up in KPI Tracker</p>
                      <p className="text-caption text-tertiary">Stays on screen until you act. Can&apos;t be turned off.</p>
                    </div>
                    <Badge tone="success">Always on</Badge>
                  </div>
                  <SettingToggle field="sound" label="Sound" hint="Soft chime with each repeat" value={s?.sound ?? true} canEdit={edit} />
                  <SettingToggle field="browser_notify" label="Browser notification" hint="Shows even when the KPI Tracker tab is in the background" value={s?.browser_notify ?? true} canEdit={edit} />
                  <SettingToggle field="notify_admin" label="Tell the admin" hint="After 2 h overdue" value={s?.notify_admin ?? false} canEdit={edit} />
                </div>
                <BrowserNotifyButton />
              </Card>
              <div className="flex w-[360px] shrink-0 flex-col gap-4 max-xl:w-full">
                <Card className="gap-2">
                  <CardHead title="A lead's reminder stops when" />
                  {[
                    ["The follow-up is logged with a comment", "Always on"],
                    ["The lead is closed won or lost", "Always on"],
                    ["It is snoozed", "Comes back when the snooze ends"],
                    ["A payment is recorded", "For payment follow-ups"],
                  ].map(([t, h]) => (
                    <div key={t} className="flex gap-2.5 border-t border-line pt-2.5 first:border-0">
                      <span className="mt-0.5 flex size-4 items-center justify-center rounded-2xs bg-ink text-on-ink">
                        <KpiIcon name="check" size={12} />
                      </span>
                      <div>
                        <p className="text-label">{t}</p>
                        <p className="text-caption text-tertiary">{h}</p>
                      </div>
                    </div>
                  ))}
                </Card>
                <Card className="gap-1">
                  <CardHead title="Payment reminders" subtitle="For payments with a due date (Earnings → Payments)." />
                  <SettingToggle field="pay_remind_owner" label="Remind the owner on the due day" hint="9:00 AM, as a follow-up" value={s?.pay_remind_owner ?? true} canEdit={edit} />
                </Card>
              </div>
            </div>
          ) : null}

          {tab === "email" ? (
            <>
              <div className="flex gap-4 max-xl:flex-col">
                <Card className="flex-1 gap-3">
                  <CardHead title="Sending" subtitle="“Send email” opens your own email app with the message filled in, so replies land in your inbox. The email is logged on the lead." />
                  <SignatureForm value={s?.signature ?? ""} followDays={s?.auto_follow_up_days ?? 2} canEdit={edit} />
                </Card>
                <Card className="w-[320px] shrink-0 gap-3 max-xl:w-full">
                  <CardHead title="Merge fields" subtitle="Type these in any template. Empty fields stay as typed." />
                  <div className="flex flex-wrap gap-1.5">
                    {["first_name", "company", "service", "amount", "due_date", "owner_name", "my_name"].map((f) => (
                      <Badge key={f} tone="sky">{`{{${f}}}`}</Badge>
                    ))}
                  </div>
                </Card>
              </div>
              <Card className="gap-0">
                <CardHead title={`Templates · ${templates.length}`}>
                  <TemplateButton />
                </CardHead>
                <ul className="mt-3">
                  {templates.map((t) => (
                    <li key={t.id} className="flex items-center gap-3 border-t border-line py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-label">{t.name}</p>
                        <p className="truncate text-caption text-tertiary">{t.subject}</p>
                      </div>
                      <Badge>{{ payment: "Payments", follow_up: "Follow-ups", appointment: "Appointments", new_lead: "New leads", other: "Other" }[t.used_for] ?? t.used_for}</Badge>
                      {edit || t.created_by === ws.user.id ? <TemplateButton template={{ id: t.id, name: t.name, subject: t.subject, body: t.body, used_for: t.used_for }} /> : null}
                    </li>
                  ))}
                </ul>
              </Card>
            </>
          ) : null}

          {tab === "import" ? (
            <Card className="max-w-2xl gap-3">
              <CardHead title="Import & export" subtitle="Bring leads in from a spreadsheet, or download everything." />
              <p className="text-body-sm text-secondary">CSV import: the first row needs a Name column, plus Phone or Email. Company, Source and Service are optional. Up to 500 rows per file.</p>
              <div className="flex flex-wrap gap-2">
                <ImportCsvButton />
                <a href="/kpi/export?type=leads" className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-label hover:bg-subtle">
                  <KpiIcon name="download-simple" size={16} />
                  Export leads
                </a>
                <a href="/kpi/export?type=payments" className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-label hover:bg-subtle">
                  <KpiIcon name="download-simple" size={16} />
                  Export payments
                </a>
              </div>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
