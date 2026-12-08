import { getCurrentUser } from "@/lib/auth/dal";
import { takeToken } from "@/lib/auth/rate-limit";
import { appName } from "@/lib/integrations/catalog";
import { apiIdentity, apiKeyOf, num, type DailyRow } from "@/lib/spend/model";
import { resolveRange } from "@/lib/spend/period";
import { getFacts, getSettings } from "@/lib/spend/views";
import { createClient } from "@/lib/supabase/server";

/**
 * GET /admin/integrations/spend/export?period=…&from=…&to=… — "Export CSV" (admins only).
 * One row per UTC day × API × app for the selected period, aggregated in SQL (spend_daily,
 * run as the admin under RLS). Non-admins get a plain 404. Cells that a spreadsheet could read
 * as a formula are prefixed with an apostrophe (custom API names are admin-entered text).
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.profile.status !== "approved" || user.profile.role !== "admin") return new Response("Not found", { status: 404 });
  if (!takeToken(`spend-export:${user.id}`, 20, 60_000)) return new Response("Too many exports. Try again in a minute.", { status: 429 });

  const url = new URL(request.url);
  const settings = await getSettings();
  const range = resolveRange({ period: url.searchParams.get("period"), from: url.searchParams.get("from"), to: url.searchParams.get("to") }, new Date(), settings.resetDay);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("spend_daily", { p_from: range.from.toISOString(), p_to: range.dataTo.toISOString() });
  if (error) return new Response("Could not export spend. Try again.", { status: 500 });
  const facts = await getFacts();

  const lines = [["date_utc", "api", "provider", "app", "calls", "failed_calls", "cost_usd", "reported_usd", "estimated_usd"].join(",")];
  for (const r of (data ?? []) as DailyRow[]) {
    const api = apiIdentity(apiKeyOf(r.provider, r.integration_id), facts).name;
    lines.push(
      [r.day, csv(api), r.provider, csv(appName(r.app_slug)), num(r.calls), num(r.errors), num(r.cost).toFixed(6), num(r.reported_cost).toFixed(6), num(r.estimated_cost).toFixed(6)].join(","),
    );
  }
  return new Response(`${lines.join("\r\n")}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="earning-ai-spend-${range.fromIso}-to-${range.toIso}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}

function csv(v: string): string {
  let s = v.replace(/[\r\n]+/g, " ");
  if (/^[=+\-@\t]/.test(s)) s = `'${s}`;
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
