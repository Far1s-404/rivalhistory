import { describe, expect, it } from "vitest";
import { extractStructuredProduct } from "@/lib/pricing/structured";

describe("extractStructuredProduct", () => {
  it("reads JSON-LD offers", () => {
    const html = `<script type="application/ld+json">{"@type":"Product","name":"Tee","offers":{"price":"650.00","priceCurrency":"EGP"}}</script>`;
    expect(extractStructuredProduct(html)).toMatchObject({ name: "Tee", priceMonthly: 650, currency: "EGP", interval: "one_time" });
  });
  it("falls back to og:price meta", () => {
    const html = `<meta property="og:title" content="Hoodie"><meta property="og:price:amount" content="1,200"><meta property="og:price:currency" content="EGP">`;
    expect(extractStructuredProduct(html)).toMatchObject({ name: "Hoodie", priceMonthly: 1200 });
  });
  it("returns null when the page declares no price (never invents one)", () => {
    expect(extractStructuredProduct("<h1>Hello</h1><p>$5 maybe</p>")).toBeNull();
  });
});
