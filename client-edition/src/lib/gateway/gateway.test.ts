import { describe, expect, it } from "vitest";
import { shouldFallBack, upstreamMessage } from "./errors";
import { modelPrice, speechCost, tokenCost, transcriptionCost, unitCost } from "./pricing";
import { AI_AUDIO_MODELS, AI_SPEECH_VOICES, AUDIO_UPLOAD_MAX_BYTES, CUSTOM_UPSTREAM, UPSTREAMS, aiProvidersFor, findRoute, normalisePath } from "./providers";
import { UsageTap, audioSeconds, costFor, extractFromJson, multipartField, setMultipartField } from "./usage";

describe("paths and allow-lists", () => {
  it("refuses traversal, encoded slashes and odd characters", () => {
    expect(normalisePath(["chat", "completions"])).toBe("/chat/completions");
    expect(normalisePath([])).toBe("/");
    for (const bad of [[".."], ["a", "."], ["a/b"], ["a\\b"], ["%2e%2e"], [""], ["a b"], ["x\u0000"]]) expect(normalisePath(bad)).toBeNull();
  });
  it("only allows listed methods and paths", () => {
    expect(findRoute(UPSTREAMS.openai, "POST", "/chat/completions")).not.toBeNull();
    expect(findRoute(UPSTREAMS.openai, "GET", "/chat/completions")).toBeNull();
    expect(findRoute(UPSTREAMS.openai, "GET", "/files")).toBeNull();
    expect(findRoute(UPSTREAMS.gemini, "POST", "/models/gemini-2.5-flash:generateContent")).not.toBeNull();
    expect(findRoute(UPSTREAMS.gemini, "POST", "/models/x:deleteEverything")).toBeNull();
    expect(findRoute(UPSTREAMS.salesrobot, "POST", "/")).not.toBeNull();
    expect(findRoute(UPSTREAMS.salesrobot, "GET", "/admin")).toBeNull();
    expect(findRoute(UPSTREAMS.composio, "POST", "/api/v3.1/tools/execute/EXA_SEARCH")).not.toBeNull();
    expect(findRoute(CUSTOM_UPSTREAM, "GET", "/v1/things")).not.toBeNull();
  });
  it("injects the key with the provider's header", () => {
    expect(UPSTREAMS.anthropic.auth("k", "/messages")).toEqual({ "x-api-key": "k" });
    expect(UPSTREAMS.gemini.auth("k", "/openai/chat/completions")).toEqual({ "x-goog-api-key": "k", authorization: "Bearer k" });
    expect(UPSTREAMS.exa.auth("k", "/search")).toEqual({ "x-api-key": "k" });
    expect(UPSTREAMS.resend.auth("k", "/emails")).toEqual({ authorization: "Bearer k" });
  });
});

describe("usage extraction", () => {
  it("reads OpenAI / OpenRouter usage, with OpenRouter's reported cost", () => {
    const ex = extractFromJson({ model: "openai/gpt-4o-mini", usage: { prompt_tokens: 1000, completion_tokens: 500, cost: 0.00042 } });
    expect(ex).toMatchObject({ tokensIn: 1000, tokensOut: 500, reportedCost: 0.00042, model: "openai/gpt-4o-mini" });
    expect(costFor("openrouter", "token", 1500, ex, ex.model)).toEqual({ cost: 0.00042, source: "reported" });
  });
  it("estimates from the price table when nothing is reported", () => {
    const ex = extractFromJson({ model: "claude-haiku-4-5-20251001", usage: { input_tokens: 2000, output_tokens: 1000 } });
    const c = costFor("anthropic", "token", 3000, ex, ex.model);
    expect(c.source).toBe("estimated");
    expect(c.cost).toBeCloseTo((2000 * 1 + 1000 * 5) / 1e6, 10);
    expect(tokenCost("some-unknown-model", 10, 10)).toEqual({ cost: 0, source: "unknown" });
    expect(modelPrice("google/gemini-2.5-flash")).toEqual({ in: 0.3, out: 2.5 });
  });
  it("reads Gemini usageMetadata and Exa costDollars", () => {
    expect(extractFromJson({ usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 3 }, modelVersion: "gemini-2.5-flash" })).toMatchObject({ tokensIn: 10, tokensOut: 8, model: "gemini-2.5-flash" });
    expect(extractFromJson({ costDollars: { total: 0.005 } }).reportedCost).toBe(0.005);
    expect(unitCost("salesrobot", 2)).toEqual({ cost: 0.05, source: "estimated" });
  });
  it("collects usage across SSE events (Anthropic splits it)", () => {
    const tap = new UsageTap("text/event-stream");
    tap.push('event: message_start\ndata: {"type":"message_start","message":{"model":"claude-sonnet-4-5","usage":{"input_tokens":12,"output_tokens":1}}}\n\n');
    tap.push('data: {"type":"content_block_delta","delta":{"text":"hi"}}\n\nevent: message_delta\ndata: {"type":"message_delta","usage":{"output_tok');
    tap.push('ens":40}}\n\n');
    expect(tap.result()).toMatchObject({ tokensIn: 12, tokensOut: 40, model: "claude-sonnet-4-5" });
  });
  it("collects OpenAI streaming usage from the final chunk", () => {
    const tap = new UsageTap("text/event-stream; charset=utf-8");
    tap.push('data: {"model":"gpt-4o-mini","choices":[{"delta":{"content":"a"}}]}\n\n');
    tap.push('data: {"model":"gpt-4o-mini","choices":[],"usage":{"prompt_tokens":7,"completion_tokens":3}}\n\ndata: [DONE]\n\n');
    expect(tap.result()).toMatchObject({ tokensIn: 7, tokensOut: 3 });
  });
});

