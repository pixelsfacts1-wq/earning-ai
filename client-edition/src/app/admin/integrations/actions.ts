"use server";

// API Integrations server actions. Server actions are public POST endpoints: every call
// re-checks that the caller is an approved admin (requireAdmin -> 404 otherwise), re-validates
// its input with zod and is rate-limited. Writes run as the admin through RLS, so the database
// refuses non-admins a second time. Keys are encrypted here before they reach the database and
// are never returned: results carry only statuses and short, generic messages.

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/dal";
import { allow } from "@/lib/auth/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { PROVIDERS, appName, connectionsOf, type Category, type ConnectionType, type Provider } from "@/lib/integrations/catalog";
import { connectionOf, decodeSecret, defaultAuthHeader, encodeSecret, hintPrefix, mcpModelValue } from "@/lib/integrations/connection";
import { encryptSecret, encryptionConfigured, keyHint } from "@/lib/integrations/crypto";
import { readStoredKeyForAdminTest } from "@/lib/integrations/keys";
import {
  customSchema,
  disconnectSchema,
  saveSchema,
  testSchema,
  type IntegrationTarget,
} from "@/lib/integrations/schemas";
import { INTEGRATION_COLUMNS, type IntegrationRow } from "@/lib/integrations/store";
import { defaultMcpUrl, testConnection, type TestOutcome } from "@/lib/integrations/test-connection";

export type ActionError =
  | "invalid"
  | "rate_limited"
  | "not_found"
  | "key_required"
  | "key_for_new_url"
  | "connection_not_supported"
  | "name_taken"
  | "setup"
  | "test_failed"
  | "failed";

export type TestResult = TestOutcome;

export type SaveResult =
  | { ok: true; name: string; test?: TestResult }
  | { ok: false; error: ActionError; test?: TestResult; fieldErrors?: Record<string, string> };

export type TestActionResult = { ok: true; test: TestResult } | { ok: false; error: ActionError; fieldErrors?: Record<string, string> };

export type DisconnectResult = { ok: true; name: string; apps: string[] } | { ok: false; error: ActionError };

const NEED_TOOL = "Discover tools and pick the one that finds leads.";
const TEST_LIMIT = 10; // tests per admin per minute (each one calls a provider)
const WRITE_LIMIT = 30;

async function findRow(supabase: Awaited<ReturnType<typeof createClient>>, target: IntegrationTarget) {
  const q = supabase.from("integrations").select(INTEGRATION_COLUMNS);
  const { data, error } = await (target.kind === "builtin"
    ? q.eq("provider", target.provider)
    : q.eq("id", target.id).eq("provider", "custom")
  ).maybeSingle<IntegrationRow>();
  if (error) throw new Error("lookup failed");
  return data;
}

function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const k = String(issue.path[0] ?? "form");
    if (!out[k]) out[k] = issue.message;
  }
  return out;
}

/** Encrypted secret + masked hint for a key sent in `header` (connection.ts). */
function secretColumns(provider: Provider, header: string | null, key: string, id: string) {
  return {
    key_ciphertext: encryptSecret(encodeSecret(provider, header, key), id),
    key_hint: `${hintPrefix(header ?? defaultAuthHeader(provider))}${keyHint(key)}`.slice(0, 40),
  };
}

/**
 * The connection an admin asked for, normalised: API keeps the provider's header and base URL;
 * MCP uses the server URL (the provider's default when it has one) and stores the tool in
 * default_model ("mcp:<tool>"). Built-ins in API mode always use their own header.
 */
function resolveConnection(
  provider: Provider,
  input: { connection: ConnectionType; header: string | null; tool: string | null; baseUrl: string | null; defaultModel: string | null },
) {
  if (input.connection === "mcp") {
    return {
      connection: "mcp" as const,
      // null = keep the saved header (edit) / the provider's default (new): filled in by callers.
      header: input.header,
      baseUrl: input.baseUrl ?? defaultMcpUrl(provider),
      defaultModel: mcpModelValue(input.tool),
      tool: input.tool,
    };
  }
  return {
    connection: "api" as const,
    header: provider === "custom" ? (input.header ?? "Authorization") : null,
    baseUrl: input.baseUrl,
    defaultModel: input.defaultModel,
    tool: null,
  };
}

