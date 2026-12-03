/**
 * Structured pricing extraction (spec §6): turn a pricing page's HTML into
 * plan cards { name, price, currency, interval, features } without any AI.
 * Heuristic: a plan card is a container element that (a) contains exactly one
 * price-like value (or Free/Custom), (b) has a short heading for the name,
 * and (c) is not nested inside another plan card.
 */
import * as cheerio from "cheerio";

export interface ExtractedPlan {
  name: string;
  priceMonthly: number | null;
  priceAnnual: number | null;
  currency: string | null;
  interval: "month" | "year" | "one_time" | "unknown";
  isFreePlan: boolean;
  hasFreeTrial: boolean;
  features: string[];
  /** Product image the page itself declares (structured/store pages only). */
  imageUrl?: string | null;
  /** schema.org availability when the page declares it. null = not declared. */
  availability?: "InStock" | "OutOfStock" | null;
}

const CURRENCIES: Record<string, string> = { "$": "USD", "€": "EUR", "£": "GBP", "EGP": "EGP", "USD": "USD", "EUR": "EUR", "GBP": "GBP" };
const PRICE_RE = /([$€£]|(?:EGP|USD|EUR|GBP)\b)\s?(\d[\d,]*(?:\.\d{1,2})?)/g;
const PLAN_CONTAINER = "div, section, article, li";
const HEADING_SEL = "h1, h2, h3, h4, h5, strong, [class*='title' i], [class*='name' i]";

function parseInterval(text: string): "month" | "year" | "one_time" | "unknown" {
  const t = text.toLowerCase();
  if (/\/\s?(mo|month)\b|per month|monthly|\/\s?mo\b/.test(t)) return "month";
  if (/\/\s?(yr|year)\b|per year|yearly|annually|annual/.test(t)) return "year";
  if (/one[- ]time|lifetime/.test(t)) return "one_time";
  return "unknown";
}

export function extractPlans(html: string): ExtractedPlan[] {
  const $ = cheerio.load(html);
  const plans: ExtractedPlan[] = [];

  $(PLAN_CONTAINER).each((_, el) => {
    const $el = $(el);
    // skip nested: if an ancestor already qualifies, the inner one is redundant
    const text = $el.text().replace(/\s+/g, " ").trim();
    if (text.length < 10 || text.length > 2000) return;

    const lower = text.toLowerCase();
    const isFree = /\bfree\b/.test(lower) && !PRICE_RE.test(text);
    PRICE_RE.lastIndex = 0;
    const matches = [...text.matchAll(/([$€£]|(?:EGP|USD|EUR|GBP)\b)\s?(\d[\d,]*(?:\.\d{1,2})?)/g)];
    const isCustom = /contact (us|sales)|custom pricing|let's talk|talk to sales/i.test(text) && matches.length === 0;
    if (!isFree && !isCustom && (matches.length < 1 || matches.length > 4)) return;

    // name: first short heading inside the card
    let name = "";
    $el.find(HEADING_SEL).each((_, h) => {
      const t = $(h).text().replace(/\s+/g, " ").trim();
      if (!name && t.length >= 2 && t.length <= 40 && !PRICE_RE.test(t)) name = t;
    });
    if (!name) return;

    // prices: first is monthly (or only) price; a second with year context is annual
    let priceMonthly: number | null = null;
    let priceAnnual: number | null = null;
    let currency: string | null = null;
    for (const m of matches) {
      const amount = parseFloat(m[2].replace(/,/g, ""));
      if (Number.isNaN(amount)) continue;
      currency = currency ?? (CURRENCIES[m[1]] ?? null);
      const around = text.slice(Math.max(0, (m.index ?? 0) - 40), (m.index ?? 0) + 60).toLowerCase();
      const interval = parseInterval(around);
      if (interval === "year" || /annual/.test(around)) {
        if (priceAnnual === null) priceAnnual = amount;
      } else if (priceMonthly === null) {
        priceMonthly = amount;
      } else if (priceAnnual === null) {
        priceAnnual = amount;
      }
    }

    const interval = parseInterval(text);
    // normalize: a yearly price expressed as "/mo billed annually" stays monthly
    if (interval === "year" && priceMonthly !== null && priceAnnual === null) {
      priceAnnual = priceMonthly;
      priceMonthly = null;
    }

    const features: string[] = [];
    $el.find("li").each((_, li) => {
      const t = $(li).text().replace(/\s+/g, " ").trim();
      if (t.length > 1 && t.length <= 120 && features.length < 12) features.push(t);
    });

    const plan: ExtractedPlan & { _len?: number } = {
      _len: text.length,
      name,
      priceMonthly,
      priceAnnual,
      currency,
      interval,
      isFreePlan: isFree || (priceMonthly === 0 && priceAnnual === null),
      hasFreeTrial: /free trial|try (it )?free|trial/i.test(text),
      features,
    };
    plans.push(plan);
  });

  // nested containers can qualify together (a pricing section AND its inner
  // cards): keep the smallest card per name - the innermost is the real one.
  const byName = new Map<string, { plan: ExtractedPlan; len: number }>();
  for (const p of plans) {
    const len = (p as ExtractedPlan & { _len?: number })._len ?? 1000;
    const cur = byName.get(p.name);
    if (!cur || len < cur.len) byName.set(p.name, { plan: p, len });
  }
  const result = [...byName.values()].map((v) => v.plan);
  // drop plans that look like nav/footer noise (name too generic)
  return result.filter((p) => !/^(menu|footer|header|navigation)$/i.test(p.name)).slice(0, 12);
}
