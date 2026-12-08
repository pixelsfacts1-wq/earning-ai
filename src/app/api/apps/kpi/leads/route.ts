import { takeToken } from "@/lib/auth/rate-limit";
import { authenticateApp } from "@/lib/gateway/app-auth";
import { appLeadSchema, findDuplicate, followUpTitle, likeLiteral, linkedinKey, phoneKey, websiteFor, type DupCandidate } from "@/lib/kpi/app-leads";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST /api/apps/kpi/leads
 *   Authorization: Bearer <linkedin-os app token>     (app-auth.ts, same check as the gateway)
 *   X-EA-User: <Earning AI profile id>                 (the signed-in LinkedIn OS user)
 *   { name, email?, phone?, company?, title?, location?, website?, linkedin_url?, source_detail?,
 *     stage?, expected_value?, tags?, note?, follow_up_at?, follow_up_note?, external_id? }
 * → 200 { id, duplicate: false }  created
 * → 200 { id, duplicate: true }   already in KPI Tracker (same email, LinkedIn profile, phone, or
 *                                  the same LinkedIn OS lead id); nothing is written
 * → 4xx/5xx { error: { code, message } }
 *
 * One-way: LinkedIn OS → KPI Tracker. Only the linkedin-os app may call it. The acting user must
 * be an approved Earning AI account; the lead is created as theirs (owner + created_by + activity
 * author). Writes use the service role (there is no Supabase session server-to-server), so the
 * RLS rule for these inserts ("approved accounts only") is checked here in code.
 */

const ALLOWED_APPS = new Set(["linkedin-os"]);
const MAX_BODY = 16 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const error = (code: string, message: string, status: number) => json({ error: { code, message } }, status);