function testColumns(test: TestOutcome) {
  return test.ok
    ? {
        status: "connected" as const,
        last_tested_at: new Date().toISOString(),
        last_test_ms: test.ms,
        last_error: null,
        last_error_code: null,
      }
    : {
        status: "error" as const,
        last_tested_at: new Date().toISOString(),
        last_test_ms: test.ms ?? null,
        last_error: test.message.slice(0, 300),
        last_error_code: test.code,
      };
}

/**
 * Connect a built-in provider, replace a key, or change settings (default model, base URL,
 * "Used by"). A new key or a changed base URL must pass a connection test first; nothing is
 * saved when it fails.
 */
export async function saveIntegrationAction(input: z.input<typeof saveSchema>): Promise<SaveResult> {
  const admin = await requireAdmin();
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrorsOf(parsed.error) };
  const { target, key, usedBy } = parsed.data;
  const provider: Provider = target.kind === "builtin" ? target.provider : "custom";
  if (!connectionsOf(provider).includes(parsed.data.connection)) return { ok: false, error: "connection_not_supported" };

  if (!(await allow("integration-write", [`user:${admin.id}`], WRITE_LIMIT, 60_000))) {
    return { ok: false, error: "rate_limited" };
  }
  if (key && !encryptionConfigured()) return { ok: false, error: "setup" };

  try {
    const supabase = await createClient();
    const existing = await findRow(supabase, target);
    if (!existing && target.kind === "custom") return { ok: false, error: "not_found" };
    if (!existing && !key) return { ok: false, error: "key_required" };

    const category: Category =
      target.kind === "builtin" ? PROVIDERS[target.provider].category : (existing as IntegrationRow).category;
    const conn = resolveConnection(provider, {
      ...parsed.data,
      baseUrl: target.kind === "custom" && !parsed.data.baseUrl ? (existing?.base_url ?? null) : parsed.data.baseUrl,
      defaultModel: category === "ai_models" ? parsed.data.defaultModel : null,
    });
    if (conn.connection === "mcp" && !conn.tool) return { ok: false, error: "invalid", fieldErrors: { tool: NEED_TOOL } };
    const { baseUrl, defaultModel } = conn;
    const name = target.kind === "builtin" ? PROVIDERS[target.provider].name : existing!.name;

    const before = existing ? connectionOf(existing.default_model) : null;
    const savedHeader = existing ? await savedHeaderOf(existing) : null;
    if (conn.connection === "mcp" && !conn.header) conn.header = savedHeader ?? defaultAuthHeader(provider);
    const baseUrlChanged = (existing?.base_url ?? null) !== baseUrl;
    const typeChanged = before !== null && before.type !== conn.connection;
    const headerChanged = !key && savedHeader !== null && conn.header !== null && savedHeader.toLowerCase() !== conn.header.toLowerCase();
    // Write-only keys: a saved key is never sent to a new address, a new header or a new kind of
    // server (that would let anyone who can change the URL read the key at their own server).
    if (existing && (baseUrlChanged || typeChanged || headerChanged) && !key) return { ok: false, error: "key_for_new_url" };
    let test: TestOutcome | undefined;
    const toolChanged = conn.connection === "mcp" && before?.tool !== conn.tool;
    if (key || toolChanged) {
      if (!(await allow("integration-test", [`user:${admin.id}`], TEST_LIMIT, 60_000))) {
        return { ok: false, error: "rate_limited" };
      }
      const keyToTest = key || (existing ? decodeSecret(provider, (await readStoredKeyForAdminTest(existing.id)) ?? "").key : "");
      if (!keyToTest) return { ok: false, error: "key_required" };
      test = await testConnection({ provider, name, key: keyToTest, baseUrl, header: conn.header, connection: conn.connection, tool: conn.tool });
      if (!test.ok) return { ok: false, error: "test_failed", test };
    }

    if (!existing) {
      // First connection of a built-in provider.
      const id = randomUUID();
      const { error: insErr } = await supabase.from("integrations").insert({
        id,
        provider: target.kind === "builtin" ? target.provider : "custom",
        category,
        name,
        base_url: baseUrl,
        default_model: defaultModel,
        used_by: usedBy,
        key_saved_at: new Date().toISOString(),
        ...testColumns(test!),
      });
      if (insErr) throw new Error("insert failed");
      const { error: secErr } = await supabase
        .from("integration_secrets")
        .insert({ integration_id: id, ...secretColumns(provider, conn.header, key, id) });
      if (secErr) {
        await supabase.from("integrations").delete().eq("id", id);
        throw new Error("secret insert failed");
      }
    } else {
      if (key) {
        const { error: secErr, count } = await supabase
          .from("integration_secrets")
          .update(secretColumns(provider, conn.header, key, existing.id), { count: "exact" })
          .eq("integration_id", existing.id);
        if (secErr) throw new Error("secret update failed");
        if (!count) {
          const { error: e2 } = await supabase.from("integration_secrets").insert({
            integration_id: existing.id,
            ...secretColumns(provider, conn.header, key, existing.id),
          });
          if (e2) throw new Error("secret insert failed");
        }
      }
      const { error: updErr } = await supabase
        .from("integrations")
        .update({
          base_url: baseUrl,
          default_model: defaultModel,
          used_by: usedBy,
          ...(key ? { key_saved_at: new Date().toISOString() } : {}),
          ...(test ? testColumns(test) : {}),
        })
        .eq("id", existing.id);
      if (updErr) throw new Error("update failed");
    }

    refresh();
    return { ok: true, name, test };
  } catch {
    console.error("[integrations] save failed");
    return { ok: false, error: "failed" };
  }
}

