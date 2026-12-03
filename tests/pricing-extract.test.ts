import { describe, it, expect } from "vitest";
import { extractPlans } from "@/lib/pricing/extract";

const TYPICAL = `<html><body>
<section class="pricing">
  <div class="plan"><h3>Starter</h3><p><span>$</span>0<span>/mo</span></p><ul><li>1 project</li><li>Community support</li></ul></div>
  <div class="plan"><h3>Pro</h3><p>$29<span>/month</span></p><p>Billed monthly. Free 14-day trial.</p><ul><li>Unlimited projects</li><li>Priority support</li></ul></div>
  <div class="plan"><h3>Business</h3><p>$99<span>/month</span> or $950<span>/year</span></p><ul><li>SSO</li><li>Audit log</li></ul></div>
  <div class="plan"><h3>Enterprise</h3><p>Contact sales for custom pricing.</p></div>
</section>
</body></html>`;

const EGP_PAGE = `<html><body>
<div class="card"><h2>Basic</h2><div class="price">EGP 250 monthly</div><ul><li>Up to 5 users</li></ul></div>
<div class="card"><h2>Growth</h2><div class="price">EGP 750 per month</div><ul><li>Up to 25 users</li></ul></div>
</body></html>`;

describe("pricing extraction", () => {
  it("extracts typical SaaS plan cards with prices, intervals and features", () => {
    const plans = extractPlans(TYPICAL);
    const names = plans.map((p) => p.name);
    expect(names).toContain("Starter");
    expect(names).toContain("Pro");
    expect(names).toContain("Business");
    const pro = plans.find((p) => p.name === "Pro")!;
    expect(pro.priceMonthly).toBe(29);
    expect(pro.currency).toBe("USD");
    expect(pro.hasFreeTrial).toBe(true);
    expect(pro.features).toContain("Unlimited projects");
    const starter = plans.find((p) => p.name === "Starter")!;
    expect(starter.isFreePlan).toBe(true);
    const biz = plans.find((p) => p.name === "Business")!;
    expect(biz.priceMonthly).toBe(99);
    expect(biz.priceAnnual).toBe(950);
  });

  it("handles EGP currency and per-month phrasing", () => {
    const plans = extractPlans(EGP_PAGE);
    const growth = plans.find((p) => p.name === "Growth")!;
    expect(growth.priceMonthly).toBe(750);
    expect(growth.currency).toBe("EGP");
  });

  it("returns nothing for a page with no plans", () => {
    expect(extractPlans("<html><body><p>About our company. We were founded in 2020 and have 50 employees.</p></body></html>")).toHaveLength(0);
  });
});
