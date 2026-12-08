import "server-only";
import { Readable } from "node:stream";
import { after } from "next/server";
import { BlockedHostError } from "@/lib/integrations/net";
import { PROVIDERS, isBuiltinProvider, type AppSlug, type Provider } from "@/lib/integrations/catalog";
import { availabilityForApp, lookupAiForApp, lookupKeyForApp, type KeyLookup, type ResolvedKey } from "@/lib/integrations/keys";
import { siteUrl } from "@/lib/site-url";
import { allowAppRequest, authenticateApp } from "./app-auth";
import { budgetFixUrl, fixUrlFor, gatewayError, shouldFallBack, upstreamMessage, type GatewayErrorCode } from "./errors";
import { loadUnitPriceOverrides } from "./price-overrides";
import { speechCost, transcriptionCost, type Unit } from "./pricing";
import {
  AI_AUDIO_MODELS,
  AI_ROUTES,
  AI_SPEECH_VOICES,
  BASE_PASS_HEADERS,
  CUSTOM_UPSTREAM,
  OPENROUTER_ONLY_FIELDS,
  RESPONSE_PASS_HEADERS,
  RESPONSE_PASS_PREFIXES,
  STRIPPED_QUERY_PARAMS,
  UPSTREAMS,
  aiProvidersFor,
  findRoute,
  normalisePath,
  type Route,
  type UpstreamDef,
} from "./providers";
import { readCapped, upstreamRequest } from "./upstream";
import { UsageTap, audioSeconds, checkBudget, costFor, logUsage, markKeyRejected, multipartField, setMultipartField, type Extracted } from "./usage";
import { pausesFor } from "@/lib/spend/budget";
import { authHeaderFor } from "@/lib/integrations/connection";
import { handleMcpCall, mcpUnit } from "./mcp-call";

/**
 * POST|GET|PUT|PATCH|DELETE /api/gateway/v1/<provider>/<path…>
 *
 *   1. authenticate the calling app (Bearer app token) and apply its rate limit;
 *   2. check the method + path against the provider's allow-list;
 *   3. resolve the integration: connected, and the app switched on in "Used by"
 *      ("ai" = the first connected AI model with the app on, OpenAI-compatible routes only);
 *   4. checkBudget(): "Pause usage" spend caps / workspace budget (src/lib/spend/budget.ts);
 *   5. forward to the provider's fixed base URL (custom: its stored, SSRF-checked base URL)
 *      with only allow-listed headers, the key injected server-side, no redirects followed,
 *      size and time limits;
 *   6. stream the response back and log one usage event (after the response).
 * Errors are structured JSON (see errors.ts). Bodies and keys are never logged.
 */

const MAX_REQUEST_BYTES = 2 * 1024 * 1024;
const MAX_RESPONSE_BYTES = 20 * 1024 * 1024;
const LLM_DEADLINE_MS = 120_000;
const DEFAULT_DEADLINE_MS = 60_000;
const FEATURE_RE = /^[a-z0-9][a-z0-9._:-]{0,59}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Target = {
  provider: Provider;
  /** "openrouter" or the custom row id (for fixUrl). */
  fixKey: string | null;
  def: Omit<UpstreamDef, "base">;
  base: string;
  upstreamPath: string;
  route: Route;
  resolved: ResolvedKey;
  viaAi: boolean;
  /** The "ai" path the app called (e.g. "/audio/speech"), null for direct provider calls. */
  aiPath: string | null;
};

type Ctx = { app: AppSlug; feature: string | null; t0: number };

function featureOf(req: Request): string | null {
  const f = req.headers.get("x-ea-feature")?.trim().toLowerCase() ?? "";
  return FEATURE_RE.test(f) ? f : null;
}

