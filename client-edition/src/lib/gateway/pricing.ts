import "server-only";
import type { Provider } from "@/lib/integrations/catalog";

/**
 * Unit prices for spend estimates. Defaults live here (they match the Figma Spend design);
 * admins override them in Spend > Budgets & alerts > Unit prices (public.spend_unit_prices),
 * which the gateway loads into this module with a short cache (price-overrides.ts).
 * A provider-reported cost (OpenRouter `usage.cost`, Exa `costDollars.total`) always wins.
 */

export type Unit = "token" | "search" | "action" | "call" | "credit" | "email";

/** USD per unit for providers that are not billed per token. */
export const UNIT_PRICES_USD: Partial<Record<Provider, { unit: Unit; usd: number }>> = {
  exa: { unit: "search", usd: 0.005 },
  salesrobot: { unit: "action", usd: 0.025 },
  composio: { unit: "call", usd: 0.002 },
  apollo: { unit: "credit", usd: 0.02 },
  // Included in the provider plan (SuperSearch preview / HeyReach API): logged, $0 by default.
  instantly: { unit: "search", usd: 0 },
  heyreach: { unit: "action", usd: 0 },
  resend: { unit: "email", usd: 0.0004 },
  custom: { unit: "call", usd: 0.002 },
};

/**
 * USD per 1M tokens (input / output) for the catalog's suggested models. Model ids are matched
 * without an OpenRouter vendor prefix ("openai/gpt-4o-mini" -> "gpt-4o-mini") and without a
 * date suffix. Unknown models are logged with cost_source "unknown" and cost 0.
 */
export const MODEL_PRICES_PER_MTOK: Record<string, { in: number; out: number }> = {
  "gpt-4o-mini": { in: 0.15, out: 0.6 },
  "gpt-4o": { in: 2.5, out: 10 },
  "gpt-4.1-mini": { in: 0.4, out: 1.6 },
  "gpt-4.1": { in: 2, out: 8 },
  "text-embedding-3-small": { in: 0.02, out: 0 },
  "claude-sonnet-4-5": { in: 3, out: 15 },
  "claude-sonnet-4.5": { in: 3, out: 15 },
  "claude-haiku-4-5": { in: 1, out: 5 },
  "claude-haiku-4.5": { in: 1, out: 5 },
  "claude-opus-4-1": { in: 15, out: 75 },
  "claude-opus-4.1": { in: 15, out: 75 },
  "gemini-2.5-flash": { in: 0.3, out: 2.5 },
  "gemini-2.5-pro": { in: 1.25, out: 10 },
  "gemini-2.5-flash-lite": { in: 0.1, out: 0.4 },
  // Speech-to-text models that report token usage (input is mostly audio tokens).
  "gpt-4o-transcribe": { in: 6, out: 10 },
  "gpt-4o-mini-transcribe": { in: 3, out: 5 },
};

/** OpenAI text-to-speech: USD per 1M input characters (gpt-4o-mini-tts: ~$0.015/min, as characters). */
export const SPEECH_PRICES_PER_MCHAR: Record<string, number> = {
  "tts-1": 15,
  "tts-1-hd": 30,
  "gpt-4o-mini-tts": 15,
  // OpenRouter's list price (pricing.prompt $0.000015 per character).
  "mai-voice-2.1-flash": 15,
};

/** OpenAI speech-to-text: USD per audio minute, used when the answer reports duration, not tokens. */
export const TRANSCRIBE_PRICES_PER_MIN: Record<string, number> = {
  "whisper-1": 0.006,
  "gpt-4o-transcribe": 0.006,
  "gpt-4o-mini-transcribe": 0.003,
};

function bareModel(model: string): string {
  return model.toLowerCase().replace(/^[a-z0-9-]+\//, "").replace(/^models\//, "");
}

function lookupModel<T>(table: Record<string, T>, model: string | null | undefined): T | null {
  if (!model) return null;
  const bare = bareModel(model);
  return table[bare] ?? table[bare.replace(/-\d{8}$|-\d{4}-\d{2}-\d{2}$|-latest$/, "")] ?? null;
}

export function modelPrice(model: string | null | undefined): { in: number; out: number } | null {
  return lookupModel(MODEL_PRICES_PER_MTOK, model);
}

/** Text-to-speech: priced from the characters sent (the audio answer carries no usage). */
export function speechCost(model: string | null, characters: number): Cost {
  const perM = lookupModel(SPEECH_PRICES_PER_MCHAR, model);
  if (perM === null) return { cost: 0, source: "unknown" };
  return { cost: (characters * perM) / 1_000_000, source: "estimated" };
}

/** Speech-to-text: per token when the answer reports tokens, else per minute of reported audio. */
export function transcriptionCost(model: string | null, tokensIn: number | null, tokensOut: number | null, seconds: number | null): Cost {
  if (tokensIn !== null || tokensOut !== null) return tokenCost(model, tokensIn ?? 0, tokensOut ?? 0);
  const perMin = lookupModel(TRANSCRIBE_PRICES_PER_MIN, model);
  if (perMin === null || seconds === null) return { cost: 0, source: "unknown" };
  return { cost: (seconds / 60) * perMin, source: "estimated" };
}

export type Cost = { cost: number; source: "reported" | "estimated" | "unknown" };

export function tokenCost(model: string | null, tokensIn: number, tokensOut: number): Cost {
  const p = modelPrice(model);
  if (!p) return { cost: 0, source: "unknown" };
  return { cost: (tokensIn * p.in + tokensOut * p.out) / 1_000_000, source: "estimated" };
}

/** Admin overrides: "exa", "custom" (all custom APIs), "custom:<integration id>". */
let OVERRIDES: ReadonlyMap<string, number> = new Map();

export function setUnitPriceOverrides(next: ReadonlyMap<string, number>) {
  OVERRIDES = next;
}

/** USD per unit for a provider (custom APIs: that API's own price, then the custom default). */
export function unitPriceFor(provider: Provider, integrationId?: string | null): number | null {
  if (provider === "custom" && integrationId) {
    const own = OVERRIDES.get(`custom:${integrationId}`);
    if (own !== undefined) return own;
  }
  const o = OVERRIDES.get(provider);
  if (o !== undefined) return o;
  return UNIT_PRICES_USD[provider]?.usd ?? null;
}

export function unitCost(provider: Provider, units: number, integrationId?: string | null): Cost {
  const usd = unitPriceFor(provider, integrationId);
  if (usd === null) return { cost: 0, source: "unknown" };
  return { cost: units * usd, source: "estimated" };
}
