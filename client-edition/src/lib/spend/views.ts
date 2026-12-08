import "server-only";
import { cache } from "react";
import { requireAdmin } from "@/lib/auth/dal";
import { relativeTime } from "@/lib/format-time";
import { APPS, PROVIDERS, appName, isBuiltinProvider, type AppSlug, type Category, type Provider } from "@/lib/integrations/catalog";
import { UNIT_PRICES_USD, unitPriceFor, type Unit } from "@/lib/gateway/pricing";
import { MODULES, toolHref } from "@/lib/modules";
import { createClient } from "@/lib/supabase/server";
import { openRouterCredits } from "./credits";
import { changeCell, changeTile, compact, count, featureName, listJoin, pct0, pct1, plural, share, usd, usdAmount, usdCall, usdUnit, usdWhole } from "./format";
import { capLabel, capSpend, workspaceSpend, type Cap, type LimitAction, type PeriodTotal, type SpendSettings, DEFAULT_SETTINGS } from "./limits";
import {
  OTHER_COLOR,
  aggregate,
  apiIdentity,
  apiKeyOf,
  appIdentity,
  buildSeries,
  dailyMatrix,
  isAppSlug,
  modelIdentity,
  num,
  ranked,
  stoppedReporting,
  topOf,
  totals,
  type Agg,
  type DailyRow,
  type IntegrationFact,
  type RollupRow,
} from "./model";
import { addDays, budgetPeriod, dayLabel, dayReaching, forecast, isoDay, monthShort, rangeLabel, rangeQuery, resolveRange, utcDay, type BudgetPeriod, type RangeInput, type SpendRange } from "./period";
import type { AlertData, Badge, BreakdownRowData, CallRowData, ChartData, RangeData, SplitItem, StatTileData } from "./types";

/**
 * Data for the Spend pages. Every read runs as the signed-in admin through RLS (requireAdmin()
 * first): aggregation happens in SQL (public.spend_rollup / spend_daily / spend_period_totals,
 * SECURITY INVOKER), and only display-ready values go to the browser.
 */

type Db = Awaited<ReturnType<typeof createClient>>;

export const SPEND_BASE = "/admin/integrations/spend";
export const SPEND_OVERVIEW = "/admin/integrations?view=spend";

/* ---------------------------------------------------------------- reads ---------- */

async function db(): Promise<Db> {
  await requireAdmin();
  return createClient();
}

export const getSettings = cache(async (): Promise<SpendSettings> => {
  const supabase = await db();
  const { data, error } = await supabase.from("spend_settings").select("*").maybeSingle();
  if (error) throw new Error("Could not load spend settings");
  if (!data) return DEFAULT_SETTINGS;
  return {
    budgetUsd: data.budget_usd === null ? null : Number(data.budget_usd),
    resetDay: data.reset_day,
    defaultAction: data.default_action === "pause" ? "pause" : "warn",
    thresholds: (data.thresholds ?? [80, 100]).map(Number).sort((a, b) => a - b),
    emailAlerts: data.email_alerts,
    inappAlerts: data.inapp_alerts,
    mutedAdmins: data.muted_admins ?? [],
  };
});

export const getCaps = cache(async (): Promise<Cap[]> => {
  const supabase = await db();
  const { data, error } = await supabase.from("spend_caps").select("id, integration_id, app_slug, amount_usd, action").order("created_at");
  if (error) throw new Error("Could not load caps");
  return (data ?? []).map((r) => ({
    id: r.id,
    integrationId: r.integration_id,
    appSlug: r.app_slug && isAppSlug(r.app_slug) ? r.app_slug : null,
    amountUsd: Number(r.amount_usd),
    action: (r.action === "pause" ? "pause" : "warn") as LimitAction,
  }));
});

export const getFacts = cache(async (): Promise<Array<IntegrationFact & { defaultModel: string | null }>> => {
  const supabase = await db();
  const { data, error } = await supabase.from("integrations").select("id, provider, name, category, used_by, status, default_model").limit(200);
  if (error) throw new Error("Could not load integrations");
  return (data ?? []).map((r) => ({
    id: r.id,
    provider: r.provider as Provider,
    name: r.name,
    category: r.category as Category,
    usedBy: (r.used_by ?? []).filter(isAppSlug),
    status: r.status,
    defaultModel: r.default_model,
  }));
});

const getRollup = cache(async (fromIso: string, toIso: string): Promise<RollupRow[]> => {
  const supabase = await db();
  const { data, error } = await supabase.rpc("spend_rollup", { p_from: fromIso, p_to: toIso });
  if (error) throw new Error("Could not load spend");
  return (data ?? []) as RollupRow[];
});

const getDaily = cache(async (fromIso: string, toIso: string): Promise<DailyRow[]> => {
  const supabase = await db();
  const { data, error } = await supabase.rpc("spend_daily", { p_from: fromIso, p_to: toIso });
  if (error) throw new Error("Could not load spend");
  return (data ?? []) as DailyRow[];
});

const getPeriodTotals = cache(async (fromIso: string): Promise<PeriodTotal[]> => {
  const supabase = await db();
  const { data, error } = await supabase.rpc("spend_period_totals", { p_from: fromIso });
  if (error) throw new Error("Could not load spend");
  return (data ?? []).map((r) => ({ integrationId: r.integration_id, provider: r.provider, appSlug: r.app_slug, cost: num(r.cost) }));
});

export async function getUnitPriceRows(): Promise<Array<{ price_key: string; usd: number; note: string | null }>> {
  const supabase = await db();
  const { data, error } = await supabase.from("spend_unit_prices").select("price_key, usd, note");
  if (error) throw new Error("Could not load unit prices");
  return (data ?? []).map((r) => ({ price_key: r.price_key, usd: Number(r.usd), note: r.note }));
}

export async function anyUsage(): Promise<boolean> {
  const supabase = await db();
  const { data, error } = await supabase.from("usage_events").select("id").limit(1);
  if (error) throw new Error("Could not load spend");
  return (data ?? []).length > 0;
}

export type AlertRow = { id: string; label: string; threshold: number; spend: number; limit: number; action: LimitAction; scopeKey: string; createdAt: string; emailed: boolean };

export async function currentAlerts(): Promise<AlertRow[]> {
  const settings = await getSettings();
  const period = budgetPeriod(new Date(), settings.resetDay);
  const supabase = await db();
  const { data, error } = await supabase
    .from("spend_alerts")
    .select("id, label, threshold, spend_usd, limit_usd, action, scope_key, created_at, emailed_at")
    .eq("period_start", isoDay(period.start))
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error("Could not load alerts");
  return (data ?? []).map((r) => ({
    id: r.id,
    label: r.label,
    threshold: r.threshold,
    spend: Number(r.spend_usd),
    limit: Number(r.limit_usd),
    action: r.action === "pause" ? "pause" : "warn",
    scopeKey: r.scope_key,
    createdAt: r.created_at,
    emailed: Boolean(r.emailed_at),
  }));
}

