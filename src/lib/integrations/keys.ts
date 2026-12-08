import "server-only";
import { requireAdmin } from "@/lib/auth/dal";
import { createAdminClient } from "@/lib/supabase/admin";
import { BUILTIN_PROVIDERS, PROVIDERS, type AppSlug, type BuiltinProvider, type ConnectionType, type Provider } from "./catalog";
import { connectionOf, decodeSecret } from "./connection";
import { decryptSecret } from "./crypto";
import type { IntegrationRow } from "./store";

/**
 * Server-only access to decrypted integration keys.
 *
 * Used by the API gateway (src/lib/gateway/*, /api/gateway/v1/*), which authenticates the
 * calling app first and then resolves the key here. Keys never leave the server: the gateway
 * injects them into the upstream request itself. Nothing here may ever be imported by client
 * code or returned to a browser.
 *
 * Uses the service role (the only role that can read key_ciphertext) because callers are other
 * services, not a signed-in user. Callers must authorise the request before calling.
 */

export type ResolvedKey = {
  integrationId: string;
  provider: Provider;
  name: string;
  key: string;
  baseUrl: string | null;
  defaultModel: string | null;
  /** API or MCP (connection.ts). MCP: baseUrl = the server URL, `tool` = the lead-search tool. */
  connection: ConnectionType;
  tool: string | null;
  /** Header the key is sent in (the provider's own unless an admin chose another). */
  header: string;
};

type Ref = BuiltinProvider | { id: string };

const ROW_COLUMNS = "id, provider, name, base_url, default_model, status, used_by";
type KeyRow = Pick<IntegrationRow, "id" | "provider" | "name" | "base_url" | "default_model" | "status" | "used_by">;

async function decryptFor(row: KeyRow): Promise<string | null> {
  const { data, error } = await createAdminClient()
    .from("integration_secrets")
    .select("key_ciphertext")
    .eq("integration_id", row.id)
    .maybeSingle<{ key_ciphertext: string }>();
  if (error || !data) return null;
  try {
    return decryptSecret(data.key_ciphertext, row.id);
  } catch {
    console.error("[integrations] could not decrypt a stored key");
    return null;
  }
}

/**
 * The decrypted key for one integration, but only when it is connected (last test passed) and
 * `app` is switched on in its "Used by" list. Otherwise null.
 */
export async function getIntegrationKey(ref: Ref, app: AppSlug): Promise<ResolvedKey | null> {
  const query = createAdminClient().from("integrations").select(ROW_COLUMNS);
  const { data: row, error } = await (typeof ref === "string"
    ? query.eq("provider", ref)
    : query.eq("id", ref.id).eq("provider", "custom")
  ).maybeSingle<KeyRow>();
  if (error || !row) return null;
  if (row.status !== "connected" || !row.used_by.includes(app)) return null;
  const key = await decryptFor(row);
  if (!key) return null;
  return toResolved(row, key);
}

/**
 * Fallback rule shown in the UI ("A tool that's switched off uses your next connected AI
 * model"): the first connected AI-model provider, in catalog order (OpenRouter, OpenAI,
 * Anthropic, Google Gemini, then custom AI-model APIs), that has `app` switched on.
 */
export async function resolveAiModel(app: AppSlug): Promise<ResolvedKey | null> {
  return (await resolveAiCandidates(app))[0] ?? null;
}

/** Catalog order: OpenRouter first (the primary key), then direct provider keys, then custom APIs. */
function providerRank(p: Provider): number {
  const i = (BUILTIN_PROVIDERS as readonly string[]).indexOf(p);
  return i === -1 ? BUILTIN_PROVIDERS.length : i;
}

/**
 * Every usable AI-model key for `app`, in fallback order (OpenRouter, OpenAI, Anthropic, Gemini,
 * custom; oldest first within a provider). `supports` keeps only providers that can serve the
 * request (e.g. voice: OpenRouter and OpenAI). The gateway tries them in this order and moves on
 * when one fails before answering.
 */