/**
 * Test connection. With a typed key (or an unsaved base URL) it tests that without saving.
 * With neither, it tests the saved key and records the result (status, last test, error).
 */
export async function testIntegrationAction(input: z.input<typeof testSchema>): Promise<TestActionResult> {
  const admin = await requireAdmin();
  const parsed = testSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrorsOf(parsed.error) };
  const { target, key } = parsed.data;
  const provider: Provider = target.kind === "builtin" ? target.provider : "custom";
  if (!connectionsOf(provider).includes(parsed.data.connection)) return { ok: false, error: "connection_not_supported" };

  if (!(await allow("integration-test", [`user:${admin.id}`], TEST_LIMIT, 60_000))) {
    return { ok: false, error: "rate_limited" };
  }

  try {
    const supabase = await createClient();
    const existing = await findRow(supabase, target);
    if (!existing && target.kind === "custom") return { ok: false, error: "not_found" };
    const conn = resolveConnection(provider, {
      ...parsed.data,
      baseUrl: target.kind === "custom" && !parsed.data.baseUrl ? (existing?.base_url ?? null) : parsed.data.baseUrl,
      defaultModel: null,
    });
    const { baseUrl } = conn;

    const usingSaved = !key;
    const before = existing ? connectionOf(existing.default_model) : null;
    const stored = usingSaved && existing ? await readStoredKeyForAdminTest(existing.id) : null;
    const saved = stored ? decodeSecret(provider, stored) : null;
    if (conn.connection === "mcp" && !conn.header) conn.header = saved?.header ?? defaultAuthHeader(provider);
    // The saved key is only ever sent to the saved address and header (see saveIntegrationAction).
    if (
      usingSaved &&
      existing &&
      ((existing.base_url ?? null) !== baseUrl ||
        before?.type !== conn.connection ||
        (saved && conn.header && saved.header.toLowerCase() !== conn.header.toLowerCase()))
    )
      return { ok: false, error: "key_for_new_url" };
    const keyToTest = key || saved?.key || null;
    if (!keyToTest) return { ok: false, error: "key_required" };

    const name = target.kind === "builtin" ? PROVIDERS[target.provider].name : existing!.name;
    const test = await testConnection({ provider, name, key: keyToTest, baseUrl, header: conn.header ?? saved?.header ?? null, connection: conn.connection, tool: conn.tool });

    // Record the result only when it describes the saved configuration.
    if (existing && usingSaved && (existing.base_url ?? null) === baseUrl && (conn.connection === "api" || before?.tool === conn.tool)) {
      const { error } = await supabase.from("integrations").update(testColumns(test)).eq("id", existing.id);
      if (error) throw new Error("update failed");
      refresh();
    }
    return { ok: true, test };
  } catch {
    console.error("[integrations] test failed to run");
    return { ok: false, error: "failed" };
  }
}