function logFailure(ctx: Ctx, provider: Provider | null, integrationId: string | null, endpoint: string, code: GatewayErrorCode, httpStatus: number | null, unit: Unit, model: string | null = null) {
  if (!provider) return;
  after(() =>
    logUsage({
      integrationId,
      provider,
      app: ctx.app,
      endpoint,
      model,
      feature: ctx.feature,
      unit,
      units: 0,
      tokensIn: null,
      tokensOut: null,
      cost: { cost: 0, source: "estimated" },
      status: "error",
      httpStatus,
      latencyMs: Date.now() - ctx.t0,
      errorCode: code,
    }),
  );
}

function lookupError(lookup: Exclude<KeyLookup, { ok: true }>, label: string, provider: Provider | null, fixKey: string | null, app: AppSlug): { code: GatewayErrorCode; message: string; fixUrl: string } {
  const fixUrl = fixUrlFor(fixKey);
  switch (lookup.reason) {
    case "app_not_enabled":
      return { code: "app_not_enabled", message: `${label} is connected, but it is switched off for ${app}. An admin can switch it on under "Used by" in API Integrations.`, fixUrl };
    case "key_error":
      if (lookup.lastErrorCode === "unauthorized" || lookup.lastErrorCode === "forbidden")
        return { code: "key_rejected", message: `${label} rejected the saved key. An admin needs to replace it in API Integrations.`, fixUrl };
      return { code: "integration_not_connected", message: `${label} needs attention: its last connection test failed. An admin can test it again in API Integrations.`, fixUrl };
    case "unreadable":
      return { code: "integration_not_connected", message: `The saved ${label} key can't be read on this server. An admin needs to paste the key again in API Integrations.`, fixUrl };
    default:
      return {
        code: "integration_not_connected",
        message: provider ? `${label} is not connected in Earning AI. An admin can connect it in API Integrations.` : `No AI model is connected in Earning AI. An admin can connect one in API Integrations.`,
        fixUrl,
      };
  }
}

