/**
 * Budget / cap evaluation: which limit blocks a gateway call, and which alert thresholds were
 * crossed. Pure (the I/O and caching live in budget.ts), unit-tested.
 */
import { appName, PROVIDERS, isBuiltinProvider, type AppSlug } from "@/lib/integrations/catalog";

export type LimitAction = "warn" | "pause";

export type SpendSettings = {
  budgetUsd: number | null;
  resetDay: number;
  defaultAction: LimitAction;
  thresholds: number[];
  emailAlerts: boolean;
  inappAlerts: boolean;
  mutedAdmins: string[];
};

export const DEFAULT_SETTINGS: SpendSettings = {
  budgetUsd: null,
  resetDay: 1,
  defaultAction: "warn",
  thresholds: [80, 100],
  emailAlerts: true,
  inappAlerts: true,
  mutedAdmins: [],
};

export type Cap = {
  id: string;
  integrationId: string | null;
  appSlug: AppSlug | null;
  amountUsd: number;
  action: LimitAction;
};

export type PeriodTotal = { integrationId: string | null; provider: string; appSlug: string; cost: number };

export type LimitState = {
  periodStart: Date;
  periodEnd: Date;
  settings: SpendSettings;
  caps: Cap[];
  totals: PeriodTotal[];
  /** integration id -> provider + display name */
  integrations: Map<string, { provider: string; name: string }>;
};

export function capMatches(cap: Pick<Cap, "integrationId" | "appSlug">, t: { integrationId: string | null; appSlug: string }): boolean {
  if (cap.integrationId !== null && cap.integrationId !== t.integrationId) return false;
  if (cap.appSlug !== null && cap.appSlug !== t.appSlug) return false;
  return true;
}

export function capSpend(cap: Cap, totals: PeriodTotal[]): number {
  let s = 0;
  for (const t of totals) if (capMatches(cap, t)) s += t.cost;
  return s;
}

export function workspaceSpend(totals: PeriodTotal[]): number {
  return totals.reduce((s, t) => s + t.cost, 0);
}

export function integrationLabel(id: string | null, integrations: LimitState["integrations"]): string {
  if (!id) return "API";
  const row = integrations.get(id);
  if (!row) return "Removed API";
  return isBuiltinProvider(row.provider) ? PROVIDERS[row.provider].name : row.name;
}

export function capLabel(cap: Pick<Cap, "integrationId" | "appSlug">, integrations: LimitState["integrations"]): string {
  const api = cap.integrationId ? integrationLabel(cap.integrationId, integrations) : null;
  const app = cap.appSlug ? appName(cap.appSlug) : null;
  return [app, api].filter(Boolean).join(" · ").slice(0, 80) || "Cap";
}

export type Block =
  | { kind: "workspace"; spend: number; limit: number }
  | { kind: "cap"; cap: Cap; label: string; spend: number; limit: number };

/**
 * The limit that blocks a call from `app` through `integrationId`, if any. Only "pause" limits
 * block; "warn" never does. Workspace budget pauses only when its default action is "pause".
 */
export function blockingLimit(state: LimitState, ctx: { app: AppSlug; integrationId: string | null }): Block | null {
  const { settings, totals } = state;
  if (settings.budgetUsd && settings.defaultAction === "pause") {
    const spend = workspaceSpend(totals);
    if (spend >= settings.budgetUsd) return { kind: "workspace", spend, limit: settings.budgetUsd };
  }
  for (const cap of state.caps) {
    if (cap.action !== "pause") continue;
    if (!capMatches(cap, { integrationId: ctx.integrationId, appSlug: ctx.app })) continue;
    const spend = capSpend(cap, totals);
    if (spend >= cap.amountUsd) return { kind: "cap", cap, label: capLabel(cap, state.integrations), spend, limit: cap.amountUsd };
  }
  return null;
}

export type Crossing = {
  scopeKey: string;
  capId: string | null;
  label: string;
  threshold: number;
  spend: number;
  limit: number;
  action: LimitAction;
};

/** Every (budget/cap, threshold) whose spend is at or above the threshold. */
export function crossings(state: LimitState): Crossing[] {
  const out: Crossing[] = [];
  const thresholds = [...new Set(state.settings.thresholds)].sort((a, b) => a - b);
  const push = (scopeKey: string, capId: string | null, label: string, spend: number, limit: number, action: LimitAction) => {
    if (!(limit > 0)) return;
    const pct = (spend / limit) * 100;
    for (const t of thresholds) if (pct >= t) out.push({ scopeKey, capId, label, threshold: t, spend, limit, action });
  };
  if (state.settings.budgetUsd)
    push("workspace", null, "Workspace budget", workspaceSpend(state.totals), state.settings.budgetUsd, state.settings.defaultAction);
  for (const cap of state.caps) push(cap.id, cap.id, capLabel(cap, state.integrations), capSpend(cap, state.totals), cap.amountUsd, cap.action);
  return out;
}

/** Gateway message for a blocked call. No amounts: apps may show it to members. */
export function blockMessage(block: Block, resumes: string): string {
  if (block.kind === "workspace")
    return `This workspace reached its monthly API budget in Earning AI, so new calls are paused until ${resumes} or until an admin raises the budget.`;
  const { cap } = block;
  if (cap.appSlug && cap.integrationId)
    return `${appName(cap.appSlug)} reached its monthly limit for ${block.label.split(" · ")[1]} in Earning AI. These calls are paused until ${resumes} or until an admin raises the limit.`;
  if (cap.appSlug)
    return `${appName(cap.appSlug)} reached its monthly spending limit in Earning AI. New API calls are paused until ${resumes} or until an admin raises the limit.`;
  return `${block.label} reached its monthly spending limit in Earning AI. Calls through it are paused until ${resumes} or until an admin raises the limit.`;
}
