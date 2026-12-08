/** Spend number formatting (USD everywhere; 2 decimals, 4 for per-call costs). Pure. */

const usd2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd4 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 4, maximumFractionDigits: 4 });
const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0 });
const int = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

const clean = (n: number) => (Number.isFinite(n) ? n : 0);

/** "$412.38" */
export const usd = (n: number) => usd2.format(clean(n));
/** "$0.0091" (per-call costs) */
export const usdCall = (n: number) => usd4.format(clean(n));
/** "$581" (forecasts) */
export const usdWhole = (n: number) => usd0.format(Math.round(clean(n)));
/** "$600" for whole amounts, "$412.50" otherwise (budgets and caps). */
export const usdAmount = (n: number) => (Math.abs(clean(n) - Math.round(clean(n))) < 0.005 ? usd0.format(Math.round(clean(n))) : usd(n));
/** Unit prices: at least 3 decimals ("$0.005", "$0.020", "$0.0004"). */
export function usdUnit(n: number): string {
  const v = clean(n);
  const s = v.toFixed(6).replace(/0+$/, "");
  const [, dec = ""] = s.split(".");
  return `$${v.toFixed(Math.max(3, dec.length))}`;
}
/** "45,956" */
export const count = (n: number) => int.format(clean(n));
/** "40.8%" */
export const pct1 = (n: number) => `${clean(n).toFixed(1)}%`;
/** "69%" */
export const pct0 = (n: number) => `${Math.round(clean(n))}%`;
/** "9.1M" / "41.6M" / "820K" / "940" (token counts) */
export function compact(n: number): string {
  const v = clean(n);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 10_000) return `${Math.round(v / 1000)}K`;
  if (v >= 1_000) return `${(v / 1000).toFixed(1)}K`;
  return int.format(v);
}

/** Percentage change. null when there is nothing to compare. */
export function change(cur: number, prev: number): number | null {
  if (prev <= 0) return null;
  return ((cur - prev) / prev) * 100;
}

/** "↑ 22%" / "↓ 12%" / "New" / "—" (table cells). */
export function changeCell(cur: number, prev: number): string {
  if (prev <= 0) return cur > 0 ? "New" : "—";
  const c = ((cur - prev) / prev) * 100;
  return `${c >= 0 ? "↑" : "↓"} ${Math.abs(Math.round(c))}%`;
}

/** "↑ 15.8%" (tiles). */
export function changeTile(cur: number, prev: number): string | null {
  const c = change(cur, prev);
  if (c === null) return null;
  return `${c >= 0 ? "↑" : "↓"} ${Math.abs(c).toFixed(1)}%`;
}

/** "draft-reply" -> "Draft reply"; "crm.sync" -> "Crm sync". */
export function featureName(f: string | null): string {
  if (!f) return "Untagged calls";
  const s = f.replace(/[-_.:]+/g, " ").trim();
  return s ? s[0].toUpperCase() + s.slice(1) : f;
}

/** Share of a total in percent (0 when total is 0). */
export const share = (part: number, total: number) => (total > 0 ? (part / total) * 100 : 0);

/** "1 app" / "3 apps" */
export const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;

/** "A, B and C" */
export function listJoin(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** "A, B or C" */
export function listJoinOr(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}`;
}
