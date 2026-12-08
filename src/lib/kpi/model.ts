import type { Database } from "@/lib/supabase/database.types";

type T = Database["public"]["Tables"];
export type Lead = T["kpi_leads"]["Row"];
export type Activity = T["kpi_activities"]["Row"];
export type FollowUp = T["kpi_follow_ups"]["Row"];
export type Payment = T["kpi_payments"]["Row"];
export type Appointment = T["kpi_appointments"]["Row"];
export type Settings = T["kpi_settings"]["Row"];
export type EmailTemplate = T["kpi_email_templates"]["Row"];
export type Notification = T["kpi_notifications"]["Row"];
export type Teammate = { id: string; full_name: string; email: string; role: string };

/** Lead stages. Factory visits were removed (owner, Dec 8); the database still accepts the old "visited" value. */
export const STAGES = ["new", "contacted", "appointment", "quote", "won", "lost"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABEL: Record<Stage, string> = {
  new: "New",
  contacted: "Contacted",
  appointment: "Appointment booked",
  quote: "Quote sent",
  won: "Won",
  lost: "Lost",
};
/** Badge tone per stage (Figma KPI · 02 Leads stage column). */
export const STAGE_TONE: Record<Stage, BadgeTone> = {
  new: "sky",
  contacted: "neutral",
  appointment: "accent",
  quote: "warning",
  won: "success",
  lost: "danger",
};

export const SOURCES = ["website", "indiamart", "linkedin", "meta", "youtube", "referral", "manual"] as const;
export type Source = (typeof SOURCES)[number];
export const SOURCE_LABEL: Record<Source, string> = {
  website: "SEO · Website",
  indiamart: "IndiaMART",
  linkedin: "LinkedIn",
  meta: "Meta Ads",
  youtube: "YouTube",
  referral: "Referral",
  manual: "Manual entry",
};
/** Source dot colour (Figma Chart collection, KPI/SourceChip). */
export const SOURCE_COLOR: Record<Source, string> = {
  website: "bg-series-3",
  indiamart: "bg-series-2",
  linkedin: "bg-series-1",
  meta: "bg-series-5",
  youtube: "bg-series-4",
  referral: "bg-series-other",
  manual: "bg-pace",
};
export const SOURCE_TOOL: Partial<Record<Source, string>> = {
  website: "SEO OS",
  linkedin: "LinkedIn OS",
  meta: "Meta Ads OS",
  youtube: "YouTube OS",
};

export const FOLLOW_UP_TYPES = ["call", "whatsapp", "email", "payment", "meeting", "other"] as const;
export type FollowUpType = (typeof FOLLOW_UP_TYPES)[number];
export const FOLLOW_UP_LABEL: Record<FollowUpType, string> = {
  call: "Call",
  whatsapp: "WhatsApp",
  email: "Email",
  payment: "Payment",
  meeting: "Meeting",
  other: "Other",
};

export const FOLLOW_UP_OUTCOMES = [
  "Talked, next step set",
  "No answer",
  "Asked to call later",
  "Won, payment due",
  "Not interested",
] as const;

export const APPOINTMENT_KINDS = ["meeting", "video_call", "phone_call"] as const;
export type AppointmentKind = (typeof APPOINTMENT_KINDS)[number];
export const APPOINTMENT_LABEL: Record<AppointmentKind, string> = {
  video_call: "Video call",
  phone_call: "Phone call",
  meeting: "Meeting",
};
export const OUTCOMES = ["won", "lost", "follow_up", "no_show"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const OUTCOME_LABEL: Record<Outcome, string> = {
  won: "Closed won",
  lost: "Closed lost",
  follow_up: "Follow-up needed",
  no_show: "No-show",
};
export const LOST_REASONS = ["Price", "Quality", "Delivery time", "Chose a competitor", "No requirement"] as const;

export const PAYMENT_METHODS = ["UPI", "Bank transfer", "Cash", "Card", "Cheque"] as const;

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger" | "sky" | "lime" | "ink";

// ---------------------------------------------------------------------------
// Money: Indian grouping and lakh / crore short forms (Figma: "₹3.42 L", "₹1.84 CR").
// ---------------------------------------------------------------------------
export function inr(n: number | null | undefined): string {
  if (Number(n) < 0) return `−${inr(-Number(n))}`;
  return `₹${Math.round(Number(n ?? 0)).toLocaleString("en-IN")}`;
}
/**
 * Reads an amount the way people type it: "80000", "80,000", "₹80,000", "80K", "1.5L",
 * "1.5 lakh", "2Cr", "2 crore", "1M". Returns null for an empty value and NaN when it can't be read.
 */
export function parseAmount(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return raw;
  const s = String(raw).toLowerCase().replace(/₹|rs\.?|inr|,|\s/g, "");
  if (!s) return null;
  const m = /^(\d+(?:\.\d+)?|\.\d+)(k|thousand|l|lac|lakh|lakhs|cr|crore|crores|m|mn|million)?$/.exec(s);
  if (!m) return NaN;
  const unit = m[2] ?? "";
  const mult = unit === "" ? 1 : unit.startsWith("k") || unit === "thousand" ? 1e3 : unit.startsWith("l") ? 1e5 : unit.startsWith("c") ? 1e7 : 1e6;
  return Math.round(Number(m[1]) * mult * 100) / 100;
}

export function inrShort(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  if (v < 0) return `−${inrShort(-v)}`;
  if (Math.abs(v) >= 1e7) return `₹${trim(v / 1e7)} Cr`;
  if (Math.abs(v) >= 1e5) return `₹${trim(v / 1e5)} L`;
  if (Math.abs(v) >= 1e3) return `₹${trim(v / 1e3)}K`;
  return inr(v);
}
function trim(x: number) {
  return x.toFixed(2).replace(/\.?0+$/, "");
}

// ---------------------------------------------------------------------------
// Dates: the team works in India time.
// ---------------------------------------------------------------------------
export const TZ = "Asia/Kolkata";
const IST_OFFSET_MIN = 330;

export function fmtDate(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-GB", { ...opts, timeZone: TZ });
}
export function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ });
}
export function fmtDateTime(iso: string) {
  return `${fmtDate(iso)}, ${fmtTime(iso)}`;
}
/** YYYY-MM-DD of an instant, in India time. */
export function istDay(ms: number) {
  return new Date(ms + IST_OFFSET_MIN * 60_000).toISOString().slice(0, 10);
}
/** Midnight (India time) of the day containing `ms`, as epoch ms. */
export function istMidnight(ms: number) {
  return Date.parse(`${istDay(ms)}T00:00:00+05:30`);
}
/** "YYYY-MM" of an instant, in India time. */
export function istMonth(ms: number) {
  return istDay(ms).slice(0, 7);
}
export function monthLabel(ym: string, style: "long" | "short" = "long") {
  return new Date(`${ym}-15T00:00:00Z`).toLocaleDateString("en-GB", { month: style, year: style === "long" ? "numeric" : undefined, timeZone: "UTC" });
}
/** Days left in the India-time month containing `now` (including today). */
export function daysLeftInMonth(now: number) {
  const [y, m] = istMonth(now).split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return last - Number(istDay(now).slice(8, 10)) + 1;
}

