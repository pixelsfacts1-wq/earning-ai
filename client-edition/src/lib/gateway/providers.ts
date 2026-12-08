import "server-only";
import type { BuiltinProvider, Provider } from "@/lib/integrations/catalog";
import type { Unit } from "./pricing";

/**
 * Upstream definitions for the API gateway: the fixed base URL of every built-in provider, how
 * its key is sent, and the only methods + paths an app may call. Anything not listed here is
 * refused with `path_not_allowed`. Built-ins always go to their own official host (an admin-set
 * base URL on a built-in is ignored by the gateway); custom APIs go to their stored base URL,
 * re-checked by the SSRF guard on every request.
 */

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type Route = {
  method: Method;
  /** Matched against the normalised path (no query string), relative to the base URL. */
  path: RegExp;
  /** Billing unit for this route; `billable: false` routes are logged with 0 units. */
  billable?: boolean;
  /** Request body limit for this route (default: the gateway's 2 MB). */
  maxBodyBytes?: number;
  /**
   * Audio routes are not priced per chat token: "speech" = text-to-speech, priced per input
   * character; "transcription" = speech-to-text, priced per audio minute or per token (pricing.ts).
   */
  meter?: "speech" | "transcription";
};

// Speech-to-text uploads (multipart audio). Kept under Vercel's 4.5 MB request body limit.
export const AUDIO_UPLOAD_MAX_BYTES = 4 * 1024 * 1024;

export type UpstreamDef = {
  base: string;
  /** Headers that carry the key. */
  auth: (key: string, path: string) => Record<string, string>;
  routes: Route[];
  unit: Unit;
  /** Extra request headers an app may send through (lower case). */
  passHeaders?: string[];
  /** Defaults added when the app did not send them. */
  defaultHeaders?: Record<string, string>;
};

const bearer = (key: string) => ({ authorization: `Bearer ${key}` });

// Path segments: letters, digits and a few safe punctuation characters only.
const SEG = "[A-Za-z0-9._~@:-]+";
// Gemini model ids may contain dots and dashes ("gemini-2.5-flash").
const GEMINI_MODEL = "[A-Za-z0-9._-]+";

