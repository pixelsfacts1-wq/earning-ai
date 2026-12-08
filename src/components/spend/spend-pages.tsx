import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/app/page-header";
import { ViewTabs } from "@/components/integrations/view-tabs";
import { VIEW_PANEL_ID, viewTabId } from "@/components/integrations/view-tabs-config";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import type { DetailView, OverviewView } from "@/lib/spend/views";
import type { AlertData, RangeData } from "@/lib/spend/types";
import { DailySpendCard } from "./daily-chart";
import { PeriodBar } from "./period-bar";
import { Breadcrumb, BreakdownTable, CallLog, Card, CardHeader, CardNote, SplitBar, StatTiles } from "./spend-ui";

export const SPEND_SUBTITLE = "See what each API costs and which tools spend it. Only admins can see spend.";

/** Toolbar: Integrations / Spend view tabs + period selector (Figma "Toolbar" 87:5144). */
export function SpendToolbar({ count, range, basePath, keep, chipOnly, hidePeriod }: { count: number; range: RangeData; basePath: string; keep?: Record<string, string>; chipOnly?: boolean; hidePeriod?: boolean }) {
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <ViewTabs active="spend" count={count} />
      {hidePeriod ? null : <PeriodBar range={range} basePath={basePath} keep={keep} chipOnly={chipOnly} />}
    </div>
  );
}

/** Figma "Alert/Near budget" (88:6679): the whole alert links to Budgets & alerts. */
export function LinkAlert({ alert }: { alert: AlertData }) {
  return (
    <Link href={alert.href ?? "#"} className="flex w-full items-start gap-3 rounded-sm bg-warning-subtle px-3.5 py-3 text-left outline-none focus-visible:shadow-focus-ring">
      <Icon name="warning" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 break-words">
        <span className="text-label text-warning-fg">{alert.title}</span>
        <span className="text-body-sm text-primary">{alert.body}</span>
      </span>
    </Link>
  );
}

function OverviewActions({ csvHref, withCsv }: { csvHref: string; withCsv: boolean }) {
  return (
    <>
      {withCsv ? (
        // A plain link to the CSV route (a download, not a client navigation).
        <a href={csvHref} download className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-label whitespace-nowrap text-primary outline-none transition-colors duration-150 hover:bg-subtle focus-visible:shadow-focus-ring">
          <Icon name="spend/download-simple" />
          Export CSV
        </a>
      ) : null}
      <ButtonLink href="/admin/integrations/spend/budgets" variant="primary">
        <Icon name="spend/bell-on-ink" />
        Budgets &amp; alerts
      </ButtonLink>
    </>
  );
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <div id={VIEW_PANEL_ID} role="tabpanel" aria-labelledby={viewTabId("spend")} className="flex min-w-0 flex-1 flex-col gap-4">
      {children}
    </div>
  );
}

const BY_API_COLS = ["API", "Spend", "Share of total", "Calls", "Avg / call", "Change", "Source"] as const;
const BY_APP_COLS = ["App", "Spend", "Share of total", "Calls", "Top API", "Change", ""] as const;

/** Figma "Spend / Overview" (87:5139) + near-budget (87:5305) / estimates-only (87:5969) states. */
export function SpendOverview({ view, count }: { view: OverviewView; count: number }) {
  if (view.empty) return <SpendEmpty view={view} count={count} />;
  return (
    <>
      <PageHeader title="API Integrations" subtitle={SPEND_SUBTITLE} actions={<OverviewActions csvHref={view.csvHref} withCsv />} />
      <SpendToolbar count={count} range={view.range} basePath="/admin/integrations" keep={{ view: "spend" }} />
      <Panel>
        {view.alert ? <LinkAlert alert={view.alert} /> : null}
        {view.estimates ? (
          <Alert tone="info" title={view.estimates.title}>
            {view.estimates.body}
          </Alert>
        ) : null}
        <StatTiles tiles={view.tiles} />
        <DailySpendCard charts={{ api: view.chartByApi, app: view.chartByApp }} variant="wide" />
        <Card labelledBy="by-api-heading">
          <CardHeader id="by-api-heading" title="By API" caption={view.byApi.caption} />
          <BreakdownTable label="Spend by API" columns={BY_API_COLS} rows={view.byApi.rows} />
          <CardNote>{view.byApi.note}</CardNote>
        </Card>
        <Card labelledBy="by-app-heading">
          <CardHeader id="by-app-heading" title="By app" caption={view.byApp.caption} />
          <BreakdownTable label="Spend by app" columns={BY_APP_COLS} rows={view.byApp.rows} />
        </Card>
      </Panel>
    </>
  );
}

