import { describe, it, expect } from "vitest";
import { pickSensiblePages, DEFAULT_WATCH_LIMIT } from "@/lib/crawler/pick";

const d = (url: string, category: string) => ({ url, category, source: "sitemap" }) as never;

describe("pickSensiblePages", () => {
  it("picks pricing, a few products, changelog and homepage, capped", () => {
    const list = [
      ...Array.from({ length: 30 }, (_, i) => d(`https://s.com/products/${i}`, "products")),
      d("https://s.com/pricing", "pricing"), d("https://s.com/changelog", "changelog"), d("https://s.com/", "homepage"),
    ];
    const picks = pickSensiblePages(list, "https://s.com");
    expect(picks.length).toBeLessThanOrEqual(DEFAULT_WATCH_LIMIT);
    expect(picks.filter((p) => p.category === "products")).toHaveLength(3);
    expect(picks.map((p) => p.category)).toEqual(expect.arrayContaining(["pricing", "changelog", "homepage"]));
  });
  it("falls back to the homepage alone", () => {
    expect(pickSensiblePages([], "https://s.com")).toEqual([{ url: "https://s.com", category: "homepage" }]);
  });
});
