"use server";

// KPI Tracker server actions. Server actions are public POST endpoints: each one re-checks the
// caller (requireApproved / requireAdmin), validates input with zod, and writes through the
// caller's Supabase session so RLS applies a second time. Errors stay generic.

import { refresh } from "next/cache";
import { z } from "zod";
import { requireAdmin, requireApproved, type CurrentUser } from "@/lib/auth/dal";
import { allow } from "@/lib/auth/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { FOLLOW_UP_OUTCOMES, FOLLOW_UP_TYPES, APPOINTMENT_KINDS, OUTCOMES, SOURCES, STAGES, PAYMENT_METHODS, inr, parseAmount } from "@/lib/kpi/model";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

const fail = (error = "Something went wrong. Please try again.") => ({ ok: false as const, error });
const INVALID = "Please check the highlighted details and try again.";
/** First validation problem, named by field when zod only says "Invalid input". */
function issueText(error: z.ZodError): string {
  const i = error.issues[0];
  if (!i) return INVALID;
  if (!/^invalid/i.test(i.message)) return i.message;
  const key = String(i.path[0] ?? "");
  const label = key ? key.replace(/_at$/, " date").replace(/_id$/, "").replace(/_/g, " ") : "";
  return label ? `Check ${label}: that value isn't valid.` : INVALID;
}

async function gate(action: string, limit = 120): Promise<{ user: CurrentUser; supabase: Awaited<ReturnType<typeof createClient>> } | null> {
  const user = await requireApproved();
  if (!(await allow(`kpi:${action}`, [`user:${user.id}`], limit, 60_000))) return null;
  return { user, supabase: await createClient() };
}

const uuid = z.uuid();
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));
const iso = z.iso.datetime({ offset: true });
const AMOUNT_HINT = "Type a number, like 80000, 80K, 1.5L or 2Cr";
/** Optional amount: "" or missing → null; accepts 80K / 1.5L / 2Cr / ₹80,000 (see parseAmount). */
const money = (label = "Expected value") =>
  z.preprocess(
    (v) => parseAmount(v),
    z.number({ error: `${label}: ${AMOUNT_HINT}` }).min(0, `${label} can't be negative`).max(1e12, `${label} is too large`).nullable(),
  );
/** Required amount for payments. */
const amount = (missing: string) =>
  z.preprocess((v) => parseAmount(v), z.number({ error: (i) => (i.input === null ? missing : `Amount: ${AMOUNT_HINT}`) }).positive(missing).max(1e12, "Amount is too large"));

async function activity(
  supabase: Awaited<ReturnType<typeof createClient>>,
  leadId: string,
  kind: string,
  body: string | null,
  meta: Record<string, unknown> = {},
  mentions: string[] = [],
) {
  await supabase.from("kpi_activities").insert({ lead_id: leadId, kind, body, meta: meta as never, mentions });
}

// ---------------------------------------------------------------------------
// Leads
// ---------------------------------------------------------------------------
const leadSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(120),
  phone: optText(40),
  email: z.union([z.literal(""), z.email().max(254)]).optional().transform((v) => (v ? v : null)),
  company: optText(160),
  title: optText(160),
  location: optText(160),
  website: optText(300),
  source: z.enum(SOURCES).default("manual"),
  source_detail: optText(300),
  service: optText(120),
  expected_value: money().optional().transform((v) => v ?? null),
  owner_id: z.union([z.literal(""), uuid]).optional().transform((v) => (v ? v : null)),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  note: optText(4000),
  follow_up_at: z.union([z.literal(""), iso]).optional().transform((v) => (v ? v : null)),
  follow_up_type: z.enum(FOLLOW_UP_TYPES).default("call"),
  force: z.boolean().default(false),
  // Optional payment section (Figma "KPI · 31 Add lead · payment").
  paid_amount: money("Amount paid").optional().transform((v) => v ?? null),
  paid_on: z.union([z.literal(""), z.iso.date({ error: "Paid on: pick a date" })]).optional().transform((v) => (v ? v : null)),
  next_amount: money("Next payment").optional().transform((v) => v ?? null),
  next_due: z.union([z.literal(""), z.iso.date({ error: "Next due date: pick a date" })]).optional().transform((v) => (v ? v : null)),
});
export type LeadInput = z.input<typeof leadSchema>;