async function readBody(req: Request, max: number): Promise<Buffer | "too_large"> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > max) return "too_large";
  if (!req.body) return Buffer.alloc(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return "too_large";
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

function labelOf(provider: Provider, resolvedName: string | null): string {
  return provider === "custom" ? (resolvedName ?? "This API") : PROVIDERS[provider].name;
}

export async function handleGateway(req: Request, providerParam: string, segments: string[] | undefined): Promise<Response> {
  const t0 = Date.now();
  const auth = await authenticateApp(req);
  if (!auth.ok) {
    if (auth.reason === "lookup_failed") return gatewayError("internal_error", "The gateway could not check the app token. Try again shortly.");
    return gatewayError("app_unauthorized", "Missing or invalid app token. Send Authorization: Bearer <app token> (see Earning AI README, API gateway).");
  }
  const app = auth.app;
  if (!allowAppRequest(app)) return gatewayError("app_rate_limited", `Too many gateway requests from ${app}. Slow down and retry.`, { app, retryAfter: 60 });
  const ctx: Ctx = { app, feature: featureOf(req), t0 };
  const method = req.method.toUpperCase();

  // ---- 2 + 3: route and integration(s) ----
  // "ai" resolves to every usable AI-model key in fallback order (OpenRouter first); the others
  // to exactly one integration.
  const targets: Target[] = [];
  const segs = segments ?? [];
  if (providerParam === "ai") {
    const aiPath = normalisePath(segs);
    const map = aiPath ? AI_ROUTES[aiPath] : undefined;
    if (!aiPath || !map || method !== "POST")
      return gatewayError("path_not_allowed", `"ai" supports POST /chat/completions, /embeddings, /audio/speech and /audio/transcriptions (OpenAI format) only.`, { app, provider: "ai" });
    const voice = aiPath.startsWith("/audio/");
    const lookup = await lookupAiForApp(app, aiProvidersFor(aiPath)).catch(() => null);
    if (!lookup) return gatewayError("internal_error", "The gateway could not read API Integrations. Try again shortly.", { app, provider: "ai" });
    if (!lookup.ok) {
      const p = lookup.provider ?? null;
      // Nothing usable yet: point at OpenRouter, the primary key for every AI feature.
      const fixKey = p === "custom" ? lookup.integrationId : (p ?? "openrouter");
      const e = lookupError(lookup, p ? labelOf(p, lookup.name) : "AI model", p, fixKey, app);
      const message = !p && voice ? `Voice needs OpenRouter (or a direct OpenAI key) connected for ${app}. An admin can connect it in API Integrations.` : e.message;
      return gatewayError(e.code, message, { app, provider: p ?? "ai", fixUrl: e.fixUrl });
    }
    for (const r of lookup.candidates ?? [lookup.resolved]) {
      const upstreamPath = map[r.provider];
      if (!upstreamPath) continue;
      const def = r.provider === "custom" ? CUSTOM_UPSTREAM : UPSTREAMS[r.provider];
      const base = r.provider === "custom" ? r.baseUrl : UPSTREAMS[r.provider].base;
      const route = findRoute(def, "POST", upstreamPath);
      if (!base || !route) continue;
      targets.push({ provider: r.provider, fixKey: r.provider === "custom" ? r.integrationId : r.provider, def, base, upstreamPath, route, resolved: r, viaAi: true, aiPath });
    }
    if (!targets.length) return gatewayError("path_not_allowed", `None of the AI models connected for ${app} offers ${aiPath}.`, { app, provider: "ai" });
  } else if (providerParam === "custom") {
    const id = segs[0] ?? "";
    const path = normalisePath(segs.slice(1));
    if (!UUID_RE.test(id) || !path) return gatewayError("path_not_allowed", "Use /api/gateway/v1/custom/<integration id>/<path>.", { app, provider: "custom" });
    const isMcp = segs[1] === "mcp";
    const route = isMcp ? CUSTOM_UPSTREAM.routes[0] : findRoute(CUSTOM_UPSTREAM, method, path);
    if (!route) return gatewayError("path_not_allowed", "That path isn't allowed for custom APIs.", { app, provider: "custom" });
    const lookup = await lookupKeyForApp({ id }, app).catch(() => null);
    if (!lookup) return gatewayError("internal_error", "The gateway could not read API Integrations. Try again shortly.", { app, provider: "custom" });
    if (!lookup.ok) {
      const e = lookupError(lookup, lookup.name ?? "This API", "custom", lookup.integrationId ? id : null, app);
      if (lookup.integrationId) logFailure(ctx, "custom", lookup.integrationId, path, e.code, null, "call");
      return gatewayError(e.code, e.message, { app, provider: "custom", fixUrl: e.fixUrl });
    }
    const r = lookup.resolved;
    if (segs[1] === "mcp") return handleMcpCall({ req, app, feature: ctx.feature, t0, provider: "custom", fixKey: id, resolved: r, action: segs.slice(2).join("/") });
    if (r.connection === "mcp") return gatewayError("path_not_allowed", `${r.name} is an MCP server. Use /api/gateway/v1/custom/${id}/mcp/tools/call.`, { app, provider: "custom" });
    if (!r.baseUrl) return gatewayError("integration_not_connected", `${r.name} has no base URL. An admin can add it in API Integrations.`, { app, provider: "custom", fixUrl: fixUrlFor(id) });
    targets.push({ provider: "custom", fixKey: id, def: CUSTOM_UPSTREAM, base: r.baseUrl, upstreamPath: path, route, resolved: r, viaAi: false, aiPath: null });
  } else if (isBuiltinProvider(providerParam)) {
    const p = providerParam;
    const path = normalisePath(segs);
    const def = UPSTREAMS[p];
    const isMcp = segs[0] === "mcp" && Boolean(path);
    const route = path && !isMcp ? findRoute(def, method, path) : null;
    if (!path || (!route && !isMcp)) return gatewayError("path_not_allowed", `${method} ${path ?? "(invalid path)"} isn't allowed for ${PROVIDERS[p].name} through the gateway.`, { app, provider: p });
    const lookup = await lookupKeyForApp(p, app).catch(() => null);
    if (!lookup) return gatewayError("internal_error", "The gateway could not read API Integrations. Try again shortly.", { app, provider: p });
    if (!lookup.ok) {
      const e = lookupError(lookup, PROVIDERS[p].name, p, p, app);
      if (lookup.integrationId) logFailure(ctx, p, lookup.integrationId, path, e.code, null, isMcp ? mcpUnit(p) : def.unit);
      return gatewayError(e.code, e.message, { app, provider: p, fixUrl: e.fixUrl });
    }
    if (isMcp) return handleMcpCall({ req, app, feature: ctx.feature, t0, provider: p, fixKey: p, resolved: lookup.resolved, action: segs.slice(1).join("/") });
    if (lookup.resolved.connection === "mcp")
      return gatewayError("path_not_allowed", `${PROVIDERS[p].name} is connected through its MCP server. Use /api/gateway/v1/${p}/mcp/tools/call.`, { app, provider: p });
    if (!route) return gatewayError("path_not_allowed", "Unknown path.", { app, provider: p });
    targets.push({ provider: p, fixKey: p, def, base: def.base, upstreamPath: path, route, resolved: lookup.resolved, viaAi: false, aiPath: null });
  } else {
    return gatewayError("path_not_allowed", "Unknown provider.", { app, provider: null });
  }

  // ---- request body: read once, reused for every key that is tried ----
  let body: Buffer | null = null;
  if (method !== "GET" && method !== "DELETE") {
    const max = targets[0].route.maxBodyBytes ?? MAX_REQUEST_BYTES;
    const read = await readBody(req, max);
    if (read === "too_large") {
      const t = targets[0];
      logFailure(ctx, t.provider, t.resolved.integrationId, t.upstreamPath, "payload_too_large", null, t.provider === "custom" ? "call" : t.def.unit);
      return gatewayError("payload_too_large", `Request bodies are limited to ${max / 1024 / 1024} MB for this endpoint.`, { app, provider: t.provider });
    }
    body = read;
  }
  const contentType = req.headers.get("content-type") ?? "";
  let json: unknown = undefined;
  if (body && body.length > 0 && contentType.includes("json")) {
    try {
      json = JSON.parse(body.toString("utf8"));
    } catch {
      return gatewayError("bad_request", "The request body is not valid JSON.", { app, provider: targets[0].provider });
    }
  }

  // ---- 4 – 6 per key, in order: the next key is tried when one fails before answering ----
  const failed: Provider[] = [];
  for (let i = 0; i < targets.length; i++) {
    const out = await attempt({ req, ctx, method, target: targets[i], body, json, contentType, canFallBack: i < targets.length - 1, failedBefore: failed });
    if (out instanceof Response) return out;
    failed.push(targets[i].provider);
  }
  // Unreachable: the last attempt never falls back.
  return gatewayError("internal_error", "No AI model answered. Try again shortly.", { app, provider: "ai" });
}

/**
 * One upstream attempt with one key. Returns the Response for the app, or "next" when this key
 * failed in a way another key may not (only for "ai" with keys left). Every failure is logged
 * against its own integration, so Spend shows which key failed and which one answered.
 */
async function attempt(a: {
  req: Request;
  ctx: Ctx;
  method: string;
  target: Target;
  body: Buffer | null;
  json: unknown;
  contentType: string;
  canFallBack: boolean;
  failedBefore: Provider[];
}): Promise<Response | "next"> {
  const { req, ctx, method, target, contentType } = a;
  const { app, t0 } = ctx;
  const { provider, resolved } = target;
  const label = labelOf(provider, resolved.name);
  const unit: Unit = provider === "custom" ? "call" : target.def.unit;
  const fixUrl = fixUrlFor(target.fixKey);
  const meter = target.route.meter ?? null;
  let requestModel: string | null = null;
  const fail = (code: GatewayErrorCode, message: string, httpStatus: number | null, extra: { upstreamStatus?: number; upstreamMessage?: string; retryAfter?: number; fixUrl?: string } = {}): Response | "next" => {
    logFailure(ctx, provider, resolved.integrationId, target.upstreamPath, code, httpStatus, unit, requestModel);
    if (a.canFallBack && shouldFallBack(code, httpStatus)) return "next";
    return gatewayError(code, message, { app, provider, fixUrl: code === "key_rejected" || code === "integration_not_connected" ? fixUrl : null, ...extra });
  };

  // ---- 4: spend limits ("Pause usage" caps / budget) ----
  const budget = await checkBudget({ app, provider, integrationId: resolved.integrationId });
  if (!budget.ok) return fail("budget_exceeded", budget.message, null, { fixUrl: budgetFixUrl(), retryAfter: budget.retryAfter });

  // ---- 5: build the upstream request (from a fresh copy of the app's body for every key) ----
  let body = a.body;
  const audioModels = target.viaAi && target.aiPath ? AI_AUDIO_MODELS[target.aiPath] : undefined;
  if (meter === "transcription" && body && contentType.includes("multipart/form-data")) {
    // Speech-to-text uploads are multipart: only the `model` field is read (for pricing) or set
    // ("ai": the model this provider expects), never the audio.
    requestModel = multipartField(body, "model")?.slice(0, 100) ?? null;
    if (audioModels && (!requestModel || requestModel === "auto")) {
      const model = audioModels[provider];
      const next = model ? setMultipartField(body, contentType, "model", model) : null;
      if (!model || !next) return fail("bad_request", "Couldn't read that audio upload. Send multipart/form-data with a file field.", null);
      body = next;
      requestModel = model;
    }
  }
  let speechChars = 0;
  let billableUnits = target.route.billable ? 1 : 0;
  const isChat = /\/chat\/completions$|^\/completions$|^\/responses$|^\/messages$/.test(target.upstreamPath);
  const json: unknown = a.json === undefined ? undefined : structuredClone(a.json);
  if (json && typeof json === "object" && !Array.isArray(json)) {
    const o = json as Record<string, unknown>;
    let changed = false;
    if (target.viaAi) {
      if (!o.model || o.model === "auto") {
        const model = audioModels ? audioModels[provider] : resolved.defaultModel;
        if (!model) return fail("bad_request", `Pick a model: ${label} has no default model set in API Integrations.`, null);
        o.model = model;
        // The gateway picked the speech model, so it picks a voice that model has too.
        if (meter === "speech" && AI_SPEECH_VOICES[provider]) o.voice = AI_SPEECH_VOICES[provider];
        changed = true;
      }
      if (provider !== "openrouter")
        for (const f of OPENROUTER_ONLY_FIELDS)
          if (f in o) {
            delete o[f];
            changed = true;
          }
    }
    if (provider === "openrouter" && isChat && o.usage === undefined) {
      o.usage = { include: true }; // OpenRouter then reports the exact cost in usage.cost
      changed = true;
    }
    if (typeof o.model === "string") requestModel = o.model.slice(0, 100);
    if (meter === "speech" && typeof o.input === "string") speechChars = o.input.length;
    if (provider === "resend" && target.upstreamPath === "/emails/batch") billableUnits = 0;
    if (provider === "salesrobot") billableUnits = o.method === "tools/call" ? 1 : 0;
    if (changed) body = Buffer.from(JSON.stringify(o), "utf8");
  } else if (Array.isArray(json)) {
    if (provider === "resend" && target.upstreamPath === "/emails/batch") billableUnits = json.length;
    if (provider === "salesrobot") billableUnits = json.filter((m) => (m as { method?: unknown })?.method === "tools/call").length;
  } else if (provider === "salesrobot") {
    billableUnits = 0;
  }
  if (provider === "gemini") requestModel = /^\/models\/([^:]+):/.exec(target.upstreamPath)?.[1] ?? requestModel;

  const headers: Record<string, string> = {};
  for (const h of [...BASE_PASS_HEADERS, ...(target.def.passHeaders ?? [])]) {
    const v = req.headers.get(h);
    if (v && v.length <= 1000) headers[h] = v;
  }
  for (const [k, v] of Object.entries(target.def.defaultHeaders ?? {})) headers[k] ??= v;
  if (provider === "openrouter") {
    headers["x-title"] ??= `Earning AI - ${app}`;
    headers["http-referer"] ??= siteUrl();
  }
  headers["user-agent"] = `EarningAI-Gateway/1.0 (${app})`;
  // Custom APIs: the header an admin chose (Authorization: Bearer by default).
  Object.assign(headers, provider === "custom" ? authHeaderFor(resolved.header, resolved.key) : target.def.auth(resolved.key, target.upstreamPath));

  const incoming = new URL(req.url);
  const query = new URLSearchParams();
  for (const [k, v] of incoming.searchParams) if (!STRIPPED_QUERY_PARAMS.includes(k.toLowerCase())) query.append(k, v);
  const qs = query.toString();
  const baseClean = target.base.replace(/\/+$/, "");
  const upstreamUrl = `${target.upstreamPath === "/" && provider === "custom" ? target.base : baseClean + target.upstreamPath}${qs ? `?${qs}` : ""}`;

  // ---- 6: call, stream back, log ----
  let res;
  try {
    res = await upstreamRequest({
      url: upstreamUrl,
      method,
      headers,
      body,
      deadlineMs: unit === "token" ? LLM_DEADLINE_MS : DEFAULT_DEADLINE_MS,
      signal: req.signal,
    });
  } catch (e) {
    if (req.signal.aborted) return gatewayError("upstream_error", "The request was cancelled.", { app, provider });
    if (e instanceof BlockedHostError)
      return fail("host_not_allowed", `${label}'s address isn't allowed (private, local and internal addresses are blocked).`, null);
    if (e instanceof Error && e.name === "TimeoutError") return fail("timeout", `${label} didn't answer in time.`, null);
    return fail("upstream_error", `Couldn't reach ${label}.`, null);
  }

  const status = res.status;
  if (status < 200 || status >= 300) {
    const text = status >= 300 && status < 400 ? "" : await readCapped(res.body);
    res.done();
    res.body.destroy();
    const upMsg = upstreamMessage(text, resolved.key);
    // Providers that answer 400 (not 401) for a bad key.
    const geminiBadKey =
      (provider === "gemini" && status === 400 && /API_KEY_INVALID|API key not valid/.test(text)) ||
      (provider === "resend" && status === 400 && /api key is invalid/i.test(text));
    const moderation = provider === "openrouter" && status === 403 && /moderation|flagged/i.test(text);
    if (status >= 300 && status < 400) return fail("upstream_error", `${label} answered with a redirect (${status}); redirects aren't followed.`, status, { upstreamStatus: status });
    if ((status === 401 || status === 403 || geminiBadKey) && !moderation) {
      const integrationId = resolved.integrationId;
      after(() => markKeyRejected(integrationId, provider, resolved.name, geminiBadKey ? 401 : status, app));
      return fail("key_rejected", `${label} rejected the saved key (${status}). An admin needs to replace it in API Integrations.`, status, { upstreamStatus: status, upstreamMessage: upMsg });
    }
    if (status === 429) {
      const ra = Number(res.headers["retry-after"]);
      return fail("rate_limited", `${label} is rate-limiting requests. Try again shortly.`, status, { upstreamStatus: status, upstreamMessage: upMsg, retryAfter: Number.isFinite(ra) && ra > 0 ? Math.min(ra, 3600) : 30 });
    }
    return fail("upstream_error", `${label} answered ${status}.`, status, { upstreamStatus: status, upstreamMessage: upMsg });
  }

  // SalesRobot MCP answers a rejected key with HTTP 200 and a JSON-RPC tool error ("HTTP 401"),
  // so its (small, single-message) answers are read in full and checked before replying.
  let upstream: Readable = res.body;
  if (provider === "salesrobot" && method === "POST") {
    const text = await readCapped(res.body, MAX_RESPONSE_BYTES);
    res.done();
    if (mcpAuthError(text)) {
      const integrationId = resolved.integrationId;
      after(() => markKeyRejected(integrationId, provider, resolved.name, 401, app));
      return fail("key_rejected", `${label} rejected the saved key (401). An admin needs to replace it in API Integrations.`, 401, { upstreamStatus: 401 });
    }
    upstream = Readable.from([Buffer.from(text, "utf8")]);
  }

  const outHeaders = new Headers({ "cache-control": "no-store", "x-ea-provider": provider });
  for (const [k, v] of Object.entries(res.headers)) {
    if (RESPONSE_PASS_HEADERS.includes(k) || RESPONSE_PASS_PREFIXES.some((p) => k.startsWith(p))) outHeaders.set(k, v);
  }
  if (target.viaAi && requestModel) outHeaders.set("x-ea-model", requestModel);
  // Keys that failed first (fallback happened), e.g. "openrouter".
  if (a.failedBefore.length) outHeaders.set("x-ea-fallback-from", a.failedBefore.join(","));

  const tap = new UsageTap(res.headers["content-type"] ?? "");
  const decoder = new TextDecoder();
  let size = 0;
  let finish!: (code: string | null) => void;
  const finished = new Promise<string | null>((resolve) => {
    let once = false;
    finish = (code) => {
      if (once) return;
      once = true;
      res.done();
      resolve(code);
    };
  });

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      upstream.on("data", (c: Buffer) => {
        size += c.length;
        if (size > MAX_RESPONSE_BYTES) {
          upstream.destroy();
          controller.error(new Error("response too large"));
          finish("response_too_large");
          return;
        }
        tap.push(decoder.decode(c, { stream: true }));
        controller.enqueue(new Uint8Array(c.buffer, c.byteOffset, c.byteLength));
        if ((controller.desiredSize ?? 1) <= 0) upstream.pause();
      });
      upstream.on("end", () => {
        controller.close();
        finish(null);
      });
      upstream.on("error", (e) => {
        try {
          controller.error(e);
        } catch {
          /* already closed */
        }
        finish(e.name === "TimeoutError" ? "timeout" : "upstream_error");
      });
    },
    pull() {
      upstream.resume();
    },
    cancel() {
      upstream.destroy();
      finish("client_aborted");
    },
  });

  after(async () => {
    const code = await Promise.race([finished, new Promise<string>((r) => setTimeout(() => r("timeout"), LLM_DEADLINE_MS + 5_000))]);
    const ex: Extracted = tap.result();
    let units = billableUnits;
    if (unit === "token") units = target.route.billable ? (ex.tokensIn ?? 0) + (ex.tokensOut ?? 0) : 0;
    else if (provider === "apollo" && target.route.billable) units = apolloCredits(target.upstreamPath, tap.json());
    const model = ex.model ?? requestModel;
    if (unit !== "token") await loadUnitPriceOverrides();
    const cost =
      ex.reportedCost !== null && meter
        ? { cost: ex.reportedCost, source: "reported" as const } // OpenRouter reports the exact cost of transcriptions
        : meter === "speech"
          ? speechCost(model, speechChars)
          : meter === "transcription"
            ? transcriptionCost(model, ex.tokensIn, ex.tokensOut, audioSeconds(tap.json()))
            : target.route.billable || ex.reportedCost !== null
              ? costFor(provider, unit, units, ex, model, resolved.integrationId)
              : { cost: 0, source: "estimated" as const };
    await logUsage({
      integrationId: resolved.integrationId,
      provider,
      app,
      endpoint: target.viaAi ? `ai:${target.upstreamPath}` : target.upstreamPath,
      model,
      feature: ctx.feature,
      unit,
      units,
      tokensIn: ex.tokensIn,
      tokensOut: ex.tokensOut,
      cost,
      status: code ? "error" : "ok",
      httpStatus: status,
      latencyMs: Date.now() - t0,
      errorCode: code,
    });
  });

  return new Response(stream, { status, headers: outHeaders });
}