export async function resolveAiCandidates(app: AppSlug, supports?: (p: Provider) => boolean): Promise<ResolvedKey[]> {
  const { data, error } = await createAdminClient()
    .from("integrations")
    .select(ROW_COLUMNS + ", category, created_at")
    .eq("category", "ai_models")
    .eq("status", "connected")
    .contains("used_by", [app])
    .returns<Array<KeyRow & { created_at: string }>>();
  if (error || !data) return [];
  const sorted = data
    .filter((r) => !supports || supports(r.provider))
    .sort((a, b) => providerRank(a.provider) - providerRank(b.provider) || a.created_at.localeCompare(b.created_at));
  const out: ResolvedKey[] = [];
  for (const row of sorted) {
    const key = await decryptFor(row);
    if (key) out.push(toResolved(row, key));
  }
  return out;
}

export type KeyLookup =
  | { ok: true; resolved: ResolvedKey }
  | {
      ok: false;
      /** not_connected: no row / never tested OK; app_not_enabled: app switched off in "Used by";
       *  key_error: last test or a gateway call failed (status "error"); unreadable: decrypt failed. */
      reason: "not_connected" | "app_not_enabled" | "key_error" | "unreadable";
      integrationId: string | null;
      name: string | null;
      lastErrorCode: string | null;
    };

const LOOKUP_COLUMNS = ROW_COLUMNS + ", last_error_code";
type LookupRow = KeyRow & { last_error_code: string | null };

function toResolved(row: KeyRow, plaintext: string): ResolvedKey {
  const conn = connectionOf(row.default_model);
  const secret = decodeSecret(row.provider, plaintext);
  return {
    integrationId: row.id,
    provider: row.provider,
    name: row.name,
    key: secret.key,
    header: secret.header,
    baseUrl: row.base_url ?? (conn.type === "mcp" && row.provider !== "custom" ? (PROVIDERS[row.provider].mcpUrl ?? null) : null),
    defaultModel: conn.type === "mcp" ? null : (row.default_model ?? (row.provider !== "custom" ? (PROVIDERS[row.provider].models?.[0] ?? null) : null)),
    connection: conn.type,
    tool: conn.tool,
  };
}

/**
 * Like getIntegrationKey(), but says why there is no key (for the gateway's structured errors).
 * A custom API is addressed by id (and must be provider "custom").
 */
export async function lookupKeyForApp(ref: Ref, app: AppSlug): Promise<KeyLookup> {
  const query = createAdminClient().from("integrations").select(LOOKUP_COLUMNS);
  const { data: row, error } = await (typeof ref === "string"
    ? query.eq("provider", ref)
    : query.eq("id", ref.id).eq("provider", "custom")
  ).maybeSingle<LookupRow>();
  if (error) throw new Error("integrations lookup failed");
  if (!row) return { ok: false, reason: "not_connected", integrationId: null, name: null, lastErrorCode: null };
  const miss = (reason: "not_connected" | "app_not_enabled" | "key_error" | "unreadable"): KeyLookup => ({
    ok: false,
    reason,
    integrationId: row.id,
    name: row.name,
    lastErrorCode: row.last_error_code,
  });
  if (row.status === "error") return miss("key_error");
  if (row.status !== "connected") return miss("not_connected");
  if (!row.used_by.includes(app)) return miss("app_not_enabled");
  const key = await decryptFor(row);
  if (!key) return miss("unreadable");
  return { ok: true, resolved: toResolved(row, key) };
}

/**
 * resolveAiModel() with a reason: app_not_enabled when connected AI models exist but none has
 * this app switched on, not_connected when no AI model is connected at all.
 */
export async function lookupAiForApp(
  app: AppSlug,
  supports?: (p: Provider) => boolean,
): Promise<(KeyLookup & { provider?: Provider }) & { candidates?: ResolvedKey[] }> {
  const candidates = await resolveAiCandidates(app, supports);
  if (candidates.length) return { ok: true, resolved: candidates[0], candidates };
  const { data, error } = await createAdminClient()
    .from("integrations")
    .select("id, provider, name, status, used_by, last_error_code")
    .eq("category", "ai_models")
    .returns<Array<{ id: string; provider: Provider; name: string; status: string; used_by: string[]; last_error_code: string | null }>>();
  if (error) throw new Error("integrations lookup failed");
  const rows = (data ?? []).filter((r) => !supports || supports(r.provider));
  // Connected with the app on, yet no usable key: the stored key can't be decrypted here
  // (e.g. a different INTEGRATIONS_ENCRYPTION_KEY on this server).
  const unreadable = rows.find((r) => r.status === "connected" && r.used_by.includes(app));
  if (unreadable) return { ok: false, reason: "unreadable", integrationId: unreadable.id, name: unreadable.name, lastErrorCode: null, provider: unreadable.provider };
  const off = rows.find((r) => r.status === "connected");
  if (off) return { ok: false, reason: "app_not_enabled", integrationId: off.id, name: off.name, lastErrorCode: null, provider: off.provider };
  // An AI model with this app on that failed (e.g. its key was rejected) explains it best.
  const failed = rows.find((r) => r.status === "error" && r.used_by.includes(app)) ?? rows.find((r) => r.status === "error");
  if (failed) return { ok: false, reason: "key_error", integrationId: failed.id, name: failed.name, lastErrorCode: failed.last_error_code, provider: failed.provider };
  return { ok: false, reason: "not_connected", integrationId: null, name: null, lastErrorCode: null };
}