/** Figma "Empty — no usage yet" (87:6135). */
function SpendEmpty({ view, count }: { view: OverviewView; count: number }) {
  return (
    <>
      <PageHeader title="API Integrations" subtitle={SPEND_SUBTITLE} actions={<OverviewActions csvHref={view.csvHref} withCsv={false} />} />
      <SpendToolbar count={count} range={view.range} basePath="/admin/integrations" chipOnly />
      <Panel>
        <StatTiles tiles={view.tiles} />
        <section className="rounded-md bg-surface px-4 py-6">
          <EmptyState
            icon="spend/chart-line-up-accent-lg"
            className="h-[300px] min-h-[300px] max-sm:h-auto"
            title="No spend yet"
            body="Costs show up here a few minutes after LinkedIn OS, Prospect OS or any other tool makes its first call through a connected API. Set a budget now so you’re alerted before anything gets expensive."
            actions={
              <>
                <ButtonLink href="/admin/integrations/spend/budgets" variant="primary">
                  <Icon name="spend/bell-on-ink" />
                  Set a budget
                </ButtonLink>
                <ButtonLink href="/admin/integrations" variant="secondary">
                  Go to Integrations
                </ButtonLink>
              </>
            }
          />
        </section>
        <Card labelledBy="how-heading">
          <CardHeader id="how-heading" title="How spend is measured" />
          {[
            ["Every call is logged", "Each time a tool calls an API we record the app, model or endpoint, tokens or units, cost and whether it worked."],
            ["Reported by provider", "OpenRouter and Exa return the exact cost with each call, so we show it as Reported."],
            ["Estimated from our log", "OpenAI, Anthropic and Gemini are estimated from tokens × list prices; Apollo, SalesRobot, Composio, Resend and custom APIs from our log × a unit price you can edit."],
          ].map(([t, b]) => (
            <div key={t} className="flex flex-col gap-0.5 border-t border-line py-2.5">
              <p className="text-label text-primary">{t}</p>
              <p className="text-body-sm text-secondary">{b}</p>
            </div>
          ))}
        </Card>
      </Panel>
    </>
  );
}

/** Figma "API detail — OpenRouter" (87:5471) and "App detail — LinkedIn OS" (87:5637). */
export function SpendDetail({ view, count, crumbs, basePath, keep }: { view: DetailView; count: number; crumbs: Array<{ label: string; href?: string }>; basePath: string; keep?: Record<string, string> }) {
  const a = view.actions;
  const secondary = a.secondaryExternal ? (
    <a href={a.secondaryHref} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-label whitespace-nowrap text-primary outline-none transition-colors duration-150 hover:bg-subtle focus-visible:shadow-focus-ring">
      <Icon name="spend/arrow-up-right" />
      {a.secondaryLabel}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  ) : (
    <ButtonLink href={a.secondaryHref} variant="secondary">
      <Icon name={a.secondaryLabel === "Manage integration" ? "api/plugs-connected" : "spend/arrow-up-right"} />
      {a.secondaryLabel}
    </ButtonLink>
  );
  return (
    <>
      <PageHeader
        eyebrow={<Breadcrumb items={crumbs} />}
        title={view.title}
        subtitle={view.subtitle}
        actions={
          <>
            {secondary}
            <ButtonLink href={a.primaryHref} variant="primary">
              <Icon name="spend/bell-on-ink" />
              {a.primaryLabel}
            </ButtonLink>
          </>
        }
      />
      <SpendToolbar count={count} range={view.range} basePath={basePath} keep={keep} />
      <Panel>
        <StatTiles tiles={view.tiles} />
        <div className="grid grid-cols-[minmax(0,1fr)_400px] items-stretch gap-4 max-[1180px]:grid-cols-1">
          <DailySpendCard charts={{ api: view.chart }} variant="compact" />
          <Card labelledBy="split-heading">
            <CardHeader id="split-heading" title={view.split.title} caption={view.split.caption} />
            {view.split.items.length ? (
              <ul className="flex flex-col">
                {view.split.items.map((it) => (
                  <SplitBar key={it.key} item={it} />
                ))}
              </ul>
            ) : (
              <p className="border-t border-line py-3 text-body-sm text-secondary">No spend in this range.</p>
            )}
            <p className="border-t border-line pt-3 text-caption text-tertiary">
              {view.split.note.includes("Budgets & alerts") ? (
                <>
                  Estimated prices come from{" "}
                  <Link href="/admin/integrations/spend/budgets#unit-prices" className="rounded-2xs underline outline-none hover:text-secondary focus-visible:shadow-focus-ring">
                    Budgets &amp; alerts → Unit prices
                  </Link>
                  . Change them if your plan differs.
                </>
              ) : (
                view.split.note
              )}
            </p>
          </Card>
        </div>
        <Card labelledBy="table-heading">
          <CardHeader id="table-heading" title={view.table.title} caption={view.table.caption} />
          <BreakdownTable label={view.table.title} columns={view.table.columns} rows={view.table.rows} withSwatch={view.table.withSwatch} withAvatar={view.table.withAvatar} chevron={false} />
          {view.table.note ? <CardNote>{view.table.note}</CardNote> : null}
        </Card>
        <Card id="recent-calls" labelledBy="calls-heading" className="scroll-mt-4">
          <div className="flex min-h-14 min-w-0 flex-wrap items-center gap-x-2 gap-y-1 py-3">
            <h2 id="calls-heading" className="text-h3 whitespace-nowrap text-primary">
              Recent calls
            </h2>
            <p className="text-caption text-tertiary">
              {view.calls.caption}
              {view.calls.filterLabel ? ` · ${view.calls.filterLabel}` : ""}
            </p>
            {view.calls.clearHref ? (
              <Link href={view.calls.clearHref} scroll={false} className="rounded-full px-2 text-label-sm text-accent-fg outline-none hover:underline focus-visible:shadow-focus-ring">
                Show all features
              </Link>
            ) : null}
            <div aria-hidden className="min-w-0 flex-1" />
            <Link href={view.calls.allHref} className={cn("flex h-8 shrink-0 items-center rounded-full px-3 text-label-sm text-secondary outline-none transition-colors duration-150 hover:bg-hover hover:text-primary focus-visible:shadow-focus-ring")}>
              View all calls
            </Link>
          </div>
          <CallLog label="Recent calls" col2={view.calls.col2} rows={view.calls.rows} empty="No calls in the last 24 hours." />
          {view.calls.note ? <CardNote>{view.calls.note}</CardNote> : null}
        </Card>
      </Panel>
    </>
  );
}
