import "server-only";
import { cache } from "react";
import { requireAdmin, requireApproved } from "@/lib/auth/dal";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  APP_SLUGS,
  BUILTIN_PROVIDERS,
  PROVIDERS,
  connectionLabel,
  connectionsOf,
  type ConnectionType,
  customInitials,
  displayUrl,
  isBuiltinProvider,
  type AppSlug,
  type BuiltinProvider,
  type Category,
  type IntegrationStatus,
  type Provider,
} from "./catalog";
import type { AvatarTone } from "@/components/app/avatar";
import type { IntegrationTarget } from "./schemas";
import { connectionOf } from "./connection";

/**
 * Reads for the API Integrations pages. Everything runs as the signed-in user through RLS,
 * except the two narrow service-role reads marked below. Key ciphertext is never selected
 * here (the authenticated role has no SELECT privilege on it anyway).
 */

/** Non-secret columns of public.integrations. */
export const INTEGRATION_COLUMNS =
  "id, provider, category, name, base_url, default_model, status, last_tested_at, last_test_ms, last_error, last_error_code, used_by, key_saved_at, key_saved_by, created_at";

export type IntegrationRow = {
  id: string;
  provider: Provider;
  category: Category;
  name: string;
  base_url: string | null;
  default_model: string | null;
  status: IntegrationStatus;
  last_tested_at: string | null;
  last_test_ms: number | null;
  last_error: string | null;
  last_error_code: string | null;
  used_by: string[];
  key_saved_at: string | null;
  key_saved_by: string | null;
  created_at: string;
};

/** What a row on the page needs. Admin views carry the settings; member views do not. */
export type IntegrationView = {
  /** "openrouter" for built-ins, the row id for custom APIs. */
  key: string;
  target: IntegrationTarget;
  provider: Provider;
  name: string;
  tagline: string;
  initials: string;
  tone: AvatarTone;
  category: Category;
  status: IntegrationStatus;
  usedBy: AppSlug[];
  lastTestedAt: string | null;
  lastErrorCode: string | null;
  /** How it is connected (null = not connected) and the ways it can be (Figma EA/ProviderRow). */
  connection: ConnectionType | null;
  connections: ConnectionType[];
  /** MCP: the lead-search tool. */
  tool: string | null;
};

export type AdminIntegrationView = IntegrationView & {
  connected: boolean;
  keyHint: string | null;
  baseUrl: string | null;
  defaultModel: string | null;
  lastTestMs: number | null;
  lastError: string | null;
  savedAt: string | null;
  savedByName: string | null;
};

function cleanUsedBy(v: string[] | null | undefined): AppSlug[] {
  return (v ?? []).filter((s): s is AppSlug => (APP_SLUGS as readonly string[]).includes(s));
}

const CUSTOM_TONES: AvatarTone[] = ["warning", "sky", "cobalt", "danger", "ink", "lime"];
function toneFor(id: string): AvatarTone {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return CUSTOM_TONES[h % CUSTOM_TONES.length];
}

function baseView(row: IntegrationRow | null, provider: BuiltinProvider | null): IntegrationView {
  if (provider) {
    const def = PROVIDERS[provider];
    const conn = row ? connectionOf(row.default_model) : null;
    const options = connectionsOf(provider);
    // "SuperSearch · mcp.instantly.ai/mcp" (MCP), "LinkedIn outreach · API or MCP" (not connected).
    const mcpHost = conn?.type === "mcp" ? displayUrl(row?.base_url ?? def.mcpUrl ?? "") : "";
    const tagline = mcpHost ? `${def.tagline} · ${mcpHost}` : !row && options.length > 1 ? `${def.tagline} · ${connectionLabel(options)}` : def.tagline;
    return {
      connection: conn?.type ?? null,
      connections: options,
      tool: conn?.tool ?? null,
      key: provider,
      target: { kind: "builtin", provider },
      provider,
      name: def.name,
      tagline,
      initials: def.initials,
      tone: def.tone,
      category: def.category,
      status: row?.status ?? "not_connected",
      usedBy: cleanUsedBy(row?.used_by),
      lastTestedAt: row?.last_tested_at ?? null,
      lastErrorCode: row?.last_error_code ?? null,
    };
  }
  const r = row!;
  const conn = connectionOf(r.default_model);
  return {
    connection: conn.type,
    connections: connectionsOf("custom"),
    tool: conn.tool,
    key: r.id,
    target: { kind: "custom", id: r.id },
    provider: "custom",
    name: r.name,
    tagline: conn.type === "mcp" ? `Custom MCP${r.base_url ? ` · ${displayUrl(r.base_url)}` : ""}` : r.base_url ? displayUrl(r.base_url) : "Custom API",
    initials: customInitials(r.name),
    tone: toneFor(r.id),
    category: r.category,
    status: r.status,
    usedBy: cleanUsedBy(r.used_by),
    lastTestedAt: r.last_tested_at,
    lastErrorCode: r.last_error_code,
  };
}

