import * as cheerio from "cheerio";
import { safeFetch } from "./ssrf";

export interface SiteMetadata {
  name: string | null;
  description: string | null;
  faviconUrl: string | null;
}

/** Fetches public company metadata from a site's homepage. Best-effort, SSRF-guarded. */
export async function fetchSiteMetadata(url: string): Promise<SiteMetadata> {
  const res = await safeFetch(url, { maxBytes: 2 * 1024 * 1024 });
  if (res.status >= 400) return { name: null, description: null, faviconUrl: null };
  const $ = cheerio.load(res.body.toString("utf8"));
  const name =
    $('meta[property="og:site_name"]').attr("content")?.trim() ||
    $("title").first().text().trim().split(/[|\-–—]/)[0]?.trim() ||
    null;
  const description =
    $('meta[name="description"]').attr("content")?.trim() ||
    $('meta[property="og:description"]').attr("content")?.trim() ||
    null;
  const iconHref =
    $('link[rel="icon"]').attr("href") ||
    $('link[rel="shortcut icon"]').attr("href") ||
    $('link[rel="apple-touch-icon"]').attr("href") ||
    "/favicon.ico";
  let faviconUrl: string | null = null;
  try {
    const abs = new URL(iconHref, res.finalUrl);
    if (abs.protocol === "http:" || abs.protocol === "https:") faviconUrl = abs.toString();
  } catch {
    /* leave null */
  }
  return { name, description, faviconUrl };
}