/* -------------------------------------------------------------- helpers ---------- */

function rangeData(r: SpendRange): RangeData {
  return { kind: r.kind, label: r.label, chipLabel: r.chipLabel, fromIso: r.fromIso, toIso: r.toIso, maxIso: isoDay(utcDay(new Date())), query: rangeQuery(r) };
}

const withQuery = (path: string, q: string) => (q ? `${path}${path.includes("?") ? "&" : "?"}${q}` : path);

function badgeOf(a: Agg): Badge {
  if (stoppedReporting(a)) return "Estimated";
  return a.reported > 0 && a.reported >= a.estimated ? "Reported" : "Estimated";
}

function chartFor(range: SpendRange, daily: DailyRow[], order: Array<{ key: string; label: string; cost: number }>, keyOf: (r: DailyRow) => string | null, pace: number | null, stackedBy: string) {
  const { series, colorOf } = buildSeries(order);
  const days = Array.from({ length: range.days }, (_, i) => isoDay(addDays(range.from, i)));
  const values = dailyMatrix(daily, range.from, range.days, series, keyOf);
  const restLabel =
    range.todayIndex >= 0 && range.todayIndex < range.days - 1
      ? range.kind === "month"
        ? `Rest of ${monthShort(addDays(range.from, range.todayIndex))}`
        : "Rest of range"
      : null;
  const chart: ChartData = {
    days,
    series: series.map((s) => ({ key: s.key, label: s.label, color: s.color, total: s.total })),
    values,
    todayIndex: range.todayIndex,
    pace,
    restLabel,
    stackedBy,
  };
  return { chart, colorOf, series };
}

function errorLabel(code: string | null): string {
  if (!code) return "Error";
  return code === "budget_exceeded" ? "Paused" : "Error";
}

const UNIT_WORD: Record<string, [string, string]> = {
  search: ["search", "searches"],
  action: ["action", "actions"],
  call: ["call", "calls"],
  credit: ["credit", "credits"],
  email: ["email", "emails"],
  token: ["token", "tokens"],
};
const unitWords = (unit: string, n: number) => (UNIT_WORD[unit] ? UNIT_WORD[unit][n === 1 ? 0 : 1] : unit);

