/** Pure helpers for MCP Streamable HTTP answers (unit-tested; no I/O). */

/** A tool's argument (top-level inputSchema property): enough for an app to fill in a search. */
export type McpParam = { name: string; type: string; required: boolean; description?: string };
export type McpTool = { name: string; description: string; readOnly: boolean; params?: McpParam[] };

/** Top-level properties of a JSON Schema (max 30), for apps that map their search onto a tool. */
export function paramsOf(schema: unknown): McpParam[] {
  const s = schema as { properties?: Record<string, { type?: unknown; description?: unknown }>; required?: unknown } | null;
  if (!s?.properties || typeof s.properties !== "object") return [];
  const required = Array.isArray(s.required) ? s.required.filter((x): x is string => typeof x === "string") : [];
  return Object.entries(s.properties)
    .slice(0, 30)
    .filter(([k]) => /^[A-Za-z0-9_.-]{1,64}$/.test(k))
    .map(([k, v]) => ({
      name: k,
      type: Array.isArray(v?.type) ? String(v.type[0] ?? "") : typeof v?.type === "string" ? v.type : "",
      required: required.includes(k),
      ...(typeof v?.description === "string" ? { description: v.description.replace(/\s+/g, " ").slice(0, 120) } : {}),
    }));
}

export type JsonRpcMessage = {
  jsonrpc?: string;
  id?: number | string | null;
  result?: unknown;
  error?: { code?: number; message?: unknown };
  method?: string;
};

/**
 * Every JSON-RPC message in a Streamable HTTP response body: one JSON object or array, or SSE
 * events whose "data:" lines (possibly several per event) carry JSON.
 */
export function parseMcpMessages(body: string): JsonRpcMessage[] {
  const parse = (t: string): unknown => {
    try {
      return JSON.parse(t);
    } catch {
      return null;
    }
  };
  const flat = (v: unknown): JsonRpcMessage[] =>
    Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : v && typeof v === "object" ? [v as JsonRpcMessage] : [];
  const whole = parse(body.trim());
  if (whole) return flat(whole);
  const out: JsonRpcMessage[] = [];
  for (const event of body.replace(/\r\n/g, "\n").split(/\n\n+/)) {
    const data = event
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).replace(/^ /, ""))
      .join("\n");
    if (data) out.push(...flat(parse(data)));
  }
  return out;
}

/** True when a tools/call result is a tool error that says the key was refused. */
export function isAuthToolError(result: unknown): boolean {
  const r = result as { isError?: unknown; content?: Array<{ text?: unknown }> } | null;
  if (!r?.isError) return false;
  const text = (r.content ?? []).map((c) => String(c?.text ?? "")).join(" ");
  return /\b401\b|\b403\b|unauthori[sz]ed|invalid token|invalid api key/i.test(text);
}
