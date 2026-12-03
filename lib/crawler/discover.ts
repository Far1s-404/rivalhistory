/**
 * Page discovery: finds monitorable pages on a competitor's site via
 * sitemap.xml (permitted discovery) and same-domain homepage links.
 */
import * as cheerio from "cheerio";
import { safeFetch } from "@/lib/ssrf";
import { guessCategory } from "@/lib/page-category";
import { normalizeUrl } from "@/lib/url";

export interface DiscoveredPage {
  url: string;
  category: string;
  source: "sitemap" | "links";
}

const INTERESTING = new Set(["homepage", "pricing", "features", "products", "solutions", "changelog", "blog", "careers", "documentation", "integrations", "terms", "privacy", "landing"]);

export async function discoverPages(siteUrl: string, limit = 40): Promise<DiscoveredPage[]> {
  const inputOrigin = new URL(siteUrl).origin;
  const found = new Map<string, DiscoveredPage>();

  // Sites that redirect apex<->www (most Shopify stores) must be discovered
  // under the FINAL origin, or every sitemap entry and link is discarded as
  // cross-origin. Fetch the homepage once, follow redirects, canonicalize.
  let origin = inputOrigin;
  let homepageHtml: string | null = null;
  try {
    const res = await safeFetch(siteUrl, { maxBytes: 2 * 1024 * 1024 });
    if (res.status < 400) {
      origin = new URL(res.finalUrl).origin;
      homepageHtml = res.body.toString("utf8");
    }
  } catch { /* fall back to input origin */ }
  const okOrigin = (u: URL) => u.origin === origin || u.origin === inputOrigin;

  const add = (raw: string, source: "sitemap" | "links") => {
    try {
      const u = new URL(raw, origin);
      if (!okOrigin(u)) return;
      if (/\.(png|jpe?g|gif|svg|webp|ico|css|js|pdf|zip|mp4|xml|json|txt|md|woff2?)$/i.test(u.pathname)) return;
      if (/agentic|agents\.md|llms\.txt/i.test(u.pathname)) return; // agent-bait files, not competitor pages
      const norm = normalizeUrl(u.toString());
      if (found.has(norm) || found.size >= limit) return;
      const category = guessCategory(u.toString());
      if (source === "sitemap" || INTERESTING.has(category)) {
        found.set(norm, { url: norm, category, source });
      }
    } catch { /* skip */ }
  };

  // Sitemap discovery (allowed by robots convention)
  for (const path of ["/sitemap.xml", "/sitemap_index.xml", "/sitemap-index.xml"]) {
    try {
      const res = await safeFetch(`${origin}${path}`, { maxBytes: 2 * 1024 * 1024, timeoutMs: 8000 });
      if (res.status >= 400) continue;
      const body = res.body.toString("utf8");
      const $ = cheerio.load(body, { xml: true });
      const childSitemaps: string[] = [];
      $("sitemapindex > sitemap > loc").each((_, el) => { childSitemaps.push($(el).text().trim()); });
      $("urlset > url > loc").each((_, el) => add($(el).text().trim(), "sitemap"));
      for (const child of childSitemaps.slice(0, 5)) {
        try {
          const cres = await safeFetch(child, { maxBytes: 2 * 1024 * 1024, timeoutMs: 8000 });
          if (cres.status >= 400) continue;
          const $c = cheerio.load(cres.body.toString("utf8"), { xml: true });
          $c("urlset > url > loc").each((_, el) => add($c(el).text().trim(), "sitemap"));
        } catch { /* next */ }
        if (found.size >= limit) break;
      }
      if (found.size > 0) break; // first working sitemap wins
    } catch { /* next */ }
  }

  // Homepage links fallback / supplement (reuse the canonicalization fetch)
  if (homepageHtml) {
    const $ = cheerio.load(homepageHtml);
    $("a[href]").each((_, el) => add($(el).attr("href") || "", "links"));
  } else {
    try {
      const res = await safeFetch(origin, { maxBytes: 2 * 1024 * 1024 });
      if (res.status < 400) {
        const $ = cheerio.load(res.body.toString("utf8"));
        $("a[href]").each((_, el) => add($(el).attr("href") || "", "links"));
      }
    } catch { /* leave what we have */ }
  }
  add(origin + "/", "links");

  // Homepage always first
  const list = [...found.values()];
  list.sort((a, b) => (a.category === "homepage" ? -1 : b.category === "homepage" ? 1 : 0));
  return list.slice(0, limit);
}
