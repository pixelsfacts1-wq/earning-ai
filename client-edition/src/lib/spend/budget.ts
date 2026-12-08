import "server-only";
import { after } from "next/server";
import { appName, type AppSlug } from "@/lib/integrations/catalog";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAppSlug } from "./model";
import { blockMessage, blockingLimit, crossings, DEFAULT_SETTINGS, type Cap, type Crossing, type LimitState, type SpendSettings } from "./limits";
import { budgetPeriod, dayLabel, isoDay } from "./period";
import { sendSpendAlertEmails } from "./notify";

/**
 * Spend limit enforcement for the API gateway, plus threshold alerts.
 *
 * Hot path: the gateway calls checkSpendLimits() before every upstream call. It reads one cached
 * LimitState per server instance (settings, caps, and this period's spend per integration × app
 * from public.spend_period_totals), refreshed at most every CACHE_MS. Slack: a cap can be
 * overshot by whatever is spent in up to CACHE_MS on each instance (plus calls already in
 * flight), and a cap change made on another instance applies within CACHE_MS. The instance that
 * saves Budgets & alerts drops its cache immediately. If the state can't be read the gateway
 * fails open (allows the call) and logs once: caps are a cost guard, not an access control.
 *
 * Alerts: whenever the state is refreshed, threshold crossings are written to public.spend_alerts
 * (unique per period + budget/cap + threshold, so each fires once even across instances), and
 * newly inserted ones are emailed (notify.ts). Service role, confined to this file and notify.ts.
 */

export const CACHE_MS = 30_000;

type Cached = { state: LimitState; at: number };
let cached: Cached | null = null;
let inflight: Promise<Cached | null> | null = null;
const recorded = new Set<string>();
let lastErrorLog = 0;

export function invalidateSpendState() {
  cached = null;
}

function toSettings(row: Record<string, unknown> | null): SpendSettings {
  if (!row) return DEFAULT_SETTINGS;
  return {
    budgetUsd: row.budget_usd === null || row.budget_usd === undefined ? null : Number(row.budget_usd),
    resetDay: Number(row.reset_day) || 1,
    defaultAction: row.default_action === "pause" ? "pause" : "warn",
    thresholds: Array.isArray(row.thresholds) ? (row.thresholds as number[]).map(Number) : DEFAULT_SETTINGS.thresholds,
    emailAlerts: row.email_alerts !== false,
    inappAlerts: row.inapp_alerts !== false,
    mutedAdmins: Array.isArray(row.muted_admins) ? (row.muted_admins as string[]) : [],
  };
}

async function load(now = new Date()): Promise<LimitState> {
  const db = createAdminClient();
  const [s, c, i] = await Promise.all([
    db.from("spend_settings").select("*").maybeSingle(),
    db.from("spend_caps").select("id, integration_id, app_slug, amount_usd, action"),
    db.from("integrations").select("id, provider, name"),
  ]);
  if (s.error || c.error || i.error) throw new Error("spend state read failed");
  const settings = toSettings(s.data as Record<string, unknown> | null);
  const period = budgetPeriod(now, settings.resetDay);
  const t = await db.rpc("spend_period_totals", { p_from: period.start.toISOString() });
  if (t.error) throw new Error("spend totals read failed");
  const caps: Cap[] = (c.data ?? []).map((r) => ({
    id: r.id,
    integrationId: r.integration_id,
    appSlug: r.app_slug && isAppSlug(r.app_slug) ? r.app_slug : null,
    amountUsd: Number(r.amount_usd),
    action: r.action === "pause" ? "pause" : "warn",
  }));
  return {
    periodStart: period.start,
    periodEnd: period.end,
    settings,
    caps,
    totals: (t.data ?? []).map((r) => ({ integrationId: r.integration_id, provider: r.provider, appSlug: r.app_slug, cost: Number(r.cost) })),
    integrations: new Map((i.data ?? []).map((r) => [r.id, { provider: r.provider, name: r.name }])),
  };
}

/** Cached state; `fresh` is true when this call loaded it. */
export async function getSpendState(): Promise<{ state: LimitState; fresh: boolean } | null> {
  const now = Date.now();
  if (cached && now - cached.at < CACHE_MS) return { state: cached.state, fresh: false };
  let mine = false;
  if (!inflight) {
    mine = true;
    inflight = load()
      .then((state) => (cached = { state, at: Date.now() }))
      .catch(() => {
        if (Date.now() - lastErrorLog > 60_000) {
          lastErrorLog = Date.now();
          console.error("[spend] could not read spend limits; allowing calls");
        }
        return null;
      })
      .finally(() => {
        inflight = null;
      });
  }
  const got = await inflight;
  return got ? { state: got.state, fresh: mine } : null;
}

function resumesLabel(end: Date): string {
  return dayLabel(end);
}

