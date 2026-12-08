import { describe, expect, it } from "vitest";
import { inr, inrShort, parseAmount } from "./model";

describe("parseAmount", () => {
  it("reads plain and formatted numbers", () => {
    expect(parseAmount("80000")).toBe(80000);
    expect(parseAmount("80,000")).toBe(80000);
    expect(parseAmount("₹ 1,00,000")).toBe(100000);
    expect(parseAmount(2500)).toBe(2500);
  });
  it("reads K / L / Cr / M shorthand", () => {
    expect(parseAmount("80K")).toBe(80000);
    expect(parseAmount("80k")).toBe(80000);
    expect(parseAmount("1.5L")).toBe(150000);
    expect(parseAmount("2 lakh")).toBe(200000);
    expect(parseAmount("2Cr")).toBe(20000000);
    expect(parseAmount("1M")).toBe(1000000);
  });
  it("returns null for empty and NaN for junk", () => {
    expect(parseAmount("")).toBeNull();
    expect(parseAmount(undefined)).toBeNull();
    expect(parseAmount("eighty")).toBeNaN();
    expect(parseAmount("80KK")).toBeNaN();
  });
});

describe("negative money", () => {
  it("puts the minus sign before the rupee sign", () => {
    expect(inrShort(-70000)).toBe("−₹70K");
    expect(inr(-1500)).toBe("−₹1,500");
  });
});