/** "2 h 10 min", "45 min", "3 days". */
export function durationText(ms: number) {
  const min = Math.max(1, Math.round(Math.abs(ms) / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? "" : "s"}`;
}

export function ago(iso: string, now: number) {
  const diff = now - Date.parse(iso);
  if (diff < 60_000) return "Just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} min ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} h ago`;
  if (diff < 2 * 86_400_000) return "Yesterday";
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} d ago`;
  return fmtDate(iso);
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : (parts[0]?.[1] ?? ""))).toUpperCase() || "?";
}
const AVATAR_TONES = ["sky", "rose", "lime", "sand", "cobalt"] as const;
export type AvatarTone = (typeof AVATAR_TONES)[number] | "ink";
export function avatarTone(seed: string): AvatarTone {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name;
}

export type MonthlyTargets = { leads?: number; appointments?: number; won?: number; value?: number; first_reply_min?: number; earnings?: number };
export function targetsFor(settings: Settings | null, ym: string): MonthlyTargets {
  const all = (settings?.monthly_targets ?? {}) as Record<string, MonthlyTargets>;
  return all[ym] ?? {};
}

/** Follow-up state at `now`: overdue / due today / upcoming / snoozed. */
export function followUpState(f: Pick<FollowUp, "due_at" | "status" | "snoozed_until">, now: number) {
  if (f.status !== "open") return "done" as const;
  if (f.snoozed_until && Date.parse(f.snoozed_until) > now) return "snoozed" as const;
  const due = Date.parse(f.due_at);
  if (due <= now) return "overdue" as const;
  if (istDay(due) === istDay(now)) return "today" as const;
  return "upcoming" as const;
}

/** Replace {{merge_fields}} in an email template. Unknown fields stay as typed. */
export function mergeTemplate(text: string, vars: Record<string, string>) {
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k: string) => (k in vars && vars[k] ? vars[k] : m));
}
