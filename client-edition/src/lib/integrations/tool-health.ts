import "server-only";
import { cache } from "react";
import { requireApproved } from "@/lib/auth/dal";
import { pausesFor } from "@/lib/spend/budget";
import { createClient } from "@/lib/supabase/server";
import { APP_SLUGS, PROVIDERS, isBuiltinProvider, type AppSlug } from "./catalog";

/**
 * Per-tool integration warnings for the hub cards and the app switcher (Figma "Hub / Tool card ·
 * integration warning", in section "API Integrations · 22 Oct"). A tool gets a warning when an API
 * switched on for it in "Used by" is in `error` (a failed test, or the gateway saw the provider
 * reject the key), or when a "Pause usage" cap / paused workspace budget blocks it.
 *
 * Integration rows are read as the signed-in user (RLS: approved accounts read); pauses come from
 * the gateway's cached spend state (service role inside budget.ts; no amounts leave it).
 */
export type ToolWarning = {
  kind: "key_rejected" | "paused";
  /** Provider key for the fix link: "openrouter", or a custom API's row id. Null = the whole tool. */
  providerKey: string | null;
  providerName: string | null;
  /** Short line for the card, e.g. "SalesRobot rejected its key". */
  label: string;
  /** Where to fix it: admins → the provider panel / Budgets & alerts; members → read-only page. */
  href: string;
  /** Button text: "Fix" (admins) or "Ask an admin" (members). */
  action: string;
};

type Row = { id: string; provider: string; name: string; status: string; used_by: string[] | null };

/** Memoised per request: the layout (switcher) and the hub page both read it. */
export const toolWarnings = cache(async (): Promise<Partial<Record<AppSlug, ToolWarning>>> => {
  const user = await requireApproved();
  const admin = user.profile.role === "admin";
  const supabase = await createClient();
  const { data, error } = await supabase.from("integrations").select("id, provider, name, status, used_by").returns<Row[]>();
  if (error) return {};
  const rows = data ?? [];
  const nameOf = (r: Row) => (isBuiltinProvider(r.provider) ? PROVIDERS[r.provider].name : r.name);
  const keyOf = (r: Row) => (isBuiltinProvider(r.provider) ? r.provider : r.id);
  const memberHref = (key: string | null) => `/app/api-integrations${key ? `?provider=${encodeURIComponent(key)}` : ""}`;

  const out: Partial<Record<AppSlug, ToolWarning>> = {};
  await Promise.all(
    APP_SLUGS.map(async (app) => {
      const used = rows.filter((r) => (r.used_by ?? []).includes(app));
      const broken = used.find((r) => r.status === "error");
      if (broken) {
        const key = keyOf(broken);
        out[app] = {
          kind: "key_rejected",
          providerKey: key,
          providerName: nameOf(broken),
          label: `${nameOf(broken)} rejected its key`,
          href: admin ? `/admin/integrations?provider=${encodeURIComponent(key)}` : memberHref(key),
          action: admin ? "Fix" : "Ask an admin",
        };
        return;
      }
      const live = used.filter((r) => r.status === "connected");
      const pauses = await pausesFor(app, [null, ...live.map((r) => r.id)]).catch(() => new Map());
      if (pauses.size === 0) return;
      const whole = pauses.get(null);
      const row = whole ? null : live.find((r) => pauses.has(r.id));
      const p = whole ?? (row ? pauses.get(row.id) : null);
      if (!p) return;
      out[app] = {
        kind: "paused",
        providerKey: row ? keyOf(row) : null,
        providerName: row ? nameOf(row) : null,
        label: row ? `${nameOf(row)} is paused until ${p.resumes}` : `API calls paused until ${p.resumes}`,
        href: admin ? "/admin/integrations/spend/budgets" : memberHref(null),
        action: admin ? "Fix" : "Ask an admin",
      };
    }),
  );
  return out;
});