/** Gateway hook (usage.ts checkBudget). */
export async function checkSpendLimits(ctx: { app: AppSlug; integrationId: string | null }): Promise<{ ok: true } | { ok: false; message: string; retryAfter: number }> {
  const got = await getSpendState();
  if (!got) return { ok: true };
  if (got.fresh) {
    const state = got.state;
    try {
      after(() => recordCrossings(state));
    } catch {
      void recordCrossings(state);
    }
  }
  const block = blockingLimit(got.state, ctx);
  if (!block) return { ok: true };
  const retryAfter = Math.max(60, Math.ceil((got.state.periodEnd.getTime() - Date.now()) / 1000));
  return { ok: false, message: blockMessage(block, resumesLabel(got.state.periodEnd)), retryAfter };
}

/**
 * Read-only twin of checkSpendLimits() for status pages (gateway /status, the hub): which of
 * `integrationIds` are paused for `app` right now, with the member-safe message (no amounts).
 * `null` key = the app as a whole (workspace budget or an app-wide cap). Never records alerts.
 */
export async function pausesFor(app: AppSlug, integrationIds: Array<string | null>): Promise<Map<string | null, { message: string; resumes: string }>> {
  const out = new Map<string | null, { message: string; resumes: string }>();
  const got = await getSpendState();
  if (!got) return out;
  const resumes = resumesLabel(got.state.periodEnd);
  for (const id of integrationIds) {
    const block = blockingLimit(got.state, { app, integrationId: id });
    if (block) out.set(id, { message: blockMessage(block, resumes), resumes });
  }
  return out;
}

/**
 * Writes new threshold crossings once per period (ON CONFLICT DO NOTHING) and emails the rows
 * this call inserted. Safe to call often: an in-memory set skips crossings already recorded.
 */
export async function recordCrossings(state: LimitState): Promise<number> {
  const period = isoDay(state.periodStart);
  if (recorded.size > 5000) recorded.clear();
  const todo = crossings(state).filter((x) => !recorded.has(`${period}|${x.scopeKey}|${x.threshold}`));
  if (todo.length === 0) return 0;
  try {
    const { data, error } = await createAdminClient()
      .from("spend_alerts")
      .upsert(
        todo.map((x) => ({
          period_start: period,
          scope_key: x.scopeKey,
          cap_id: x.capId,
          label: x.label,
          threshold: x.threshold,
          spend_usd: Math.round(x.spend * 100) / 100,
          limit_usd: x.limit,
          action: x.action,
        })),
        { onConflict: "period_start,scope_key,threshold", ignoreDuplicates: true },
      )
      .select("id, scope_key, threshold");
    if (error) throw error;
    for (const x of todo) recorded.add(`${period}|${x.scopeKey}|${x.threshold}`);
    const inserted = (data ?? []).map((r) => ({ id: r.id, ...todo.find((x) => x.scopeKey === r.scope_key && x.threshold === r.threshold)! }));
    if (inserted.length > 0) await sendSpendAlertEmails(inserted, state).catch(() => console.error("[spend] alert email failed"));
    return inserted.length;
  } catch {
    console.error("[spend] could not record spend alerts");
    return 0;
  }
}

/** After an admin saves Budgets & alerts: reload now and record any crossing the change caused. */
export async function refreshAfterSettingsChange(): Promise<void> {
  invalidateSpendState();
  const got = await getSpendState();
  if (got) await recordCrossings(got.state);
}

export type PausedNotice = { app: string; api: string | null; resumes: string; workspace: boolean };

/**
 * What members may know about pauses: which tool (and API) is paused and until when. No amounts.
 * Reads the same cached state as the gateway (service role), so it needs no member access to
 * spend tables. Callers must have checked the user is approved.
 */
export async function pausedNotices(): Promise<PausedNotice[]> {
  const got = await getSpendState();
  if (!got) return [];
  const { state } = got;
  const resumes = resumesLabel(state.periodEnd);
  const out: PausedNotice[] = [];
  const ws = blockingLimit({ ...state, caps: [] }, { app: "linkedin-os", integrationId: null });
  if (ws) return [{ app: "All tools", api: null, resumes, workspace: true }];
  for (const cap of state.caps) {
    if (cap.action !== "pause") continue;
    const probeApp: AppSlug = cap.appSlug ?? "linkedin-os";
    const block = blockingLimit({ ...state, caps: [cap], settings: { ...state.settings, budgetUsd: null } }, { app: probeApp, integrationId: cap.integrationId });
    if (!block || block.kind !== "cap") continue;
    const api = cap.integrationId ? block.label.split(" · ").pop() ?? null : null;
    out.push({ app: cap.appSlug ? appName(cap.appSlug) : "Every tool", api, resumes, workspace: false });
  }
  return out;
}

export type { Crossing };
