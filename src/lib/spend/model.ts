/**
 * Turns the SQL rollups (public.spend_rollup / spend_daily) into what the Spend pages show.
 * Pure functions: no I/O, unit-tested.
 */
import type { AvatarTone } from "@/components/app/avatar";
import { APPS, CATEGORY_INFO, PROVIDERS, customInitials, isBuiltinProvider, type AppSlug, type Category, type Provider } from "@/lib/integrations/catalog";
import { DAY_MS } from "./period";

export type RollupRow = {
  provider: string;
  integration_id: string | null;
  app_slug: string;
  feature: string | null;
  target: string | null;
  is_model: boolean;
  cost: number;
  reported_cost: number;
  estimated_cost: number;
  calls: number;
  errors: number;
  unknown_calls: number;
  tokens_in: number;
  tokens_out: number;
  units: number;
  last_at: string | null;
  last_reported_at: string | null;
  last_estimated_at: string | null;
};

export type DailyRow = {
  day: string;
  provider: string;
  integration_id: string | null;
  app_slug: string;
  cost: number;
  reported_cost: number;
  estimated_cost: number;
  calls: number;
  errors: number;
};

/** Non-secret integration facts the Spend pages need. */
export type IntegrationFact = {
  id: string;
  provider: Provider;
  name: string;
  category: Category;
  usedBy: AppSlug[];
  status: string;
};

export type Identity = {
  key: string;
  name: string;
  initials: string;
  tone: AvatarTone;
  /** "AI models" / "Lead data" … for APIs. */
  category?: string;
  provider?: Provider;
};

export const SERIES_COLORS = ["var(--color-series-1)", "var(--color-series-2)", "var(--color-series-3)", "var(--color-series-4)", "var(--color-series-5)"] as const;
export const OTHER_COLOR = "var(--color-series-other)";

const APP_TONES: Record<AppSlug, AvatarTone> = {
  "linkedin-os": "cobalt",
  "prospect-os": "lime",
  "youtube-automation": "danger",
  "seo-os": "sky",
  "carousel-maker": "warning",
};
const APP_INITIALS: Record<AppSlug, string> = {
  "linkedin-os": "LO",
  "prospect-os": "PO",
  "youtube-automation": "YT",
  "seo-os": "SO",
  "carousel-maker": "CM",
};
const CUSTOM_TONES: AvatarTone[] = ["warning", "sky", "cobalt", "danger", "ink", "lime"];

export function isAppSlug(v: string): v is AppSlug {
  return APPS.some((a) => a.slug === v);
}

/** Spend groups built-ins by provider (reconnecting keeps history) and custom APIs by row id. */
export function apiKeyOf(provider: string, integrationId: string | null): string {
  if (provider !== "custom") return provider;
  return integrationId ?? "custom-removed";
}

export function appIdentity(slug: string): Identity {
  const app = APPS.find((a) => a.slug === slug);
  if (!app) return { key: slug, name: slug, initials: slug.slice(0, 2).toUpperCase(), tone: "ink" };
  return { key: slug, name: app.name, initials: APP_INITIALS[app.slug], tone: APP_TONES[app.slug] };
}

export function apiIdentity(key: string, facts: IntegrationFact[]): Identity {
  if (isBuiltinProvider(key)) {
    const p = PROVIDERS[key];
    return { key, name: p.name, initials: p.initials, tone: p.tone, category: CATEGORY_INFO[p.category].label, provider: key };
  }
  const row = facts.find((f) => f.id === key);
  if (!row) return { key, name: "Removed custom API", initials: "API", tone: "ink", category: "Custom", provider: "custom" };
  let h = 0;
  for (let i = 0; i < row.id.length; i++) h = (h * 31 + row.id.charCodeAt(i)) >>> 0;
  return {
    key,
    name: row.name,
    initials: customInitials(row.name),
    tone: CUSTOM_TONES[h % CUSTOM_TONES.length],
    category: CATEGORY_INFO[row.category]?.label ?? "Custom",
    provider: "custom",
  };
}

/** Initials + tone for a model id ("anthropic/claude-sonnet-4.5" -> AN, warning). */
export function modelIdentity(model: string): Identity {
  const m = model.toLowerCase();
  const vendor = m.includes("/") ? m.split("/")[0] : m.startsWith("claude") ? "anthropic" : m.startsWith("gemini") ? "google" : m.startsWith("gpt") || m.startsWith("text-embedding") || m.startsWith("o1") || m.startsWith("o3") ? "openai" : m;
  const map: Record<string, [string, AvatarTone]> = {
    anthropic: ["AN", "warning"],
    openai: ["OA", "cobalt"],
    google: ["GG", "sky"],
    meta: ["ME", "cobalt"],
    "meta-llama": ["ML", "cobalt"],
    mistralai: ["MI", "danger"],
    deepseek: ["DS", "sky"],
    "x-ai": ["XA", "ink"],
  };
  const [initials, tone] = map[vendor] ?? [vendor.replace(/[^a-z0-9]/g, "").slice(0, 2).toUpperCase() || "AI", "ink" as AvatarTone];
  return { key: model, name: model, initials, tone };
}

export type Agg = {
  key: string;
  cost: number;
  reported: number;
  estimated: number;
  calls: number;
  errors: number;
  tokensIn: number;
  tokensOut: number;
  units: number;
  lastReportedAt: string | null;
  lastEstimatedAt: string | null;
  /** cost by secondary key (apps, features, models, APIs …) */
  by: Map<string, number>;
  calls2: Map<string, number>;
};