export const UPSTREAMS: Record<BuiltinProvider, UpstreamDef> = {
  openrouter: {
    base: "https://openrouter.ai/api/v1",
    auth: bearer,
    unit: "token",
    routes: [
      { method: "POST", path: /^\/chat\/completions$/, billable: true },
      { method: "POST", path: /^\/completions$/, billable: true },
      { method: "POST", path: /^\/embeddings$/, billable: true },
      // Voice (OpenAI-compatible): text-to-speech and speech-to-text, on the same OpenRouter key.
      { method: "POST", path: /^\/audio\/speech$/, billable: true, meter: "speech" },
      { method: "POST", path: /^\/audio\/transcriptions$/, billable: true, meter: "transcription", maxBodyBytes: AUDIO_UPLOAD_MAX_BYTES },
      { method: "GET", path: /^\/models$/ },
      { method: "GET", path: /^\/key$/ },
      { method: "GET", path: /^\/generation$/ },
    ],
    passHeaders: ["http-referer", "x-title"],
  },
  openai: {
    base: "https://api.openai.com/v1",
    auth: bearer,
    unit: "token",
    routes: [
      { method: "POST", path: /^\/chat\/completions$/, billable: true },
      { method: "POST", path: /^\/responses$/, billable: true },
      { method: "POST", path: /^\/embeddings$/, billable: true },
      { method: "POST", path: /^\/moderations$/ },
      // Voice: text-to-speech (JSON in, audio out) and speech-to-text (multipart audio in, JSON out).
      { method: "POST", path: /^\/audio\/speech$/, billable: true, meter: "speech" },
      { method: "POST", path: /^\/audio\/transcriptions$/, billable: true, meter: "transcription", maxBodyBytes: AUDIO_UPLOAD_MAX_BYTES },
      { method: "GET", path: /^\/models$/ },
      { method: "GET", path: new RegExp(`^/models/${SEG}$`) },
    ],
  },
  anthropic: {
    base: "https://api.anthropic.com/v1",
    // /chat/completions is Anthropic's OpenAI-compatible endpoint (used by the "ai" route).
    auth: (key, path) => ({ "x-api-key": key, ...(path === "/chat/completions" ? bearer(key) : {}) }),
    unit: "token",
    routes: [
      { method: "POST", path: /^\/messages$/, billable: true },
      { method: "POST", path: /^\/messages\/count_tokens$/ },
      { method: "POST", path: /^\/chat\/completions$/, billable: true },
      { method: "GET", path: /^\/models$/ },
    ],
    passHeaders: ["anthropic-version", "anthropic-beta"],
    defaultHeaders: { "anthropic-version": "2023-06-01" },
  },
  gemini: {
    base: "https://generativelanguage.googleapis.com/v1beta",
    // The OpenAI-compatible endpoints take the key as a Bearer token.
    auth: (key, path) => ({ "x-goog-api-key": key, ...(path.startsWith("/openai/") ? bearer(key) : {}) }),
    unit: "token",
    routes: [
      { method: "POST", path: new RegExp(`^/models/${GEMINI_MODEL}:(generateContent|streamGenerateContent)$`), billable: true },
      { method: "POST", path: new RegExp(`^/models/${GEMINI_MODEL}:(embedContent|batchEmbedContents)$`), billable: true },
      { method: "POST", path: new RegExp(`^/models/${GEMINI_MODEL}:countTokens$`) },
      { method: "POST", path: /^\/openai\/chat\/completions$/, billable: true },
      { method: "POST", path: /^\/openai\/embeddings$/, billable: true },
      { method: "GET", path: /^\/models$/ },
    ],
  },
  exa: {
    base: "https://api.exa.ai",
    auth: (key) => ({ "x-api-key": key }),
    unit: "search",
    routes: [
      { method: "POST", path: /^\/search$/, billable: true },
      { method: "POST", path: /^\/findSimilar$/, billable: true },
      { method: "POST", path: /^\/contents$/, billable: true },
      { method: "POST", path: /^\/answer$/, billable: true },
    ],
  },
  apollo: {
    base: "https://api.apollo.io",
    auth: (key) => ({ "x-api-key": key, "cache-control": "no-cache" }),
    unit: "credit",
    routes: [
      // People API Search is free (no credits); matching / enrichment reveals data and costs credits.
      { method: "POST", path: /^\/api\/v1\/mixed_people\/api_search$/ },
      { method: "POST", path: /^\/api\/v1\/mixed_companies\/search$/ },
      { method: "POST", path: /^\/api\/v1\/people\/match$/, billable: true },
      { method: "POST", path: /^\/api\/v1\/people\/bulk_match$/, billable: true },
      { method: "GET", path: /^\/api\/v1\/organizations\/enrich$/, billable: true },
      { method: "GET", path: /^\/api\/v1\/auth\/health$/ },
    ],
  },
  instantly: {
    // Instantly API v2. SuperSearch preview lists matching people (no enrichment credits); count
    // and workspace reads are free. Enrichment (credits) is not allowed through the gateway.
    base: "https://api.instantly.ai/api/v2",
    auth: bearer,
    unit: "search",
    routes: [
      { method: "POST", path: /^\/supersearch-enrichment\/preview-leads-from-supersearch$/, billable: true },
      { method: "POST", path: /^\/supersearch-enrichment\/count-leads-from-supersearch$/ },
      { method: "GET", path: /^\/workspaces\/current$/ },
    ],
  },
  heyreach: {
    // HeyReach public API: read lead lists and a lead's profile (no messages, no campaign changes).
    base: "https://api.heyreach.io/api/public",
    auth: (key) => ({ "x-api-key": key }),
    unit: "action",
    routes: [
      { method: "GET", path: /^\/auth\/CheckApiKey$/ },
      { method: "POST", path: /^\/list\/GetAll$/ },
      { method: "POST", path: /^\/list\/GetLeadsFromList$/, billable: true },
      { method: "POST", path: /^\/lead\/GetLead$/, billable: true },
    ],
  },
  salesrobot: {
    // MCP streamable HTTP: one endpoint. Only "tools/call" requests are billed as actions.
    base: "https://mcp.salesrobot.co",
    auth: bearer,
    unit: "action",
    routes: [
      { method: "POST", path: /^\/$/, billable: true },
      { method: "DELETE", path: /^\/$/ },
    ],
    passHeaders: ["mcp-session-id", "mcp-protocol-version", "last-event-id"],
  },
  composio: {
    base: "https://backend.composio.dev",
    auth: (key) => ({ "x-api-key": key }),
    unit: "call",
    routes: [
      { method: "POST", path: /^\/api\/v3(\.1)?\/tools\/execute\/[A-Z0-9_]{1,100}$/, billable: true },
      { method: "GET", path: /^\/api\/v3(\.1)?\/connected_accounts$/ },
      { method: "GET", path: new RegExp(`^/api/v3(\\.1)?/connected_accounts/${SEG}$`) },
      { method: "GET", path: /^\/api\/v3(\.1)?\/auth_configs$/ },
      { method: "GET", path: /^\/api\/v3(\.1)?\/tools$/ },
      { method: "GET", path: /^\/api\/v3(\.1)?\/tools\/[A-Z0-9_]{1,100}$/ },
    ],
  },
  resend: {
    base: "https://api.resend.com",
    auth: bearer,
    unit: "email",
    routes: [
      { method: "POST", path: /^\/emails$/, billable: true },
      { method: "POST", path: /^\/emails\/batch$/, billable: true },
      { method: "GET", path: new RegExp(`^/emails/${SEG}$`) },
      { method: "GET", path: /^\/domains$/ },
    ],
    passHeaders: ["idempotency-key"],
  },
};

