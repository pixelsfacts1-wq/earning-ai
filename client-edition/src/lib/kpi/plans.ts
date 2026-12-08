import type { Database } from "@/lib/supabase/database.types";
import { istDay, type Appointment, type Lead, type Payment } from "./model";

/**
 * Goals & plans (Figma "Design v3 · Goals & plans"). A plan is a goal for a date range: sales
 * amount, appointments and deals won, plus what was spent (ads + other spends) so gross profit =
 * sales received − ads spend − other spends. Pure helpers, so they are unit-tested.
 */
export type Plan = Database["public"]["Tables"]["kpi_plans"]["Row"];

export const PLAN_PERIODS = ["month", "quarter", "year", "custom"] as const;
export type PlanPeriod = (typeof PLAN_PERIODS)[number];
export const PERIOD_LABEL: Record<PlanPeriod, string> = { month: "Month", quarter: "Quarter", year: "Year", custom: "Custom dates" };

export type OtherSpend = { label: string; amount: number };

/** What the New plan / Edit dialog needs (plain, serialisable). */
export type PlanLite = {
  id: string;
  name: string;
  period: PlanPeriod;
  starts_on: string;
  ends_on: string;
  sales_goal: number;
  appointments_goal: number;
  deals_goal: number;
  ads_spend: number;
  other_spends: OtherSpend[];
  owner_id: string | null;
  note: string | null;
};
export const toPlanLite = (p: Plan): PlanLite => ({
  id: p.id,
  name: p.name,
  period: (PLAN_PERIODS as readonly string[]).includes(p.period) ? (p.period as PlanPeriod) : "custom",
  starts_on: p.starts_on,
  ends_on: p.ends_on,
  sales_goal: Number(p.sales_goal),
  appointments_goal: p.appointments_goal,
  deals_goal: p.deals_goal,
  ads_spend: Number(p.ads_spend),
  other_spends: otherSpends(p.other_spends),
  owner_id: p.owner_id,
  note: p.note,
});

/** other_spends is jsonb; read it defensively. */
export function otherSpends(raw: unknown): OtherSpend[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((x) => ({ label: String((x as OtherSpend)?.label ?? "").slice(0, 80), amount: Number((x as OtherSpend)?.amount ?? 0) }))
    .filter((x) => x.label && Number.isFinite(x.amount) && x.amount >= 0);
}

const DAY = 86_400_000;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
const day = (t: number) => new Date(t).toISOString().slice(0, 10);
/** Whole days from a to b (both YYYY-MM-DD). */
export const daysBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY);
const lastOfMonth = (y: number, m: number) => day(Date.UTC(y, m, 0)); // m is 1-based

/** Default From/To for a period around `today` (YYYY-MM-DD). Years and quarters follow the Indian financial year (April–March). */
export function periodRange(period: PlanPeriod, today: string): { from: string; to: string } {
  const [y, m] = today.split("-").map(Number);
  if (period === "month") return { from: `${today.slice(0, 7)}-01`, to: lastOfMonth(y, m) };
  if (period === "quarter") {
    const qStart = Math.floor((m - 1) / 3) * 3 + 1;
    return { from: `${y}-${String(qStart).padStart(2, "0")}-01`, to: lastOfMonth(y, qStart + 2) };
  }
  if (period === "year") {
    const fy = m >= 4 ? y : y - 1;
    return { from: `${fy}-04-01`, to: `${fy + 1}-03-31` };
  }
  return { from: today, to: day(ms(today) + 29 * DAY) };
}

