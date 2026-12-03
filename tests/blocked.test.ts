import { describe, expect, it } from "vitest";
import { detectBlocked } from "@/lib/crawler/blocked";
import { guessCategory } from "@/lib/page-category";

describe("detectBlocked", () => {
  it("flags refusal statuses with a plain message", () => {
    expect(detectBlocked(403)).toMatch(/blocking automated visits/);
    expect(detectBlocked(429)).toMatch(/blocking automated visits/);
    expect(detectBlocked(401)).toMatch(/blocking automated visits/);
  });
  it("flags challenge pages even with HTTP 200", () => {
    expect(detectBlocked(200, "<html><title>Just a moment...</title>cf-chl</html>")).toMatch(/anti-bot challenge/);
    expect(detectBlocked(200, "<html>Checking your browser before accessing</html>")).toMatch(/anti-bot challenge/);
  });
  it("passes normal pages", () => {
    expect(detectBlocked(200, "<html><body><h1>Pricing</h1><p>$29 per month</p></body></html>")).toBeNull();
    expect(detectBlocked(200, null)).toBeNull();
    expect(detectBlocked(404)).toBeNull();
  });
});

describe("page categories for stores", () => {
  it("collections and shop pages are products", () => {
    expect(guessCategory("https://shop.example/collections/all")).toBe("products");
    expect(guessCategory("https://shop.example/collections/summer-sale")).toBe("products");
    expect(guessCategory("https://shop.example/products/tee")).toBe("products");
  });
});
