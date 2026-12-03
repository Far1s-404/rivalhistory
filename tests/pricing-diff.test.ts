import { describe, expect, it } from "vitest";
import { addedEvent, diffPlanState, normalizePlanName, removedEvent, type PlanState } from "@/lib/pricing/diff";

const base: PlanState = {
  priceMonthly: 29, priceAnnual: 290, currency: "USD", interval: "month",
  hasFreeTrial: true, isFreePlan: false, features: ["A", "B"],
};

describe("diffPlanState", () => {
  it("detects a price increase", () => {
    const ev = diffPlanState("Pro", base, { ...base, priceMonthly: 39 });
    expect(ev).toHaveLength(1);
    expect(ev[0].changeType).toBe("price_up");
    expect(ev[0].summary).toContain("29");
    expect(ev[0].summary).toContain("39");
  });
  it("detects a price decrease", () => {
    const ev = diffPlanState("Pro", base, { ...base, priceAnnual: 190 });
    expect(ev[0].changeType).toBe("price_down");
  });
  it("never reports a move when a side has no readable price", () => {
    const ev = diffPlanState("Enterprise", base, { ...base, priceMonthly: null, priceAnnual: null });
    expect(ev.filter((e) => e.changeType === "price_up" || e.changeType === "price_down")).toHaveLength(0);
  });
  it("detects feature list changes regardless of order", () => {
    const ev = diffPlanState("Pro", base, { ...base, features: ["B", "A", "C"] });
    expect(ev.map((e) => e.changeType)).toEqual(["features_changed"]);
    expect(diffPlanState("Pro", base, { ...base, features: ["B", "A"] })).toHaveLength(0);
  });
  it("detects trial changes", () => {
    const ev = diffPlanState("Pro", base, { ...base, hasFreeTrial: false });
    expect(ev[0].changeType).toBe("trial_changed");
    expect(ev[0].summary).toContain("dropped");
  });
});

describe("added/removed events", () => {
  it("added includes the price when known", () => {
    expect(addedEvent("Pro", base).summary).toContain("USD 29/mo");
  });
  it("added says unavailable, never a guessed price", () => {
    const ev = addedEvent("Enterprise", { ...base, priceMonthly: null, priceAnnual: null });
    expect(ev.summary).toContain("unavailable");
  });
  it("added says Free for free plans", () => {
    expect(addedEvent("Free", { ...base, isFreePlan: true, priceMonthly: 0, priceAnnual: null }).summary).toContain("Free");
  });
  it("removed names the plan", () => {
    expect(removedEvent("Pro", base).summary).toContain("no longer listed");
  });
});

describe("normalizePlanName", () => {
  it("matches across punctuation and case", () => {
    expect(normalizePlanName("Pro Plan")).toBe(normalizePlanName("pro-plan"));
    expect(normalizePlanName("Team (annual)")).toBe("teamannual");
  });
});
