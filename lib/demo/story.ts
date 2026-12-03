/**
 * Demo storyline. Pure data: three fictional stores and what happened on their pages over 56 days.
 * Designed backwards from the reports: the 7-day, 30-day and 90-day windows each show different
 * movement (see tests/demo.test.ts, which asserts they differ). Nothing here is fetched from the web.
 */
export type Kind = "tee" | "shorts" | "hoodie" | "joggers" | "socks" | "cap" | "beanie" | "shirt" | "mug" | "plate" | "bowl" | "planter" | "teaset";

export interface DemoProduct { name: string; price: number; kind: Kind; color: string; soldOut?: boolean }
export interface HomeState { headline: string; sub: string; cta: string; banner: string | null; feature: string | null }
export type DemoEvent =
  | { day: number; page: "shop"; type: "price"; product: string; to: number }
  | { day: number; page: "shop"; type: "sold_out" | "back_in_stock" | "removed"; product: string }
  | { day: number; page: "shop"; type: "added"; product: DemoProduct }
  | { day: number; page: "home"; type: "headline"; to: string }
  | { day: number; page: "home"; type: "cta"; to: string }
  | { day: number; page: "home"; type: "banner"; to: string }
  | { day: number; page: "home"; type: "feature"; to: string };

export interface DemoCompetitor {
  key: string; name: string; domain: string; accent: string; bg: string; industry: string;
  products: DemoProduct[]; home: HomeState; events: DemoEvent[];
}

export const HISTORY_DAYS = 56;

export const DEMO_COMPETITORS: DemoCompetitor[] = [
  {
    key: "atlas", name: "Atlas Athletics", domain: "atlas-athletics.example", accent: "#e4572e", bg: "#f6f3ee", industry: "Sportswear",
    home: { headline: "Gear for every rep", sub: "Training basics engineered in Lisbon.", cta: "Shop now", banner: null, feature: null },
    products: [
      { name: "Classic Tee", price: 28, kind: "tee", color: "#2f3e46" },
      { name: "Court Shorts", price: 40, kind: "shorts", color: "#e4572e" },
      { name: "Trail Hoodie", price: 78, kind: "hoodie", color: "#52796f" },
      { name: "Training Joggers", price: 62, kind: "joggers", color: "#354f52" },
    ],
    events: [
      { day: 45, page: "shop", type: "price", product: "Classic Tee", to: 32 },
      { day: 33, page: "shop", type: "added", product: { name: "Merino Crew Socks", price: 18, kind: "socks", color: "#84a98c" } },
      { day: 17, page: "shop", type: "price", product: "Training Joggers", to: 55 },
      { day: 9, page: "home", type: "headline", to: "Built for the long run" },
      { day: 3, page: "shop", type: "price", product: "Court Shorts", to: 30 },
      { day: 2, page: "home", type: "banner", to: "Free shipping over $50" },
      { day: 2, page: "home", type: "cta", to: "Shop the sale" },
    ],
  },
  {
    key: "northwind", name: "Northwind Apparel", domain: "northwind-apparel.example", accent: "#3a5a8c", bg: "#eef2f7", industry: "Everyday basics",
    home: { headline: "Everyday basics", sub: "Soft, simple, made to last.", cta: "Browse the collection", banner: null, feature: null },
    products: [
      { name: "Linen Shirt", price: 64, kind: "shirt", color: "#c9b79c" },
      { name: "Weekend Hoodie", price: 70, kind: "hoodie", color: "#3a5a8c" },
      { name: "Canvas Cap", price: 24, kind: "cap", color: "#b08968" },
      { name: "Everyday Tee", price: 26, kind: "tee", color: "#8d99ae" },
    ],
    events: [
      { day: 41, page: "home", type: "headline", to: "Quietly better basics" },
      { day: 38, page: "shop", type: "removed", product: "Linen Shirt" },
      { day: 27, page: "shop", type: "sold_out", product: "Canvas Cap" },
      { day: 21, page: "shop", type: "back_in_stock", product: "Canvas Cap" },
      { day: 12, page: "shop", type: "added", product: { name: "Waffle Beanie", price: 22, kind: "beanie", color: "#bc6c25" } },
      { day: 6, page: "shop", type: "price", product: "Everyday Tee", to: 29 },
      { day: 4, page: "shop", type: "sold_out", product: "Weekend Hoodie" },
    ],
  },
  {
    key: "kiln", name: "Kiln Studio", domain: "kiln-studio.example", accent: "#7a5c3e", bg: "#f4efe8", industry: "Ceramics",
    home: { headline: "Hand-thrown stoneware", sub: "Small batches from a studio in Porto.", cta: "See the shop", banner: null, feature: null },
    products: [
      { name: "Stoneware Mug", price: 24, kind: "mug", color: "#a68a64" },
      { name: "Dinner Plate", price: 38, kind: "plate", color: "#d9cbb6" },
      { name: "Serving Bowl", price: 52, kind: "bowl", color: "#7a5c3e" },
      { name: "Glazed Planter", price: 46, kind: "planter", color: "#6b8f71" },
    ],
    events: [
      { day: 52, page: "shop", type: "price", product: "Glazed Planter", to: 49 },
      { day: 29, page: "shop", type: "added", product: { name: "Tea Set", price: 88, kind: "teaset", color: "#3d405b" } },
      { day: 14, page: "shop", type: "price", product: "Serving Bowl", to: 58 },
      { day: 8, page: "home", type: "feature", to: "Lifetime chip replacement on every piece" },
      { day: 5, page: "shop", type: "sold_out", product: "Dinner Plate" },
      { day: 2, page: "shop", type: "price", product: "Stoneware Mug", to: 21 },
    ],
  },
];

export interface ShopState { products: DemoProduct[]; home: HomeState }

/** State of a competitor's pages as of `day` days ago (events with event.day >= day have happened). */
export function stateAt(c: DemoCompetitor, day: number): ShopState {
  let products = c.products.map((p) => ({ ...p }));
  const home = { ...c.home };
  for (const e of [...c.events].sort((a, b) => b.day - a.day)) {
    if (e.day < day) continue;
    if (e.page === "home") {
      if (e.type === "headline") home.headline = e.to;
      else if (e.type === "cta") home.cta = e.to;
      else if (e.type === "banner") home.banner = e.to;
      else if (e.type === "feature") home.feature = e.to;
    } else if (e.type === "added") products.push({ ...e.product });
    else {
      const p = products.find((x) => x.name === e.product);
      if (!p) continue;
      if (e.type === "price") p.price = e.to;
      else if (e.type === "sold_out") p.soldOut = true;
      else if (e.type === "back_in_stock") p.soldOut = false;
      else if (e.type === "removed") products = products.filter((x) => x !== p);
    }
  }
  return { products, home };
}

/** Page versions in time order: the baseline, then one version per event day on that page. */
export function versionsFor(c: DemoCompetitor, page: "home" | "shop"): { index: number; day: number; events: DemoEvent[] }[] {
  const evs = c.events.filter((e) => e.page === page).sort((a, b) => b.day - a.day);
  const days = [...new Set(evs.map((e) => e.day))];
  return [{ index: 0, day: HISTORY_DAYS, events: [] }, ...days.map((d, i) => ({ index: i + 1, day: d, events: evs.filter((e) => e.day === d) }))];
}

export function money(n: number) { return `$${n.toFixed(2)}`; }
