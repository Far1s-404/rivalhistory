import type { pageCategoryEnum } from "@/db/schema";

type Category = (typeof pageCategoryEnum.enumValues)[number];

const PATTERNS: [RegExp, Category][] = [
  [/\/pricing|\/plans|\/buy/i, "pricing"],
  [/\/features?\b/i, "features"],
  [/\/products?\b|\/collections?\b|\/shop\b|\/catalog/i, "products"],
  [/\/solutions?\b/i, "solutions"],
  [/\/changelog|\/release-notes|\/updates|\/whats-new/i, "changelog"],
  [/\/blog/i, "blog"],
  [/\/careers?|\/jobs/i, "careers"],
  [/\/docs?|\/documentation|\/developers/i, "documentation"],
  [/\/integrations?/i, "integrations"],
  [/\/terms|\/tos\b|\/terms-of-service/i, "terms"],
  [/\/privacy/i, "privacy"],
  [/\/(lp|landing|campaign|get-started)\b/i, "landing"],
];

export function guessCategory(url: string): Category {
  const { pathname } = new URL(url);
  if (pathname === "/" || pathname === "") return "homepage";
  for (const [re, cat] of PATTERNS) if (re.test(pathname)) return cat;
  return "other";
}