function emptyAgg(key: string): Agg {
  return { key, cost: 0, reported: 0, estimated: 0, calls: 0, errors: 0, tokensIn: 0, tokensOut: 0, units: 0, lastReportedAt: null, lastEstimatedAt: null, by: new Map(), calls2: new Map() };
}

const maxIso = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);

/** Groups rollup rows by `keyOf`, tracking cost per `subOf` inside each group. */
export function aggregate(rows: RollupRow[], keyOf: (r: RollupRow) => string | null, subOf?: (r: RollupRow) => string | null): Map<string, Agg> {
  const out = new Map<string, Agg>();
  for (const r of rows) {
    const k = keyOf(r);
    if (k === null) continue;
    let a = out.get(k);
    if (!a) out.set(k, (a = emptyAgg(k)));
    a.cost += num(r.cost);
    a.reported += num(r.reported_cost);
    a.estimated += num(r.estimated_cost);
    a.calls += num(r.calls);
    a.errors += num(r.errors);
    a.tokensIn += num(r.tokens_in);
    a.tokensOut += num(r.tokens_out);
    a.units += num(r.units);
    a.lastReportedAt = maxIso(a.lastReportedAt, r.last_reported_at);
    a.lastEstimatedAt = maxIso(a.lastEstimatedAt, r.last_estimated_at);
    if (subOf) {
      const s = subOf(r);
      if (s !== null) {
        a.by.set(s, (a.by.get(s) ?? 0) + num(r.cost));
        a.calls2.set(s, (a.calls2.get(s) ?? 0) + num(r.calls));
      }
    }
  }
  return out;
}

export function num(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : 0;
  return Number.isFinite(n) ? n : 0;
}

export function totals(rows: Array<Pick<RollupRow, "cost" | "calls" | "errors" | "reported_cost" | "estimated_cost">>) {
  let cost = 0, calls = 0, errors = 0, reported = 0, estimated = 0;
  for (const r of rows) {
    cost += num(r.cost);
    calls += num(r.calls);
    errors += num(r.errors);
    reported += num(r.reported_cost);
    estimated += num(r.estimated_cost);
  }
  return { cost, calls, errors, reported, estimated };
}

/** Keys sorted by cost (desc), then by name for stable ties. */
export function ranked(aggs: Map<string, Agg>): Agg[] {
  return [...aggs.values()].sort((a, b) => b.cost - a.cost || b.calls - a.calls || a.key.localeCompare(b.key));
}

/** Most expensive key of a sub-map. */
export function topOf(m: Map<string, number>): string | null {
  let best: string | null = null;
  let v = -1;
  for (const [k, c] of m) if (c > v) [best, v] = [k, c];
  return best;
}

export type Series = { key: string; label: string; color: string; total: number; members: string[] };

/** Top five keys get series 1–5 in rank order; the rest become "Other (n)". */
export function buildSeries(order: Array<{ key: string; label: string; cost: number }>, max = 5): { series: Series[]; colorOf: (key: string) => string } {
  const withSpend = order.filter((o) => o.cost > 0);
  const top = withSpend.length > max + 1 ? withSpend.slice(0, max) : withSpend.slice(0, max + 1);
  const rest = withSpend.slice(top.length);
  const series: Series[] = top.map((o, i) => ({ key: o.key, label: o.label, color: i < max ? SERIES_COLORS[i] : OTHER_COLOR, total: o.cost, members: [o.key] }));
  if (rest.length > 0)
    series.push({ key: "__other", label: `Other (${rest.length})`, color: OTHER_COLOR, total: rest.reduce((s, o) => s + o.cost, 0), members: rest.map((o) => o.key) });
  const colors = new Map<string, string>();
  for (const s of series) for (const m of s.members) colors.set(m, s.color);
  return { series, colorOf: (key) => colors.get(key) ?? OTHER_COLOR };
}

/** day × series cost matrix for the chart. */
export function dailyMatrix(rows: DailyRow[], from: Date, days: number, series: Series[], keyOf: (r: DailyRow) => string | null): number[][] {
  const index = new Map<string, number>();
  series.forEach((s, i) => s.members.forEach((m) => index.set(m, i)));
  const m = Array.from({ length: days }, () => new Array<number>(series.length).fill(0));
  const start = from.getTime();
  for (const r of rows) {
    const k = keyOf(r);
    if (k === null) continue;
    const si = index.get(k);
    if (si === undefined) continue;
    const d = Math.round((new Date(`${r.day}T00:00:00Z`).getTime() - start) / DAY_MS);
    if (d < 0 || d >= days) continue;
    m[d][si] += num(r.cost);
  }
  return m;
}

/** Nice axis: 3 intervals, step from {1,2,3,4,5}×10^k (Figma: $0/10/20/30, $0/4/8/12, $0/3/6/9). */
export function niceAxis(max: number): { step: number; top: number } {
  if (!(max > 0)) return { step: 1, top: 3 };
  const raw = max / 3;
  const mag = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 3, 4, 5, 10]) {
    const step = m * mag;
    if (step * 3 >= max - 1e-9) return { step, top: step * 3 };
  }
  return { step: 10 * mag, top: 30 * mag };
}

/**
 * Provider stopped reporting: it has reported costs in the window, but its most recent priced
 * calls are estimates. Returns the first estimated day after the last reported call.
 */
export function stoppedReporting(a: Agg): string | null {
  if (!a.lastReportedAt || !a.lastEstimatedAt) return null;
  return a.lastEstimatedAt > a.lastReportedAt ? a.lastReportedAt : null;
}
