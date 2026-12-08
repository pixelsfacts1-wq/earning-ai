import { z } from "zod";
import { STAGES, type Stage } from "./model";

/**
 * Leads pushed into KPI Tracker by another Earning AI app (POST /api/apps/kpi/leads). Today only
 * LinkedIn OS sends them (one-way: approved reply leads and leads added by hand). Pure helpers
 * (schema, stage mapping, duplicate keys) live here so they can be unit-tested; the route does
 * the database work.
 */

/** LinkedIn OS stage labels (frontend/src/data/crm.ts STAGES) → KPI stages. */
const STAGE_ALIASES: Record<string, Stage> = {
  new: "new",
  contacted: "contacted",
  "follow-up": "contacted",
  "follow up": "contacted",
  appointment: "appointment",
  "appointment booked": "appointment",
  // Factory visits were removed from KPI Tracker: a visited lead counts as appointment booked.
  visited: "appointment",
  "visited factory": "appointment",
  quote: "quote",
  "quote sent": "quote",
  won: "won",
  lost: "lost",
};

/** A KPI stage for a KPI key or a LinkedIn OS label; unknown → "new". */
export function mapStage(v: string | null | undefined): Stage {
  const k = (v ?? "").trim().toLowerCase();
  if ((STAGES as readonly string[]).includes(k)) return k as Stage;
  return STAGE_ALIASES[k] ?? "new";
}

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

/** "₹20,000", "20000", 20000 → 20000; empty / unparseable → null. */
export function parseMoney(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 && v <= 1e12 ? v : null;
  if (typeof v !== "string") return null;
  const lakh = /(\d+(?:\.\d+)?)\s*(l|lakh|lac)\b/i.exec(v);
  if (lakh) return Number(lakh[1]) * 1e5;
  const cr = /(\d+(?:\.\d+)?)\s*(cr|crore)\b/i.exec(v);
  if (cr) return Number(cr[1]) * 1e7;
  const k = /(\d+(?:\.\d+)?)\s*k\b/i.exec(v);
  if (k) return Number(k[1]) * 1e3;
  const digits = v.replace(/[^\d.]/g, "");
  if (!digits) return null;
  const n = Number(digits);
  return Number.isFinite(n) && n >= 0 && n <= 1e12 ? n : null;
}

const httpUrl = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null))
    .refine((v) => !v || /^https?:\/\/[^\s]+$/i.test(v) || /^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(v), "Enter a valid URL");

export const appLeadSchema = z.object({
  name: z.string().trim().min(1, "name is required").max(120),
  email: z
    .union([z.literal(""), z.email().max(254)])
    .nullish()
    .transform((v) => (v ? v.toLowerCase() : null)),
  phone: text(40),
  company: text(160),
  title: text(160),
  location: text(160),
  website: httpUrl(300),
  linkedin_url: httpUrl(300).refine((v) => !v || !!linkedinKey(v), "linkedin_url must be a linkedin.com/in/ or /company/ URL"),
  source_detail: text(300),
  stage: z
    .string()
    .max(40)
    .nullish()
    .transform((v) => mapStage(v)),
  expected_value: z
    .union([z.number(), z.string().max(40)])
    .nullish()
    .transform((v) => parseMoney(v)),
  tags: z
    .array(z.string().trim().min(1).max(40))
    .max(20)
    .nullish()
    .transform((v) => [...new Set(v ?? [])]),
  note: text(4000),
  follow_up_at: z
    .union([z.literal(""), z.iso.datetime({ offset: true })])
    .nullish()
    .transform((v) => (v ? v : null)),
  follow_up_note: text(300),
  external_id: text(120),
});
export type AppLeadInput = z.input<typeof appLeadSchema>;
export type AppLead = z.output<typeof appLeadSchema>;

/** linkedin.com/in/riya-shah/?x → "in/riya-shah" (lower-case, decoded); "" when not a profile. */
export function linkedinKey(url: string | null | undefined): string {
  const m = /linkedin\.com\/(in|company)\/([^/?#\s]+)/i.exec(url ?? "");
  if (!m) return "";
  let slug = m[2];
  try {
    slug = decodeURIComponent(slug);
  } catch {
    /* keep the raw slug */
  }
  return `${m[1].toLowerCase()}/${slug.toLowerCase()}`;
}

/** Last 8 digits of a phone number, or "" when it has fewer than 8 digits. */
export function phoneKey(phone: string | null | undefined): string {
  const d = (phone ?? "").replace(/\D/g, "");
  return d.length >= 8 ? d.slice(-8) : "";
}

/** Escapes LIKE wildcards so user text is matched literally by ilike(). */
export function likeLiteral(v: string): string {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export type DupCandidate = { id: string; email: string | null; phone: string | null; website: string | null };

/**
 * The first existing lead that is the same person: same email (case-insensitive), same LinkedIn
 * profile (stored in website, or recorded on the lead's "created" activity: `linkedinIds`), or
 * the same phone (last 8 digits).
 */
export function findDuplicate(lead: Pick<AppLead, "email" | "phone" | "linkedin_url">, candidates: DupCandidate[], linkedinIds: string[] = []): string | null {
  const email = lead.email?.trim().toLowerCase() ?? "";
  const li = linkedinKey(lead.linkedin_url);
  const ph = phoneKey(lead.phone);
  if (email) {
    const hit = candidates.find((c) => (c.email ?? "").trim().toLowerCase() === email);
    if (hit) return hit.id;
  }
  if (li) {
    const hit = candidates.find((c) => linkedinKey(c.website) === li);
    if (hit) return hit.id;
    if (linkedinIds[0]) return linkedinIds[0];
  }
  if (ph) {
    const hit = candidates.find((c) => phoneKey(c.phone) === ph);
    if (hit) return hit.id;
  }
  return null;
}

/** Website to store: the lead's own site; else the LinkedIn profile (kpi_leads has no LinkedIn column). */
export function websiteFor(lead: Pick<AppLead, "website" | "linkedin_url">): string | null {
  return lead.website ?? lead.linkedin_url ?? null;
}

/** Follow-up title shown in KPI Tracker. */
export function followUpTitle(lead: Pick<AppLead, "name" | "follow_up_note">): string {
  return (lead.follow_up_note || `Follow up with ${lead.name}`).slice(0, 300);
}