/** Built-ins (connected or not) in catalog order, then custom APIs oldest first. */
function merge<T>(rows: IntegrationRow[], make: (row: IntegrationRow | null, provider: BuiltinProvider | null) => T): T[] {
  const byProvider = new Map(rows.filter((r) => isBuiltinProvider(r.provider)).map((r) => [r.provider, r]));
  const builtins = BUILTIN_PROVIDERS.map((p) => make(byProvider.get(p) ?? null, p));
  const customs = rows
    .filter((r) => r.provider === "custom")
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((r) => make(r, null));
  return [...builtins, ...customs];
}

const listRows = cache(async (): Promise<IntegrationRow[]> => {
  await requireApproved();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("integrations")
    .select(INTEGRATION_COLUMNS)
    .order("created_at", { ascending: true })
    .limit(200)
    .returns<IntegrationRow[]>();
  if (error) throw new Error("Could not load integrations");
  return data ?? [];
});

/** Admin page: every provider with settings, masked hint and who saved the key. */
export async function listIntegrationsForAdmin(): Promise<AdminIntegrationView[]> {
  await requireAdmin();
  const supabase = await createClient();
  const rows = await listRows();

  const ids = rows.map((r) => r.id);
  const hints = new Map<string, string>();
  if (ids.length > 0) {
    // Only the hint: integration_secrets.key_ciphertext is not selectable by this role.
    const { data, error } = await supabase
      .from("integration_secrets")
      .select("integration_id, key_hint")
      .in("integration_id", ids)
      .returns<Array<{ integration_id: string; key_hint: string }>>();
    if (error) throw new Error("Could not load integrations");
    for (const h of data ?? []) hints.set(h.integration_id, h.key_hint);
  }

  const saverIds = [...new Set(rows.map((r) => r.key_saved_by).filter((v): v is string => Boolean(v)))];
  const names = new Map<string, string>();
  if (saverIds.length > 0) {
    const { data } = await supabase
      .from("profiles")
      .select("id, full_name, email")
      .in("id", saverIds)
      .returns<Array<{ id: string; full_name: string; email: string }>>();
    for (const p of data ?? []) names.set(p.id, p.full_name.trim() || p.email);
  }

  return merge(rows, (row, provider) => ({
    ...baseView(row, provider),
    connected: Boolean(row),
    keyHint: row ? (hints.get(row.id) ?? null) : null,
    baseUrl: row?.base_url ?? null,
    defaultModel: row && connectionOf(row.default_model).type === "mcp" ? null : (row?.default_model ?? null),
    lastTestMs: row?.last_test_ms ?? null,
    lastError: row?.last_error ?? null,
    savedAt: row?.key_saved_at ?? null,
    savedByName: row?.key_saved_by ? (names.get(row.key_saved_by) ?? null) : null,
  }));
}

/** Member page: statuses and "used by" only (no hints, URLs, errors or audit fields). */
export async function listIntegrationsForMember(): Promise<IntegrationView[]> {
  await requireApproved();
  const rows = await listRows();
  return merge(rows, baseView);
}

/**
 * Name of an admin to ask (member view: "Ask an admin — Richa Kapoor manages …").
 * Members cannot read other profiles through RLS, so this one value is read with the service
 * role: only the full name of the longest-standing approved admin, nothing else.
 */
export async function adminContactName(): Promise<string | null> {
  await requireApproved();
  try {
    const { data } = await createAdminClient()
      .from("profiles")
      .select("full_name")
      .eq("role", "admin")
      .eq("status", "approved")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle<{ full_name: string }>();
    return data?.full_name.trim() || null;
  } catch {
    return null;
  }
}

/** Full names of up to three admins ("Ask an admin — A, B or C"), same narrow read as above. */
export async function adminContactNames(): Promise<string[]> {
  await requireApproved();
  try {
    const { data } = await createAdminClient()
      .from("profiles")
      .select("full_name")
      .eq("role", "admin")
      .eq("status", "approved")
      .order("created_at", { ascending: true })
      .limit(3)
      .returns<Array<{ full_name: string }>>();
    return (data ?? []).map((d) => d.full_name.trim()).filter(Boolean);
  } catch {
    return [];
  }
}