/** Suggested plan name: "December 2026", "Q3 FY 2026-27", "FY 2026-27". */
export function defaultPlanName(period: PlanPeriod, from: string): string {
  const [y, m] = from.split("-").map(Number);
  const fy = m >= 4 ? y : y - 1;
  const fyText = `FY ${fy}-${String((fy + 1) % 100).padStart(2, "0")}`;
  if (period === "month") return new Date(`${from.slice(0, 7)}-15T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  if (period === "quarter") return `Q${Math.floor(((m + 8) % 12) / 3) + 1} ${fyText}`;
  if (period === "year") return fyText;
  return "";
}

export function planDates(p: Pick<Plan, "starts_on" | "ends_on">): string {
  const f = (d: string, year: boolean) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: year ? "numeric" : undefined, timeZone: "UTC" });
  return `${f(p.starts_on, p.starts_on.slice(0, 4) !== p.ends_on.slice(0, 4))} – ${f(p.ends_on, true)}`;
}

export type PlanStatus = "upcoming" | "on_track" | "behind" | "achieved" | "missed";
export const STATUS_LABEL: Record<PlanStatus, string> = { upcoming: "Not started", on_track: "On track", behind: "Behind", achieved: "Achieved", missed: "Missed" };
export const STATUS_TONE = { upcoming: "neutral", on_track: "success", behind: "warning", achieved: "success", missed: "danger" } as const;

export type PlanProgress = {
  sales: number;
  appointments: number;
  deals: number;
  ads: number;
  other: number;
  spend: number;
  gross: number;
  /** Sales ÷ spend (null when nothing was spent). */
  roi: number | null;
  /** Spend ÷ deals won (null when no deals or no spend). */
  costPerSale: number | null;
  /** Share of the plan's days that have passed, 0–1. */
  timePct: number;
  /** Days left including today (0 once it has ended). */
  daysLeft: number;
  status: PlanStatus;
  ratio: { sales: number | null; appointments: number | null; deals: number | null };
};

type Data = { payments: Payment[]; appointments: Appointment[]; leads: Lead[] };

export function planProgress(plan: Plan, data: Data, today: string): PlanProgress {
  const inPlan = (d: string | null | undefined) => !!d && d >= plan.starts_on && d <= plan.ends_on;
  const leadOwner = new Map(data.leads.map((l) => [l.id, l.owner_id]));
  const mine = (owner: string | null | undefined) => !plan.owner_id || owner === plan.owner_id;

  const sales = data.payments
    .filter((p) => p.status === "received" && inPlan(p.received_at) && mine(p.owner_id ?? leadOwner.get(p.lead_id) ?? p.created_by))
    .reduce((a, p) => a + Number(p.amount), 0);
  const appointments = data.appointments.filter((a) => inPlan(istDay(Date.parse(a.starts_at))) && mine(a.host_id ?? leadOwner.get(a.lead_id))).length;
  const deals = data.leads.filter((l) => l.stage === "won" && inPlan(istDay(Date.parse(l.updated_at))) && mine(l.owner_id)).length;

  const ads = Number(plan.ads_spend ?? 0);
  const other = otherSpends(plan.other_spends).reduce((a, s) => a + s.amount, 0);
  const spend = ads + other;

  const total = daysBetween(plan.starts_on, plan.ends_on) + 1;
  const passed = today < plan.starts_on ? 0 : today > plan.ends_on ? total : daysBetween(plan.starts_on, today) + 1;
  const timePct = total > 0 ? passed / total : 1;
  const daysLeft = today > plan.ends_on ? 0 : today < plan.starts_on ? total : daysBetween(today, plan.ends_on) + 1;

  const r = (got: number, goal: number) => (goal > 0 ? got / goal : null);
  const ratio = { sales: r(sales, Number(plan.sales_goal)), appointments: r(appointments, plan.appointments_goal), deals: r(deals, plan.deals_goal) };
  const set = Object.values(ratio).filter((x): x is number => x !== null);
  const done = set.length > 0 && set.every((x) => x >= 1);
  const worst = set.length ? Math.min(...set) : 1;

  let status: PlanStatus;
  if (done) status = "achieved";
  else if (today < plan.starts_on) status = "upcoming";
  else if (today > plan.ends_on) status = "missed";
  else status = worst >= timePct * 0.9 ? "on_track" : "behind";

  return {
    sales,
    appointments,
    deals,
    ads,
    other,
    spend,
    gross: sales - spend,
    roi: spend > 0 ? sales / spend : null,
    costPerSale: spend > 0 && deals > 0 ? spend / deals : null,
    timePct,
    daysLeft,
    status,
    ratio,
  };
}

/** Weekly amount still needed to reach `goal` with `daysLeft` days to go. */
export function perWeek(remaining: number, daysLeft: number) {
  if (remaining <= 0 || daysLeft <= 0) return 0;
  return remaining / Math.max(1, daysLeft / 7);
}

/** The plan to feature on the Dashboard: a running team plan, shortest first (month before quarter before year). */
export function activePlan(plans: Plan[], today: string, userId?: string): Plan | null {
  const running = plans.filter((p) => p.starts_on <= today && p.ends_on >= today);
  const pick = (xs: Plan[]) => xs.sort((a, b) => daysBetween(a.starts_on, a.ends_on) - daysBetween(b.starts_on, b.ends_on))[0] ?? null;
  return pick(running.filter((p) => !p.owner_id)) ?? pick(running.filter((p) => p.owner_id === userId)) ?? null;
}
