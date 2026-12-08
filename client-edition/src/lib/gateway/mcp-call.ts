import "server-only";
import { after } from "next/server";
import { PROVIDERS, type AppSlug, type Provider } from "@/lib/integrations/catalog";
import { authHeaderFor } from "@/lib/integrations/connection";
import type { ResolvedKey } from "@/lib/integrations/keys";
import { McpError, mcpCallTool, mcpClose, mcpConnect, mcpListTools } from "@/lib/integrations/mcp";
import { isAuthToolError } from "@/lib/integrations/mcp-parse";
import { budgetFixUrl, fixUrlFor, gatewayError, type GatewayErrorCode } from "./errors";
import { loadUnitPriceOverrides } from "./price-overrides";
import type { Unit } from "./pricing";
import { UPSTREAMS } from "./providers";
import { checkBudget, costFor, logUsage, markKeyRejected } from "./usage";

/**
 * MCP-backed integrations through the gateway (connection type MCP in API Integrations):
 *
 *   POST /api/gateway/v1/<provider>/mcp/tools/call          {name?, arguments}
 *   POST /api/gateway/v1/custom/<id>/mcp/tools/call         same, for a custom MCP server
 *   POST /api/gateway/v1/<provider>/mcp/tools/list          {} -> {tools:[{name, description, params}], tool}
 *
 * The gateway opens the MCP session itself (initialize + tools/call), adds the stored auth
 * header, and answers `{ result }` (the JSON-RPC result: content, structuredContent, isError).
 * Only the lead-search tool an admin picked can be called (`name` may be left out); other tools
 * on the server (sending email, adding leads to campaigns…) are refused with path_not_allowed.
 * One usage event per call (unit = the provider's unit, or "call" for custom), like REST calls.
 */

const MCP_DEADLINE_MS = 45_000;
const MAX_ARGS_BYTES = 64 * 1024;

export function mcpUnit(provider: Provider): Unit {
  return provider === "custom" ? "call" : UPSTREAMS[provider].unit;
}