export async function createLeadAction(input: LeadInput): Promise<ActionResult<{ id: string }> & { duplicate?: { id: string; name: string; source: string; created_at: string } }> {
  const g = await gate("lead-create", 60);
  if (!g) return fail("Too many requests. Wait a minute and try again.");
  const parsed = leadSchema.safeParse(input);
  if (!parsed.success) return fail(issueText(parsed.error));
  const v = parsed.data;
  if (!v.phone && !v.email) return fail("Add a phone number or an email so the team can reach them.");
  if (v.paid_amount && !v.paid_on) return fail("Add the date the payment was made.");
  if (v.next_amount && !v.next_due) return fail("Add the next payment's due date.");
  if (v.next_due && !v.next_amount) return fail("Add the next payment amount.");

  if (v.phone && !v.force) {
    const digits = v.phone.replace(/\D/g, "").slice(-10);
    if (digits.length >= 8) {
      const { data: dup } = await g.supabase.from("kpi_leads").select("id,name,source,created_at,phone").ilike("phone", `%${digits.slice(-8)}%`).limit(5);
      const match = dup?.find((d) => (d.phone ?? "").replace(/\D/g, "").endsWith(digits.slice(-8)));
      if (match) return { ok: false, error: "duplicate", duplicate: { id: match.id, name: match.name, source: match.source, created_at: match.created_at } };
    }
  }

  const { data, error } = await g.supabase
    .from("kpi_leads")
    .insert({
      name: v.name,
      phone: v.phone,
      email: v.email,
      company: v.company,
      title: v.title,
      location: v.location,
      website: v.website,
      source: v.source,
      source_detail: v.source_detail,
      service: v.service,
      expected_value: v.expected_value,
      owner_id: v.owner_id ?? g.user.id,
      tags: [...new Set(v.tags)],
    })
    .select("id")
    .single();
  if (error || !data) return fail();
  await activity(g.supabase, data.id, "created", null, { source: v.source });
  if (v.note) await activity(g.supabase, data.id, "note", v.note);
  if (v.follow_up_at) {
    await g.supabase.from("kpi_follow_ups").insert({
      lead_id: data.id,
      owner_id: v.owner_id ?? g.user.id,
      type: v.follow_up_type,
      title: `First ${v.follow_up_type === "call" ? "call" : v.follow_up_type} with ${v.name}`,
      due_at: v.follow_up_at,
    });
  }
  const owner = v.owner_id ?? g.user.id;
  if (v.paid_amount && v.paid_on) {
    await g.supabase.from("kpi_payments").insert({ lead_id: data.id, owner_id: owner, service: v.service, amount: v.paid_amount, status: "received", received_at: v.paid_on });
    await activity(g.supabase, data.id, "payment", `Payment received: ${inr(v.paid_amount)}`, { received: true });
    await g.supabase.from("kpi_leads").update({ stage: "won" }).eq("id", data.id);
  }
  if (v.next_amount && v.next_due) {
    await g.supabase.from("kpi_payments").insert({ lead_id: data.id, owner_id: owner, service: v.service, amount: v.next_amount, due_date: v.next_due });
    await activity(g.supabase, data.id, "payment", `Payment promised: ${inr(v.next_amount)}, due ${v.next_due}`, { promised: true });
    await g.supabase.from("kpi_follow_ups").insert({
      lead_id: data.id,
      owner_id: owner,
      type: "payment",
      title: `Collect ${inr(v.next_amount)}${v.service ? ` for ${v.service}` : ""}`,
      due_at: `${v.next_due}T09:00:00+05:30`,
    });
  }
  refresh();
  return { ok: true, data: { id: data.id } };
}

const leadPatchSchema = z.object({
  id: uuid,
  owner_id: z.union([uuid, z.null()]).optional(),
  stage: z.enum(STAGES).optional(),
  expected_value: money().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  lost_reason: z.string().trim().max(300).optional(),
  name: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.union([z.literal(""), z.email().max(254)]).optional(),
  company: z.string().trim().max(160).optional(),
  service: z.string().trim().max(120).optional(),
  note: z.string().trim().max(4000).optional(),
});
export type LeadPatch = z.input<typeof leadPatchSchema>;

export async function updateLeadAction(input: LeadPatch): Promise<ActionResult> {
  const g = await gate("lead-update");
  if (!g) return fail("Too many requests. Wait a minute and try again.");
  const parsed = leadPatchSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID);
  const { id, note, ...patch } = parsed.data;

  const { data: before } = await g.supabase.from("kpi_leads").select("stage,owner_id").eq("id", id).maybeSingle();
  if (!before) return fail("This lead no longer exists.");

  if (patch.stage === "lost" && before.stage !== "lost" && !patch.lost_reason) {
    const { data: s } = await g.supabase.from("kpi_settings").select("require_close_reason").eq("id", 1).maybeSingle();
    if (s?.require_close_reason) return fail("Pick a reason for losing this deal.");
  }

  const update: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(patch)) if (val !== undefined) update[k] = k === "email" && val === "" ? null : val;
  if (patch.tags) update.tags = [...new Set(patch.tags)];
  if (Object.keys(update).length) {
    const { error } = await g.supabase.from("kpi_leads").update(update as never).eq("id", id);
    if (error) return fail();
  }
  if (patch.stage && patch.stage !== before.stage) {
    await activity(g.supabase, id, "stage", note || null, { from: before.stage, to: patch.stage, reason: patch.lost_reason ?? null });
  } else if (note) {
    await activity(g.supabase, id, "note", note);
  }
  if (patch.owner_id !== undefined && patch.owner_id !== before.owner_id) {
    await activity(g.supabase, id, "stage", null, { owner_from: before.owner_id, owner_to: patch.owner_id });
  }
  refresh();
  return { ok: true };
}

const bulkSchema = z.object({
  ids: z.array(uuid).min(1).max(500),
  op: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("owner"), owner_id: z.union([uuid, z.null()]) }),
    z.object({ kind: z.literal("stage"), stage: z.enum(STAGES) }),
    z.object({ kind: z.literal("tag"), tag: z.string().trim().min(1).max(40) }),
    z.object({ kind: z.literal("follow_up"), due_at: iso, type: z.enum(FOLLOW_UP_TYPES), title: z.string().trim().min(1).max(300) }),
    z.object({ kind: z.literal("delete") }),
  ]),
});
export type BulkInput = z.input<typeof bulkSchema>;

