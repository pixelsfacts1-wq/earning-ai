import "server-only";
import { PROVIDERS, type BuiltinProvider, type Provider } from "./catalog";
import { authHeaderFor, defaultAuthHeader } from "./connection";
import { McpError, mcpClose, mcpConnect, mcpListTools, type McpTool } from "./mcp";
import { BlockedHostError, safeRequest, type SafeResponse } from "./net";

/**
 * Connection tests: one real, cheap, read-only request per provider, made from the server.
 * Never a paid generation or a paid search. The key goes only to the provider's own host (or
 * the admin-set base URL, after the SSRF checks in net.ts). Upstream bodies are inspected
 * server-side and never returned; the browser only gets the short messages built here.
 *
 *   OpenRouter  GET  /api/v1/key            key info (free)
 *   OpenAI      GET  /v1/models             model list (free)
 *   Anthropic   GET  /v1/models             model list (free)
 *   Gemini      GET  /v1beta/models         model list (free; bad keys answer 400 API_KEY_INVALID)
 *   Exa         POST /search with {}        auth is checked first (bad key = 401); a valid key gets
 *                                           400 for the missing query, so no search runs ($0)
 *   Apollo      GET  /api/v1/auth/health    {"is_logged_in": true|false} (free)
 *   SalesRobot  MCP tools/call linkedin_account_list {size: 1} (read-only tool; tools/list does
 *                                           not check the key, the tool call does)
 *   Composio    GET  /api/v3/auth_configs?limit=1 (free)
 *   Resend      GET  /domains               (free; a sending-only key answers restricted_api_key = valid)
 *   Instantly   GET  /api/v2/workspaces/current (free)
 *   HeyReach    GET  /api/public/auth/CheckApiKey (free; 200 = valid key)
 *   Custom      GET  <base URL> with the chosen auth header ("Authorization: Bearer <key>" by default)
 *   MCP         initialize + tools/list on the server URL with the auth header (no tool is run)
 */

export type TestErrorCode =
  | "unauthorized"
  | "forbidden"
  | "rate_limited"
  | "timeout"
  | "unreachable"
  | "blocked"
  | "bad_response"
  | "server_error";

export type TestOutcome =
  | { ok: true; ms: number; note?: string; /** MCP: the server's tools. */ tools?: McpTool[] }
  | {
      ok: false;
      code: TestErrorCode;
      /** "401 Unauthorized. Create a new key in … then Replace key …" (alert body). */
      message: string;
      /** Short line under the key field ("Anthropic says this key is invalid or was revoked."). */
      fieldMessage?: string;
      ms?: number;
    };

export type TestTarget = {
  provider: Provider;
  /** Display name (provider name or the custom API's name). */
  name: string;
  key: string;
  /** Admin-set base URL (custom APIs: required; MCP: the server URL). */
  baseUrl?: string | null;
  /** Header that carries the key (default: the provider's own). */
  header?: string | null;
  /** "mcp" = test the MCP server at baseUrl; the chosen lead-search tool must exist when given. */
  connection?: "api" | "mcp";
  tool?: string | null;
};

const DEFAULT_BASE: Record<BuiltinProvider, string> = {
  openrouter: "https://openrouter.ai/api/v1",
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta",
  exa: "https://api.exa.ai",
  apollo: "https://api.apollo.io",
  salesrobot: "https://mcp.salesrobot.co",
  composio: "https://backend.composio.dev",
  resend: "https://api.resend.com",
  instantly: "https://api.instantly.ai/api/v2",
  heyreach: "https://api.heyreach.io/api/public",
};

/** Default MCP server URL per provider (Instantly's is fixed; others are per workspace). */
export function defaultMcpUrl(provider: Provider): string | null {
  return provider === "custom" ? null : (PROVIDERS[provider].mcpUrl ?? null);
}

function mcpFailure(t: TestTarget, url: string, e: unknown, ms: number): TestOutcome {
  if (!(e instanceof McpError)) return { ok: false, code: "unreachable", ms, message: `Couldn't reach ${hostOf(url)}. Check the server URL and try again.` };
  switch (e.code) {
    case "unauthorized":
      return {
        ok: false,
        code: "unauthorized",
        ms,
        message: `401 · The key was rejected. Copy a new one from ${keySource(t)}, check the auth header, then test again.`,
        fieldMessage: `${t.name} says this key is invalid or was revoked.`,
      };
    case "forbidden":
      return { ok: false, code: "forbidden", ms, message: `${e.httpStatus ?? 403} · ${t.name} accepted the key but refused access. Check its permissions.` };
    case "rate_limited":
      return { ok: false, code: "rate_limited", ms, message: `429 · ${t.name} is rate-limiting this key. Wait a minute and try again.` };
    case "timeout":
      return { ok: false, code: "timeout", ms, message: "Timed out after 10 s. Check the server URL and the API key header, then try again." };
    case "blocked":
      return { ok: false, code: "blocked", ms, message: "That address isn't allowed. Use a public https:// URL (private, local and internal addresses are blocked)." };
    case "server_error":
      return { ok: false, code: "server_error", ms, message: `${hostOf(url)} answered ${e.httpStatus}. It may be having problems. Try again in a few minutes.` };
    case "unreachable":
      return { ok: false, code: "unreachable", ms, message: `Couldn't reach ${hostOf(url)}. Check the server URL and try again.` };
    default:
      return { ok: false, code: "bad_response", ms, message: `${hostOf(url)} didn't answer like an MCP server (Streamable HTTP). Check the server URL.` };
  }
}

