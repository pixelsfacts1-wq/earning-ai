import { describe, expect, it } from "vitest";
import { changeCell, changeTile, featureName, usd, usdAmount, usdCall, usdUnit, usdWhole } from "./format";
import { blockMessage, blockingLimit, capSpend, crossings, DEFAULT_SETTINGS, type LimitState } from "./limits";
import { buildSeries, dailyMatrix, niceAxis, stoppedReporting, aggregate, type RollupRow } from "./model";
import { budgetPeriod, dayReaching, forecast, resolveRange } from "./period";

const NOW = new Date("2026-10-22T14:32:00Z");

describe("periods", () => {
  it("budget period from the reset day", () => {
    const p = budgetPeriod(NOW, 1);
    expect(p.start.toISOString().slice(0, 10)).toBe("2026-10-01");
    expect(p.end.toISOString().slice(0, 10)).toBe("2026-11-01");
    expect(p.totalDays).toBe(31);
    expect(p.elapsedDays).toBe(22);
    expect(p.daysLeft).toBe(9);
    const q = budgetPeriod(NOW, 25);
    expect(q.start.toISOString().slice(0, 10)).toBe("2026-09-25");
    expect(q.end.toISOString().slice(0, 10)).toBe("2026-10-25");
  });
  it("This month / last 30 days / custom", () => {
    const m = resolveRange({}, NOW, 1);
    expect(m.label).toBe("Oct 1 – 22");
    expect(m.chipLabel).toBe("Oct 1 – 22, 2026");
    expect(m.prevLabel).toBe("Sep 1–22");
    expect(m.days).toBe(31);
    expect(m.todayIndex).toBe(21);
    const d = resolveRange({ period: "30d" }, NOW, 1);
    expect(d.days).toBe(30);
    expect(d.label).toBe("Sep 23 – Oct 22");
    const c = resolveRange({ period: "custom", from: "2026-10-10", to: "2026-10-05" }, NOW, 1);
    expect([c.fromIso, c.toIso, c.days]).toEqual(["2026-10-05", "2026-10-10", 6]);
    const capped = resolveRange({ period: "custom", from: "2025-01-01", to: "2030-01-01" }, NOW, 1);
    expect(capped.toIso).toBe("2026-10-22");
    expect(capped.days).toBe(92);
    expect(resolveRange({ period: "custom", from: "bad", to: "2026-10-01" }, NOW, 1).kind).toBe("month");
  });
  it("forecast is the linear pace to period end (Figma: $412.38 on Oct 22 -> $581)", () => {
    const p = budgetPeriod(NOW, 1);
    expect(Math.round(forecast(412.38, p)!)).toBe(581);
    expect(dayReaching(480, 412.38, p)?.toISOString().slice(0, 10)).toBe("2026-10-26");
    expect(forecast(10, budgetPeriod(new Date("2026-10-02T00:00:00Z"), 1))).toBeNull();
  });
});

describe("format", () => {
  it("USD with 2 / 4 decimals", () => {
    expect(usd(412.375)).toBe("$412.38");
    expect(usd(1234.5)).toBe("$1,234.50");
    expect(usdCall(0.00909)).toBe("$0.0091");
    expect(usdWhole(580.6)).toBe("$581");
    expect(usdAmount(600)).toBe("$600");
    expect(usdAmount(412.5)).toBe("$412.50");
    expect(usdUnit(0.005)).toBe("$0.005");
    expect(usdUnit(0.02)).toBe("$0.020");
    expect(usdUnit(0.0004)).toBe("$0.0004");
  });
  it("changes and features", () => {
    expect(changeCell(122, 100)).toBe("↑ 22%");
    expect(changeCell(88, 100)).toBe("↓ 12%");
    expect(changeCell(5, 0)).toBe("New");
    expect(changeTile(412.38, 356.1)).toBe("↑ 15.8%");
    expect(featureName("draft-reply")).toBe("Draft reply");
    expect(featureName(null)).toBe("Untagged calls");
  });
});

