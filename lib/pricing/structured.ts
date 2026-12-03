/**
 * Structured product extraction for stores: reads what the page itself
 * declares (JSON-LD Product/Offer, og:price meta). Never guesses a price:
 * if the page declares none, returns null.
 */
import * as cheerio from "cheerio";
import type { ExtractedPlan } from "./extract";

function num(v: unknown): number | null {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function findProducts(node: unknown, out: Record<string, unknown>[]) {
  if (Array.isArray(node)) { node.forEach((n) => findProducts(n, out)); return; }
  if (node && typeof node === "object") {
    const o = node as Record<string, unknown>;
    const t = o["@type"];
    if (t === "Product" || (Array.isArray(t) && t.includes("Product"))) out.push(o);
    if (o["@graph"]) findProducts(o["@graph"], out);
    if (o["hasVariant"]) findProducts(o["hasVariant"], out); // Shopify ProductGroup: variants are the Products
  }
}

function imageFrom(v: unknown): string | null {
  if (typeof v === "string") return v.trim() || null;
  if (Array.isArray(v)) { for (const x of v) { const r = imageFrom(x); if (r) return r; } return null; }
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return imageFrom(o.url ?? o.contentUrl);
  }
  return null;
}

function resolveImage(raw: string | null, baseUrl?: string): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw, baseUrl);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch { return null; }
}

/**
 * The image the page declares for its product: JSON-LD Product.image first,
 * then og:image. Never guessed from the page body.
 */
/** Maps a schema.org availability value (URL or word) to InStock / OutOfStock; anything else is not declared. */
export function normalizeAvailability(v: unknown): "InStock" | "OutOfStock" | null {
  const t = String(v ?? "").toLowerCase().replace(/^https?:\/\/schema\.org\//, "").replace(/[\s_-]/g, "");
  if (t === "instock" || t === "limitedavailability" || t === "onlineonly" || t === "instoreonly") return "InStock";
  if (t === "outofstock" || t === "soldout" || t === "discontinued") return "OutOfStock";
  return null;
}

export function extractDeclaredImage(html: string, baseUrl?: string): string | null {
  const $ = cheerio.load(html);
  const products: Record<string, unknown>[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try { findProducts(JSON.parse($(el).text()), products); } catch { /* skip bad json */ }
  });
  for (const p of products) {
    const r = resolveImage(imageFrom(p.image), baseUrl);
    if (r) return r;
  }
  return resolveImage($('meta[property="og:image"], meta[property="og:image:secure_url"]').first().attr("content") ?? null, baseUrl);
}

export function extractStructuredProduct(html: string, baseUrl?: string): ExtractedPlan | null {
  const $ = cheerio.load(html);
  let name = "";
  let price: number | null = null;
  let currency: string | null = null;
  let availability: "InStock" | "OutOfStock" | null = null;

  const products: Record<string, unknown>[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try { findProducts(JSON.parse($(el).text()), products); } catch { /* skip bad json */ }
  });
  for (const p of products) {
    const offers = ([] as unknown[]).concat((p.offers as unknown) ?? []);
    for (const of_ of offers) {
      const o = of_ as Record<string, unknown>;
      const spec = (o.priceSpecification as Record<string, unknown> | undefined) ?? {};
      const val = num(o.price ?? o.lowPrice ?? spec.price);
      if (val !== null) {
        price = val;
        currency = String(o.priceCurrency ?? spec.priceCurrency ?? "") || null;
        name = String(p.name ?? "");
        // a product is in stock if ANY variant offer is in stock
        const allOffers = products.flatMap((q) => ([] as unknown[]).concat((q.offers as unknown) ?? []));
        const avs = allOffers.map((x) => normalizeAvailability((x as Record<string, unknown>).availability)).filter(Boolean);
        availability = avs.includes("InStock") ? "InStock" : avs.length ? "OutOfStock" : null;
        break;
      }
    }
    if (price !== null) break;
  }

  if (price === null) {
    const amt = $('meta[property="og:price:amount"], meta[property="product:price:amount"]').attr("content");
    price = num(amt);
    currency = $('meta[property="og:price:currency"], meta[property="product:price:currency"]').attr("content") || null;
    availability = normalizeAvailability($('meta[property="og:availability"], meta[property="product:availability"]').attr("content"));
    if (price !== null) name = $('meta[property="og:title"]').attr("content") || $("h1").first().text();
  }

  name = name.replace(/\s+/g, " ").trim();
  if (price === null || !name) return null;
  return {
    name: name.slice(0, 120), priceMonthly: price, priceAnnual: null, currency,
    interval: "one_time", isFreePlan: price === 0, hasFreeTrial: false, features: [],
    imageUrl: extractDeclaredImage(html, baseUrl),
    availability,
  };
}
