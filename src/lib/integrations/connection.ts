import { PROVIDERS, type ConnectionType, type Provider } from "./catalog";

/**
 * API | MCP connections, stored in the existing integration columns (no extra columns):
 *
 *   base_url        API: the custom API's base URL (built-ins: ignored by the gateway)
 *                   MCP: the MCP server URL (Streamable HTTP endpoint)
 *   default_model   MCP: "mcp:<tool for lead search>" ("mcp:" while no tool is chosen yet)
 *   key_ciphertext  the key, or (when it is sent in a header other than the provider's default)
 *                   "ea-auth:v1:" + {"h": header, "k": key}, encrypted as before (write-only)
 *
 * Shared by server and client code: nothing secret is decided here, only formats.
 */

const MCP_PREFIX = "mcp:";
const SECRET_PREFIX = "ea-auth:v1:";

/** MCP tool names (spec: letters, digits, "_", "-", "."), within default_model's 100 chars. */
export const MCP_TOOL_RE = /^[A-Za-z0-9_.-]{1,96}$/;

/** Header names an admin may choose for the key. Hop-by-hop / transport headers are refused. */
export const AUTH_HEADER_RE = /^[A-Za-z][A-Za-z0-9-]{0,39}$/;
const RESERVED_HEADERS = new Set([
  "host",
  "content-length",
  "content-type",
  "content-encoding",
  "accept",
  "accept-encoding",
  "connection",
  "keep-alive",
  "transfer-encoding",
  "te",
  "upgrade",
  "cookie",
  "proxy-authorization",
  "user-agent",
  "mcp-session-id",
  "mcp-protocol-version",
  "last-event-id",
]);

export function isAllowedAuthHeader(h: string): boolean {
  return AUTH_HEADER_RE.test(h) && !RESERVED_HEADERS.has(h.toLowerCase());
}

export type Connection = { type: ConnectionType; tool: string | null };

/** Connection type + lead-search tool from the stored default_model. */
export function connectionOf(defaultModel: string | null | undefined): Connection {
  if (typeof defaultModel === "string" && defaultModel.startsWith(MCP_PREFIX)) {
    const tool = defaultModel.slice(MCP_PREFIX.length);
    return { type: "mcp", tool: MCP_TOOL_RE.test(tool) ? tool : null };
  }
  return { type: "api", tool: null };
}

/** default_model value for an MCP connection. */
export function mcpModelValue(tool: string | null): string {
  return `${MCP_PREFIX}${tool && MCP_TOOL_RE.test(tool) ? tool : ""}`;
}

/** The provider's own key header (custom APIs: Authorization). */
export function defaultAuthHeader(provider: Provider): string {
  return provider === "custom" ? "Authorization" : (PROVIDERS[provider].authHeader ?? "Authorization");
}

/** "Bearer abc" -> "abc" (people paste either). */
export function stripBearer(key: string): string {
  return key.trim().replace(/^bearer\s+/i, "");
}

/** Plaintext to encrypt: the bare key when it goes in the default header, else header + key. */
export function encodeSecret(provider: Provider, header: string | null | undefined, key: string): string {
  const k = stripBearer(key);
  const h = header?.trim();
  if (!h || h.toLowerCase() === defaultAuthHeader(provider).toLowerCase()) return k;
  return `${SECRET_PREFIX}${JSON.stringify({ h, k })}`;
}

/** Decrypted plaintext -> { header, key }. Legacy rows hold the bare key. */
export function decodeSecret(provider: Provider, plaintext: string): { header: string; key: string } {
  if (plaintext.startsWith(SECRET_PREFIX)) {
    try {
      const j = JSON.parse(plaintext.slice(SECRET_PREFIX.length)) as { h?: unknown; k?: unknown };
      if (typeof j.h === "string" && typeof j.k === "string" && isAllowedAuthHeader(j.h)) return { header: j.h, key: j.k };
    } catch {
      /* fall through: treat as a bare key */
    }
  }
  return { header: defaultAuthHeader(provider), key: plaintext };
}

/** The request header for a key: Authorization gets "Bearer ", any other header the bare key. */
export function authHeaderFor(header: string, key: string): Record<string, string> {
  const name = header.toLowerCase();
  return { [name]: name === "authorization" ? `Bearer ${stripBearer(key)}` : stripBearer(key) };
}

/** Masked hint stored with the key: "Bearer …7c3e" for Authorization headers. */
export function hintPrefix(header: string | null | undefined): string {
  return header?.toLowerCase() === "authorization" ? "Bearer " : "";
}