/** MCP: initialize + tools/list. Never calls a tool (tools can cost money or change data). */
export async function testMcp(t: TestTarget): Promise<TestOutcome> {
  const url = t.baseUrl || defaultMcpUrl(t.provider);
  if (!url) return { ok: false, code: "blocked", message: "Add the MCP server URL (https://…) first." };
  const started = Date.now();
  let session;
  try {
    session = await mcpConnect(url, authHeaderFor(t.header || defaultAuthHeader(t.provider), t.key));
    const tools = await mcpListTools(session);
    const ms = Date.now() - started;
    if (!tools.length) return { ok: false, code: "bad_response", ms, message: `${t.name} answered, but its MCP server offers no tools.` };
    if (t.tool && !tools.some((x) => x.name === t.tool))
      return { ok: false, code: "bad_response", ms, message: `${t.name} no longer offers the tool “${t.tool}”. Discover tools again and pick one.` };
    return { ok: true, ms, tools };
  } catch (e) {
    return mcpFailure(t, url, e, Date.now() - started);
  } finally {
    if (session) void mcpClose(session);
  }
}

function join(base: string, path: string) {
  return `${base.replace(/\/+$/, "")}${path}`;
}

function safeJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

function hostOf(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return "that address";
  }
}

function keySource(t: TestTarget) {
  return t.provider === "custom" ? `${t.name}’s dashboard` : PROVIDERS[t.provider].keySource;
}

function unauthorized(t: TestTarget, ms?: number): TestOutcome {
  return {
    ok: false,
    code: "unauthorized",
    ms,
    message:
      t.provider === "custom"
        ? `401 Unauthorized. ${t.name} rejected this key. Create a new key in ${keySource(t)}, paste it here and test again.`
        : `401 Unauthorized. Create a new key in ${keySource(t)}, click Replace key, paste it and test again.`,
    fieldMessage: `${t.name} says this key is invalid or was revoked.`,
  };
}

/** Generic mapping for statuses the provider-specific checks did not handle. */
function fromStatus(t: TestTarget, res: SafeResponse): TestOutcome {
  const s = res.status;
  if (s === 401) return unauthorized(t, res.ms);
  if (s === 403)
    return {
      ok: false,
      code: "forbidden",
      ms: res.ms,
      message: `403 Forbidden. ${t.name} accepted the key but refused access. Check its permissions in ${keySource(t)}.`,
      fieldMessage: `${t.name} says this key doesn't have access.`,
    };
  if (s === 402)
    return {
      ok: false,
      code: "forbidden",
      ms: res.ms,
      message: `402 Payment required. Add credits or a plan in ${keySource(t)}, then test again.`,
      fieldMessage: `${t.name} says this account has no credits.`,
    };
  if (s === 429)
    return {
      ok: false,
      code: "rate_limited",
      ms: res.ms,
      message: `429 Too many requests. ${t.name} is rate-limiting this key. Wait a minute and test again.`,
    };
  if (s >= 500)
    return {
      ok: false,
      code: "server_error",
      ms: res.ms,
      message: `${t.name} answered ${s}. It may be having problems. Try again in a few minutes.`,
    };
  return {
    ok: false,
    code: "bad_response",
    ms: res.ms,
    message: `${t.name} answered ${s}, which doesn't look like a working connection. Check the base URL and the key.`,
  };
}

function fromError(t: TestTarget, url: string, e: unknown): TestOutcome {
  if (e instanceof BlockedHostError)
    return {
      ok: false,
      code: "blocked",
      message: "That address isn't allowed. Use a public https:// URL (private, local and internal addresses are blocked).",
    };
  const name = e instanceof Error ? e.name : "";
  if (name === "TimeoutError")
    return {
      ok: false,
      code: "timeout",
      message: `No answer from ${hostOf(url)} within 10 s. Check the base URL or try again later.`,
    };
  return {
    ok: false,
    code: "unreachable",
    message: `Couldn't reach ${hostOf(url)}. Check the base URL and try again.`,
  };
}

async function run(t: TestTarget, url: string, init: Omit<Parameters<typeof safeRequest>[0], "url">, check: (r: SafeResponse) => TestOutcome) {
  try {
    const res = await safeRequest({ ...init, url });
    return check(res);
  } catch (e) {
    return fromError(t, url, e);
  }
}

const ok2xx = (t: TestTarget) => (r: SafeResponse) =>
  r.status >= 200 && r.status < 300 ? ({ ok: true, ms: r.ms } as const) : fromStatus(t, r);

