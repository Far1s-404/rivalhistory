import { describe, it, expect } from "vitest";
import { detectChanges } from "@/lib/changes/detect";
import { extractContent } from "@/lib/crawler/extract";

function page(opts: { h1?: string; price?: string; cta?: string; extra?: string; title?: string }) {
  const html = `<html><head><title>${opts.title ?? "Acme"}</title></head><body>
    <h1>${opts.h1 ?? "Ship faster"}</h1>
    <p>Pro plan: ${opts.price ?? "$29/month"}</p>
    <a href="/signup">${opts.cta ?? "Get started"}</a>
    <p>Welcome to Acme, the platform for teams.</p>
    ${opts.extra ?? ""}
  </body></html>`;
  return extractContent(html, "https://acme.example/");
}

describe("change detection", () => {
  it("detects pricing changes with high importance", () => {
    const changes = detectChanges(page({}), page({ price: "$39/month" }));
    const pricing = changes.find((c) => c.category === "pricing");
    expect(pricing).toBeDefined();
    expect(pricing!.importanceScore).toBeGreaterThanOrEqual(80);
    expect(pricing!.previousValue).toContain("$29/month");
    expect(pricing!.newValue).toContain("$39/month");
  });

  it("detects headline changes", () => {
    const changes = detectChanges(page({}), page({ h1: "Ship smarter" }));
    const h = changes.find((c) => c.category === "headline");
    expect(h).toBeDefined();
    expect(h!.changeType).toBe("modified");
  });

  it("detects CTA changes", () => {
    const changes = detectChanges(page({}), page({ cta: "Start free trial" }));
    expect(changes.some((c) => c.category === "cta")).toBe(true);
  });

  it("detects added feature content", () => {
    const changes = detectChanges(page({}), page({ extra: "<p>Introducing our new API</p>" }));
    expect(changes.some((c) => c.category === "feature" && c.changeType === "added")).toBe(true);
  });

  it("detects title changes as metadata", () => {
    const changes = detectChanges(page({}), page({ title: "Acme 2.0" }));
    expect(changes.some((c) => c.category === "metadata" && c.summary.includes("title"))).toBe(true);
  });

  it("returns nothing when the page is unchanged", () => {
    expect(detectChanges(page({}), page({}))).toHaveLength(0);
  });

  it("ignores volatile content like dates and session ids", () => {
    const a = page({ extra: "<p>Updated 2026-12-01 10:00 session=aaa111</p>" });
    const b = page({ extra: "<p>Updated 2026-12-03 15:45 session=bbb222</p>" });
    const changes = detectChanges(a, b);
    expect(changes.filter((c) => c.category === "content")).toHaveLength(0);
  });

  it("lowers confidence when most of the page churned", () => {
    const a = extractContent(`<body>${Array.from({ length: 20 }, (_, i) => `<p>line ${i} alpha beta</p>`).join("")}</body>`, "https://x.example/");
    const b = extractContent(`<body>${Array.from({ length: 20 }, (_, i) => `<p>line ${i} gamma delta</p>`).join("")}</body>`, "https://x.example/");
    const changes = detectChanges(a, b);
    expect(changes.length).toBeGreaterThan(0);
    expect(Math.max(...changes.map((c) => c.confidenceScore))).toBeLessThanOrEqual(0.4);
  });
});