describe("OpenAI voice (speech-to-text and text-to-speech)", () => {
  it("allows only the two audio routes, with a larger upload limit for transcriptions", () => {
    const speech = findRoute(UPSTREAMS.openai, "POST", "/audio/speech");
    const stt = findRoute(UPSTREAMS.openai, "POST", "/audio/transcriptions");
    expect(speech).toMatchObject({ billable: true, meter: "speech" });
    expect(stt).toMatchObject({ billable: true, meter: "transcription", maxBodyBytes: AUDIO_UPLOAD_MAX_BYTES });
    expect(speech?.maxBodyBytes).toBeUndefined();
    expect(AUDIO_UPLOAD_MAX_BYTES).toBeLessThan(4.5 * 1024 * 1024);
    expect(findRoute(UPSTREAMS.openai, "GET", "/audio/speech")).toBeNull();
    expect(findRoute(UPSTREAMS.openai, "POST", "/audio/translations")).toBeNull();
    expect(findRoute(UPSTREAMS.openai, "POST", "/audio/voices")).toBeNull();
  });
  it("prices text-to-speech per character", () => {
    expect(speechCost("tts-1", 1_000_000)).toEqual({ cost: 15, source: "estimated" });
    expect(speechCost("gpt-4o-mini-tts-2025-03-20", 2000).cost).toBeCloseTo(0.03, 10);
    expect(speechCost("some-new-voice", 10)).toEqual({ cost: 0, source: "unknown" });
  });
  it("prices speech-to-text per token when reported, else per minute", () => {
    const ex = extractFromJson({ text: "hi", usage: { type: "tokens", input_tokens: 1000, output_tokens: 100, total_tokens: 1100 } });
    expect(transcriptionCost("gpt-4o-mini-transcribe", ex.tokensIn, ex.tokensOut, null).cost).toBeCloseTo((1000 * 3 + 100 * 5) / 1e6, 10);
    const whisper = { text: "hi", usage: { type: "duration", seconds: 30 } };
    expect(audioSeconds(whisper)).toBe(30);
    const w = extractFromJson(whisper);
    expect(transcriptionCost("whisper-1", w.tokensIn, w.tokensOut, audioSeconds(whisper))).toEqual({ cost: 0.003, source: "estimated" });
    expect(transcriptionCost("whisper-1", null, null, null)).toEqual({ cost: 0, source: "unknown" });
  });
  it("reads the model field from a multipart upload without touching the audio", () => {
    const b = "----x";
    const body = Buffer.concat([
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="a.webm"\r\nContent-Type: audio/webm\r\n\r\n`),
      Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x00, 0xff]),
      Buffer.from(`\r\n--${b}\r\nContent-Disposition: form-data; name="model"\r\n\r\ngpt-4o-mini-transcribe\r\n--${b}--\r\n`),
    ]);
    expect(multipartField(body, "model")).toBe("gpt-4o-mini-transcribe");
    expect(multipartField(body, "language")).toBeNull();
  });
  it("does not buffer audio answers", () => {
    const tap = new UsageTap("audio/mpeg");
    tap.push("ID3\u0000\u0001binary");
    expect(tap.json()).toBeNull();
    expect(tap.result()).toMatchObject({ tokensIn: null, tokensOut: null });
  });
});

describe("OpenRouter first, direct keys as fallback", () => {
  it("offers voice on OpenRouter and through \"ai\" (OpenRouter + OpenAI only)", () => {
    expect(findRoute(UPSTREAMS.openrouter, "POST", "/audio/speech")).toMatchObject({ meter: "speech" });
    expect(findRoute(UPSTREAMS.openrouter, "POST", "/audio/transcriptions")).toMatchObject({ meter: "transcription", maxBodyBytes: AUDIO_UPLOAD_MAX_BYTES });
    const voice = aiProvidersFor("/audio/speech");
    expect(["openrouter", "openai", "anthropic", "gemini", "custom"].filter((p) => voice(p as never))).toEqual(["openrouter", "openai"]);
    expect(aiProvidersFor("/chat/completions")("anthropic")).toBe(true);
    expect(aiProvidersFor("/embeddings")("anthropic")).toBe(false);
  });
  it("names the voice model each provider expects", () => {
    expect(AI_AUDIO_MODELS["/audio/speech"]).toEqual({ openrouter: "microsoft/mai-voice-2.1-flash", openai: "gpt-4o-mini-tts" });
    expect(AI_AUDIO_MODELS["/audio/transcriptions"]).toEqual({ openrouter: "openai/gpt-4o-mini-transcribe", openai: "gpt-4o-mini-transcribe" });
    expect(AI_SPEECH_VOICES).toEqual({ openrouter: "en-GB-Harry:MAI-Voice-2.1-Flash", openai: "onyx" });
    // OpenRouter slugs still find their prices (vendor prefix + date suffix dropped).
    expect(speechCost("microsoft/mai-voice-2.1-flash-20261001", 1_000_000).cost).toBe(15);
    expect(speechCost("openai/gpt-4o-mini-tts-2025-12-15", 1_000_000).cost).toBe(15);
  });
  it("falls back on key, credit, budget and provider failures, not on bad requests", () => {
    for (const [code, status] of [["key_rejected", 401], ["budget_exceeded", null], ["rate_limited", 429], ["timeout", null], ["upstream_error", 503], ["upstream_error", 402], ["upstream_error", null]] as const)
      expect(shouldFallBack(code, status)).toBe(true);
    for (const [code, status] of [["upstream_error", 400], ["upstream_error", 422], ["bad_request", null], ["payload_too_large", null]] as const)
      expect(shouldFallBack(code, status)).toBe(false);
  });
  it("sets the model in a multipart upload (replace or add), leaving the audio intact", () => {
    const b = "----x";
    const ct = `multipart/form-data; boundary=${b}`;
    const audio = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x00, 0xff]);
    const fileFilenameModel = Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="model"\r\nContent-Type: audio/webm\r\n\r\n`);
    const withAuto = Buffer.concat([fileFilenameModel, audio, Buffer.from(`\r\n--${b}\r\nContent-Disposition: form-data; name="model"\r\n\r\nauto\r\n--${b}--\r\n`)]);
    const replaced = setMultipartField(withAuto, ct, "model", "openai/whisper-1")!;
    expect(multipartField(replaced, "model")).toBe("openai/whisper-1");
    expect(replaced.includes(audio)).toBe(true);
    const noModel = Buffer.concat([fileFilenameModel, audio, Buffer.from(`\r\n--${b}--\r\n`)]);
    expect(multipartField(noModel, "model")).toBeNull(); // filename="model" is not the model field
    const added = setMultipartField(noModel, ct, "model", "gpt-4o-mini-transcribe")!;
    expect(multipartField(added, "model")).toBe("gpt-4o-mini-transcribe");
    expect(added.toString("latin1").endsWith(`--${b}--\r\n`)).toBe(true);
    expect(setMultipartField(noModel, "multipart/form-data", "model", "x")).toBeNull();
    expect(setMultipartField(noModel, ct, "model", "bad\r\nvalue")).toBeNull();
  });
});

describe("upstream error messages", () => {
  it("removes the key and key-shaped strings", () => {
    const key = "sk-proj-abcdefghijklmnop1234567890";
    expect(upstreamMessage(JSON.stringify({ error: { message: `Incorrect API key provided: ${key}.` } }), key)).toBe("Incorrect API key provided: [key].");
    expect(upstreamMessage(JSON.stringify({ error: "Invalid API key: ak_**ea78" }), "x")).toBe("Invalid API key: [key]");
    expect(upstreamMessage(JSON.stringify({ message: "token " + "a".repeat(40) }), "x")).toBe("token [redacted]");
    expect(upstreamMessage("<html>", "x")).toBeUndefined();
  });
});
