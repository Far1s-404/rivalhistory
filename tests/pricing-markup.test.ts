import { describe, it, expect } from "vitest";
import { extractContent } from "@/lib/crawler/extract";
import { detectChanges } from "@/lib/changes/detect";

function page(version: 1 | 2): string {
  const price = version === 1 ? "$29" : "$39";
  const headline = version === 1 ? "Analytics that ship with you" : "Analytics your whole team will love";
  return `<!DOCTYPE html><html><head><title>Northwind Pricing</title></head><body>
  <h1>${headline}</h1><p class="sub">Simple pricing, no surprises.</p>
  <div class="plans">
    <div class="plan"><h2>Starter</h2><div class="price">$0<span>/month</span></div><ul><li>1 project</li><li>Community support</li></ul></div>
    <div class="plan hot"><h2>Pro</h2><div class="price">${price}<span>/month</span></div><ul><li>Unlimited projects</li><li>Priority support</li><li>Advanced charts</li></ul></div>
    <div class="plan"><h2>Enterprise</h2><div class="price">Custom</div><ul><li>SSO</li><li>Dedicated manager</li></ul></div>
  </div></body></html>`;
}

describe("regression: markup-wrapped price (found Dec 3, prices in styled divs were invisible to extraction)", () => {
  it("detects the price change", () => {
    const a = extractContent(page(1), "http://x/pricing");
    const b = extractContent(page(2), "http://x/pricing");
    const changes = detectChanges(a, b);
    expect(changes.some((c) => c.category === "pricing")).toBe(true);
  });
});
