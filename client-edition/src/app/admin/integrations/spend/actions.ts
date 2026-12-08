"use server";

// Spend > Budgets & alerts. Server actions are public POST endpoints: every call re-checks that
// the caller is an approved admin (requireSpendAdmin), validates its input with zod, is
// rate-limited, and writes through RLS as the admin (spend tables: admins only). Results carry
// only a status code; nothing about other rows is returned.

import { refresh } from "next/cache";
import { z } from "zod";
import { allow } from "@/lib/auth/rate-limit";
import { invalidateUnitPrices } from "@/lib/gateway/price-overrides";
import { APP_SLUGS } from "@/lib/integrations/catalog";
import { requireSpendAdmin } from "@/lib/spend/access";
import { refreshAfterSettingsChange } from "@/lib/spend/budget";
import { createClient } from "@/lib/supabase/server";

const money = (max: number) =>
  z
    .number()
    .finite()
    .positive()
    .max(max)
    .transform((v) => Math.round(v * 100) / 100);

const uuid = z.string().uuid();

const capSchema = z
  .object({
    id: uuid.optional(),
    integrationId: uuid.nullable(),
    appSlug: z.enum(APP_SLUGS).nullable(),
    amountUsd: money(1_000_000),
    action: z.enum(["warn", "pause"]),
  })
  .refine((c) => c.integrationId !== null || c.appSlug !== null, { message: "A cap needs an API or a tool." });

const priceSchema = z.object({
  key: z.string().regex(/^(exa|salesrobot|composio|apollo|resend|custom|custom:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/),
  usd: z
    .number()
    .finite()
    .min(0)
    .max(100)
    .transform((v) => Math.round(v * 1_000_000) / 1_000_000),
  note: z.string().trim().max(80).nullable().optional(),
});

const budgetsSchema = z.object({
  budgetUsd: money(1_000_000).nullable(),
  resetDay: z.number().int().min(1).max(28),
  defaultAction: z.enum(["warn", "pause"]),
  thresholds: z
    .array(z.number().int().min(1).max(200))
    .min(1)
    .max(6)
    .transform((a) => [...new Set(a)].sort((x, y) => x - y)),
  recipients: z.array(uuid).max(200),
  emailAlerts: z.boolean(),
  inappAlerts: z.boolean(),
  caps: z
    .array(capSchema)
    .max(60)
    .refine((caps) => new Set(caps.map((c) => `${c.integrationId}|${c.appSlug}`)).size === caps.length, { message: "Each API or tool can have one cap." }),
  prices: z.array(priceSchema).max(60),
});

export type BudgetsInput = z.input<typeof budgetsSchema>;
export type BudgetsResult = { ok: true } | { ok: false; error: "invalid" | "rate_limited" | "failed"; message?: string };

export async function saveBudgetsAction(input: BudgetsInput): Promise<BudgetsResult> {
  const admin = await requireSpendAdmin();
  const parsed = budgetsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", message: parsed.error.issues[0]?.message };
  if (!(await allow("spend-write", [`user:${admin.id}`], 20, 60_000))) return { ok: false, error: "rate_limited" };
  const d = parsed.data;

  try {
    const supabase = await createClient();

    // "Send alerts to": store who is unticked, so admins added later get alerts by default.
    const { data: admins, error: aErr } = await supabase.from("profiles").select("id").eq("role", "admin").eq("status", "approved").limit(200);
    if (aErr) throw new Error("admins");
    const muted = (admins ?? []).map((a) => a.id).filter((id) => !d.recipients.includes(id));

    const { error: sErr } = await supabase
      .from("spend_settings")
      .update({
        budget_usd: d.budgetUsd,
        reset_day: d.resetDay,
        default_action: d.defaultAction,
        thresholds: d.thresholds,
        email_alerts: d.emailAlerts,
        inapp_alerts: d.inappAlerts,
        muted_admins: muted,
      })
      .eq("id", true);
    if (sErr) throw new Error("settings");

    // Caps: replace the set (update kept ids, insert new ones, delete removed ones).
    const { data: existing, error: cErr } = await supabase.from("spend_caps").select("id, integration_id, app_slug");
    if (cErr) throw new Error("caps");
    const keepIds = new Set(d.caps.map((c) => c.id).filter(Boolean) as string[]);
    const removed = (existing ?? []).filter((c) => !keepIds.has(c.id)).map((c) => c.id);
    if (removed.length) {
      const { error } = await supabase.from("spend_caps").delete().in("id", removed);
      if (error) throw new Error("caps delete");
    }
    for (const c of d.caps) {
      const known = c.id ? (existing ?? []).find((e) => e.id === c.id) : undefined;
      if (known) {
        // Target is fixed once created (edit amount / action only).
        const { error } = await supabase.from("spend_caps").update({ amount_usd: c.amountUsd, action: c.action }).eq("id", known.id);
        if (error) throw new Error("caps update");
      } else {
        const { error } = await supabase.from("spend_caps").insert({ integration_id: c.integrationId, app_slug: c.appSlug, amount_usd: c.amountUsd, action: c.action });
        if (error) throw new Error("caps insert");
      }
    }

    if (d.prices.length) {
      const { error } = await supabase.from("spend_unit_prices").upsert(
        d.prices.map((p) => ({
          price_key: p.key,
          integration_id: p.key.startsWith("custom:") ? p.key.slice(7) : null,
          usd: p.usd,
          note: p.note || null,
        })),
        { onConflict: "price_key" },
      );
      if (error) throw new Error("prices");
    }

    invalidateUnitPrices();
    await refreshAfterSettingsChange();
    refresh();
    return { ok: true };
  } catch {
    console.error("[spend] saving budgets failed");
    return { ok: false, error: "failed" };
  }
}