/** SalesRobot MCP: a JSON-RPC tool error that says the key was refused. */
function mcpAuthError(body: string): boolean {
  const raw = body.includes("data:")
    ? body
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim())
        .join("")
    : body;
  try {
    const j = JSON.parse(raw) as { result?: { isError?: boolean; content?: Array<{ text?: unknown }> } } | null;
    if (!j?.result?.isError) return false;
    const text = String(j.result.content?.[0]?.text ?? "");
    return /\b401\b|\b403\b|unauthori[sz]ed|invalid token|invalid api key/i.test(text);
  } catch {
    return false;
  }
}

/** Apollo credits: one per matched person / enriched organisation. */
function apolloCredits(path: string, json: unknown): number {
  const o = (json ?? {}) as { matches?: unknown[]; person?: unknown; organization?: unknown };
  if (path.endsWith("/bulk_match")) return Array.isArray(o.matches) ? o.matches.filter(Boolean).length : 0;
  if (path.endsWith("/people/match")) return o.person ? 1 : 0;
  if (path.endsWith("/organizations/enrich")) return o.organization ? 1 : 0;
  return 0;
}

/**
 * GET /api/gateway/v1/status: what the calling app can use (no keys): every provider's status
 * for this app, which AI model "ai" resolves to, and the admin page to fix each.
 */
