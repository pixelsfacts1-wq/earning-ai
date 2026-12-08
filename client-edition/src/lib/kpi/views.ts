import type { LeadLite, TeamLite, TemplateLite } from "@/components/kpi/dialogs";
import type { Workspace } from "./data";
import { istDay, istMonth, type EmailTemplate, type Lead, type Payment, type Source, type Stage, type Teammate } from "./model";

export const toLeadLite = (l: Lead): LeadLite => ({
  id: l.id,
  name: l.name,
  company: l.company,
  phone: l.phone,
  email: l.email,
  service: l.service,
  expected_value: l.expected_value === null ? null : Number(l.expected_value),
  owner_id: l.owner_id,
});
export const toTeamLite = (t: Teammate[]): TeamLite[] => t.map((m) => ({ id: m.id, full_name: m.full_name, email: m.email }));
export const toTemplateLite = (t: EmailTemplate[]): TemplateLite[] => t.map((x) => ({ id: x.id, name: x.name, subject: x.subject, body: x.body, used_for: x.used_for }));

/** Stage order for "reached at least this stage" funnel counts. */
const ORDER: Record<Stage, number> = { new: 0, contacted: 1, appointment: 2, quote: 3, won: 4, lost: -1 };
export function reached(l: Lead, s: Stage) {
  if (l.stage === "lost") return s === "new";
  return ORDER[l.stage as Stage] >= ORDER[s];
}

export function inRange(iso: string, from: number, to = Number.POSITIVE_INFINITY) {
  const t = Date.parse(iso);
  return t >= from && t < to;
}

export function pct(a: number, b: number) {
  return b > 0 ? (a / b) * 100 : 0;
}
export function pctText(a: number, b: number, digits = 1) {
  return b > 0 ? `${pct(a, b).toFixed(digits).replace(/\.0$/, "")}%` : "—";
}
export function deltaText(cur: number, prev: number) {
  if (prev === 0) return cur > 0 ? "New" : "0%";
  const d = ((cur - prev) / prev) * 100;
  return `${d >= 0 ? "+" : ""}${d.toFixed(0)}%`;
}

/** Received money in an India-time month. */
export function receivedIn(payments: Payment[], ym: string) {
  return payments.filter((p) => p.status === "received" && p.received_at && p.received_at.slice(0, 7) === ym);
}
export function sum(xs: { amount: number | string }[]) {
  return xs.reduce((a, p) => a + Number(p.amount), 0);
}

/** Weighted pipeline: open lead value × chance by stage. */
const WEIGHT: Record<Stage, number> = { new: 0.05, contacted: 0.1, appointment: 0.25, quote: 0.6, won: 0, lost: 0 };
export function pipeline(leads: Lead[]) {
  const open = leads.filter((l) => !["won", "lost"].includes(l.stage));
  const total = open.reduce((a, l) => a + Number(l.expected_value ?? 0), 0);
  const weighted = open.reduce((a, l) => a + Number(l.expected_value ?? 0) * WEIGHT[l.stage as Stage], 0);
  return { open, total, weighted };
}

export function sourceCounts(leads: Lead[]) {
  const m = new Map<Source, number>();
  for (const l of leads) m.set(l.source as Source, (m.get(l.source as Source) ?? 0) + 1);
  return m;
}

/** Monday-start India-time weeks, oldest first: [{ start, label }]. */
export function lastWeeks(n: number, now: number) {
  const istDow = (new Date(Date.parse(`${istDay(now)}T12:00:00Z`)).getUTCDay() + 6) % 7;
  const monday = Date.parse(`${istDay(now)}T00:00:00+05:30`) - istDow * 86_400_000;
  return Array.from({ length: n }, (_, i) => {
    const start = monday - (n - 1 - i) * 7 * 86_400_000;
    return { start, end: start + 7 * 86_400_000, label: new Date(start + 6 * 3_600_000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) };
  });
}

export function lastMonths(n: number, now: number) {
  const [y, m] = istMonth(now).split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

export function ownerName(ws: Pick<Workspace, "nameOf">, id: string | null) {
  return ws.nameOf(id) ?? "Unassigned";
}