/** "Claude Sonnet 4.5" / "GPT-4o mini" / "Gemini 2.5 Flash" */
export function prettyModel(model: string): string {
  const bare = model.replace(/^[^/]+\//, "");
  if (/^gpt-/i.test(bare)) {
    const [, rest] = bare.split(/^gpt-/i);
    const [first, ...more] = rest.split("-");
    return `GPT-${first}${more.length ? ` ${more.join(" ")}` : ""}`;
  }
  return bare
    .split("-")
    .map((w) => (/^\d/.test(w) ? w : w[0]?.toUpperCase() + w.slice(1)))
    .join(" ");
}

type CallFilters = { api?: string | null; app?: string | null; feature?: string | null; since?: Date; until?: Date };

function applyCallFilters<T extends { eq: (c: string, v: string) => T; is: (c: string, v: null) => T; gte: (c: string, v: string) => T; lt: (c: string, v: string) => T }>(q: T, f: CallFilters): T {
  if (f.api) {
    if (isBuiltinProvider(f.api)) q = q.eq("provider", f.api);
    else if (f.api === "custom-removed") q = q.eq("provider", "custom").is("integration_id", null);
    else q = q.eq("integration_id", f.api);
  }
  if (f.app) q = q.eq("app_slug", f.app);
  if (f.feature === "__none") q = q.is("feature", null);
  else if (f.feature) q = q.eq("feature", f.feature);
  if (f.since) q = q.gte("created_at", f.since.toISOString());
  if (f.until) q = q.lt("created_at", f.until.toISOString());
  return q;
}

export async function recentCalls(f: CallFilters, opts: { limit: number; offset?: number; col2: "app" | "api" }, facts: IntegrationFact[]): Promise<{ rows: CallRowData[]; total: number }> {
  const supabase = await db();
  const base = supabase
    .from("usage_events")
    .select("id, created_at, provider, integration_id, app_slug, endpoint, model, feature, unit, units, tokens_in, tokens_out, cost_usd, cost_source, status, error_code", { count: "exact" });
  const { data, error, count: total } = await applyCallFilters(base, f)
    .order("created_at", { ascending: false })
    .range(opts.offset ?? 0, (opts.offset ?? 0) + opts.limit - 1);
  if (error) throw new Error("Could not load calls");
  const today = isoDay(new Date());
  const yesterday = isoDay(addDays(new Date(), -1));
  const rows = (data ?? []).map((r): CallRowData => {
    const d = new Date(r.created_at);
    const day = isoDay(d);
    const hm = d.toISOString().slice(11, 16);
    const prefix = day === today ? "Today" : day === yesterday ? "Yesterday" : dayLabel(d);
    const target = r.model ?? r.endpoint;
    const featureTxt = r.feature ? ` · ${featureName(r.feature)}` : "";
    const est = r.cost_source !== "reported" && r.status === "ok" ? " · est." : "";
    let units: string;
    if (r.unit === "token") units = `${count(r.tokens_in ?? 0)} in · ${count(r.tokens_out ?? 0)} out`;
    else units = `${count(num(r.units))} ${unitWords(r.unit, num(r.units))}${est}`;
    return {
      id: r.id,
      time: `${prefix} ${hm}`,
      timeTitle: `${d.toISOString().replace("T", " ").slice(0, 19)} UTC`,
      col2: opts.col2 === "app" ? appName(r.app_slug) : apiIdentity(apiKeyOf(r.provider, r.integration_id), facts).name,
      model: `${target}${featureTxt}`,
      units,
      cost: usdCall(num(r.cost_usd)),
      ok: r.status === "ok",
      errorLabel: r.status === "ok" ? undefined : errorLabel(r.error_code),
    };
  });
  return { rows, total: total ?? rows.length };
}

async function callsLast24h(f: CallFilters): Promise<number> {
  const supabase = await db();
  const { count: n, error } = await applyCallFilters(supabase.from("usage_events").select("id", { count: "exact", head: true }), { ...f, since: new Date(Date.now() - 86_400_000) });
  if (error) throw new Error("Could not load calls");
  return n ?? 0;
}

function budgetContext(settings: SpendSettings, period: BudgetPeriod, periodSpent: number) {
  const budget = settings.budgetUsd;
  const firstThreshold = settings.thresholds[0] ?? 80;
  const usedPct = budget ? (periodSpent / budget) * 100 : null;
  const fc = forecast(periodSpent, period);
  return { budget, usedPct, fc, firstThreshold, warn: usedPct !== null && usedPct >= firstThreshold };
}

function capTile(cap: Cap | undefined, spend: number, settings: SpendSettings, firstThreshold: number): StatTileData {
  if (!cap)
    return {
      label: "Monthly cap",
      value: "No cap",
      meta: settings.budgetUsd ? `Workspace budget still applies (${usdAmount(settings.budgetUsd)})` : "No workspace budget set either",
      href: `${SPEND_BASE}/budgets`,
    };
  const pct = (spend / cap.amountUsd) * 100;
  return {
    label: "Monthly cap",
    value: pct0(pct),
    meter: { pct, warn: pct >= firstThreshold },
    meta: `${usd(spend)} of ${usdAmount(cap.amountUsd)} · ${cap.action === "pause" ? "pauses at cap" : "warns only"}`,
    href: `${SPEND_BASE}/budgets`,
  };
}

function ordinal(n: number): string {
  if (n === 1) return "Biggest";
  const s = n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th";
  return `${n}${s}`;
}

/* ------------------------------------------------------------- overview ---------- */

export type OverviewView = {
  empty: boolean;
  range: RangeData;
  tiles: StatTileData[];
  alert: AlertData | null;
  estimates: AlertData | null;
  chartByApi: ChartData;
  chartByApp: ChartData;
  byApi: { caption: string; rows: BreakdownRowData[]; note: string };
  byApp: { caption: string; rows: BreakdownRowData[] };
  connectedCount: number;
  csvHref: string;
};

export async function overviewView(input: RangeInput): Promise<OverviewView> {
  const now = new Date();
  const [settings, caps, facts] = await Promise.all([getSettings(), getCaps(), getFacts()]);
  const range = resolveRange(input, now, settings.resetDay);
  const period = budgetPeriod(now, settings.resetDay);
  const [rows, prevRows, daily, periodTotals, hasAny] = await Promise.all([
    getRollup(range.from.toISOString(), range.dataTo.toISOString()),
    getRollup(range.prevFrom.toISOString(), range.prevTo.toISOString()),
    getDaily(range.from.toISOString(), range.dataTo.toISOString()),
    getPeriodTotals(period.start.toISOString()),
    anyUsage(),
  ]);
  const t = totals(rows);
  const prev = totals(prevRows);
  const periodSpent = workspaceSpend(periodTotals);
  const bc = budgetContext(settings, period, periodSpent);
  const connectedCount = facts.filter((f) => f.status === "connected").length;
  const q = rangeQuery(range);

  // ---- By API ----
  const apiAgg = aggregate(rows, (r) => apiKeyOf(r.provider, r.integration_id), (r) => r.app_slug);
  const apiPrev = aggregate(prevRows, (r) => apiKeyOf(r.provider, r.integration_id));
  const apiRanked = ranked(apiAgg);
  const apiOrder = apiRanked.map((a) => ({ key: a.key, label: apiIdentity(a.key, facts).name, cost: a.cost }));
  const pace = range.kind === "month" && settings.budgetUsd ? settings.budgetUsd / period.totalDays : null;
  const api = chartFor(range, daily, apiOrder, (r) => apiKeyOf(r.provider, r.integration_id), pace, "API");

  // Providers that stopped reporting (Figma "Overview · Estimates only").
  const stopped = apiRanked
    .map((a) => ({ a, since: stoppedReporting(a) }))
    .filter((x): x is { a: Agg; since: string } => Boolean(x.since));
  let estimatedSince = 0;
  for (const s of stopped) {
    const sinceDay = s.since.slice(0, 10);
    for (const d of daily) if (apiKeyOf(d.provider, d.integration_id) === s.a.key && d.day >= sinceDay) estimatedSince += num(d.estimated_cost);
  }

  const byApiRows: BreakdownRowData[] = apiRanked.map((a) => {
    const id = apiIdentity(a.key, facts);
    const apps = [...a.by.keys()];
    const since = stoppedReporting(a);
    const sub = since
      ? `${id.category} · estimated ${rangeLabel(utcDay(new Date(since)), utcDay(now), true)}`
      : `${id.category} · ${apps.length === 1 ? appName(apps[0]) : plural(apps.length, "app")}`;
    return {
      key: a.key,
      href: withQuery(`${SPEND_BASE}/api/${encodeURIComponent(a.key)}`, q),
      swatch: api.colorOf(a.key),
      avatar: { initials: id.initials, tone: id.tone },
      name: id.name,
      sub,
      spend: usd(a.cost),
      sharePct: share(a.cost, t.cost),
      shareColor: api.colorOf(a.key),
      col3: count(a.calls),
      col4: a.calls > 0 ? usdCall(a.cost / a.calls) : "—",
      col5: changeCell(a.cost, apiPrev.get(a.key)?.cost ?? 0),
      badge: badgeOf(a),
    };
  });
  const other = api.series.find((s) => s.key === "__other");
  const otherNote = other ? ` ${other.label} in the chart = ${listJoin(other.members.map((m) => apiIdentity(m, facts).name))}.` : "";

  // ---- By app ----
  const appAgg = aggregate(rows, (r) => r.app_slug, (r) => apiKeyOf(r.provider, r.integration_id));
  const appFeatures = aggregate(rows, (r) => r.app_slug, (r) => r.feature ?? "__none");
  const appPrev = aggregate(prevRows, (r) => r.app_slug);
  const appRanked = ranked(appAgg);
  const app = chartFor(range, daily, appRanked.map((a) => ({ key: a.key, label: appIdentity(a.key).name, cost: a.cost })), (r) => r.app_slug, pace, "app");
  const byAppRows: BreakdownRowData[] = appRanked.map((a) => {
    const id = appIdentity(a.key);
    const topFeature = topOf(appFeatures.get(a.key)?.by ?? new Map());
    const topApi = topOf(a.by);
    return {
      key: a.key,
      href: withQuery(`${SPEND_BASE}/app/${a.key}`, q),
      swatch: app.colorOf(a.key),
      avatar: { initials: id.initials, tone: id.tone },
      name: id.name,
      sub: `${plural(a.by.size, "API")}${topFeature && topFeature !== "__none" ? ` · ${featureName(topFeature)} costs most` : ""}`,
      spend: usd(a.cost),
      sharePct: share(a.cost, t.cost),
      shareColor: app.colorOf(a.key),
      col3: count(a.calls),
      col4: topApi ? apiIdentity(topApi, facts).name : "—",
      col5: changeCell(a.cost, appPrev.get(a.key)?.cost ?? 0),
      badge: null,
    };
  });

  // ---- Tiles ----
  const estimatedPart = stopped.length > 0 ? `Includes ${usd(estimatedSince)} estimated · ` : "";
  const ch = changeTile(t.cost, prev.cost);
  const spentLabel = range.kind === "month" ? "Spent this month" : range.kind === "30d" ? "Spent in the last 30 days" : "Spent in this range";
  const tiles: StatTileData[] = [
    {
      label: spentLabel,
      value: usd(t.cost),
      muted: !hasAny,
      meta: !hasAny ? "No calls through your APIs yet" : `${estimatedPart}${ch ? `${ch} vs ${range.prevLabel} (${usd(prev.cost)})` : `Nothing spent ${range.prevLabel}`}`,
    },
    bc.budget
      ? {
          label: "Budget used",
          value: pct0(bc.usedPct ?? 0),
          meter: { pct: bc.usedPct ?? 0, warn: bc.warn },
          meta: `${usd(periodSpent)} of ${usdAmount(bc.budget)} · ${bc.warn ? `${plural(period.daysLeft, "day")} left` : `resets ${dayLabel(period.end)}`}`,
          href: `${SPEND_BASE}/budgets`,
        }
      : { label: "Budget used", value: "Not set", muted: true, meta: "Add a monthly budget any time", href: `${SPEND_BASE}/budgets` },
    bc.fc === null
      ? { label: `Forecast for ${period.monthName}`, value: "—", muted: true, meta: "Needs a few days of usage" }
      : {
          label: `Forecast for ${period.monthName}`,
          value: usdWhole(bc.fc),
          meta: bc.budget
            ? `At this pace · ${usdWhole(Math.abs(bc.budget - bc.fc))} ${bc.fc > bc.budget ? "over" : "under"} budget`
            : "At this pace · no budget set",
          metaTone: bc.budget && bc.fc > bc.budget ? "warning" : undefined,
        },
    {
      label: range.kind === "month" ? "Calls this month" : range.kind === "30d" ? "Calls in the last 30 days" : "Calls in this range",
      value: count(t.calls),
      muted: !hasAny,
      meta: !hasAny
        ? `${plural(connectedCount, "API")} connected and ready`
        : t.calls > 0
          ? `Avg ${usdCall(t.cost / t.calls)} per call · ${pct1(share(t.errors, t.calls))} failed`
          : "No calls in this range",
    },
  ];

  // ---- Near budget / near cap alert ----
  let alert: AlertData | null = null;
  if (bc.budget && bc.usedPct !== null && bc.usedPct >= bc.firstThreshold) {
    const pass = bc.usedPct < 100 ? dayReaching(bc.budget, periodSpent, period) : null;
    const pauseCaps = caps.filter((c) => c.action === "pause");
    const factMap = new Map(facts.map((f) => [f.id, { provider: f.provider, name: f.name }]));
    const pauseText = pauseCaps.length
      ? `${pauseCaps
          .slice(0, 2)
          .map((c) => {
            if (c.integrationId && !c.appSlug) {
              const used = facts.find((f) => f.id === c.integrationId)?.usedBy ?? [];
              return `${capLabel(c, factMap)} pauses ${used.length ? listJoin(used.map(appName)) : "its tools"} at its cap`;
            }
            return `${capLabel(c, factMap)} pauses at its cap`;
          })
          .join("; ")}; other limits only warn.`
      : settings.defaultAction === "pause"
        ? "Every tool pauses when the budget is used up."
        : "Every limit is set to warn only, so nothing pauses.";
    alert = {
      title: bc.usedPct >= 100 ? `${period.monthName}’s ${usdAmount(bc.budget)} budget is used up` : `${pct0(bc.usedPct)} of ${period.monthName}’s ${usdAmount(bc.budget)} budget is used`,
      body: `${usd(periodSpent)} spent with ${plural(period.daysLeft, "day")} left.${pass ? ` At this pace you’ll pass the budget around ${dayLabel(pass)}.` : ""} ${pauseText} Review budgets & alerts.`,
      href: `${SPEND_BASE}/budgets`,
    };
  } else {
    const factMap = new Map(facts.map((f) => [f.id, { provider: f.provider, name: f.name }]));
    const near = caps
      .map((c) => ({ c, spend: capSpend(c, periodTotals) }))
      .map((x) => ({ ...x, pct: (x.spend / x.c.amountUsd) * 100 }))
      .filter((x) => x.pct >= bc.firstThreshold)
      .sort((a, b) => b.pct - a.pct)[0];
    if (near)
      alert = {
        title: `${capLabel(near.c, factMap)} is at ${pct0(near.pct)} of its ${usdAmount(near.c.amountUsd)} cap`,
        body: `${usd(near.spend)} spent with ${plural(period.daysLeft, "day")} left. ${near.c.action === "pause" ? `At its cap, new calls pause until ${dayLabel(period.end)}.` : "It is set to warn only, so tools keep working."} Review budgets & alerts.`,
        href: `${SPEND_BASE}/budgets`,
      };
  }

  const estimates: AlertData | null = stopped.length
    ? (() => {
        const s = stopped[0];
        const name = apiIdentity(s.a.key, facts).name;
        const since = utcDay(new Date(s.since));
        return {
          title: `${name} hasn’t reported usage since ${dayLabel(since)} — showing estimates`,
          body: `For ${rangeLabel(since, utcDay(now))} we use our own call log × ${name} list prices (${usd(estimatedSince)} so far). Numbers switch back to reported automatically when ${name} reports costs again.`,
        };
      })()
    : null;

  return {
    empty: !hasAny,
    range: rangeData(range),
    tiles,
    alert,
    estimates,
    chartByApi: api.chart,
    chartByApp: app.chart,
    byApi: {
      caption: `${plural(byApiRows.length, "API")} with spend ${range.noun} · click a row for details`,
      rows: byApiRows,
      note: `Reported = the cost the provider returns with each call (OpenRouter, Exa). Estimated = our call log × list prices or your unit prices; it can differ from your invoice by a few cents.${otherNote}`,
    },
    byApp: { caption: `${plural(byAppRows.length, "tool")} · what each one spends across all APIs`, rows: byAppRows },
    connectedCount,
    csvHref: withQuery(`${SPEND_BASE}/export`, q),
  };
}

/* ----------------------------------------------------------- API detail ---------- */

export type DetailView = {
  title: string;
  subtitle: string;
  range: RangeData;
  tiles: StatTileData[];
  chart: ChartData;
  split: { title: string; caption: string; items: SplitItem[]; note: string };
  table: { title: string; caption: string; columns: [string, string, string, string, string, string, string]; rows: BreakdownRowData[]; note?: string; withSwatch: boolean; withAvatar: boolean };
  calls: { caption: string; rows: CallRowData[]; col2: string; allHref: string; note?: string; filterLabel?: string; clearHref?: string };
  actions: { primaryHref: string; primaryLabel: string; secondaryHref: string; secondaryLabel: string; secondaryExternal?: boolean };
  feature?: string | null;
};

export async function apiDetailView(key: string, input: RangeInput): Promise<DetailView | null> {
  const now = new Date();
  const [settings, caps, facts] = await Promise.all([getSettings(), getCaps(), getFacts()]);
  const isBuiltin = isBuiltinProvider(key);
  const fact = isBuiltin ? facts.find((f) => f.provider === key) : facts.find((f) => f.id === key);
  if (!isBuiltin && !fact && key !== "custom-removed") return null;
  const range = resolveRange(input, now, settings.resetDay);
  const period = budgetPeriod(now, settings.resetDay);
  const [allRows, allPrev, allDaily, periodTotals] = await Promise.all([
    getRollup(range.from.toISOString(), range.dataTo.toISOString()),
    getRollup(range.prevFrom.toISOString(), range.prevTo.toISOString()),
    getDaily(range.from.toISOString(), range.dataTo.toISOString()),
    getPeriodTotals(period.start.toISOString()),
  ]);
  const mine = (r: { provider: string; integration_id: string | null }) => apiKeyOf(r.provider, r.integration_id) === key;
  const rows = allRows.filter(mine);
  const prevRows = allPrev.filter(mine);
  const daily = allDaily.filter(mine);
  const id = apiIdentity(key, facts);
  const t = totals(rows);
  const prev = totals(prevRows);
  const wsTotal = totals(allRows).cost;
  const q = rangeQuery(range);
  const firstThreshold = settings.thresholds[0] ?? 80;

  const agg = aggregate(rows, () => key).get(key);
  const reported = agg ? badgeOf(agg) === "Reported" : key === "openrouter" || key === "exa";
  const isToken = isBuiltin ? ["openrouter", "openai", "anthropic", "gemini"].includes(key) : false;
  const sourceLine = reported
    ? `costs reported by ${id.name} for every call.`
    : isToken
      ? "costs estimated from tokens × list prices."
      : "costs estimated from our call log × your unit price.";
  const tagline = isBuiltin ? PROVIDERS[key as keyof typeof PROVIDERS].tagline.toLowerCase() : fact ? "custom API" : "removed custom API";

  // Tiles
  const ch = changeTile(t.cost, prev.cost);
  const tiles: StatTileData[] = [
    { label: range.kind === "month" ? "Spent this month" : "Spent in this range", value: usd(t.cost), meta: ch ? `${ch} vs ${range.prevLabel} (${usd(prev.cost)})` : `Nothing spent ${range.prevLabel}` },
  ];
  if (key === "openrouter") {
    const credits = await openRouterCredits();
    tiles.push(
      credits
        ? { label: "Credits left", value: usd(credits.remaining), meta: `${credits.source === "account" ? "Reported by OpenRouter" : "Key limit left, from OpenRouter"} · ${relativeTime(new Date(credits.fetchedAt).toISOString(), now.getTime()).replace(/^Just now$/, "just now")}` }
        : { label: "Credits left", value: "Not available", muted: true, meta: fact?.status === "connected" ? "OpenRouter didn’t return a balance for this key" : "Connect OpenRouter to see its balance" },
    );
  } else {
    const apiRank = ranked(aggregate(allRows, (r) => apiKeyOf(r.provider, r.integration_id))).findIndex((a) => a.key === key) + 1;
    const apiCount = new Set(allRows.map((r) => apiKeyOf(r.provider, r.integration_id))).size;
    tiles.push({ label: "Share of workspace", value: pct1(share(t.cost, wsTotal)), meta: apiRank > 0 ? `${ordinal(apiRank)} of ${plural(apiCount, "API")}` : "No spend in this range" });
  }
  const integrationId = fact?.id ?? null;
  const cap = integrationId ? caps.find((c) => c.integrationId === integrationId && c.appSlug === null) : undefined;
  tiles.push(capTile(cap, cap ? capSpend(cap, periodTotals) : 0, settings, firstThreshold));
  tiles.push({
    label: range.kind === "month" ? "Calls this month" : "Calls in this range",
    value: count(t.calls),
    meta: t.calls > 0 ? `Avg ${usdCall(t.cost / t.calls)} · ${count(t.errors)} failed (${pct1(share(t.errors, t.calls))})` : "No calls in this range",
  });

  // Chart + split by app
  const appAgg = aggregate(rows, (r) => r.app_slug);
  const appRanked = ranked(appAgg);
  const chart = chartFor(range, daily, appRanked.map((a) => ({ key: a.key, label: appIdentity(a.key).name, cost: a.cost })), (r) => r.app_slug, null, "app");
  const usedBy = fact?.usedBy ?? [];
  const off = APPS.filter((a) => !usedBy.includes(a.slug)).map((a) => a.name);
  const items: SplitItem[] = appRanked.map((a) => ({
    key: a.key,
    name: appIdentity(a.key).name,
    value: usd(a.cost),
    pct: share(a.cost, t.cost),
    color: chart.colorOf(a.key),
    caption: `${count(a.calls)} calls · avg ${a.calls ? usdCall(a.cost / a.calls) : "—"}`,
    href: withQuery(`${SPEND_BASE}/app/${a.key}`, q),
  }));

  // Top models / endpoints
  const tAgg = aggregate(rows, (r) => r.target ?? "—", (r) => r.app_slug);
  const tFeat = aggregate(rows, (r) => r.target ?? "—", (r) => r.feature);
  const tPrev = aggregate(prevRows, (r) => r.target ?? "—");
  const isModel = rows.some((r) => r.is_model);
  const unit = isBuiltin ? (UNIT_PRICES_USD[key as Provider]?.unit ?? "token") : "call";
  const tableRows: BreakdownRowData[] = ranked(tAgg).map((a) => {
    const ident = isModel ? modelIdentity(a.key) : { initials: id.initials, tone: id.tone };
    const apps = [...a.by.keys()];
    const feats = [...(tFeat.get(a.key)?.by.keys() ?? [])].slice(0, 2).map(featureName);
    const appsTxt = apps.length >= 3 ? `All ${apps.length} apps` : apps.map(appName).join(", ");
    const isDefault = fact?.defaultModel && a.key === fact.defaultModel;
    const sub = [appsTxt, isDefault ? "default model" : feats.join(", ")].filter(Boolean).join(" · ");
    return {
      key: a.key,
      avatar: { initials: ident.initials, tone: ident.tone },
      name: a.key,
      sub,
      spend: usd(a.cost),
      sharePct: share(a.cost, t.cost),
      shareColor: "var(--color-series-1)",
      col3: count(a.calls),
      col4: isModel ? compact(a.tokensIn + a.tokensOut) : `${compact(a.units)} ${unitWords(unit, a.units)}`,
      col5: changeCell(a.cost, tPrev.get(a.key)?.cost ?? 0),
    };
  });

  // Recent calls
  const filters: CallFilters = { api: key };
  const [recent, n24] = await Promise.all([recentCalls(filters, { limit: 8, col2: "app" }, facts), callsLast24h(filters)]);

  const reportedNote = `Cost per call comes from ${id.name}’s own usage data, so these numbers are exact.${key === "openrouter" ? " Credits refresh every 15 minutes." : ""}`;
  const estimatedNote = isToken ? "Costs are estimated from token counts × list prices per model." : "Costs are estimated from our call log × your unit price in Budgets & alerts.";

  return {
    title: id.name,
    subtitle: `${id.category} · ${tagline} · ${sourceLine}`,
    range: rangeData(range),
    tiles,
    chart: chart.chart,
    split: {
      title: "Split by app",
      caption: fact ? `${usedBy.length} of ${APPS.length} tools use this key` : `${plural(appRanked.length, "tool")}`,
      items,
      note: !fact ? "This API isn’t connected any more; its history stays here." : off.length === 0 ? "Every tool can use this key." : `${listJoin(off)} ${off.length === 1 ? "is" : "are"} switched off for this key in Used by.`,
    },
    table: {
      title: isModel ? "Top models" : "Top endpoints",
      caption: `${plural(tableRows.length, isModel ? "model" : "endpoint")} used ${range.noun}`,
      columns: [isModel ? "Model" : "Endpoint", "Spend", "Share", "Calls", isModel ? "Tokens" : "Units", "Change", ""],
      rows: tableRows,
      note: reported ? reportedNote : estimatedNote,
      withSwatch: false,
      withAvatar: true,
    },
    calls: {
      caption: `Last 24 hours · ${plural(n24, "call")}`,
      rows: recent.rows,
      col2: "App",
      allHref: withQuery(`${SPEND_BASE}/calls?api=${encodeURIComponent(key)}`, q),
      note: "Failed calls (rate limits, timeouts) are logged at $0 unless the provider bills them.",
    },
    actions: {
      secondaryHref: `/admin/integrations?provider=${encodeURIComponent(key)}`,
      secondaryLabel: "Manage integration",
      primaryHref: integrationId ? `${SPEND_BASE}/budgets?cap=${encodeURIComponent(`api:${integrationId}`)}#caps` : `${SPEND_BASE}/budgets#caps`,
      primaryLabel: cap ? "Edit cap" : "Set cap",
    },
  };
}

/* ----------------------------------------------------------- App detail ---------- */

export async function appDetailView(slug: AppSlug, input: RangeInput & { feature?: string | null }): Promise<DetailView> {
  const now = new Date();
  const [settings, caps, facts] = await Promise.all([getSettings(), getCaps(), getFacts()]);
  const range = resolveRange(input, now, settings.resetDay);
  const period = budgetPeriod(now, settings.resetDay);
  const [allRows, allPrev, allDaily, periodTotals, priceRows] = await Promise.all([
    getRollup(range.from.toISOString(), range.dataTo.toISOString()),
    getRollup(range.prevFrom.toISOString(), range.prevTo.toISOString()),
    getDaily(range.from.toISOString(), range.dataTo.toISOString()),
    getPeriodTotals(period.start.toISOString()),
    getUnitPriceRows(),
  ]);
  const rows = allRows.filter((r) => r.app_slug === slug);
  const prevRows = allPrev.filter((r) => r.app_slug === slug);
  const daily = allDaily.filter((r) => r.app_slug === slug);
  const id = appIdentity(slug);
  const t = totals(rows);
  const prev = totals(prevRows);
  const ws = totals(allRows).cost;
  const q = rangeQuery(range);
  const firstThreshold = settings.thresholds[0] ?? 80;
  const overrides = new Map(priceRows.map((p) => [p.price_key, p.usd]));
  const priceOf = (provider: Provider, integrationId: string | null) =>
    (provider === "custom" && integrationId ? overrides.get(`custom:${integrationId}`) : undefined) ?? overrides.get(provider) ?? unitPriceFor(provider, integrationId);

  const appRank = ranked(aggregate(allRows, (r) => r.app_slug)).findIndex((a) => a.key === slug) + 1;
  const appCount = new Set(allRows.map((r) => r.app_slug)).size;
  const cap = caps.find((c) => c.appSlug === slug && c.integrationId === null);
  const ch = changeTile(t.cost, prev.cost);
  const tiles: StatTileData[] = [
    { label: range.kind === "month" ? "Spent this month" : "Spent in this range", value: usd(t.cost), meta: ch ? `${ch} vs ${range.prevLabel} (${usd(prev.cost)})` : `Nothing spent ${range.prevLabel}` },
    { label: "Share of workspace", value: pct1(share(t.cost, ws)), meta: appRank > 0 ? `${ordinal(appRank)} spender of ${plural(appCount, "tool")}` : "No spend in this range" },
    { label: range.kind === "month" ? "Calls this month" : "Calls in this range", value: count(t.calls), meta: t.calls > 0 ? `Avg ${usdCall(t.cost / t.calls)} per call` : "No calls in this range" },
    capTile(cap, cap ? capSpend(cap, periodTotals) : 0, settings, firstThreshold),
  ];

  // Chart + split by API
  const apiAgg = aggregate(rows, (r) => apiKeyOf(r.provider, r.integration_id));
  const apiRanked = ranked(apiAgg);
  const chart = chartFor(range, daily, apiRanked.map((a) => ({ key: a.key, label: apiIdentity(a.key, facts).name, cost: a.cost })), (r) => apiKeyOf(r.provider, r.integration_id), null, "API");
  const items: SplitItem[] = apiRanked.map((a) => {
    const ident = apiIdentity(a.key, facts);
    const provider = (ident.provider ?? "custom") as Provider;
    const isTok = ["openrouter", "openai", "anthropic", "gemini"].includes(provider);
    const rep = badgeOf(a) === "Reported";
    const unit: Unit = provider === "custom" ? "call" : (UNIT_PRICES_USD[provider]?.unit ?? "token");
    const price = priceOf(provider, provider === "custom" ? a.key : null);
    const caption = rep
      ? `${count(a.calls)} calls · reported`
      : isTok
        ? `${compact(a.tokensIn + a.tokensOut)} tokens · estimated`
        : `${count(a.units)} ${unitWords(unit, a.units)} × ${price !== null && price !== undefined ? usdUnit(price) : "—"} · estimated`;
    return { key: a.key, name: ident.name, value: usd(a.cost), pct: share(a.cost, t.cost), color: chart.colorOf(a.key), caption, href: withQuery(`${SPEND_BASE}/api/${encodeURIComponent(a.key)}`, q) };
  });

  // What costs most (features)
  const fAgg = aggregate(rows, (r) => r.feature ?? "__none", (r) => apiKeyOf(r.provider, r.integration_id));
  const fTarget = aggregate(rows, (r) => r.feature ?? "__none", (r) => (r.is_model ? r.target : null));
  const featureSel = input.feature && (fAgg.has(input.feature) ? input.feature : null);
  const tableRows: BreakdownRowData[] = ranked(fAgg).map((a) => {
    const topApi = topOf(a.by);
    const apiName = topApi ? apiIdentity(topApi, facts).name : "—";
    const topModel = topOf(fTarget.get(a.key)?.by ?? new Map());
    const provider = topApi ? apiIdentity(topApi, facts).provider : undefined;
    const unit = provider && provider !== "custom" ? UNIT_PRICES_USD[provider]?.unit : provider === "custom" ? "call" : undefined;
    const sub = topModel ? `${prettyModel(topModel)} via ${apiName}` : unit ? `${apiName} per ${unit}` : apiName;
    return {
      key: a.key,
      href: withQuery(`${SPEND_BASE}/app/${slug}?feature=${encodeURIComponent(a.key)}`, q) + "#recent-calls",
      swatch: topApi ? chart.colorOf(topApi) : OTHER_COLOR,
      name: a.key === "__none" ? "Untagged calls" : featureName(a.key),
      sub,
      spend: usd(a.cost),
      sharePct: share(a.cost, t.cost),
      shareColor: topApi ? chart.colorOf(topApi) : OTHER_COLOR,
      col3: count(a.calls),
      col4: apiName,
      col5: a.calls ? usdCall(a.cost / a.calls) : "—",
      badge: badgeOf(a),
      selected: featureSel === a.key,
    };
  });

  const filters: CallFilters = { app: slug, feature: featureSel };
  const [recent, n24] = await Promise.all([recentCalls(filters, { limit: 8, col2: "api" }, facts), callsLast24h(filters)]);
  const mod = MODULES.find((m) => m.slug === slug);
  const link = mod ? toolHref(mod) : { href: `/app/${slug}`, external: false };

  return {
    title: id.name,
    subtitle: `Everything ${id.name} spent through your workspace APIs ${range.noun}.`,
    range: rangeData(range),
    tiles,
    chart: chart.chart,
    split: {
      title: "Split by API",
      caption: plural(apiRanked.length, "API"),
      items,
      note: "Estimated prices come from Budgets & alerts → Unit prices. Change them if your plan differs.",
    },
    table: {
      title: "What costs most",
      caption: `${plural(tableRows.length, "feature")} · click a feature to filter the calls below`,
      columns: ["Feature", "Spend", "Share", "Runs", "API", "Avg / run", "Source"],
      rows: tableRows,
      withSwatch: true,
      withAvatar: false,
    },
    calls: {
      caption: `Last 24 hours · ${plural(n24, "call")}`,
      rows: recent.rows,
      col2: "API",
      allHref: withQuery(`${SPEND_BASE}/calls?app=${slug}${featureSel ? `&feature=${encodeURIComponent(featureSel)}` : ""}`, q),
      filterLabel: featureSel ? (featureSel === "__none" ? "Untagged calls" : featureName(featureSel)) : undefined,
      clearHref: featureSel ? withQuery(`${SPEND_BASE}/app/${slug}`, q) + "#recent-calls" : undefined,
    },
    actions: {
      secondaryHref: link.href,
      secondaryLabel: `Open ${id.name}`,
      secondaryExternal: link.external,
      primaryHref: `${SPEND_BASE}/budgets?cap=${encodeURIComponent(`app:${slug}`)}#caps`,
      primaryLabel: cap ? "Edit cap" : "Set cap",
    },
    feature: featureSel,
  };
}

/* ------------------------------------------------------------ all calls ---------- */

export async function callsView(input: RangeInput & { api?: string | null; app?: string | null; feature?: string | null; page?: number }) {
  const settings = await getSettings();
  const facts = await getFacts();
  const range = resolveRange(input, new Date(), settings.resetDay);
  const api = input.api && (isBuiltinProvider(input.api) || facts.some((f) => f.id === input.api) || input.api === "custom-removed") ? input.api : null;
  const app = input.app && isAppSlug(input.app) ? input.app : null;
  const feature = input.feature && /^(__none|[a-z0-9][a-z0-9._:-]{0,59})$/.test(input.feature) ? input.feature : null;
  const pageSize = 50;
  const page = Math.min(200, Math.max(1, Math.floor(input.page ?? 1)));
  const { rows, total } = await recentCalls({ api, app, feature, since: range.from, until: range.dataTo }, { limit: pageSize, offset: (page - 1) * pageSize, col2: app && !api ? "api" : "app" }, facts);
  const parts = [api ? apiIdentity(api, facts).name : null, app ? appName(app) : null, feature ? (feature === "__none" ? "Untagged calls" : featureName(feature)) : null].filter(Boolean) as string[];
  return { range: rangeData(range), rows, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)), filters: { api, app, feature }, title: parts.length ? parts.join(" · ") : "All calls", col2: app && !api ? "API" : "App" };
}

