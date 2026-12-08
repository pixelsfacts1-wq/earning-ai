/**
 * Catches the two common key mix-ups before anything is sent to a provider:
 *   - a key from another provider pasted into the wrong panel (an OpenRouter `sk-or-v1-…` key
 *     in OpenAI, an OpenAI key in OpenRouter, …);
 *   - a new key pasted after an old one still in the field (two keys run together).
 * Only well-known prefixes are checked, so a valid key is never refused. Shared by the drawer
 * (instant hint) and the server actions (schemas.ts), so it holds without JavaScript too.
 */

type KeyKind = { prefix: RegExp; provider: string; name: string };

// Most specific first: "sk-or-" and "sk-ant-" would also match the generic OpenAI "sk-".
const KINDS: KeyKind[] = [
  { prefix: /^sk-or-/, provider: "openrouter", name: "OpenRouter" },
  { prefix: /^sk-ant-/, provider: "anthropic", name: "Anthropic" },
  { prefix: /^sk-(proj|svcacct|admin)-/, provider: "openai", name: "OpenAI" },
  { prefix: /^AIza/, provider: "gemini", name: "Google Gemini" },
  { prefix: /^re_/, provider: "resend", name: "Resend" },
];

/** What a well-formed key for each provider starts with (shown in hints). */
const EXPECTED: Record<string, string> = {
  openai: "sk-proj-…",
  openrouter: "sk-or-v1-…",
  anthropic: "sk-ant-…",
  gemini: "AIza…",
  resend: "re_…",
};

const PROVIDER_NAMES: Record<string, string> = { openai: "OpenAI", openrouter: "OpenRouter", anthropic: "Anthropic", gemini: "Google Gemini", resend: "Resend" };

// A second key starting somewhere after the first character.
const SECOND_KEY = /.(sk-or-v1-|sk-proj-|sk-svcacct-|sk-ant-api|AIzaSy)/;

/** Which provider a key clearly belongs to, or null when the prefix says nothing. */
export function keyKindOf(key: string): KeyKind | null {
  return KINDS.find((k) => k.prefix.test(key)) ?? null;
}

/** A plain message when `key` can't be right for `provider`, else null. */
export function keyShapeProblem(provider: string, rawKey: string): string | null {
  const key = rawKey.trim();
  if (!key) return null;
  if (SECOND_KEY.test(key)) return "This looks like two keys pasted together. Clear the field, then paste only the new key.";
  const kind = keyKindOf(key);
  if (!kind || kind.provider === provider || !(provider in EXPECTED)) return null;
  const here = PROVIDER_NAMES[provider];
  return `This is ${/^[AEIOU]/.test(kind.name) ? "an" : "a"} ${kind.name} key. Paste it in the ${kind.name} panel, and use ${here === "OpenAI" ? "an" : "a"} ${here} key (${EXPECTED[provider]}) here.`;
}