export async function handleStatus(req: Request): Promise<Response> {
  const auth = await authenticateApp(req);
  if (!auth.ok) {
    if (auth.reason === "lookup_failed") return gatewayError("internal_error", "The gateway could not check the app token. Try again shortly.");
    return gatewayError("app_unauthorized", "Missing or invalid app token.");
  }
  const app = auth.app;
  if (!allowAppRequest(app)) return gatewayError("app_rate_limited", `Too many gateway requests from ${app}.`, { app, retryAfter: 60 });
  let items;
  try {
    items = await availabilityForApp(app);
  } catch {
    return gatewayError("internal_error", "The gateway could not read API Integrations. Try again shortly.", { app });
  }
  // Spend pauses ("Pause usage" caps / paused workspace budget) for this app, per connected API.
  // Read-only: the same cached state the gateway enforces with; no amounts in the message.
  const pauses = await pausesFor(app, [null, ...items.filter((i) => i.integrationId && i.status === "available").map((i) => i.integrationId)]).catch(
    () => new Map<string | null, { message: string; resumes: string }>(),
  );
  const pausedOf = (id: string | null) => {
    const p = (id ? pauses.get(id) : undefined) ?? pauses.get(null);
    return p ? { message: p.message, resumes: p.resumes, fixUrl: budgetFixUrl() } : null;
  };
  const ai = items.find((i) => i.category === "ai_models" && i.status === "available" && !pausedOf(i.integrationId)) ?? null;
  return Response.json(
    {
      app,
      gateway: `${siteUrl()}/api/gateway/v1`,
      fixUrl: fixUrlFor(null),
      ai: ai ? { provider: ai.provider, key: ai.key, name: ai.name, model: ai.defaultModel } : null,
      // `paused` only for usable APIs a pause cap blocks for this app (null otherwise).
      providers: items.map(({ integrationId, ...i }) => ({ ...i, fixUrl: fixUrlFor(i.key), paused: i.status === "available" ? pausedOf(integrationId) : null })),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
