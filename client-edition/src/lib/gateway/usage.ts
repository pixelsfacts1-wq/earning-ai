import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { PROVIDERS, type AppSlug, type Provider } from "@/lib/integrations/catalog";
import { checkSpendLimits } from "@/lib/spend/budget";
import { tokenCost, unitCost, type Cost, type Unit } from "./pricing";

/**
 * Usage logging and integration health writes for the gateway.
 *
 * Service role, confined to this file: gateway callers are other servers (no Supabase user
 * session), and usage_events / integration status must not be writable by any API role. The
 * only writes are (1) one INSERT into usage_events per call and (2) marking an integration
 * "error" when its provider rejects the key. Rows hold no bodies, prompts, keys or headers.
 */

export type UsageEvent = {
  integrationId: string | null;
  provider: Provider;
  app: AppSlug;
  endpoint: string;
  model: string | null;
  feature: string | null;
  unit: Unit;
  units: number;
  tokensIn: number | null;
  tokensOut: number | null;
  cost: Cost;
  status: "ok" | "error";
  httpStatus: number | null;
  latencyMs: number;
  errorCode: string | null;
};

/**
 * Spend hook: refuses the call when a "Pause usage" limit is reached for this app, this
 * integration, this app through this integration, or the workspace budget (budget.ts).
 * "Warn only" never blocks. Spend totals are cached per instance (see budget.ts for the slack).
 */
export async function checkBudget(ctx: { app: AppSlug; provider: Provider; integrationId: string | null }): Promise<{ ok: true } | { ok: false; message: string; retryAfter: number }> {
  return checkSpendLimits(ctx);
}

export async function logUsage(e: UsageEvent): Promise<void> {
  try {
    const { error } = await createAdminClient()
      .from("usage_events")
      .insert({
        integration_id: e.integrationId,
        provider: e.provider,
        app_slug: e.app,
        endpoint: e.endpoint.slice(0, 200),
        model: e.model ? e.model.slice(0, 100) : null,
        feature: e.feature,
        unit: e.unit,
        units: Math.max(0, Math.round(e.units * 10_000) / 10_000),
        tokens_in: e.tokensIn,
        tokens_out: e.tokensOut,
        cost_usd: Math.max(0, Math.round(e.cost.cost * 1_000_000) / 1_000_000),
        cost_source: e.cost.source,
        status: e.status,
        http_status: e.httpStatus,
        latency_ms: Math.max(0, Math.min(3_600_000, Math.round(e.latencyMs))),
        error_code: e.errorCode,
      });
    if (error) console.error("[gateway] usage log failed");
  } catch {
    console.error("[gateway] usage log failed");
  }
}

/**
 * The provider rejected the stored key (401/403): mark the integration as needing attention so
 * the admin page shows it, with a short sanitised message. Further gateway calls answer
 * key_rejected until an admin tests or replaces the key.
 */
export async function markKeyRejected(integrationId: string, provider: Provider, name: string, httpStatus: number, app: AppSlug) {
  const label = provider === "custom" ? name : PROVIDERS[provider].name;
  const code = httpStatus === 403 ? "forbidden" : "unauthorized";
  const message =
    httpStatus === 403
      ? `${httpStatus} Forbidden on a ${app} request. ${label} refused access with this key. Check its permissions, then test again.`
      : `${httpStatus} Unauthorized on a ${app} request. ${label} rejected this key. Replace the key and test again.`;
  try {
    await createAdminClient()
      .from("integrations")
      .update({ status: "error", last_error: message.slice(0, 300), last_error_code: code })
      .eq("id", integrationId)
      .eq("status", "connected");
  } catch {
    console.error("[gateway] could not mark integration as error");
  }
}

/* ---------- usage extraction ---------- */

export type Extracted = { tokensIn: number | null; tokensOut: number | null; reportedCost: number | null; model: string | null; units: number | null };

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

/** Reads token usage / reported cost from one parsed JSON object (or SSE event). */
export function extractFromJson(j: unknown): Extracted {
  const out: Extracted = { tokensIn: null, tokensOut: null, reportedCost: null, model: null, units: null };
  if (!j || typeof j !== "object") return out;
  const o = j as Record<string, unknown>;
  if (typeof o.model === "string") out.model = o.model;
  // Anthropic streaming: message_start carries { message: { model, usage } }.
  const msg = o.message as Record<string, unknown> | undefined;
  if (msg && typeof msg === "object" && typeof msg.model === "string") out.model = msg.model;
  const usage = (o.usage ?? (msg && typeof msg === "object" ? msg.usage : undefined)) as Record<string, unknown> | undefined;
  if (usage && typeof usage === "object") {
    // OpenAI / OpenRouter chat: prompt_tokens / completion_tokens; Responses + Anthropic: input/output_tokens.
    const inTok = num(usage.prompt_tokens) ?? num(usage.input_tokens);
    const cacheIn = (num(usage.cache_creation_input_tokens) ?? 0) + (num(usage.cache_read_input_tokens) ?? 0);
    out.tokensIn = inTok === null ? (cacheIn || null) : inTok + cacheIn;
    out.tokensOut = num(usage.completion_tokens) ?? num(usage.output_tokens);
    out.reportedCost = num(usage.cost);
  }
  // Gemini: usageMetadata.
  const um = o.usageMetadata as Record<string, unknown> | undefined;
  if (um && typeof um === "object") {
    out.tokensIn = num(um.promptTokenCount);
    const cand = num(um.candidatesTokenCount);
    const thoughts = num(um.thoughtsTokenCount);
    out.tokensOut = cand === null && thoughts === null ? null : (cand ?? 0) + (thoughts ?? 0);
    if (typeof o.modelVersion === "string") out.model = o.modelVersion;
  }
  // Exa reports its own cost.
  const cd = o.costDollars as Record<string, unknown> | undefined;
  if (cd && typeof cd === "object") out.reportedCost = num(cd.total);
  return out;
}