export async function bulkLeadsAction(input: BulkInput): Promise<ActionResult<{ count: number }>> {
  const g = await gate("lead-bulk", 20);
  if (!g) return fail("Too many requests. Wait a minute and try again.");
  const parsed = bulkSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID);
  const { ids, op } = parsed.data;

  if (op.kind === "delete") {
    if (g.user.profile.role !== "admin") return fail("Only admins can delete leads.");
    const { error } = await g.supabase.from("kpi_leads").delete().in("id", ids);
    if (error) return fail();
  } else if (op.kind === "owner") {
    const { error } = await g.supabase.from("kpi_leads").update({ owner_id: op.owner_id }).in("id", ids);
    if (error) return fail();
  } else if (op.kind === "stage") {
    if (op.stage === "lost") return fail("Close lost deals one by one so each gets a reason.");
    const { error } = await g.supabase.from("kpi_leads").update({ stage: op.stage }).in("id", ids);
    if (error) return fail();
    await g.supabase.from("kpi_activities").insert(ids.map((id) => ({ lead_id: id, kind: "stage", meta: { to: op.stage, bulk: true } })));
  } else if (op.kind === "tag") {
    const { data } = await g.supabase.from("kpi_leads").select("id,tags").in("id", ids);
    for (const l of data ?? []) {
      if (!l.tags.includes(op.tag) && l.tags.length < 20) await g.supabase.from("kpi_leads").update({ tags: [...l.tags, op.tag] }).eq("id", l.id);
    }
  } else if (op.kind === "follow_up") {
    const { data } = await g.supabase.from("kpi_leads").select("id,owner_id").in("id", ids);
    const rows = (data ?? []).map((l) => ({ lead_id: l.id, owner_id: l.owner_id ?? g.user.id, type: op.type, title: op.title, due_at: op.due_at }));
    if (rows.length) {
      const { error } = await g.supabase.from("kpi_follow_ups").insert(rows);
      if (error) return fail();
    }
  }
  refresh();
  return { ok: true, data: { count: ids.length } };
}

const importSchema = z.object({
  rows: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        phone: z.string().trim().max(40).optional(),
        email: z.string().trim().max(254).optional(),
        company: z.string().trim().max(160).optional(),
        source: z.string().trim().max(40).optional(),
        service: z.string().trim().max(120).optional(),
      }),
    )
    .min(1)
    .max(500),
});

export async function importLeadsAction(input: z.input<typeof importSchema>): Promise<ActionResult<{ added: number; skipped: number }>> {
  const g = await gate("lead-import", 5);
  if (!g) return fail("Too many requests. Wait a minute and try again.");
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return fail("The file has rows we can't read. Each row needs a name (max 500 rows).");
  const srcOf = (s?: string) => {
    const k = (s ?? "").toLowerCase();
    return (SOURCES.find((x) => k.includes(x)) ?? (k.includes("seo") || k.includes("web") ? "website" : k.includes("facebook") || k.includes("instagram") ? "meta" : "manual")) as (typeof SOURCES)[number];
  };
  const rows = parsed.data.rows
    .filter((r) => r.phone || (r.email && z.email().safeParse(r.email).success))
    .map((r) => ({
      name: r.name,
      phone: r.phone || null,
      email: r.email && z.email().safeParse(r.email).success ? r.email : null,
      company: r.company || null,
      service: r.service || null,
      source: srcOf(r.source),
      owner_id: g.user.id,
    }));
  if (!rows.length) return fail("No rows had a phone number or a valid email.");
  const { data, error } = await g.supabase.from("kpi_leads").insert(rows).select("id");
  if (error) return fail();
  if (data?.length) await g.supabase.from("kpi_activities").insert(data.map((d) => ({ lead_id: d.id, kind: "created", meta: { import: true } })));
  refresh();
  return { ok: true, data: { added: data?.length ?? 0, skipped: parsed.data.rows.length - rows.length } };
}

// ---------------------------------------------------------------------------
// Notes, comments, calls, emails
// ---------------------------------------------------------------------------
const activitySchema = z.object({
  leadId: uuid,
  kind: z.enum(["note", "comment", "call", "whatsapp", "email", "meeting", "quote"]),
  body: z.string().trim().min(1, "Write something first").max(4000),
  mentions: z.array(uuid).max(20).default([]),
  /** Saving a note on an overdue lead logs its overdue follow-ups (quick view rule). */
  closeOverdue: z.boolean().default(false),
});

export async function addActivityAction(input: z.input<typeof activitySchema>): Promise<ActionResult> {
  const g = await gate("activity", 120);
  if (!g) return fail("Too many requests. Wait a minute and try again.");
  const parsed = activitySchema.safeParse(input);
  if (!parsed.success) return fail(issueText(parsed.error));
  const v = parsed.data;
  const { error } = await g.supabase
    .from("kpi_activities")
    .insert({ lead_id: v.leadId, kind: v.kind, body: v.body, mentions: v.kind === "comment" ? [...new Set(v.mentions)] : [] });
  if (error) return fail();
  if (v.closeOverdue && v.kind !== "comment") {
    await g.supabase
      .from("kpi_follow_ups")
      .update({ status: "done", completed_at: new Date().toISOString(), completed_by: g.user.id, outcome: "Note added", comment: v.body })
      .eq("lead_id", v.leadId)
      .eq("status", "open")
      .lte("due_at", new Date().toISOString());
  }
  refresh();
  return { ok: true };
}