/** Disconnect = delete the integration; its encrypted key is deleted with it (cascade). */
export async function disconnectIntegrationAction(input: z.input<typeof disconnectSchema>): Promise<DisconnectResult> {
  const admin = await requireAdmin();
  const parsed = disconnectSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  if (!(await allow("integration-write", [`user:${admin.id}`], WRITE_LIMIT, 60_000))) {
    return { ok: false, error: "rate_limited" };
  }
  try {
    const supabase = await createClient();
    const existing = await findRow(supabase, parsed.data.target);
    if (!existing) return { ok: false, error: "not_found" };
    const { error, count } = await supabase
      .from("integrations")
      .delete({ count: "exact" })
      .eq("id", existing.id);
    if (error || !count) throw new Error("delete failed");
    refresh();
    return { ok: true, name: existing.name, apps: existing.used_by.map(appName) };
  } catch {
    console.error("[integrations] disconnect failed");
    return { ok: false, error: "failed" };
  }
}

/** Add API (custom): "Test connection" (testOnly) or "Test and save". */
export async function addCustomIntegrationAction(input: z.input<typeof customSchema>): Promise<SaveResult> {
  const admin = await requireAdmin();
  const parsed = customSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrorsOf(parsed.error) };
  const { name, category, key, baseUrl, testOnly, usedBy } = parsed.data;
  const conn = resolveConnection("custom", { ...parsed.data, defaultModel: null });
  if (!conn.header) conn.header = "Authorization";

  if (!(await allow("integration-test", [`user:${admin.id}`], TEST_LIMIT, 60_000))) {
    return { ok: false, error: "rate_limited" };
  }
  if (!testOnly && !encryptionConfigured()) return { ok: false, error: "setup" };

  try {
    const supabase = await createClient();
    const { data: clash } = await supabase
      .from("integrations")
      .select("id")
      .eq("provider", "custom")
      .ilike("name", name.replace(/[\\%_]/g, (c) => `\\${c}`))
      .limit(1);
    if (clash && clash.length > 0) return { ok: false, error: "name_taken", fieldErrors: { name: "You already have an API with this name." } };

    if (!testOnly && conn.connection === "mcp" && !conn.tool) return { ok: false, error: "invalid", fieldErrors: { tool: NEED_TOOL } };
    const test = await testConnection({ provider: "custom", name, key, baseUrl, header: conn.header, connection: conn.connection, tool: conn.tool });
    if (testOnly) return test.ok ? { ok: true, name, test } : { ok: false, error: "test_failed", test };
    if (!test.ok) return { ok: false, error: "test_failed", test };

    const id = randomUUID();
    const { error: insErr } = await supabase.from("integrations").insert({
      id,
      provider: "custom",
      category,
      name,
      base_url: baseUrl,
      default_model: conn.connection === "mcp" ? conn.defaultModel : null,
      used_by: usedBy,
      key_saved_at: new Date().toISOString(),
      ...testColumns(test),
    });
    if (insErr) {
      if (insErr.code === "23505") return { ok: false, error: "name_taken", fieldErrors: { name: "You already have an API with this name." } };
      throw new Error("insert failed");
    }
    const { error: secErr } = await supabase
      .from("integration_secrets")
      .insert({ integration_id: id, ...secretColumns("custom", conn.header, key, id) });
    if (secErr) {
      await supabase.from("integrations").delete().eq("id", id);
      throw new Error("secret insert failed");
    }
    refresh();
    return { ok: true, name, test };
  } catch {
    console.error("[integrations] add custom failed");
    return { ok: false, error: "failed" };
  }
}

/** Header the saved key is sent in (decrypted server-side; only the header name is used). */
async function savedHeaderOf(row: IntegrationRow): Promise<string | null> {
  const stored = await readStoredKeyForAdminTest(row.id);
  return stored ? decodeSecret(row.provider, stored).header : null;
}