/** Merges usage seen across SSE events (Anthropic splits input and output across events). */
export function mergeExtracted(a: Extracted, b: Extracted): Extracted {
  return {
    tokensIn: b.tokensIn ?? a.tokensIn,
    tokensOut: b.tokensOut ?? a.tokensOut,
    reportedCost: b.reportedCost ?? a.reportedCost,
    model: b.model ?? a.model,
    units: b.units ?? a.units,
  };
}

/**
 * Collects usage from a response body as it streams past. JSON bodies are parsed at the end
 * (only the first 2 MB are kept); SSE bodies are parsed event by event (bounded line buffer).
 */
export class UsageTap {
  private text = "";
  private line = "";
  private overflow = false;
  private sse: boolean;
  /** Binary answers (text-to-speech audio) carry no usage; they are not buffered. */
  private binary: boolean;
  private acc: Extracted = { tokensIn: null, tokensOut: null, reportedCost: null, model: null, units: null };
  constructor(contentType: string) {
    this.sse = contentType.includes("text/event-stream");
    this.binary = /^\s*(audio|video|image)\/|octet-stream/i.test(contentType);
  }
  push(chunk: string) {
    if (this.binary) return;
    if (!this.sse) {
      if (this.overflow) return;
      if (this.text.length + chunk.length > 2_000_000) {
        this.overflow = true;
        this.text = "";
        return;
      }
      this.text += chunk;
      return;
    }
    this.line += chunk;
    let i: number;
    while ((i = this.line.indexOf("\n")) !== -1) {
      this.event(this.line.slice(0, i));
      this.line = this.line.slice(i + 1);
    }
    if (this.line.length > 1_000_000) this.line = "";
  }
  private event(l: string) {
    const t = l.trim();
    if (!t.startsWith("data:")) return;
    const data = t.slice(5).trim();
    if (!/usage|costDollars|"model"/.test(data)) return;
    try {
      this.acc = mergeExtracted(this.acc, extractFromJson(JSON.parse(data)));
    } catch {
      /* not JSON */
    }
  }
  /** Parsed JSON body (non-SSE) or null. */
  json(): unknown {
    if (this.sse || this.overflow || !this.text) return null;
    try {
      return JSON.parse(this.text);
    } catch {
      return null;
    }
  }
  result(): Extracted {
    if (this.sse) {
      if (this.line) this.event(this.line);
      return this.acc;
    }
    return extractFromJson(this.json());
  }
}

/** Speech-to-text answers in JSON report `usage: { type: "duration", seconds }` (whisper-1). */
export function audioSeconds(j: unknown): number | null {
  const u = (j as { usage?: { seconds?: unknown } } | null)?.usage;
  return num(u?.seconds);
}

/**
 * One text field from a multipart/form-data body (the `model` of a speech-to-text upload).
 * Reads only the short value after the field's header; never the audio part.
 */
export function multipartField(body: Buffer, name: string): string | null {
  const span = fieldSpan(body, name);
  return span ? body.subarray(span.start, span.end).toString("utf8").trim() || null : null;
}

/** Where a short text field's value sits in a multipart body (null when absent or too long). */
function fieldSpan(body: Buffer, name: string): { start: number; end: number } | null {
  // "form-data; name=" so a file part's filename="…" never matches.
  const i = body.indexOf(`form-data; name="${name}"`);
  if (i < 0) return null;
  const head = body.indexOf("\r\n\r\n", i);
  if (head < 0) return null;
  const end = body.indexOf("\r\n", head + 4);
  if (end < 0 || end - head - 4 > 100) return null;
  return { start: head + 4, end };
}

/**
 * The same multipart body with text field `name` set to `value` (replaced, or added before the
 * closing boundary). Used by the "ai" voice route to name the model each provider expects.
 * Returns null when the body or boundary can't be read safely.
 */
export function setMultipartField(body: Buffer, contentType: string, name: string, value: string): Buffer | null {
  const m = /boundary=(?:"([^"]{1,70})"|([^;\s]{1,70}))/i.exec(contentType);
  const boundary = m?.[1] ?? m?.[2];
  if (!boundary || /[\r\n"]/.test(value)) return null;
  const span = fieldSpan(body, name);
  if (span) return Buffer.concat([body.subarray(0, span.start), Buffer.from(value, "utf8"), body.subarray(span.end)]);
  const closing = body.lastIndexOf(`--${boundary}--`);
  if (closing < 0) return null;
  const part = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`, "utf8");
  return Buffer.concat([body.subarray(0, closing), part, body.subarray(closing)]);
}

/** Final cost for a call. */
export function costFor(provider: Provider, unit: Unit, units: number, ex: Extracted, model: string | null, integrationId?: string | null): Cost {
  if (ex.reportedCost !== null) return { cost: ex.reportedCost, source: "reported" };
  if (unit === "token") return tokenCost(model, ex.tokensIn ?? 0, ex.tokensOut ?? 0);
  return unitCost(provider, units, integrationId);
}