/* ------------------------------------------------------- budgets & alerts ---------- */

export type BudgetsView = {
  settings: SpendSettings;
  admins: Array<{ id: string; name: string; initials: string; you: boolean; checked: boolean }>;
  period: { label: string; daysLeft: number; spent: number; spentLabel: string; resetLabel: string; forecastNote: string };
  caps: Array<{ id: string; integrationId: string | null; appSlug: AppSlug | null; name: string; sub: string; amountUsd: number; action: LimitAction; spend: number }>;
  capTargets: Array<{ value: string; label: string; group: "API" | "Tool" }>;
  prices: Array<{ key: string; name: string; sub: string; usd: number; unit: string; isDefault: boolean; defaultUsd: number; note: string | null }>;
  rightNow: { budget: string; near: string; nearWarn: boolean; paused: string; alerts: string };
  preview: { title: string; body: string };
  emailReady: boolean;
  resendConnected: boolean;
};

export async function budgetsView(currentUserId: string, emailReady: boolean): Promise<BudgetsView> {
  const now = new Date();
  const [settings, caps, facts, priceRows, alerts] = await Promise.all([getSettings(), getCaps(), getFacts(), getUnitPriceRows(), currentAlerts()]);
  const period = budgetPeriod(now, settings.resetDay);
  const periodTotals = await getPeriodTotals(period.start.toISOString());
  const supabase = await db();
  const { data: adminRows } = await supabase.from("profiles").select("id, full_name, email").eq("role", "admin").eq("status", "approved").order("created_at").limit(50);
  const spent = workspaceSpend(periodTotals);
  const factMap = new Map(facts.map((f) => [f.id, { provider: f.provider, name: f.name }]));
  const fc = forecast(spent, period);
  const firstThreshold = settings.thresholds[0] ?? 80;

  const capRows = caps.map((c) => {
    const fact = c.integrationId ? facts.find((f) => f.id === c.integrationId) : undefined;
    const sub = c.integrationId && !c.appSlug
      ? `API · ${fact && fact.usedBy.length ? (fact.usedBy.length === 1 ? appName(fact.usedBy[0]) : plural(fact.usedBy.length, "tool")) : "no tools on"}`
      : c.appSlug && !c.integrationId
        ? "Tool · all its APIs"
        : "Tool through one API";
    return { id: c.id, integrationId: c.integrationId, appSlug: c.appSlug, name: capLabel(c, factMap), sub, amountUsd: c.amountUsd, action: c.action, spend: capSpend(c, periodTotals) };
  });

  const connected = facts.filter((f) => f.status !== "not_connected");
  const capTargets = [
    ...connected.map((f) => ({ value: `api:${f.id}`, label: isBuiltinProvider(f.provider) ? PROVIDERS[f.provider].name : f.name, group: "API" as const })),
    ...APPS.map((a) => ({ value: `app:${a.slug}`, label: a.name, group: "Tool" as const })),
  ];

  const overrides = new Map(priceRows.map((p) => [p.price_key, p]));
  const priceList: BudgetsView["prices"] = [];
  const builtinOrder: Provider[] = ["exa", "salesrobot", "composio", "apollo", "resend"];
  const connectedProviders = new Set(connected.map((f) => f.provider));
  // Connected first (Figma order: Exa, SalesRobot, Composio, custom APIs, then not connected).
  const sortedBuiltins = [...builtinOrder].sort((a, b) => Number(connectedProviders.has(b)) - Number(connectedProviders.has(a)));
  const addBuiltin = (p: Provider) => {
    const def = UNIT_PRICES_USD[p]!;
    const o = overrides.get(p);
    priceList.push({
      key: p,
      name: PROVIDERS[p as keyof typeof PROVIDERS].name,
      sub: o?.note || (connectedProviders.has(p) ? `${PROVIDERS[p as keyof typeof PROVIDERS].name} list price` : "Not connected yet"),
      usd: o ? o.usd : def.usd,
      unit: def.unit,
      isDefault: !o,
      defaultUsd: def.usd,
      note: o?.note ?? null,
    });
  };
  for (const p of sortedBuiltins.filter((x) => connectedProviders.has(x))) addBuiltin(p);
  for (const f of connected.filter((x) => x.provider === "custom")) {
    const o = overrides.get(`custom:${f.id}`);
    const fallback = overrides.get("custom")?.usd ?? UNIT_PRICES_USD.custom!.usd;
    priceList.push({ key: `custom:${f.id}`, name: f.name, sub: o?.note || (o ? "Set by you for this API" : "Custom API · default price"), usd: o ? o.usd : fallback, unit: "call", isDefault: !o, defaultUsd: fallback, note: o?.note ?? null });
  }
  for (const p of sortedBuiltins.filter((x) => !connectedProviders.has(x))) addBuiltin(p);

  const near = capRows
    .map((c) => ({ c, pct: (c.spend / c.amountUsd) * 100 }))
    .filter((x) => x.pct >= firstThreshold && x.pct < 100)
    .sort((a, b) => b.pct - a.pct);
  const paused = capRows.filter((c) => c.action === "pause" && c.spend >= c.amountUsd);
  const wsPaused = settings.budgetUsd && settings.defaultAction === "pause" && spent >= settings.budgetUsd;
  const next = settings.budgetUsd ? settings.thresholds.map((th) => ({ th, at: (settings.budgetUsd! * th) / 100 })).find((x) => x.at > spent) : undefined;
  const nextDay = next ? dayReaching(next.at, spent, period) : null;

  const sample = alerts[0];
  const sampleCap = near[0]?.c ?? capRows[0];
  const preview = sample
    ? { title: sample.scopeKey === "workspace" ? `Spend reached ${sample.threshold}% of the ${usdAmount(sample.limit)} budget` : `${sample.label} reached ${sample.threshold}% of its ${usdAmount(sample.limit)} cap`, body: `${usd(sample.spend)} spent by ${dayLabel(new Date(sample.createdAt))}. ${sample.action === "pause" ? `At ${sample.scopeKey === "workspace" ? "the budget" : "its cap"}, new calls pause until ${dayLabel(period.end)}.` : "It is set to warn only, so tools keep working."} Raise the limit or change what happens at it in Budgets & alerts.` }
    : sampleCap
      ? { title: `${sampleCap.name} reached ${firstThreshold}% of its ${usdAmount(sampleCap.amountUsd)} cap`, body: `${usd((sampleCap.amountUsd * firstThreshold) / 100)} spent. ${sampleCap.action === "pause" ? `At its cap, ${sampleCap.name} pauses new calls until ${dayLabel(period.end)}.` : "It is set to warn only, so tools keep working."} Raise the cap or switch it to warn only in Budgets & alerts.` }
      : { title: `Spend reached ${firstThreshold}% of the workspace budget`, body: `You’ll get this when spend passes each threshold. ${settings.defaultAction === "pause" ? "At the budget, new calls pause until the period resets." : "Tools keep working: the budget is set to warn only."}` };

  return {
    settings,
    admins: (adminRows ?? []).map((a) => {
      const name = a.full_name?.trim() || a.email;
      const parts = name.split(/\s+/).filter(Boolean);
      const initials = parts.length > 1 ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase() : name.slice(0, 2).toUpperCase();
      return { id: a.id, name, initials, you: a.id === currentUserId, checked: !settings.mutedAdmins.includes(a.id) };
    }),
    period: {
      label: `${period.monthName} · ${plural(period.daysLeft, "day")} left`,
      daysLeft: period.daysLeft,
      spent,
      spentLabel: usd(spent),
      resetLabel: dayLabel(period.end),
      forecastNote: fc === null
        ? "A forecast appears after a few days of usage."
        : `Forecast ${usdWhole(fc)} by ${dayLabel(addDays(period.end, -1))} at the current pace.${next ? ` Next alert at ${next.th}% (${usdAmount(next.at)})${nextDay ? `, around ${dayLabel(nextDay)}` : ""}.` : ""}`,
    },
    caps: capRows,
    capTargets,
    prices: priceList,
    rightNow: {
      budget: settings.budgetUsd ? `${pct0((spent / settings.budgetUsd) * 100)} used` : "Not set",
      near: near.length ? `${near[0].c.name} at ${pct0(near[0].pct)}${near.length > 1 ? ` +${near.length - 1}` : ""}` : "None",
      nearWarn: near.length > 0,
      paused: wsPaused ? "Every tool" : paused.length ? listJoin(paused.map((p) => p.name)) : "Nothing paused",
      alerts: alerts.length ? `${plural(alerts.length, "alert")}${alerts.some((a) => a.emailed) ? " · emailed" : ""}` : "None yet",
    },
    preview,
    emailReady,
    resendConnected: facts.some((f) => f.provider === "resend" && f.status === "connected"),
  };
}