export async function POST(req: Request) {
  const auth = await authenticateApp(req);
  if (!auth.ok) {
    if (auth.reason === "lookup_failed") return error("internal_error", "Earning AI could not check the app token.", 500);
    if (auth.reason === "blocked") return error("app_rate_limited", "Too many failed attempts. Try again in a minute.", 429);
    return error("app_unauthorized", "Missing or invalid app token.", 401);
  }
  if (!ALLOWED_APPS.has(auth.app)) return error("app_not_allowed", "This app can't add leads to KPI Tracker.", 403);
  if (!takeToken(`kpi-leads:${auth.app}`, 300, 60_000)) return error("app_rate_limited", "Too many requests. Try again in a minute.", 429);

  const userId = req.headers.get("x-ea-user")?.trim() ?? "";
  if (!UUID_RE.test(userId)) return error("bad_request", "X-EA-User (the Earning AI user id) is required.", 400);
  if (!takeToken(`kpi-leads-user:${userId}`, 60, 60_000)) return error("rate_limited", "Too many leads at once. Try again in a minute.", 429);

  const raw = await req.text().catch(() => "");
  if (raw.length > MAX_BODY) return error("payload_too_large", "Request body is too large.", 413);
  let body: unknown;
  try {
    body = JSON.parse(raw || "null");
  } catch {
    return error("bad_request", "Send a JSON body.", 400);
  }
  const parsed = appLeadSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return error("bad_request", issue ? `${issue.path.join(".") || "body"}: ${issue.message}` : "Invalid lead.", 400);
  }
  const lead = parsed.data;

  try {
    const db = createAdminClient();

    // RLS equivalent: only approved accounts may create KPI leads.
    const { data: profile, error: pErr } = await db.from("profiles").select("id, status").eq("id", userId).maybeSingle();
    if (pErr) throw pErr;
    if (!profile || profile.status !== "approved") return error("user_not_allowed", "This Earning AI account can't use KPI Tracker (not approved).", 403);

    // ---- duplicates ----
    const ors: string[] = [];
    if (lead.email) ors.push(`email.ilike.${pgrstValue(likeLiteral(lead.email))}`);
    const li = linkedinKey(lead.linkedin_url);
    if (li) ors.push(`website.ilike.${pgrstValue(`%linkedin.com/${likeLiteral(li)}%`)}`);
    const ph = phoneKey(lead.phone);
    // Stored phones are free-form ("+91 70888 11192"): match the last 8 digits with anything between
    // them, then compare exactly in findDuplicate().
    if (ph) ors.push(`phone.ilike.${pgrstValue(`%${ph.split("").join("%")}%`)}`);
    let candidates: DupCandidate[] = [];
    if (ors.length) {
      const { data, error: dErr } = await db.from("kpi_leads").select("id, email, phone, website").or(ors.join(",")).limit(50);
      if (dErr) throw dErr;
      candidates = data ?? [];
    }
    // LinkedIn profiles / LinkedIn OS ids recorded on earlier pushes (website may hold a real site).
    const linkedinIds: string[] = [];
    if (li || lead.external_id) {
      const metaOr = [li ? `meta->>linkedin_key.eq.${pgrstValue(li)}` : "", lead.external_id ? `meta->>external_id.eq.${pgrstValue(lead.external_id)}` : ""].filter(Boolean).join(",");
      const { data, error: aErr } = await db.from("kpi_activities").select("lead_id, meta").eq("kind", "created").or(metaOr).limit(5);
      if (aErr) throw aErr;
      for (const a of data ?? []) {
        const m = (a.meta ?? {}) as Record<string, unknown>;
        if (lead.external_id && m.external_id === lead.external_id && m.app === auth.app) return json({ id: a.lead_id, duplicate: true });
        if (li && m.linkedin_key === li) linkedinIds.push(a.lead_id);
      }
    }
    const dup = findDuplicate(lead, candidates, linkedinIds);
    if (dup) return json({ id: dup, duplicate: true });

    // ---- create ----
    const { data: row, error: iErr } = await db
      .from("kpi_leads")
      .insert({
        name: lead.name,
        email: lead.email,
        phone: lead.phone,
        company: lead.company,
        title: lead.title,
        location: lead.location,
        website: websiteFor(lead),
        source: "linkedin",
        source_detail: lead.source_detail ?? "LinkedIn OS",
        stage: lead.stage,
        expected_value: lead.expected_value,
        tags: lead.tags,
        owner_id: userId,
        created_by: userId,
      })
      .select("id")
      .single();
    if (iErr || !row) throw iErr ?? new Error("insert failed");

    const meta = { source: "linkedin", app: auth.app, external_id: lead.external_id, linkedin_url: lead.linkedin_url, linkedin_key: li || null };
    const activities: { lead_id: string; author_id: string; kind: string; body: string | null; meta: never }[] = [
      { lead_id: row.id, author_id: userId, kind: "created", body: null, meta: meta as never },
    ];
    // A comment, not a "note": a note would count as the team's first reply in the KPI reports.
    if (lead.note) activities.push({ lead_id: row.id, author_id: userId, kind: "comment", body: lead.note, meta: { app: auth.app } as never });
    const { error: actErr } = await db.from("kpi_activities").insert(activities);
    if (actErr) console.error("[kpi/app-leads] activity insert failed", actErr.code);

    if (lead.follow_up_at) {
      const { error: fErr } = await db.from("kpi_follow_ups").insert({
        lead_id: row.id,
        owner_id: userId,
        created_by: userId,
        type: "other",
        title: followUpTitle(lead),
        due_at: lead.follow_up_at,
      });
      if (fErr) console.error("[kpi/app-leads] follow-up insert failed", fErr.code);
    }
    return json({ id: row.id, duplicate: false });
  } catch (e) {
    console.error("[kpi/app-leads] failed", (e as { code?: string })?.code ?? (e as Error)?.message);
    return error("internal_error", "KPI Tracker could not save this lead. Try again.", 500);
  }
}

/** A value for a PostgREST or=() filter: double-quoted so commas, dots and parens are literal. */
function pgrstValue(v: string): string {
  return `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