const emailSchema = z.object({
  leadId: uuid,
  to: z.email().max(254),
  subject: z.string().trim().min(1, "Add a subject").max(200),
  body: z.string().trim().min(1, "Write a message").max(5000),
  template: z.string().max(80).optional(),
  followUpDays: z.number().int().min(0).max(30).default(0),
});

/** Logs an email (sent from the user's own mail app) on the lead and, optionally, a no-reply follow-up. */
export async function logEmailAction(input: z.input<typeof emailSchema>): Promise<ActionResult> {
  const g = await gate("email", 60);
  if (!g) return fail("Too many requests. Wait a minute and try again.");
  const parsed = emailSchema.safeParse(input);
  if (!parsed.success) return fail(issueText(parsed.error));
  const v = parsed.data;
  await activity(g.supabase, v.leadId, "email", `Subject: ${v.subject}\n\n${v.body}`.slice(0, 4000), { to: v.to, template: v.template ?? null });
  if (v.followUpDays > 0) {
    await g.supabase.from("kpi_follow_ups").insert({
      lead_id: v.leadId,
      owner_id: g.user.id,
      type: "email",
      title: `No reply to “${v.subject.slice(0, 120)}”: follow up`,
      due_at: new Date(Date.now() + v.followUpDays * 86_400_000).toISOString(),
    });
  }
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Follow-ups
// ---------------------------------------------------------------------------
const followUpSchema = z.object({
  leadId: uuid,
  type: z.enum(FOLLOW_UP_TYPES),
  title: z.string().trim().min(1, "Say what needs doing").max(300),
  due_at: iso,
  owner_id: z.union([z.literal(""), uuid]).optional().transform((v) => (v ? v : null)),
});

export async function createFollowUpAction(input: z.input<typeof followUpSchema>): Promise<ActionResult> {
  const g = await gate("follow-up", 60);
  if (!g) return fail("Too many requests. Wait a minute and try again.");
  const parsed = followUpSchema.safeParse(input);
  if (!parsed.success) return fail(issueText(parsed.error));
  const v = parsed.data;
  const { error } = await g.supabase.from("kpi_follow_ups").insert({ lead_id: v.leadId, type: v.type, title: v.title, due_at: v.due_at, owner_id: v.owner_id ?? g.user.id });
  if (error) return fail();
  await activity(g.supabase, v.leadId, "follow_up", v.title, { due_at: v.due_at, type: v.type, scheduled: true });
  refresh();
  return { ok: true };
}

const logSchema = z.object({
  id: uuid,
  outcome: z.enum(FOLLOW_UP_OUTCOMES),
  comment: z.string().trim().min(3, "Add a short comment so the team knows what happened").max(4000),
  next_at: z.union([z.literal(""), iso]).optional().transform((v) => (v ? v : null)),
  next_type: z.enum(FOLLOW_UP_TYPES).default("call"),
  expected_value: money().optional().transform((v) => v ?? null),
  stage: z.union([z.literal(""), z.enum(STAGES)]).optional().transform((v) => (v ? v : null)),
});
export type LogFollowUpInput = z.input<typeof logSchema>;

/** Logs what happened. This is what stops the lead's repeating reminder. */
export async function logFollowUpAction(input: LogFollowUpInput): Promise<ActionResult> {
  const g = await gate("follow-up-log", 60);
  if (!g) return fail("Too many requests. Wait a minute and try again.");
  const parsed = logSchema.safeParse(input);
  if (!parsed.success) return fail(issueText(parsed.error));
  const v = parsed.data;
  const { data: f } = await g.supabase.from("kpi_follow_ups").select("*").eq("id", v.id).maybeSingle();
  if (!f) return fail("This follow-up no longer exists.");
  if (f.status !== "open") return fail("This follow-up is already logged.");

  const { error } = await g.supabase
    .from("kpi_follow_ups")
    .update({ status: "done", outcome: v.outcome, comment: v.comment, completed_at: new Date().toISOString(), completed_by: g.user.id, snoozed_until: null })
    .eq("id", v.id);
  if (error) return fail();
  await activity(g.supabase, f.lead_id, f.type === "whatsapp" ? "whatsapp" : f.type === "email" ? "email" : f.type === "meeting" ? "meeting" : "follow_up", v.comment, {
    outcome: v.outcome,
    follow_up: f.title,
  });

  const leadPatch: Record<string, unknown> = {};
  if (v.expected_value !== null) leadPatch.expected_value = v.expected_value;
  if (v.stage) leadPatch.stage = v.stage;
  else if (v.outcome === "Won, payment due") leadPatch.stage = "won";
  else if (v.outcome === "Not interested") leadPatch.stage = "lost";
  if (leadPatch.stage === "lost") leadPatch.lost_reason = "No requirement";
  if (Object.keys(leadPatch).length) await g.supabase.from("kpi_leads").update(leadPatch as never).eq("id", f.lead_id);

  if (v.next_at) {
    await g.supabase.from("kpi_follow_ups").insert({
      lead_id: f.lead_id,
      owner_id: f.owner_id ?? g.user.id,
      type: v.next_type,
      title: v.next_type === "payment" ? `Collect payment: ${f.title}` : `Next step after: ${v.outcome.toLowerCase()}`,
      due_at: v.next_at,
    });
  }
  refresh();
  return { ok: true };
}

const snoozeSchema = z.object({ id: uuid, minutes: z.number().int().min(5).max(60 * 24 * 14).optional(), until: iso.optional() });

export async function snoozeFollowUpAction(input: z.input<typeof snoozeSchema>): Promise<ActionResult> {
  const g = await gate("follow-up-snooze", 60);
  if (!g) return fail("Too many requests. Wait a minute and try again.");
  const parsed = snoozeSchema.safeParse(input);
  if (!parsed.success || (!parsed.data.minutes && !parsed.data.until)) return fail(INVALID);
  const v = parsed.data;
  const until = v.until ?? new Date(Date.now() + (v.minutes ?? 30) * 60_000).toISOString();
  const { data: f } = await g.supabase.from("kpi_follow_ups").select("snooze_count,status").eq("id", v.id).maybeSingle();
  if (!f || f.status !== "open") return fail("This follow-up is already logged.");
  const { error } = await g.supabase.from("kpi_follow_ups").update({ snoozed_until: until, snooze_count: f.snooze_count + 1 }).eq("id", v.id);
  if (error) return fail();
  refresh();
  return { ok: true };
}

export type DueReminder = {
  id: string;
  leadId: string;
  leadName: string;
  phone: string | null;
  title: string;
  type: string;
  dueAt: string;
  lastNote: string | null;
};

/** Polled by the reminder pop-up: the caller's overdue, un-snoozed follow-ups + reminder rules. */
export async function dueRemindersAction(): Promise<{ reminders: DueReminder[]; intervalMin: number; sound: boolean; browser: boolean; quiet: [string, string] } | null> {
  const user = await requireApproved();
  if (!(await allow("kpi:reminders", [`user:${user.id}`], 30, 60_000))) return null;
  const supabase = await createClient();
  const { data: s } = await supabase.from("kpi_settings").select("reminder_interval_min,remind_offset_min,sound,browser_notify,quiet_start,quiet_end").eq("id", 1).maybeSingle();
  const offset = s?.remind_offset_min ?? 0;
  const now = new Date();
  const dueBefore = new Date(now.getTime() - offset * 60_000).toISOString();
  const { data: rows } = await supabase
    .from("kpi_follow_ups")
    .select("id,lead_id,title,type,due_at,snoozed_until,owner_id,created_by")
    .eq("status", "open")
    .lte("due_at", dueBefore)
    .or(`owner_id.eq.${user.id},and(owner_id.is.null,created_by.eq.${user.id})`)
    .order("due_at", { ascending: true })
    .limit(20);
  const active = (rows ?? []).filter((r) => !r.snoozed_until || Date.parse(r.snoozed_until) <= now.getTime());
  const leadIds = [...new Set(active.map((r) => r.lead_id))];
  const [{ data: leads }, { data: notes }] = await Promise.all([
    leadIds.length ? supabase.from("kpi_leads").select("id,name,phone").in("id", leadIds) : Promise.resolve({ data: [] as { id: string; name: string; phone: string | null }[] }),
    leadIds.length
      ? supabase.from("kpi_activities").select("lead_id,body,created_at").in("lead_id", leadIds).in("kind", ["note", "comment", "call", "follow_up"]).order("created_at", { ascending: false }).limit(60)
      : Promise.resolve({ data: [] as { lead_id: string; body: string | null; created_at: string }[] }),
  ]);
  const reminders = active.map((r) => {
    const lead = leads?.find((l) => l.id === r.lead_id);
    const note = notes?.find((n) => n.lead_id === r.lead_id && n.body);
    return { id: r.id, leadId: r.lead_id, leadName: lead?.name ?? "Lead", phone: lead?.phone ?? null, title: r.title, type: r.type, dueAt: r.due_at, lastNote: note?.body?.slice(0, 160) ?? null };
  });
  return {
    reminders,
    intervalMin: s?.reminder_interval_min ?? 5,
    sound: s?.sound ?? true,
    browser: s?.browser_notify ?? true,
    quiet: [String(s?.quiet_start ?? "21:00").slice(0, 5), String(s?.quiet_end ?? "09:00").slice(0, 5)],
  };
}

// ---------------------------------------------------------------------------
// Payments (earnings)
// ---------------------------------------------------------------------------
const paymentSchema = z.object({
  leadId: uuid,
  amount: amount("Enter an amount"),
  due_date: z.union([z.literal(""), z.iso.date()]).optional().transform((v) => (v ? v : null)),
  service: optText(120),
  owner_id: z.union([z.literal(""), uuid]).optional().transform((v) => (v ? v : null)),
  remind: z.boolean().default(true),
});

export async function createPaymentAction(input: z.input<typeof paymentSchema>): Promise<ActionResult> {
  const g = await gate("payment", 60);
  if (!g) return fail("Too many requests. Wait a minute and try again.");
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return fail(issueText(parsed.error));
  const v = parsed.data;
  const { error } = await g.supabase.from("kpi_payments").insert({ lead_id: v.leadId, amount: v.amount, due_date: v.due_date, service: v.service, owner_id: v.owner_id ?? g.user.id });
  if (error) return fail();
  await activity(g.supabase, v.leadId, "payment", `Payment promised: ${inr(v.amount)}${v.due_date ? `, due ${v.due_date}` : ""}`, { promised: true });
  if (v.remind && v.due_date) {
    await g.supabase.from("kpi_follow_ups").insert({
      lead_id: v.leadId,
      owner_id: v.owner_id ?? g.user.id,
      type: "payment",
      title: `Collect ${inr(v.amount)}${v.service ? ` for ${v.service}` : ""}`,
      due_at: `${v.due_date}T09:00:00+05:30`,
    });
  }
  refresh();
  return { ok: true };
}

const recordSchema = z.object({
  paymentId: z.union([z.literal(""), uuid]).optional().transform((v) => (v ? v : null)),
  leadId: uuid,
  amount: amount("Enter the amount received"),
  received_at: z.iso.date(),
  method: z.enum(PAYMENT_METHODS).default("UPI"),
  reference: optText(120),
  note: optText(2000),
  full: z.boolean().default(true),
  rest_due: z.union([z.literal(""), z.iso.date()]).optional().transform((v) => (v ? v : null)),
});
export type RecordPaymentInput = z.input<typeof recordSchema>;

export async function recordPaymentAction(input: RecordPaymentInput): Promise<ActionResult> {
  const g = await gate("payment-record", 60);
  if (!g) return fail("Too many requests. Wait a minute and try again.");
  const parsed = recordSchema.safeParse(input);
  if (!parsed.success) return fail(issueText(parsed.error));
  const v = parsed.data;
  const base = { status: "received" as const, received_at: v.received_at, method: v.method, reference: v.reference, note: v.note };

  let service: string | null = null;
  if (v.paymentId) {
    const { data: p } = await g.supabase.from("kpi_payments").select("*").eq("id", v.paymentId).maybeSingle();
    if (!p) return fail("This payment no longer exists.");
    service = p.service;
    const rest = Number(p.amount) - v.amount;
    const { error } = await g.supabase.from("kpi_payments").update({ ...base, amount: v.amount }).eq("id", p.id);
    if (error) return fail();
    if (!v.full && rest > 0) {
      await g.supabase.from("kpi_payments").insert({ lead_id: p.lead_id, owner_id: p.owner_id, service: p.service, amount: rest, due_date: v.rest_due ?? p.due_date });
    }
  } else {
    const { error } = await g.supabase.from("kpi_payments").insert({ ...base, lead_id: v.leadId, amount: v.amount, owner_id: g.user.id });
    if (error) return fail();
  }
  await activity(g.supabase, v.leadId, "payment", `Payment received: ${inr(v.amount)} by ${v.method}${service ? ` for ${service}` : ""}`, { received: true });
  await g.supabase.from("kpi_leads").update({ stage: "won" }).eq("id", v.leadId).neq("stage", "won");
  if (v.full) {
    await g.supabase
      .from("kpi_follow_ups")
      .update({ status: "done", outcome: "Payment received", comment: `${inr(v.amount)} received`, completed_at: new Date().toISOString(), completed_by: g.user.id })
      .eq("lead_id", v.leadId)
      .eq("type", "payment")
      .eq("status", "open");
  }
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Appointments
// ---------------------------------------------------------------------------
const bookSchema = z.object({
  leadId: uuid,
  kind: z.enum(APPOINTMENT_KINDS),
  starts_at: iso,
  duration_min: z.coerce.number().int().min(5).max(600).default(60),
  location: optText(200),
  host_id: z.union([z.literal(""), uuid]).optional().transform((v) => (v ? v : null)),
  remind_lead: z.boolean().default(true),
});

export async function bookAppointmentAction(input: z.input<typeof bookSchema>): Promise<ActionResult> {
  const g = await gate("appointment", 60);
  if (!g) return fail("Too many requests. Wait a minute and try again.");
  const parsed = bookSchema.safeParse(input);
  if (!parsed.success) return fail(issueText(parsed.error));
  const v = parsed.data;
  const { error } = await g.supabase.from("kpi_appointments").insert({ lead_id: v.leadId, kind: v.kind, starts_at: v.starts_at, duration_min: v.duration_min, location: v.location, host_id: v.host_id ?? g.user.id, remind_lead: v.remind_lead });
  if (error) return fail();
  await g.supabase.from("kpi_leads").update({ stage: "appointment" }).eq("id", v.leadId).in("stage", ["new", "contacted"]);
  await activity(g.supabase, v.leadId, "appointment", null, { kind: v.kind, starts_at: v.starts_at, booked: true });
  refresh();
  return { ok: true };
}

const outcomeSchema = z.object({
  id: uuid,
  outcome: z.enum(OUTCOMES),
  note: z.string().trim().min(3, "Say how it went").max(4000),
  expected_value: money().optional().transform((v) => v ?? null),
  lost_reason: optText(120),
  next_step: optText(200),
  next_step_date: z.union([z.literal(""), z.iso.date()]).optional().transform((v) => (v ? v : null)),
});
export type OutcomeInput = z.input<typeof outcomeSchema>;

export async function logAppointmentOutcomeAction(input: OutcomeInput): Promise<ActionResult> {
  const g = await gate("appointment-outcome", 60);
  if (!g) return fail("Too many requests. Wait a minute and try again.");
  const parsed = outcomeSchema.safeParse(input);
  if (!parsed.success) return fail(issueText(parsed.error));
  const v = parsed.data;
  if (v.outcome === "lost" && !v.lost_reason) return fail("Pick why the deal was lost.");
  if (v.outcome === "won" && !v.expected_value) return fail("Closed won needs the order value.");
  const { data: a } = await g.supabase.from("kpi_appointments").select("*").eq("id", v.id).maybeSingle();
  if (!a) return fail("This appointment no longer exists.");
  const { error } = await g.supabase
    .from("kpi_appointments")
    .update({ outcome: v.outcome, outcome_note: v.note, expected_value: v.expected_value, lost_reason: v.lost_reason, next_step: v.next_step, next_step_date: v.next_step_date })
    .eq("id", v.id);
  if (error) return fail();
  const stage = v.outcome === "won" ? "won" : v.outcome === "lost" ? "lost" : null;
  const patch: Record<string, unknown> = {};
  if (stage) patch.stage = stage;
  if (v.expected_value) patch.expected_value = v.expected_value;
  if (v.lost_reason) patch.lost_reason = v.lost_reason;
  if (Object.keys(patch).length) await g.supabase.from("kpi_leads").update(patch as never).eq("id", a.lead_id);
  await activity(g.supabase, a.lead_id, "meeting", v.note, { outcome: v.outcome, appointment: a.id });
  if (v.outcome === "follow_up" && v.next_step_date) {
    await g.supabase.from("kpi_follow_ups").insert({ lead_id: a.lead_id, owner_id: a.host_id ?? g.user.id, type: "call", title: v.next_step ?? "Follow up after the meeting", due_at: `${v.next_step_date}T10:00:00+05:30` });
  }
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Settings, templates, notifications
// ---------------------------------------------------------------------------
const targetsSchema = z.record(
  z.string().regex(/^\d{4}-\d{2}$/),
  z.object({
    leads: z.number().int().min(0).max(1e6).optional(),
    appointments: z.number().int().min(0).max(1e6).optional(),
    won: z.number().int().min(0).max(1e6).optional(),
    value: z.number().min(0).max(1e12).optional(),
    earnings: z.number().min(0).max(1e12).optional(),
    first_reply_min: z.number().int().min(0).max(10_000).optional(),
  }),
);
const settingsSchema = z
  .object({
    reminder_interval_min: z.union([z.literal(2), z.literal(5), z.literal(10), z.literal(15)]),
    remind_offset_min: z.union([z.literal(-10), z.literal(0), z.literal(5)]),
    quiet_start: z.string().regex(/^\d{2}:\d{2}$/),
    quiet_end: z.string().regex(/^\d{2}:\d{2}$/),
    sound: z.boolean(),
    browser_notify: z.boolean(),
    whatsapp_owner: z.boolean(),
    notify_admin: z.boolean(),
    pay_remind_owner: z.boolean(),
    pay_email_client: z.boolean(),
    require_visit_notes: z.boolean(),
    require_close_reason: z.boolean(),
    remind_missing_outcome: z.boolean(),
    round_robin: z.boolean(),
    merge_duplicates: z.boolean(),
    whatsapp_autoreply: z.boolean(),
    track_opens: z.boolean(),
    auto_follow_up_days: z.number().int().min(0).max(30),
    signature: z.string().trim().max(500),
    monthly_targets: targetsSchema,
  })
  .partial();
export type SettingsInput = z.input<typeof settingsSchema>;

export async function updateSettingsAction(input: SettingsInput): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!(await allow("kpi:settings", [`user:${admin.id}`], 30, 60_000))) return fail("Too many requests. Wait a minute and try again.");
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return fail(INVALID);
  const supabase = await createClient();
  let patch: Record<string, unknown> = { ...parsed.data, updated_at: new Date().toISOString(), updated_by: admin.id };
  if (parsed.data.monthly_targets) {
    const { data: cur } = await supabase.from("kpi_settings").select("monthly_targets").eq("id", 1).maybeSingle();
    patch = { ...patch, monthly_targets: { ...((cur?.monthly_targets as object) ?? {}), ...parsed.data.monthly_targets } };
  }
  const { error } = await supabase.from("kpi_settings").update(patch as never).eq("id", 1);
  if (error) return fail();
  refresh();
  return { ok: true };
}

const templateSchema = z.object({
  id: z.union([z.literal(""), uuid]).optional().transform((v) => (v ? v : null)),
  name: z.string().trim().min(1, "Name the template").max(80),
  subject: z.string().trim().min(1, "Add a subject").max(200),
  body: z.string().trim().min(1, "Write the message").max(5000),
  used_for: z.enum(["payment", "follow_up", "appointment", "new_lead", "other"]).default("follow_up"),
});

export async function saveTemplateAction(input: z.input<typeof templateSchema>): Promise<ActionResult> {
  const g = await gate("template", 30);
  if (!g) return fail("Too many requests. Wait a minute and try again.");
  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) return fail(issueText(parsed.error));
  const { id, ...v } = parsed.data;
  const { error } = id ? await g.supabase.from("kpi_email_templates").update(v).eq("id", id) : await g.supabase.from("kpi_email_templates").insert(v);
  if (error) return fail("Only the person who made a template (or an admin) can change it.");
  refresh();
  return { ok: true };
}

