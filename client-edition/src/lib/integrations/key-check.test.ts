import { describe, expect, it } from "vitest";
import { keyShapeProblem } from "./key-check";
import { saveSchema, testSchema } from "./schemas";

// Fake keys only: the right prefixes with filler.
const fill = "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0";
const openrouter = `sk-or-v1-${fill}`;
const openai = `sk-proj-${fill}`;
const anthropic = `sk-ant-api03-${fill}`;

describe("key shape checks", () => {
  it("accepts the right key for each provider and keys with no known prefix", () => {
    expect(keyShapeProblem("openai", openai)).toBeNull();
    expect(keyShapeProblem("openai", `sk-${fill}`)).toBeNull(); // older OpenAI keys
    expect(keyShapeProblem("openrouter", openrouter)).toBeNull();
    expect(keyShapeProblem("anthropic", anthropic)).toBeNull();
    expect(keyShapeProblem("exa", fill)).toBeNull();
    expect(keyShapeProblem("openai", "")).toBeNull();
  });
  it("spots a key pasted into the wrong provider's panel", () => {
    expect(keyShapeProblem("openai", openrouter)).toBe("This is an OpenRouter key. Paste it in the OpenRouter panel, and use an OpenAI key (sk-proj-…) here.");
    expect(keyShapeProblem("openrouter", openai)).toMatch(/^This is an OpenAI key\. .* OpenRouter key \(sk-or-v1-…\)/);
    expect(keyShapeProblem("anthropic", openrouter)).toMatch(/OpenRouter key/);
    // Providers without a known shape are never second-guessed.
    expect(keyShapeProblem("composio", openai)).toBeNull();
  });
  it("spots a new key pasted after an old one", () => {
    expect(keyShapeProblem("openai", `${openrouter}${openai}`)).toMatch(/two keys pasted together/);
    expect(keyShapeProblem("openai", `${openai}${openai}`)).toMatch(/two keys pasted together/);
  });
  it("is enforced by the server-side schemas for built-in providers", () => {
    const base = { target: { kind: "builtin" as const, provider: "openai" as const }, baseUrl: "" };
    const t = testSchema.safeParse({ ...base, key: openrouter });
    expect(t.success).toBe(false);
    expect(t.error?.issues[0]?.path).toEqual(["key"]);
    expect(testSchema.safeParse({ ...base, key: openai }).success).toBe(true);
    expect(testSchema.safeParse({ ...base, key: "" }).success).toBe(true);
    expect(saveSchema.safeParse({ ...base, key: openrouter, defaultModel: "", usedBy: [] }).success).toBe(false);
  });
});