export async function testConnection(t: TestTarget): Promise<TestOutcome> {
  const key = t.key;
  if (t.connection === "mcp") return testMcp(t);
  if (t.provider === "custom") {
    if (!t.baseUrl) return { ok: false, code: "blocked", message: "Add the API's base URL (https://…) first." };
    return run(t, t.baseUrl, { headers: authHeaderFor(t.header || "Authorization", key) }, (r) => {
      if (r.status >= 200 && r.status < 300) return { ok: true, ms: r.ms };
      if (r.status >= 300 && r.status < 400)
        return {
          ok: false,
          code: "bad_response",
          ms: r.ms,
          message: `${hostOf(t.baseUrl!)} answered with a redirect (${r.status}). Use the final https:// API URL; redirects aren't followed.`,
        };
      return fromStatus(t, r);
    });
  }

  const base = t.baseUrl || DEFAULT_BASE[t.provider];
  switch (t.provider) {
    case "openrouter":
      return run(t, join(base, "/key"), { headers: { authorization: `Bearer ${key}` } }, ok2xx(t));
    case "openai":
      return run(t, join(base, "/models"), { headers: { authorization: `Bearer ${key}` } }, ok2xx(t));
    case "anthropic":
      return run(
        t,
        join(base, "/models?limit=1"),
        { headers: { "x-api-key": key, "anthropic-version": "2023-06-01" } },
        ok2xx(t),
      );
    case "gemini":
      return run(t, join(base, "/models?pageSize=1"), { headers: { "x-goog-api-key": key } }, (r) => {
        if (r.status >= 200 && r.status < 300) return { ok: true, ms: r.ms };
        if (r.status === 400 && /API_KEY_INVALID|API key not valid/.test(r.body)) return unauthorized(t, r.ms);
        return fromStatus(t, r);
      });
    case "exa":
      return run(
        t,
        join(base, "/search"),
        { method: "POST", headers: { "x-api-key": key, "content-type": "application/json" }, body: "{}" },
        (r) => {
          // Auth passed, request rejected for the missing query: valid key, nothing billed.
          if (r.status === 400 || r.status === 422) return { ok: true, ms: r.ms };
          if (r.status >= 200 && r.status < 300) return { ok: true, ms: r.ms };
          return fromStatus(t, r);
        },
      );
    case "apollo":
      return run(t, join(base, "/api/v1/auth/health"), { headers: { "x-api-key": key } }, (r) => {
        if (r.status >= 200 && r.status < 300) {
          const j = safeJson(r.body) as { is_logged_in?: unknown } | null;
          return j?.is_logged_in === true ? { ok: true, ms: r.ms } : unauthorized(t, r.ms);
        }
        return fromStatus(t, r);
      });
    case "salesrobot":
      return run(
        t,
        base,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${key}`,
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: "linkedin_account_list", arguments: { page: 0, size: 1 } },
          }),
        },
        (r) => {
          if (r.status < 200 || r.status >= 300) return fromStatus(t, r);
          // Streamable HTTP: JSON or one SSE "data:" line carrying the JSON-RPC response.
          const raw = r.body.includes("data:")
            ? r.body
                .split("\n")
                .filter((l) => l.startsWith("data:"))
                .map((l) => l.slice(5).trim())
                .join("")
            : r.body;
          const j = safeJson(raw) as {
            result?: { isError?: boolean; content?: Array<{ text?: unknown }> };
            error?: unknown;
          } | null;
          if (!j || j.error || !j.result) return { ok: false, code: "bad_response", ms: r.ms, message: "SalesRobot answered, but not like an MCP server. Try again later." };
          if (j.result.isError) {
            const text = String(j.result.content?.[0]?.text ?? "");
            if (/\b401\b|\b403\b|unauthori[sz]ed|invalid token/i.test(text)) return unauthorized(t, r.ms);
            return { ok: false, code: "bad_response", ms: r.ms, message: "SalesRobot accepted the request but its test call failed. Try again later." };
          }
          return { ok: true, ms: r.ms };
        },
      );
    case "composio":
      return run(t, join(base, "/api/v3/auth_configs?limit=1"), { headers: { "x-api-key": key } }, ok2xx(t));
    case "instantly":
      return run(t, join(DEFAULT_BASE.instantly, "/workspaces/current"), { headers: { authorization: `Bearer ${key}` } }, ok2xx(t));
    case "heyreach":
      return run(t, join(DEFAULT_BASE.heyreach, "/auth/CheckApiKey"), { headers: { "x-api-key": key } }, ok2xx(t));
    case "resend":
      return run(t, join(base, "/domains"), { headers: { authorization: `Bearer ${key}` } }, (r) => {
        if (r.status >= 200 && r.status < 300) return { ok: true, ms: r.ms };
        const j = safeJson(r.body) as { name?: unknown; message?: unknown } | null;
        if (r.status === 401 && j?.name === "restricted_api_key")
          return { ok: true, ms: r.ms, note: "Sending-only key: it can send email but not manage domains." };
        if (r.status === 400 && /api key is invalid/i.test(String(j?.message ?? ""))) return unauthorized(t, r.ms);
        return fromStatus(t, r);
      });
  }
}
