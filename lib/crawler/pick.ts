import type { DiscoveredPage } from "./discover";
import { collapseProductUrls } from "./dedupe";

export const DEFAULT_WATCH_LIMIT = 6;

/** The default "sensible set" to watch from a discovery result:
 * up to 2 pricing pages, 3 product/feature/solution pages, 1 changelog, the homepage.
 * Never more than 6 pages. Falls back to the homepage alone. */
export function pickSensiblePages(discoveredRaw: DiscoveredPage[], siteUrl: string): { url: string; category: string }[] {
  const discovered = collapseProductUrls(discoveredRaw).kept;
  const picks: { url: string; category: string }[] = [];
  const take = (categories: string[], n: number) => {
    for (const p of discovered) {
      if (n <= 0) break;
      if (categories.includes(p.category) && !picks.some((x) => x.url === p.url)) { picks.push({ url: p.url, category: p.category }); n--; }
    }
  };
  take(["pricing"], 2);
  take(["features", "products", "solutions"], 3);
  take(["changelog"], 1);
  take(["homepage"], 1);
  if (picks.length === 0) picks.push({ url: siteUrl, category: "homepage" });
  return picks.slice(0, DEFAULT_WATCH_LIMIT);
}
