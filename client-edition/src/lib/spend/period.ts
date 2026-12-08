/**
 * Spend periods. All dates are UTC days (the gateway logs UTC timestamps; the Spend pages say
 * so in their footnotes). Pure functions: shared by server code, the client chart and tests.
 *
 *  - The budget period starts on the workspace reset day (1–28) and lasts one calendar month.
 *  - "This month"   = the current budget period (chart spans the whole period).
 *  - "Last 30 days" = today and the 29 days before it.
 *  - "Custom"       = an inclusive from/to range of up to MAX_CUSTOM_DAYS days, ending today at most.
 */

export const DAY_MS = 86_400_000;
export const MAX_CUSTOM_DAYS = 92;

export type RangeKind = "month" | "30d" | "custom";

export type SpendRange = {
  kind: RangeKind;
  /** First day shown (UTC midnight). */
  from: Date;
  /** Exclusive end of the data window: min(now, end of last day). */
  dataTo: Date;
  /** Exclusive end of the chart (period end for "month"). */
  chartTo: Date;
  /** Chart slots (days). */
  days: number;
  /** Index of today in the chart, or -1. */
  todayIndex: number;
  /** Previous comparable window. */
  prevFrom: Date;
  prevTo: Date;
  /** "Oct 1 – 22" */
  label: string;
  /** "Oct 1 – 22, 2026" (date chip) */
  chipLabel: string;
  /** "Sep 1–22" (comparison) */
  prevLabel: string;
  /** "this month" | "last 30 days" | "in this range" */
  noun: string;
  /** yyyy-mm-dd inclusive bounds (custom inputs, CSV file name). */
  fromIso: string;
  toIso: string;
};

export type BudgetPeriod = {
  start: Date;
  end: Date;
  totalDays: number;
  /** Days elapsed including today (1-based). */
  elapsedDays: number;
  daysLeft: number;
  /** "October" (month of the period start). */
  monthName: string;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function utcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * DAY_MS);
}

/** Same day-of-month `months` later, clamped to that month's length. */
export function addMonths(d: Date, months: number): Date {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + months;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last)));
}

export function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function parseIsoDay(v: string | undefined | null): Date | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || isoDay(d) !== v ? null : d;
}

export const monthShort = (d: Date) => MONTHS[d.getUTCMonth()];
export const monthLong = (d: Date) => MONTHS_LONG[d.getUTCMonth()];

/** "Oct 14" */
export function dayLabel(d: Date): string {
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** "Wed, Oct 14" */
export function weekdayLabel(d: Date): string {
  return `${WEEKDAYS[d.getUTCDay()]}, ${dayLabel(d)}`;
}

/** "Oct 1 – 22" / "Sep 23 – Oct 22" (spaced en dash), or "Sep 1–22" when `tight`. */
export function rangeLabel(from: Date, toInclusive: Date, tight = false): string {
  const dash = tight ? "–" : " – ";
  if (isoDay(from) === isoDay(toInclusive)) return dayLabel(from);
  if (from.getUTCMonth() === toInclusive.getUTCMonth() && from.getUTCFullYear() === toInclusive.getUTCFullYear())
    return `${dayLabel(from)}${dash}${toInclusive.getUTCDate()}`;
  return `${dayLabel(from)}${dash}${dayLabel(toInclusive)}`;
}

export function budgetPeriod(now: Date, resetDay: number): BudgetPeriod {
  const today = utcDay(now);
  const rd = Math.min(28, Math.max(1, Math.round(resetDay) || 1));
  let start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), rd));
  if (start.getTime() > today.getTime()) start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, rd));
  const end = addMonths(start, 1);
  const totalDays = Math.round((end.getTime() - start.getTime()) / DAY_MS);
  const elapsedDays = Math.min(totalDays, Math.floor((today.getTime() - start.getTime()) / DAY_MS) + 1);
  return { start, end, totalDays, elapsedDays, daysLeft: totalDays - elapsedDays, monthName: monthLong(start) };
}

export type RangeInput = { period?: string | null; from?: string | null; to?: string | null };

/** Parses ?period=&from=&to= (anything invalid falls back to "This month"). */
export function resolveRange(input: RangeInput, now: Date, resetDay: number): SpendRange {
  const today = utcDay(now);
  const tomorrow = addDays(today, 1);
  const dataTo = new Date(Math.min(now.getTime() + 1, tomorrow.getTime()));
  const year = today.getUTCFullYear();

  const build = (kind: RangeKind, from: Date, chartTo: Date, prevFrom: Date, prevTo: Date, noun: string): SpendRange => {
    const lastShown = addDays(new Date(Math.min(chartTo.getTime(), tomorrow.getTime())), -1);
    const end = kind === "month" ? today : lastShown;
    const days = Math.round((chartTo.getTime() - from.getTime()) / DAY_MS);
    const todayIndex = today >= from && today < chartTo ? Math.round((today.getTime() - from.getTime()) / DAY_MS) : -1;
    const label = rangeLabel(from, end);
    return {
      kind,
      from,
      dataTo: kind === "custom" ? new Date(Math.min(chartTo.getTime(), dataTo.getTime())) : dataTo,
      chartTo,
      days,
      todayIndex,
      prevFrom,
      prevTo,
      label,
      chipLabel: `${label}, ${end.getUTCFullYear() === year ? year : end.getUTCFullYear()}`,
      prevLabel: rangeLabel(prevFrom, addDays(prevTo, -1), true),
      noun,
      fromIso: isoDay(from),
      toIso: isoDay(end),
    };
  };

  if (input.period === "30d") {
    const from = addDays(today, -29);
    return build("30d", from, tomorrow, addDays(from, -30), from, "last 30 days");
  }

  if (input.period === "custom") {
    let from = parseIsoDay(input.from);
    let to = parseIsoDay(input.to);
    if (from && to) {
      if (from > to) [from, to] = [to, from];
      if (to > today) to = today;
      if (from > to) from = to;
      const span = Math.round((to.getTime() - from.getTime()) / DAY_MS) + 1;
      if (span > MAX_CUSTOM_DAYS) from = addDays(to, -(MAX_CUSTOM_DAYS - 1));
      const chartTo = addDays(to, 1);
      const len = chartTo.getTime() - from.getTime();
      return build("custom", from, chartTo, new Date(from.getTime() - len), from, "in this range");
    }
  }

  const p = budgetPeriod(now, resetDay);
  const prevFrom = addMonths(p.start, -1);
  const prevTo = addDays(prevFrom, p.elapsedDays);
  return build("month", p.start, p.end, prevFrom, new Date(Math.min(prevTo.getTime(), p.start.getTime())), "this month");
}

/** Query string for a range (keeps links stable). */
export function rangeQuery(r: Pick<SpendRange, "kind" | "fromIso" | "toIso">): string {
  if (r.kind === "30d") return "period=30d";
  if (r.kind === "custom") return `period=custom&from=${r.fromIso}&to=${r.toIso}`;
  return "";
}

/** Linear forecast to the end of the budget period from the average daily spend so far. */
export function forecast(spent: number, p: BudgetPeriod): number | null {
  if (p.elapsedDays < 3 || spent <= 0) return null;
  return (spent / p.elapsedDays) * p.totalDays;
}

/** 1-based day of the period on which cumulative spend reaches `amount` at the current pace. */
export function dayReaching(amount: number, spent: number, p: BudgetPeriod): Date | null {
  if (spent <= 0 || p.elapsedDays < 1) return null;
  const perDay = spent / p.elapsedDays;
  const n = Math.ceil(amount / perDay);
  if (n > p.totalDays) return null;
  return addDays(p.start, Math.max(0, n - 1));
}