describe("chart model", () => {
  it("top five series + Other in rank order", () => {
    const order = ["a", "b", "c", "d", "e", "f", "g"].map((k, i) => ({ key: k, label: k.toUpperCase(), cost: 100 - i }));
    const { series, colorOf } = buildSeries(order);
    expect(series.map((s) => s.label)).toEqual(["A", "B", "C", "D", "E", "Other (2)"]);
    expect(colorOf("a")).toBe("var(--color-series-1)");
    expect(colorOf("g")).toBe("var(--color-series-other)");
    const m = dailyMatrix(
      [
        { day: "2026-10-02", provider: "x", integration_id: null, app_slug: "f", cost: 2, reported_cost: 0, estimated_cost: 2, calls: 1, errors: 0 },
        { day: "2026-10-02", provider: "x", integration_id: null, app_slug: "g", cost: 3, reported_cost: 0, estimated_cost: 3, calls: 1, errors: 0 },
      ],
      new Date("2026-10-01T00:00:00Z"),
      3,
      series,
      (r) => r.app_slug,
    );
    expect(m[1][5]).toBe(5);
  });
  it("nice axis matches Figma ($30, $12, $9)", () => {
    expect(niceAxis(25.2).top).toBe(30);
    expect(niceAxis(10.3).top).toBe(12);
    expect(niceAxis(7.6).top).toBe(9);
    expect(niceAxis(0.05).top).toBeCloseTo(0.06);
  });
  it("detects a provider that stopped reporting", () => {
    const base: RollupRow = { provider: "openrouter", integration_id: null, app_slug: "seo-os", feature: null, target: "m", is_model: true, cost: 1, reported_cost: 1, estimated_cost: 0, calls: 1, errors: 0, unknown_calls: 0, tokens_in: 0, tokens_out: 0, units: 0, last_at: null, last_reported_at: "2026-10-19T10:00:00Z", last_estimated_at: null };
    const a = aggregate([base, { ...base, reported_cost: 0, estimated_cost: 1, last_reported_at: null, last_estimated_at: "2026-10-21T10:00:00Z" }], () => "k").get("k")!;
    expect(stoppedReporting(a)).toBe("2026-10-19T10:00:00Z");
  });
});

describe("limits", () => {
  const state = (over: Partial<LimitState> = {}): LimitState => ({
    periodStart: new Date("2026-10-01T00:00:00Z"),
    periodEnd: new Date("2026-11-01T00:00:00Z"),
    settings: { ...DEFAULT_SETTINGS, budgetUsd: 600 },
    caps: [],
    totals: [
      { integrationId: "or", provider: "openrouter", appSlug: "linkedin-os", cost: 100 },
      { integrationId: "or", provider: "openrouter", appSlug: "seo-os", cost: 50 },
      { integrationId: "sr", provider: "salesrobot", appSlug: "linkedin-os", cost: 30 },
    ],
    integrations: new Map([
      ["or", { provider: "openrouter", name: "OpenRouter" }],
      ["sr", { provider: "salesrobot", name: "SalesRobot" }],
    ]),
    ...over,
  });

  it("warn never blocks; pause blocks the matching app / API / pair only", () => {
    const warn = state({ caps: [{ id: "c1", integrationId: "or", appSlug: null, amountUsd: 100, action: "warn" }] });
    expect(blockingLimit(warn, { app: "linkedin-os", integrationId: "or" })).toBeNull();

    const api = state({ caps: [{ id: "c1", integrationId: "or", appSlug: null, amountUsd: 150, action: "pause" }] });
    expect(capSpend(api.caps[0], api.totals)).toBe(150);
    expect(blockingLimit(api, { app: "seo-os", integrationId: "or" })?.kind).toBe("cap");
    expect(blockingLimit(api, { app: "linkedin-os", integrationId: "sr" })).toBeNull();

    const app = state({ caps: [{ id: "c2", integrationId: null, appSlug: "linkedin-os", amountUsd: 130, action: "pause" }] });
    expect(blockingLimit(app, { app: "linkedin-os", integrationId: "sr" })?.kind).toBe("cap");
    expect(blockingLimit(app, { app: "seo-os", integrationId: "or" })).toBeNull();

    const pair = state({ caps: [{ id: "c3", integrationId: "sr", appSlug: "linkedin-os", amountUsd: 30, action: "pause" }] });
    expect(blockingLimit(pair, { app: "linkedin-os", integrationId: "sr" })?.kind).toBe("cap");
    expect(blockingLimit(pair, { app: "linkedin-os", integrationId: "or" })).toBeNull();
  });

  it("workspace budget pauses only with default action pause", () => {
    expect(blockingLimit(state({ settings: { ...DEFAULT_SETTINGS, budgetUsd: 150 } }), { app: "seo-os", integrationId: "or" })).toBeNull();
    const b = blockingLimit(state({ settings: { ...DEFAULT_SETTINGS, budgetUsd: 150, defaultAction: "pause" } }), { app: "seo-os", integrationId: "or" });
    expect(b?.kind).toBe("workspace");
    expect(blockMessage(b!, "Nov 1")).not.toMatch(/\$/); // no amounts for members
  });

  it("threshold crossings per budget and cap", () => {
    const s = state({ settings: { ...DEFAULT_SETTINGS, budgetUsd: 200, thresholds: [50, 80, 100] }, caps: [{ id: "00000000-0000-0000-0000-000000000001", integrationId: null, appSlug: "linkedin-os", amountUsd: 150, action: "pause" }] });
    const x = crossings(s);
    expect(x.filter((c) => c.scopeKey === "workspace").map((c) => c.threshold)).toEqual([50, 80]); // 180/200 = 90%
    expect(x.filter((c) => c.capId).map((c) => c.threshold)).toEqual([50, 80]); // 130/150 = 86.7%
  });
});
