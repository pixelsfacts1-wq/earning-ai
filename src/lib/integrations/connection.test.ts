import { describe, expect, it } from "vitest";
import { UPSTREAMS, findRoute } from "@/lib/gateway/providers";
import { connectionLabel, connectionsOf } from "./catalog";
import { authHeaderFor, connectionOf, decodeSecret, encodeSecret, isAllowedAuthHeader, mcpModelValue } from "./connection";
import { isAuthToolError, parseMcpMessages } from "./mcp-parse";
import { customSchema, saveSchema } from "./schemas";

describe("API | MCP connections", () => {
  it("stores the MCP tool in default_model", () => {
    expect(connectionOf(null)).toEqual({ type: "api", tool: null });
    expect(connectionOf("gpt-4o-mini")).toEqual({ type: "api", tool: null });
    expect(connectionOf(mcpModelValue("search_leads"))).toEqual({ type: "mcp", tool: "search_leads" });
    expect(connectionOf("mcp:")).toEqual({ type: "mcp", tool: null });
    expect(mcpModelValue("bad name!")).toBe("mcp:");
    // Fits the integrations.default_model check constraint.
    expect(/^[A-Za-z0-9._:/@-]{1,100}$/.test(mcpModelValue("search_leads"))).toBe(true);
  });

  it("keeps bare keys for the default header and wraps other headers", () => {
    expect(encodeSecret("heyreach", "X-API-KEY", "abc12345")).toBe("abc12345");
    expect(encodeSecret("instantly", "Authorization", "Bearer abc12345")).toBe("abc12345");
    const wrapped = encodeSecret("custom", "X-Api-Token", "abc12345");
    expect(wrapped).not.toBe("abc12345");
    expect(decodeSecret("custom", wrapped)).toEqual({ header: "X-Api-Token", key: "abc12345" });
    // Legacy rows hold the bare key.
    expect(decodeSecret("exa", "exa_123")).toEqual({ header: "x-api-key", key: "exa_123" });
  });

  it("builds the auth header", () => {
    expect(authHeaderFor("Authorization", "k1")).toEqual({ authorization: "Bearer k1" });
    expect(authHeaderFor("Authorization", "Bearer k1")).toEqual({ authorization: "Bearer k1" });
    expect(authHeaderFor("X-API-KEY", "k1")).toEqual({ "x-api-key": "k1" });
  });

  it("refuses transport headers as auth headers", () => {
    for (const h of ["Host", "Cookie", "Content-Length", "Mcp-Session-Id", "x y", ""]) expect(isAllowedAuthHeader(h)).toBe(false);
    for (const h of ["Authorization", "X-API-KEY", "x-api-token"]) expect(isAllowedAuthHeader(h)).toBe(true);
  });

  it("offers API or MCP per provider", () => {
    expect(connectionsOf("apollo")).toEqual(["api"]);
    expect(connectionsOf("instantly")).toEqual(["api", "mcp"]);
    expect(connectionsOf("heyreach")).toEqual(["api", "mcp"]);
    expect(connectionsOf("custom")).toEqual(["api", "mcp"]);
    expect(connectionLabel(["api", "mcp"])).toBe("API or MCP");
  });

  it("validates the Add API input", () => {
    const ok = customSchema.safeParse({ name: "Company CRM", category: "lead_data", key: "Bearer abcdefgh123", baseUrl: "crm.acme.io/mcp", connection: "mcp", header: "", tool: "search_leads", testOnly: true });
    expect(ok.success && ok.data.key).toBe("abcdefgh123");
    expect(ok.success && ok.data.baseUrl).toBe("https://crm.acme.io/mcp");
    expect(ok.success && ok.data.header).toBeNull();
    const badHeader = saveSchema.safeParse({ target: { kind: "builtin", provider: "heyreach" }, key: "", defaultModel: "", baseUrl: "", usedBy: [], connection: "mcp", header: "Host", tool: "" });
    expect(badHeader.success).toBe(false);
    const badTool = saveSchema.safeParse({ target: { kind: "builtin", provider: "heyreach" }, key: "", defaultModel: "", baseUrl: "", usedBy: [], connection: "mcp", header: "", tool: "rm -rf" });
    expect(badTool.success).toBe(false);
  });
});

describe("MCP answers", () => {
  it("reads JSON and SSE bodies", () => {
    expect(parseMcpMessages('{"jsonrpc":"2.0","id":1,"result":{"tools":[]}}')[0].id).toBe(1);
    const sse = 'event: message\ndata: {"jsonrpc":"2.0","id":2,\ndata: "result":{"ok":true}}\n\nevent: message\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}\n\n';
    const msgs = parseMcpMessages(sse);
    expect(msgs.find((m) => m.id === 2)?.result).toEqual({ ok: true });
    expect(parseMcpMessages("not json")).toEqual([]);
  });
  it("spots a refused key inside a tool error", () => {
    expect(isAuthToolError({ isError: true, content: [{ type: "text", text: "HTTP 401 Unauthorized" }] })).toBe(true);
    expect(isAuthToolError({ isError: true, content: [{ type: "text", text: "No leads match" }] })).toBe(false);
    expect(isAuthToolError({ content: [] })).toBe(false);
  });
});

describe("lead data gateway routes", () => {
  it("allows only read routes for Instantly and HeyReach", () => {
    expect(findRoute(UPSTREAMS.instantly, "POST", "/supersearch-enrichment/preview-leads-from-supersearch")).not.toBeNull();
    expect(findRoute(UPSTREAMS.instantly, "POST", "/supersearch-enrichment/enrich-leads-from-supersearch")).toBeNull();
    expect(findRoute(UPSTREAMS.instantly, "POST", "/emails")).toBeNull();
    expect(findRoute(UPSTREAMS.heyreach, "POST", "/list/GetLeadsFromList")).not.toBeNull();
    expect(findRoute(UPSTREAMS.heyreach, "POST", "/campaign/AddLeadsToCampaignV2")).toBeNull();
    expect(UPSTREAMS.instantly.auth("k", "/x")).toEqual({ authorization: "Bearer k" });
    expect(UPSTREAMS.heyreach.auth("k", "/x")).toEqual({ "x-api-key": "k" });
  });
});

describe("MCP tool params", () => {
  it("keeps top-level schema properties", async () => {
    const { paramsOf } = await import("./mcp-parse");
    expect(paramsOf({ type: "object", properties: { query: { type: "string", description: "What to find" }, limit: { type: ["integer", "null"] } }, required: ["query"] })).toEqual([
      { name: "query", type: "string", required: true, description: "What to find" },
      { name: "limit", type: "integer", required: false },
    ]);
    expect(paramsOf(null)).toEqual([]);
  });
});