export async function handleMcpCall(a: {
  req: Request;
  app: AppSlug;
  feature: string | null;
  t0: number;
  provider: Provider;
  fixKey: string;
  resolved: ResolvedKey;
  action: string;
}): Promise<Response> {
  const { req, app, feature, t0, provider, fixKey, resolved, action } = a;
  const label = provider === "custom" ? resolved.name : PROVIDERS[provider].name;
  const unit = mcpUnit(provider);
  const endpoint = `mcp:${action}`;
  const fixUrl = fixUrlFor(fixKey);

  const log = (status: "ok" | "error", units: number, errorCode: string | null, httpStatus: number | null, tool: string | null) =>
    after(async () => {
      if (units > 0) await loadUnitPriceOverrides();
      await logUsage({
        integrationId: resolved.integrationId,
        provider,
        app,
        endpoint,
        model: tool,
        feature,
        unit,
        units,
        tokensIn: null,
        tokensOut: null,
        cost: units > 0 ? costFor(provider, unit, units, { tokensIn: null, tokensOut: null, reportedCost: null, model: null, units: null }, null, resolved.integrationId) : { cost: 0, source: "estimated" },
        status,
        httpStatus,
        latencyMs: Date.now() - t0,
        errorCode,
      });
    });
  const fail = (code: GatewayErrorCode, message: string, httpStatus: number | null, extra: { upstreamStatus?: number; retryAfter?: number; fixUrl?: string | null } = {}) => {
    log("error", 0, code, httpStatus, resolved.tool);
    return gatewayError(code, message, { app, provider, fixUrl: code === "key_rejected" || code === "integration_not_connected" ? fixUrl : (extra.fixUrl ?? null), ...extra });
  };

  if (req.method !== "POST" || (action !== "tools/call" && action !== "tools/list"))
    return gatewayError("path_not_allowed", "MCP integrations support POST …/mcp/tools/call and …/mcp/tools/list.", { app, provider });
  if (resolved.connection !== "mcp" || !resolved.baseUrl)
    return gatewayError("path_not_allowed", `${label} is connected by API key, not MCP. Call its REST paths instead.`, { app, provider });

  let body: { name?: unknown; arguments?: unknown } = {};
  const raw = await req.text().catch(() => "");
  if (raw.length > MAX_ARGS_BYTES) return gatewayError("payload_too_large", "MCP tool arguments are limited to 64 KB.", { app, provider });
  if (raw.trim()) {
    try {
      body = JSON.parse(raw) as typeof body;
    } catch {
      return gatewayError("bad_request", "The request body is not valid JSON.", { app, provider });
    }
  }

  let toolName: string | null = null;
  let args: Record<string, unknown> = {};
  if (action === "tools/call") {
    toolName = typeof body.name === "string" && body.name ? body.name : resolved.tool;
    if (!resolved.tool) return gatewayError("integration_not_connected", `${label} has no lead-search tool chosen. An admin can pick one in API Integrations.`, { app, provider, fixUrl });
    if (toolName !== resolved.tool)
      return gatewayError("path_not_allowed", `Only the tool chosen in API Integrations (${resolved.tool}) can be called on ${label}.`, { app, provider });
    if (body.arguments !== undefined && (typeof body.arguments !== "object" || body.arguments === null || Array.isArray(body.arguments)))
      return gatewayError("bad_request", "`arguments` must be an object.", { app, provider });
    args = (body.arguments as Record<string, unknown>) ?? {};
  }

  const budget = await checkBudget({ app, provider, integrationId: resolved.integrationId });
  if (!budget.ok) return fail("budget_exceeded", budget.message, null, { fixUrl: budgetFixUrl(), retryAfter: budget.retryAfter });

  let session;
  try {
    session = await mcpConnect(resolved.baseUrl, authHeaderFor(resolved.header, resolved.key), MCP_DEADLINE_MS);
    if (action === "tools/list") {
      const tools = await mcpListTools(session);
      log("ok", 0, null, 200, null);
      return Response.json({ tools: tools.map(({ name, description, params }) => ({ name, description, params })), tool: resolved.tool }, { headers: { "cache-control": "no-store", "x-ea-provider": provider } });
    }
    const result = await mcpCallTool(session, toolName!, args);
    if (isAuthToolError(result)) {
      const integrationId = resolved.integrationId;
      after(() => markKeyRejected(integrationId, provider, resolved.name, 401, app));
      return fail("key_rejected", `${label} rejected the saved key (401). An admin needs to replace it in API Integrations.`, 401, { upstreamStatus: 401 });
    }
    const isError = Boolean((result as { isError?: unknown } | null)?.isError);
    log(isError ? "error" : "ok", isError ? 0 : 1, isError ? "tool_error" : null, 200, toolName);
    return Response.json({ result }, { headers: { "cache-control": "no-store", "x-ea-provider": provider, "x-ea-tool": toolName! } });
  } catch (e) {
    if (req.signal.aborted) return gatewayError("upstream_error", "The request was cancelled.", { app, provider });
    if (!(e instanceof McpError)) return fail("upstream_error", `Couldn't reach ${label}'s MCP server.`, null);
    switch (e.code) {
      case "unauthorized":
      case "forbidden": {
        const integrationId = resolved.integrationId;
        const st = e.httpStatus ?? 401;
        after(() => markKeyRejected(integrationId, provider, resolved.name, st, app));
        return fail("key_rejected", `${label} rejected the saved key (${st}). An admin needs to replace it in API Integrations.`, st, { upstreamStatus: st });
      }
      case "rate_limited":
        return fail("rate_limited", `${label} is rate-limiting requests. Try again shortly.`, 429, { upstreamStatus: 429, retryAfter: 30 });
      case "timeout":
        return fail("timeout", `${label} didn't answer in time.`, null);
      case "blocked":
        return fail("host_not_allowed", `${label}'s address isn't allowed (private, local and internal addresses are blocked).`, null);
      default:
        return fail("upstream_error", `${label}'s MCP server answered with an error.`, e.httpStatus, e.httpStatus ? { upstreamStatus: e.httpStatus } : {});
    }
  } finally {
    if (session) void mcpClose(session);
  }
}