export async function deleteTemplateAction(id: string): Promise<ActionResult> {
  const g = await gate("template", 30);
  if (!g || !uuid.safeParse(id).success) return fail(INVALID);
  const { error } = await g.supabase.from("kpi_email_templates").delete().eq("id", id);
  if (error) return fail();
  refresh();
  return { ok: true };
}

export async function markNotificationsReadAction(): Promise<ActionResult> {
  const g = await gate("notifications", 30);
  if (!g) return fail();
  await g.supabase.from("kpi_notifications").update({ read_at: new Date().toISOString() }).eq("user_id", g.user.id).is("read_at", null);
  refresh();
  return { ok: true };
}

export async function deleteLeadAction(id: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(id).success) return fail(INVALID);
  if (!(await allow("kpi:lead-delete", [`user:${admin.id}`], 30, 60_000))) return fail();
  const supabase = await createClient();
  const { error } = await supabase.from("kpi_leads").delete().eq("id", id);
  if (error) return fail();
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Header search: leads by name, company, email or phone
// ---------------------------------------------------------------------------
export type LeadHit = { id: string; name: string; meta: string };

export async function searchLeadsAction(query: string): Promise<LeadHit[]> {
  const g = await gate("lead-search", 120);
  if (!g) return [];
  // Letters, digits, spaces, @ . + - ' only: nothing that can change the PostgREST filter.
  const q = String(query ?? "").replace(/[^\p{L}\p{N}\s@.+'-]/gu, " ").trim().slice(0, 60);
  if (q.length < 2) return [];
  const like = `*${q.replace(/\s+/g, "*")}*`;
  const digits = q.replace(/\D/g, "");
  const ors = [`name.ilike.${like}`, `company.ilike.${like}`, `email.ilike.${like}`];
  if (digits.length >= 3) ors.push(`phone.ilike.*${digits}*`);
  const { data } = await g.supabase.from("kpi_leads").select("id,name,company,phone,email").or(ors.join(",")).order("updated_at", { ascending: false }).limit(6);
  return (data ?? []).map((l) => ({ id: l.id, name: l.name, meta: l.company || l.phone || l.email || "Lead" }));
}

// ---------------------------------------------------------------------------
// Goals & plans (admins only, like Settings → Targets)
// ---------------------------------------------------------------------------
const day = z.iso.date({ error: "Pick a date" });
const count = (label: string) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? 0 : typeof v === "string" ? Number(v.replace(/,/g, "")) : v),
    z.number({ error: `${label}: type a whole number` }).int(`${label}: type a whole number`).min(0, `${label} can't be negative`).max(1_000_000, `${label} is too large`),
  );
