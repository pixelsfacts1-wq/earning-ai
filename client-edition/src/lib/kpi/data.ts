import "server-only";
import { cache } from "react";
import { requireApproved } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import type { Plan } from "./plans";
import type { Activity, Appointment, EmailTemplate, FollowUp, Lead, Notification, Payment, Settings, Teammate } from "./model";

/**
 * KPI Tracker data access. Every read goes through the caller's Supabase session, so RLS decides
 * what comes back (approved accounts only; members see only their own payments). Each helper
 * re-checks requireApproved() so it is safe to call from any page. Memoised per request.
 */
const MAX_ROWS = 2000;

async function db() {
  await requireApproved();
  return createClient();
}

export const getTeam = cache(async (): Promise<Teammate[]> => {
  const supabase = await db();
  const { data } = await supabase.rpc("kpi_team");
  return (data ?? []) as Teammate[];
});

export const getSettings = cache(async (): Promise<Settings | null> => {
  const supabase = await db();
  const { data } = await supabase.from("kpi_settings").select("*").eq("id", 1).maybeSingle();
  return data;
});

export const listLeads = cache(async (): Promise<Lead[]> => {
  const supabase = await db();
  const { data } = await supabase.from("kpi_leads").select("*").order("created_at", { ascending: false }).limit(MAX_ROWS);
  return data ?? [];
});

export const getLead = cache(async (id: string): Promise<Lead | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await db();
  const { data } = await supabase.from("kpi_leads").select("*").eq("id", id).maybeSingle();
  return data;
});

export const listActivities = cache(async (leadId: string): Promise<Activity[]> => {
  const supabase = await db();
  const { data } = await supabase
    .from("kpi_activities")
    .select("*")
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false })
    .limit(200);
  return data ?? [];
});

export const listFollowUps = cache(async (): Promise<FollowUp[]> => {
  const supabase = await db();
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data } = await supabase
    .from("kpi_follow_ups")
    .select("*")
    .or(`status.eq.open,completed_at.gte.${since}`)
    .order("due_at", { ascending: true })
    .limit(MAX_ROWS);
  return data ?? [];
});

export const listPayments = cache(async (): Promise<Payment[]> => {
  const supabase = await db();
  const { data } = await supabase.from("kpi_payments").select("*").order("created_at", { ascending: false }).limit(MAX_ROWS);
  return data ?? [];
});

export const listAppointments = cache(async (): Promise<Appointment[]> => {
  const supabase = await db();
  const { data } = await supabase.from("kpi_appointments").select("*").order("starts_at", { ascending: true }).limit(MAX_ROWS);
  return data ?? [];
});

export const listTemplates = cache(async (): Promise<EmailTemplate[]> => {
  const supabase = await db();
  const { data } = await supabase.from("kpi_email_templates").select("*").order("created_at", { ascending: true }).limit(100);
  return data ?? [];
});

export const listPlans = cache(async (): Promise<Plan[]> => {
  const supabase = await db();
  const { data } = await supabase.from("kpi_plans").select("*").order("starts_on", { ascending: false }).limit(200);
  return data ?? [];
});

export const listNotifications = cache(async (): Promise<Notification[]> => {
  const user = await requireApproved();
  const supabase = await createClient();
  const { data } = await supabase
    .from("kpi_notifications")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(30);
  return data ?? [];
});

/** Everything most pages need, fetched in parallel. */
export async function loadWorkspace() {
  const user = await requireApproved();
  const [leads, followUps, payments, appointments, team, settings] = await Promise.all([
    listLeads(),
    listFollowUps(),
    listPayments(),
    listAppointments(),
    getTeam(),
    getSettings(),
  ]);
  const leadById = new Map(leads.map((l) => [l.id, l]));
  const nameOf = (id: string | null | undefined) => {
    const t = team.find((m) => m.id === id);
    return t ? t.full_name || t.email : null;
  };
  return { user, leads, followUps, payments, appointments, team, settings, leadById, nameOf, isAdmin: user.profile.role === "admin" };
}
export type Workspace = Awaited<ReturnType<typeof loadWorkspace>>;
