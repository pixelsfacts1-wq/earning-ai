import "server-only";
import { getWorkspaceKey } from "@/lib/integrations/keys";
import { createAdminClient } from "@/lib/supabase/admin";
import { siteUrl } from "@/lib/site-url";
import { usd, usdAmount } from "./format";
import type { Crossing, LimitState } from "./limits";
import { dayLabel } from "./period";

/**
 * Spend alert emails. Supabase Auth's SMTP is for auth mail only, so alerts go out through the
 * workspace's own connected Resend integration (server to server, not through the gateway):
 *   - SPEND_ALERTS_FROM must be set to a sender on a domain verified in that Resend account
 *     (e.g. "Earning AI <alerts@yourdomain.com>"), and Resend must be connected.
 *   - Otherwise alerts are in-app only (bell + API Integrations banner).
 * Recipients: approved admins minus those unticked under "Send alerts to". Emails contain
 * amounts, which is fine: only admins receive them.
 */

const FROM_RE = /^[^\r\n<>]{0,80}<[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>$|^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function alertsEmailConfigured(): boolean {
  const from = process.env.SPEND_ALERTS_FROM?.trim();
  return Boolean(from && FROM_RE.test(from));
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function alertCopy(x: Pick<Crossing, "label" | "threshold" | "spend" | "limit" | "action" | "scopeKey">, resumes: string) {
  const what = x.scopeKey === "workspace" ? `the workspace budget of ${usdAmount(x.limit)}` : `its ${usdAmount(x.limit)} cap`;
  const subject =
    x.scopeKey === "workspace"
      ? `Spend reached ${x.threshold}% of the ${usdAmount(x.limit)} workspace budget`
      : `${x.label} reached ${x.threshold}% of its ${usdAmount(x.limit)} cap`;
  const atLimit =
    x.action === "pause"
      ? `At ${x.scopeKey === "workspace" ? "the budget" : "its cap"}, new calls pause until ${resumes}.`
      : "It is set to warn only, so tools keep working.";
  const body = `${usd(x.spend)} spent so far against ${what}. ${atLimit} Raise the limit or change what happens at it in Budgets & alerts.`;
  return { subject, body };
}

export async function sendSpendAlertEmails(rows: Array<Crossing & { id: string }>, state: LimitState): Promise<void> {
  if (!state.settings.emailAlerts || rows.length === 0 || !alertsEmailConfigured()) return;
  const resend = await getWorkspaceKey("resend");
  if (!resend) return;
  const db = createAdminClient();
  const { data: admins } = await db.from("profiles").select("id, email").eq("role", "admin").eq("status", "approved").limit(50);
  const to = (admins ?? []).filter((a) => !state.settings.mutedAdmins.includes(a.id)).map((a) => a.email);
  if (to.length === 0) return;
  const link = `${siteUrl()}/admin/integrations/spend/budgets`;
  const resumes = dayLabel(state.periodEnd);

  for (const x of rows) {
    const { subject, body } = alertCopy(x, resumes);
    const html = `<p style="font:14px/20px sans-serif;color:#16171d">${esc(body)}</p><p><a href="${esc(link)}" style="font:14px sans-serif">Review budgets</a></p>`;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${resend.key}`, "content-type": "application/json" },
      body: JSON.stringify({ from: process.env.SPEND_ALERTS_FROM!.trim(), to, subject: `Earning AI · ${subject}`, text: `${body}\n\nReview budgets: ${link}`, html }),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    }).catch(() => null);
    if (res?.ok) await db.from("spend_alerts").update({ emailed_at: new Date().toISOString() }).eq("id", x.id);
    else console.error("[spend] alert email was not accepted");
  }
}
