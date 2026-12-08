import { describe, expect, it } from "vitest";
import { appLeadSchema, findDuplicate, followUpTitle, likeLiteral, linkedinKey, mapStage, parseMoney, phoneKey, websiteFor } from "./app-leads";

describe("app lead schema", () => {
  it("accepts a LinkedIn OS lead and normalises it", () => {
    const r = appLeadSchema.safeParse({
      name: "  Riya Shah ",
      email: "Riya@Acme.COM",
      phone: "",
      company: "Acme",
      linkedin_url: "https://www.linkedin.com/in/riya-shah/",
      stage: "Appointment booked",
      expected_value: "₹20,000",
      tags: ["hot", "hot", "textiles"],
      follow_up_at: "2026-11-30T10:00:00+05:30",
      external_id: "lead-abc",
    });
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.name).toBe("Riya Shah");
    expect(r.data.email).toBe("riya@acme.com");
    expect(r.data.phone).toBeNull();
    expect(r.data.stage).toBe("appointment");
    expect(r.data.expected_value).toBe(20000);
    expect(r.data.tags).toEqual(["hot", "textiles"]);
    expect(r.data.website).toBeNull();
  });

  it("needs a name and rejects bad fields", () => {
    expect(appLeadSchema.safeParse({}).success).toBe(false);
    expect(appLeadSchema.safeParse({ name: " " }).success).toBe(false);
    expect(appLeadSchema.safeParse({ name: "A", email: "not-an-email" }).success).toBe(false);
    expect(appLeadSchema.safeParse({ name: "A", linkedin_url: "https://example.com/riya" }).success).toBe(false);
    expect(appLeadSchema.safeParse({ name: "A", follow_up_at: "tomorrow" }).success).toBe(false);
    expect(appLeadSchema.safeParse({ name: "A", tags: Array.from({ length: 21 }, (_, i) => `t${i}`) }).success).toBe(false);
    expect(appLeadSchema.safeParse({ name: "x".repeat(121) }).success).toBe(false);
  });

  it("treats null / empty optional fields as absent", () => {
    const r = appLeadSchema.parse({ name: "A", email: "", phone: null, stage: null, tags: null, follow_up_at: "" });
    expect(r).toMatchObject({ email: null, phone: null, stage: "new", tags: [], follow_up_at: null });
  });
});

describe("stage mapping", () => {
  it("maps LinkedIn OS labels and KPI keys", () => {
    expect(mapStage("New")).toBe("new");
    expect(mapStage("Contacted")).toBe("contacted");
    expect(mapStage("Follow-up")).toBe("contacted");
    expect(mapStage("Appointment booked")).toBe("appointment");
    expect(mapStage("Visited factory")).toBe("appointment");
    expect(mapStage("Won")).toBe("won");
    expect(mapStage("Lost")).toBe("lost");
    expect(mapStage("quote")).toBe("quote");
    expect(mapStage("whatever")).toBe("new");
    expect(mapStage(undefined)).toBe("new");
  });
});

describe("money", () => {
  it("parses rupee strings and short forms", () => {
    expect(parseMoney("₹20,000")).toBe(20000);
    expect(parseMoney("1.5 L")).toBe(150000);
    expect(parseMoney("2 Cr")).toBe(20000000);
    expect(parseMoney("50k")).toBe(50000);
    expect(parseMoney(1200)).toBe(1200);
    expect(parseMoney("")).toBeNull();
    expect(parseMoney(-5)).toBeNull();
    expect(parseMoney(null)).toBeNull();
  });
});

describe("duplicate keys", () => {
  it("normalises LinkedIn profile URLs", () => {
    expect(linkedinKey("https://www.linkedin.com/in/Riya-Shah/?utm=x")).toBe("in/riya-shah");
    expect(linkedinKey("linkedin.com/company/acme")).toBe("company/acme");
    expect(linkedinKey("https://acme.com")).toBe("");
    expect(linkedinKey(null)).toBe("");
  });
  it("uses the last 8 phone digits", () => {
    expect(phoneKey("+91 70888 11192")).toBe("88811192");
    expect(phoneKey("12-34")).toBe("");
  });
  it("escapes LIKE wildcards", () => {
    expect(likeLiteral("a_b%c\\d")).toBe("a\\_b\\%c\\\\d");
  });

  const existing = [
    { id: "e1", email: "Riya@Acme.com", phone: null, website: null },
    { id: "e2", email: null, phone: "+91 70888 11192", website: null },
    { id: "e3", email: null, phone: null, website: "https://linkedin.com/in/arjun-mehta" },
  ];
  it("matches by email (case-insensitive), LinkedIn or phone", () => {
    expect(findDuplicate({ email: "riya@acme.com", phone: null, linkedin_url: null }, existing)).toBe("e1");
    expect(findDuplicate({ email: null, phone: "07088811192", linkedin_url: null }, existing)).toBe("e2");
    expect(findDuplicate({ email: null, phone: null, linkedin_url: "https://www.linkedin.com/in/Arjun-Mehta/" }, existing)).toBe("e3");
    expect(findDuplicate({ email: null, phone: null, linkedin_url: "https://linkedin.com/in/new-person" }, existing, ["a9"])).toBe("a9");
  });
  it("creates when nothing matches", () => {
    expect(findDuplicate({ email: "new@x.com", phone: "+1 555 0100 9999", linkedin_url: "https://linkedin.com/in/someone" }, existing)).toBeNull();
    expect(findDuplicate({ email: null, phone: null, linkedin_url: null }, existing)).toBeNull();
  });
});

describe("stored fields", () => {
  it("keeps the real website, else the LinkedIn profile", () => {
    expect(websiteFor({ website: "https://acme.com", linkedin_url: "https://linkedin.com/in/x" })).toBe("https://acme.com");
    expect(websiteFor({ website: null, linkedin_url: "https://linkedin.com/in/x" })).toBe("https://linkedin.com/in/x");
    expect(websiteFor({ website: null, linkedin_url: null })).toBeNull();
  });
  it("titles the follow-up", () => {
    expect(followUpTitle({ name: "Riya", follow_up_note: null })).toBe("Follow up with Riya");
    expect(followUpTitle({ name: "Riya", follow_up_note: "Send quote" })).toBe("Send quote");
  });
});