const planSchema = z
  .object({
    id: z.union([z.literal(""), uuid]).optional().transform((v) => (v ? v : null)),
    name: z.string().trim().min(1, "Give the plan a name").max(120, "Plan name is too long"),
    period: z.enum(["month", "quarter", "year", "custom"]),
    starts_on: day,
    ends_on: day,
    sales_goal: money("Sales amount").transform((v) => v ?? 0),
    appointments_goal: count("Appointments goal"),
    deals_goal: count("Sales goal"),
    ads_spend: money("Ads spend").transform((v) => v ?? 0),
    other_spends: z
      .array(z.object({ label: z.string().trim().max(80, "Spend name is too long"), amount: money("Other spend amount") }))
      .max(20, "Up to 20 other spends")
      .transform((xs) => xs.filter((x) => x.label || x.amount).map((x) => ({ label: x.label || "Other", amount: x.amount ?? 0 }))),
    owner_id: z.union([z.literal(""), uuid]).optional().transform((v) => (v ? v : null)),
    note: optText(1000),
  })
  .refine((v) => v.ends_on >= v.starts_on, { message: "The To date must be on or after the From date", path: ["ends_on"] })
  .refine((v) => (Date.parse(v.ends_on) - Date.parse(v.starts_on)) / 86_400_000 <= 731, { message: "A plan can cover up to 2 years", path: ["ends_on"] });
export type PlanInput = z.input<typeof planSchema>;

export async function savePlanAction(input: PlanInput): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!(await allow("kpi:plan", [`user:${admin.id}`], 30, 60_000))) return fail("Too many requests. Wait a minute and try again.");
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) return fail(issueText(parsed.error));
  const { id, ...row } = parsed.data;
  const supabase = await createClient();
  const { error } = id ? await supabase.from("kpi_plans").update(row).eq("id", id) : await supabase.from("kpi_plans").insert(row);
  if (error) return fail();
  refresh();
  return { ok: true };
}

export async function deletePlanAction(id: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!(await allow("kpi:plan", [`user:${admin.id}`], 30, 60_000))) return fail("Too many requests. Wait a minute and try again.");
  const parsed = uuid.safeParse(id);
  if (!parsed.success) return fail(INVALID);
  const supabase = await createClient();
  const { error } = await supabase.from("kpi_plans").delete().eq("id", parsed.data);
  if (error) return fail();
  refresh();
  return { ok: true };
}