/* -------------------------------------------------------- in-app alerts ---------- */

export type SpendNotification = { id: string; title: string; body: string; href: string; createdAt: string };

function alertTitle(a: AlertRow): string {
  return a.scopeKey === "workspace" ? `Spend reached ${a.threshold}% of the ${usdAmount(a.limit)} budget` : `${a.label} reached ${a.threshold}% of its ${usdAmount(a.limit)} cap`;
}

/** This period's spend alerts for the topbar bell (admins, when in-app alerts are on). */
export async function spendNotifications(): Promise<SpendNotification[]> {
  const settings = await getSettings();
  if (!settings.inappAlerts) return [];
  const alerts = await currentAlerts();
  return alerts.slice(0, 10).map((a) => ({
    id: a.id,
    title: alertTitle(a),
    body: `${usd(a.spend)} spent · ${a.action === "pause" ? (a.threshold >= 100 ? "paused at the limit" : "pauses at the limit") : "warn only"}`,
    href: a.scopeKey === "workspace" ? SPEND_OVERVIEW : `${SPEND_BASE}/budgets`,
    createdAt: a.createdAt,
  }));
}

/** Banner on the Integrations tab: the most recent spend alert of this period. */
export async function spendBanner(): Promise<AlertData | null> {
  const [n] = await spendNotifications();
  if (!n) return null;
  return { title: n.title, body: `${n.body}. Open Spend to see what is using it.`, href: SPEND_OVERVIEW };
}