/** Custom APIs: any sub-path of the stored base URL, Bearer key, 1 call per request. */
export const CUSTOM_UPSTREAM: Omit<UpstreamDef, "base"> = {
  auth: bearer,
  unit: "call",
  routes: (["GET", "POST", "PUT", "PATCH", "DELETE"] as const).map((method) => ({
    method,
    path: new RegExp(`^(/${SEG})*/?$`),
    billable: true,
  })),
};

/**
 * "ai" = OpenAI-compatible chat / embeddings / voice on the app's AI-model keys, tried in order
 * (resolveAiCandidates: OpenRouter first, then direct keys). The gateway maps the path onto each
 * provider's OpenAI-compatible endpoint (Anthropic and Gemini included), fills in its model and
 * falls back to the next key when one fails before answering. `null` / missing = not offered.
 */
export const AI_ROUTES: Record<string, Partial<Record<Provider, string | null>>> = {
  "/chat/completions": {
    openrouter: "/chat/completions",
    openai: "/chat/completions",
    anthropic: "/chat/completions",
    gemini: "/openai/chat/completions",
    custom: "/chat/completions",
  },
  "/embeddings": {
    openrouter: "/embeddings",
    openai: "/embeddings",
    anthropic: null,
    gemini: "/openai/embeddings",
    custom: "/embeddings",
  },
  // Voice: OpenRouter (primary) or a direct OpenAI key (fallback). Same request shape on both.
  "/audio/speech": { openrouter: "/audio/speech", openai: "/audio/speech" },
  "/audio/transcriptions": { openrouter: "/audio/transcriptions", openai: "/audio/transcriptions" },
};

/**
 * Model used by the "ai" voice routes when the app sends `model: "auto"` (or none). Checked
 * against OpenRouter's live model list (GET /api/v1/models?output_modalities=speech|transcription,
 * 14 Nov 2026): OpenRouter offers no OpenAI text-to-speech model, so speech there uses Microsoft
 * MAI-Voice-2.1-Flash (fast, ~$15 / 1M characters). The chat "default model" is not used here.
 */
export const AI_AUDIO_MODELS: Record<string, Partial<Record<Provider, string>>> = {
  "/audio/speech": { openrouter: "microsoft/mai-voice-2.1-flash", openai: "gpt-4o-mini-tts" },
  "/audio/transcriptions": { openrouter: "openai/gpt-4o-mini-transcribe", openai: "gpt-4o-mini-transcribe" },
};

/**
 * Voice for "ai" text-to-speech when the gateway picks the model (voice names differ per model).
 * The app may send its own `voice` only together with its own `model`.
 */
export const AI_SPEECH_VOICES: Partial<Record<Provider, string>> = {
  openrouter: "en-GB-Harry:MAI-Voice-2.1-Flash",
  openai: "onyx",
};

/** Providers that can serve an "ai" path (for picking keys in fallback order). */
export function aiProvidersFor(aiPath: string): (p: Provider) => boolean {
  const map = AI_ROUTES[aiPath] ?? {};
  return (p) => typeof map[p] === "string";
}

/** Request body fields only OpenRouter understands; dropped when "ai" routes elsewhere. */
export const OPENROUTER_ONLY_FIELDS = ["reasoning", "provider", "transforms", "route", "models", "usage", "plugins"];

/** Request headers that may always pass through (lower case). Everything else is dropped. */
export const BASE_PASS_HEADERS = ["content-type", "accept", "accept-language"];

/** Response headers that are passed back to the app (lower case, plus prefixes). */
export const RESPONSE_PASS_HEADERS = ["content-type", "content-language", "retry-after", "mcp-session-id", "x-request-id", "request-id"];
export const RESPONSE_PASS_PREFIXES = ["x-ratelimit-", "anthropic-ratelimit-"];

/** Query parameters that are never forwarded (keys in URLs). */
export const STRIPPED_QUERY_PARAMS = ["key", "api_key", "apikey", "access_token", "token"];

/**
 * Normalises a path from the URL segments: refuses empty / dot segments, encoded slashes or
 * backslashes, control characters. Returns "/a/b" (or "/" for no segments) or null.
 */
export function normalisePath(segments: string[] | undefined): string | null {
  const segs = segments ?? [];
  for (const s of segs) {
    if (!s || s === "." || s === ".." || /[\\/\u0000-\u001f\u007f%]/.test(s)) return null;
    if (!new RegExp(`^${SEG}$`).test(s)) return null;
  }
  return `/${segs.join("/")}`;
}

export function findRoute(def: Pick<UpstreamDef, "routes">, method: string, path: string): Route | null {
  return def.routes.find((r) => r.method === method && r.path.test(path)) ?? null;
}