export type AppAvailability = {
  provider: Provider;
  /** Built-ins: the provider id; custom APIs: the row id. */
  key: string;
  name: string;
  category: string;
  status: "available" | "not_connected" | "app_not_enabled" | "error";
  defaultModel: string | null;
  /** "api" | "mcp" (null when not connected) and the MCP lead-search tool. */
  connection: ConnectionType | null;
  tool: string | null;
  /** The integration row (null when not connected). Server-side only: not sent by /status. */
  integrationId: string | null;
};

/** What `app` can use right now (no keys, no hints): every built-in plus custom APIs. */
export async function availabilityForApp(app: AppSlug): Promise<AppAvailability[]> {
  const { data, error } = await createAdminClient()
    .from("integrations")
    .select("id, provider, category, name, status, used_by, default_model")
    .returns<Array<{ id: string; provider: Provider; category: string; name: string; status: string; used_by: string[]; default_model: string | null }>>();
  if (error) throw new Error("integrations lookup failed");
  const rows = data ?? [];
  const statusOf = (r: (typeof rows)[number] | undefined): AppAvailability["status"] =>
    !r ? "not_connected" : r.status === "error" ? "error" : r.status !== "connected" ? "not_connected" : r.used_by.includes(app) ? "available" : "app_not_enabled";
  const builtins = BUILTIN_PROVIDERS.map((p) => {
    const r = rows.find((x) => x.provider === p);
    const def = PROVIDERS[p];
    const conn = r ? connectionOf(r.default_model) : null;
    return {
      provider: p,
      key: p,
      name: def.name,
      category: def.category,
      status: statusOf(r),
      defaultModel: r && conn?.type !== "mcp" ? (r.default_model ?? def.models?.[0] ?? null) : null,
      connection: conn?.type ?? null,
      tool: conn?.tool ?? null,
      integrationId: r?.id ?? null,
    };
  });
  const customs = rows
    .filter((r) => r.provider === "custom")
    .map((r) => {
      const conn = connectionOf(r.default_model);
      return {
        provider: "custom" as const,
        key: r.id,
        name: r.name,
        category: r.category,
        status: statusOf(r),
        defaultModel: conn.type === "mcp" ? null : r.default_model,
        connection: conn.type,
        tool: conn.tool,
        integrationId: r.id,
      };
    });
  return [...builtins, ...customs];
}

/** For the admin "Test connection" on a saved key (re-checks the caller is an admin). */
export async function readStoredKeyForAdminTest(integrationId: string): Promise<string | null> {
  await requireAdmin();
  return decryptFor({ id: integrationId } as KeyRow);
}

/**
 * Workspace-level use of a connected built-in key, not on behalf of an app (no "Used by" check):
 * Spend alert emails through Resend and the OpenRouter credits balance on the Spend page.
 * Callers must authorise first (an admin page, or the server's own alert job).
 */
export async function getWorkspaceKey(provider: BuiltinProvider): Promise<{ integrationId: string; key: string } | null> {
  const { data: row, error } = await createAdminClient()
    .from("integrations")
    .select(ROW_COLUMNS)
    .eq("provider", provider)
    .maybeSingle<KeyRow>();
  if (error || !row || row.status !== "connected") return null;
  const key = await decryptFor(row);
  return key ? { integrationId: row.id, key: decodeSecret(row.provider, key).key } : null;
}
