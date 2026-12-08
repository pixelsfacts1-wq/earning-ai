import { describe, expect, it } from "vitest";
import { switcherItems } from "@/lib/modules";
import { codeTtlSeconds, hashCode, isCodeShaped, isLocalSite, isRedirectAllowed, isValidState, safeNext, sessionStillActive } from "./validate";

const PROD = "https://linkedin-os-app-bhupeesh-p.vercel.app/api/sso/callback";
const LOCAL = "http://localhost:8787/api/sso/callback";

describe("redirect URIs", () => {
  const registered = [PROD, LOCAL];
  it("accepts only exact registered URLs", () => {
    expect(isRedirectAllowed(PROD, registered, false)).toBe(true);
    for (const bad of [
      `${PROD}/`,
      `${PROD}x`,
      `${PROD}?a=1`,
      `${PROD}#x`,
      "https://linkedin-os-app-bhupeesh-p.vercel.app/api/sso/callback/../../evil",
      "https://evil.example/api/sso/callback",
      "https://LINKEDIN-os-app-bhupeesh-p.vercel.app/api/sso/callback",
      "",
      null,
    ]) {
      expect(isRedirectAllowed(bad, registered, true)).toBe(false);
    }
  });
  it("refuses http and localhost outside local development, even when registered", () => {
    expect(isRedirectAllowed(LOCAL, registered, false)).toBe(false);
    expect(isRedirectAllowed(LOCAL, registered, true)).toBe(true);
    expect(isRedirectAllowed("http://evil.example/cb", ["http://evil.example/cb"], true)).toBe(false);
    expect(isRedirectAllowed("javascript:alert(1)", ["javascript:alert(1)"], true)).toBe(false);
    expect(isRedirectAllowed("https://u:p@x.example/cb", ["https://u:p@x.example/cb"], true)).toBe(false);
  });
  it("knows when Earning AI runs locally", () => {
    expect(isLocalSite("http://localhost:3000")).toBe(true);
    expect(isLocalSite("https://earning-ai-bhupeesh-p.vercel.app")).toBe(false);
    expect(isLocalSite("not a url")).toBe(false);
  });
});

describe("login next", () => {
  it("allows only /sso/authorize on this origin", () => {
    expect(safeNext("/sso/authorize?app=linkedin-os&state=x")).toBe("/sso/authorize?app=linkedin-os&state=x");
    for (const bad of [
      "/app",
      "//evil.example/sso/authorize?x",
      "https://evil.example/sso/authorize?x",
      "/sso/authorize",
      "/sso/authorize/../../admin?x",
      "/sso/authorize?\\@evil",
      "/sso/authorize?x\nSet-Cookie:a",
      "/\\evil.example",
      "",
      undefined,
      42,
    ]) {
      expect(safeNext(bad)).toBeNull();
    }
  });
});

describe("codes, state and sessions", () => {
  it("checks code and state shapes", () => {
    const code = `eac_${"A".repeat(43)}`;
    expect(isCodeShaped(code, "login")).toBe(true);
    expect(isCodeShaped(code, "logout")).toBe(false);
    expect(isCodeShaped(`eao_${"a".repeat(43)}`, "logout")).toBe(true);
    expect(isCodeShaped(`eac_${"A".repeat(42)}!`, "login")).toBe(false);
    expect(isCodeShaped({}, "login")).toBe(false);
    expect(isValidState("abcdefghijklmnopqrstuv")).toBe(true);
    expect(isValidState("short")).toBe(false);
    expect(isValidState("a".repeat(30) + "<")).toBe(false);
    expect(hashCode("x")).toMatch(/^[0-9a-f]{64}$/);
  });
  it("ends sessions that started before the last sign-out", () => {
    expect(sessionStillActive(null, "2026-10-22T10:00:00Z")).toBe(true);
    expect(sessionStillActive("2026-10-22T09:00:00Z", "2026-10-22T10:00:00Z")).toBe(true);
    expect(sessionStillActive("2026-10-22T11:00:00Z", "2026-10-22T10:00:00Z")).toBe(false);
    expect(sessionStillActive(null, "garbage")).toBe(false);
  });
  it("caps the code lifetime at 60 s", () => {
    expect(codeTtlSeconds(undefined)).toBe(60);
    expect(codeTtlSeconds("600")).toBe(60);
    expect(codeTtlSeconds("5")).toBe(10);
    expect(codeTtlSeconds("30")).toBe(30);
  });
});

describe("app switcher", () => {
  it("lists the tools in Figma order, then API Integrations, all through Earning AI", () => {
    const items = switcherItems();
    expect(items.map((i) => i.slug)).toEqual(["linkedin-os", "kpi-tracker", "seo-os", "prospect-os", "carousel-maker", "youtube-automation", "api-integrations"]);
    // KPI Tracker is built into Earning AI (/kpi), so it opens directly; the others go through /app/<slug>.
    expect(items.find((i) => i.slug === "kpi-tracker")).toMatchObject({ kind: "tool", status: "live", path: "/kpi" });
    expect(items.filter((i) => i.kind === "tool" && i.slug !== "kpi-tracker").every((i) => i.path === `/app/${i.slug}`)).toBe(true);
    expect(items.at(-1)).toMatchObject({ kind: "integrations", path: "/app/api-integrations" });
  });
});
