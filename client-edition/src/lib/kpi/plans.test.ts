import { describe, expect, it } from "vitest";
import type { Appointment, Lead, Payment } from "./model";
import { activePlan, defaultPlanName, otherSpends, periodRange, perWeek, planProgress, type Plan } from "./plans";

const plan = (p: Partial<Plan> = {}): Plan => ({
  id: "p1",
  name: "Q3",
  period: "quarter",
  starts_on: "2026-10-01",
  ends_on: "2026-12-31",
  sales_goal: 1_200_000,
  appointments_goal: 60,
  deals_goal: 25,
  ads_spend: 100_000,
  other_spends: [{ label: "Trade show", amount: 20_000 }, { label: "Brochures", amount: 10_000 }],
  owner_id: null,
  note: null,
  created_by: null,
  created_at: "",
  updated_at: "",
  ...p,
});
const pay = (amount: number, received_at: string | null, extra: Partial<Payment> = {}) => ({ id: String(Math.random()), lead_id: "l1", amount, status: received_at ? "received" : "pending", received_at, owner_id: null, created_by: null, ...extra }) as Payment;
const appt = (starts_at: string, extra: Partial<Appointment> = {}) => ({ id: String(Math.random()), lead_id: "l1", starts_at, host_id: null, ...extra }) as Appointment;
const lead = (id: string, stage: string, updated_at: string, owner_id: string | null = null) => ({ id, stage, updated_at, owner_id }) as Lead;

describe("periodRange", () => {
  it("covers the month, quarter and Indian financial year", () => {
    expect(periodRange("month", "2026-12-08")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(periodRange("month", "2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(periodRange("quarter", "2026-12-08")).toEqual({ from: "2026-10-01", to: "2026-12-31" });
    expect(periodRange("year", "2026-12-08")).toEqual({ from: "2026-04-01", to: "2027-03-31" });
    expect(periodRange("year", "2027-02-01")).toEqual({ from: "2026-04-01", to: "2027-03-31" });
    expect(periodRange("custom", "2026-12-08")).toEqual({ from: "2026-12-08", to: "2027-01-06" });
  });
  it("names plans", () => {
    expect(defaultPlanName("month", "2026-12-01")).toBe("December 2026");
    expect(defaultPlanName("quarter", "2026-10-01")).toBe("Q3 FY 2026-27");
    expect(defaultPlanName("quarter", "2027-01-01")).toBe("Q4 FY 2026-27");
    expect(defaultPlanName("year", "2026-04-01")).toBe("FY 2026-27");
  });
});

describe("planProgress", () => {
  const data = {
    payments: [pay(500_000, "2026-10-15"), pay(240_000, "2026-12-02"), pay(90_000, "2026-09-30"), pay(70_000, null)],
    appointments: [appt("2026-10-02T04:30:00Z"), appt("2026-12-31T20:00:00Z"), appt("2026-09-30T19:00:00Z")],
    leads: [lead("l1", "won", "2026-11-01T10:00:00Z"), lead("l2", "won", "2026-09-01T10:00:00Z"), lead("l3", "quote", "2026-11-01T10:00:00Z")],
  };
  it("counts only what falls inside the plan dates (India time)", () => {
    const r = planProgress(plan(), data, "2026-12-08");
    expect(r.sales).toBe(740_000);
    // 2026-09-30T19:00Z is 1 Oct in India; 2026-12-31T20:00Z is 1 Jan in India.
    expect(r.appointments).toBe(2);
    expect(r.deals).toBe(1);
  });
  it("works out gross profit from ads and other spends", () => {
    const r = planProgress(plan(), data, "2026-12-08");
    expect(r.spend).toBe(130_000);
    expect(r.gross).toBe(610_000);
    expect(r.roi).toBeCloseTo(740_000 / 130_000);
    expect(r.costPerSale).toBe(130_000);
  });
  it("judges pace against time gone", () => {
    const r = planProgress(plan(), data, "2026-12-08");
    expect(r.daysLeft).toBe(24);
    expect(r.timePct).toBeCloseTo(69 / 92);
    expect(r.status).toBe("behind");
    expect(planProgress(plan(), data, "2026-09-01").status).toBe("upcoming");
    expect(planProgress(plan(), data, "2027-01-05").status).toBe("missed");
    expect(planProgress(plan({ sales_goal: 700_000, appointments_goal: 2, deals_goal: 1 }), data, "2026-12-08").status).toBe("achieved");
  });
  it("filters to one person's plan", () => {
    const d = { ...data, payments: [pay(100, "2026-10-02", { owner_id: "u1" }), pay(200, "2026-10-02", { owner_id: "u2" })] };
    expect(planProgress(plan({ owner_id: "u1" }), d, "2026-10-05").sales).toBe(100);
  });
  it("handles no spend and no goals", () => {
    const r = planProgress(plan({ ads_spend: 0, other_spends: [], sales_goal: 0, appointments_goal: 0, deals_goal: 0 }), data, "2026-12-08");
    expect(r.roi).toBeNull();
    expect(r.costPerSale).toBeNull();
    expect(r.status).toBe("on_track");
  });
});

describe("helpers", () => {
  it("reads other spends safely", () => {
    expect(otherSpends([{ label: "A", amount: 5 }, { label: "", amount: 1 }, { label: "B", amount: -1 }, null])).toEqual([{ label: "A", amount: 5 }]);
    expect(otherSpends("x")).toEqual([]);
  });
  it("needs per week", () => {
    expect(perWeek(140_000, 14)).toBe(70_000);
    expect(perWeek(0, 10)).toBe(0);
  });
  it("features the shortest running team plan", () => {
    const ps = [plan({ id: "q" }), plan({ id: "m", starts_on: "2026-12-01", ends_on: "2026-12-31" }), plan({ id: "old", starts_on: "2026-01-01", ends_on: "2026-01-31" })];
    expect(activePlan(ps, "2026-12-08")?.id).toBe("m");
    expect(activePlan(ps, "2027-06-01")).toBeNull();
  });
});
