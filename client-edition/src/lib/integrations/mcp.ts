import "server-only";
import { BlockedHostError } from "./net";
import { readCapped, upstreamRequest } from "@/lib/gateway/upstream";
import { paramsOf, parseMcpMessages, type McpTool } from "./mcp-parse";

export { parseMcpMessages, type McpTool } from "./mcp-parse";

/**
 * Minimal MCP client (Streamable HTTP transport, JSON-RPC 2.0) for MCP-backed integrations:
 * "Discover tools" / "Test connection" in API Integrations and the gateway's
 * /api/gateway/v1/<provider>/mcp/tools/call. Every request goes through the gateway's SSRF-guarded
 * HTTPS client (public https only, no redirects, per-call deadline); the auth header is added here
 * on the server and never returned. Responses may be plain JSON or SSE ("data:" lines).
 *
 *   initialize  -> (Mcp-Session-Id) -> notifications/initialized -> tools/list | tools/call
 */

export const MCP_PROTOCOL_VERSION = "2025-06-18";
const MAX_MCP_BYTES = 4 * 1024 * 1024;

export class McpError extends Error {
  constructor(
    public code: "unauthorized" | "forbidden" | "rate_limited" | "timeout" | "unreachable" | "blocked" | "bad_response" | "server_error" | "tool_error",
    message: string,
    public httpStatus: number | null = null,
  ) {
    super(message);
    this.name = "McpError";
  }
}

export type McpSession = {
  url: string;
  auth: Record<string, string>;
  sessionId: string | null;
  protocolVersion: string;
  deadline: number;
  nextId: number;
};

async function post(s: McpSession, body: unknown, expectId: number | null): Promise<unknown> {
  const remaining = s.deadline - Date.now();
  if (remaining <= 0) throw new McpError("timeout", "timeout");
  let res;
  try {
    res = await upstreamRequest({
      url: s.url,
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "user-agent": "EarningAI-MCP/1.0",
        "mcp-protocol-version": s.protocolVersion,
        ...(s.sessionId ? { "mcp-session-id": s.sessionId } : {}),
        ...s.auth,
      },
      body: Buffer.from(JSON.stringify(body), "utf8"),
      deadlineMs: remaining,
    });
  } catch (e) {
    if (e instanceof BlockedHostError) throw new McpError("blocked", "blocked");
    if (e instanceof Error && e.name === "TimeoutError") throw new McpError("timeout", "timeout");
    throw new McpError("unreachable", "unreachable");
  }
  const sid = res.headers["mcp-session-id"];
  if (sid && sid.length <= 200) s.sessionId = sid;
  const text = await readCapped(res.body, MAX_MCP_BYTES).finally(() => res.done());
  const st = res.status;
  if (st === 401) throw new McpError("unauthorized", "401", st);
  if (st === 403 || st === 402) throw new McpError("forbidden", String(st), st);
  if (st === 429) throw new McpError("rate_limited", "429", st);
  if (st >= 500) throw new McpError("server_error", String(st), st);
  if (st >= 300 && st < 400) throw new McpError("bad_response", `redirect ${st}`, st);
  if (st < 200 || st >= 300) throw new McpError("bad_response", String(st), st);
  if (expectId === null) return null; // a notification: 202 Accepted, no body
  const msg = parseMcpMessages(text).find((m) => m.id === expectId) ?? null;
  if (!msg) throw new McpError("bad_response", "no JSON-RPC answer", st);
  if (msg.error) {
    const m = String(msg.error.message ?? "").slice(0, 200);
    if (/\b401\b|unauthori[sz]ed|invalid (api )?key|invalid token/i.test(m)) throw new McpError("unauthorized", m, 401);
    throw new McpError("bad_response", m || "JSON-RPC error", st);
  }
  return msg.result;
}

async function rpc(s: McpSession, method: string, params: unknown): Promise<unknown> {
  const id = s.nextId++;
  return post(s, { jsonrpc: "2.0", id, method, params }, id);
}

/** Opens a session (initialize + notifications/initialized). `timeoutMs` covers the whole exchange. */
export async function mcpConnect(url: string, auth: Record<string, string>, timeoutMs = 10_000): Promise<McpSession> {
  const s: McpSession = { url, auth, sessionId: null, protocolVersion: MCP_PROTOCOL_VERSION, deadline: Date.now() + timeoutMs, nextId: 1 };
  const init = (await rpc(s, "initialize", {
    protocolVersion: MCP_PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: "earning-ai", version: "1.0" },
  })) as { protocolVersion?: unknown } | null;
  if (typeof init?.protocolVersion === "string" && init.protocolVersion.length <= 20) s.protocolVersion = init.protocolVersion;
  await post(s, { jsonrpc: "2.0", method: "notifications/initialized" }, null).catch((e) => {
    // Some servers answer the notification with 4xx/405; the session still works.
    if (e instanceof McpError && (e.code === "unauthorized" || e.code === "timeout")) throw e;
  });
  return s;
}

/** tools/list, following pagination (max 5 pages, 200 tools). */
export async function mcpListTools(s: McpSession): Promise<McpTool[]> {
  const out: McpTool[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 5; page++) {
    const r = (await rpc(s, "tools/list", cursor ? { cursor } : {})) as { tools?: unknown; nextCursor?: unknown } | null;
    for (const t of Array.isArray(r?.tools) ? r.tools : []) {
      const o = t as { name?: unknown; description?: unknown; inputSchema?: unknown; annotations?: { readOnlyHint?: unknown } };
      if (typeof o?.name !== "string" || !o.name || o.name.length > 128) continue;
      out.push({
        name: o.name,
        description: typeof o.description === "string" ? o.description.replace(/\s+/g, " ").trim().slice(0, 160) : "",
        readOnly: o.annotations?.readOnlyHint === true,
        params: paramsOf(o.inputSchema),
      });
      if (out.length >= 200) return out;
    }
    cursor = typeof r?.nextCursor === "string" && r.nextCursor ? r.nextCursor : undefined;
    if (!cursor) break;
  }
  return out;
}

/** tools/call -> the JSON-RPC result ({ content, structuredContent?, isError? }). */
export async function mcpCallTool(s: McpSession, name: string, args: Record<string, unknown>): Promise<unknown> {
  return rpc(s, "tools/call", { name, arguments: args });
}

/** Ends the session (DELETE is optional in the spec; errors are ignored). */
export async function mcpClose(s: McpSession): Promise<void> {
  if (!s.sessionId) return;
  try {
    const res = await upstreamRequest({
      url: s.url,
      method: "DELETE",
      headers: { "mcp-session-id": s.sessionId, "mcp-protocol-version": s.protocolVersion, "user-agent": "EarningAI-MCP/1.0", ...s.auth },
      body: null,
      deadlineMs: 3_000,
    });
    res.done();
    res.body.destroy();
  } catch {
    /* ignore */
  }
}
