import * as cheerio from "cheerio";

export interface ExtractedContent {
  title: string | null;
  metaDescription: string | null;
  headings: { level: number; text: string }[];
  links: { href: string; text: string }[];
  visibleText: string;
  normalizedDom: string;
  wordCount: number;
}

const NOISE_SELECTOR =
  "script, style, noscript, iframe, svg, template, [aria-hidden='true'], " +
  "[class*='cookie' i], [id*='cookie' i], [class*='consent' i], [id*='consent' i], " +
  "[class*='newsletter-popup' i], [class*='modal' i][class*='popup' i]";

export function extractContent(html: string, baseUrl: string): ExtractedContent {
  const $ = cheerio.load(html);
  const title = $("title").first().text().trim() || null;
  const metaDescription = $('meta[name="description"]').attr("content")?.trim() || null;

  const headings: { level: number; text: string }[] = [];
  $("h1, h2, h3").each((_, el) => {
    const text = $(el).text().replace(/\s+/g, " ").trim();
    if (text) headings.push({ level: Number(el.tagName.slice(1)), text });
  });

  const links: { href: string; text: string }[] = [];
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") || "";
    const text = $(el).text().replace(/\s+/g, " ").trim();
    try {
      const abs = new URL(href, baseUrl);
      if (abs.protocol === "http:" || abs.protocol === "https:") {
        links.push({ href: abs.toString(), text: text.slice(0, 200) });
      }
    } catch {
      /* skip bad links */
    }
  });

  const clone = $.root().clone();
  clone.find(NOISE_SELECTOR).remove();
  // Text-bearing lines: one line per element's DIRECT text (text nodes it owns,
  // not its descendants'). This captures prices and labels wrapped in styled
  // divs/spans (the common shape on real pricing pages) without duplicating
  // text that parent blocks would also yield.
  const textLines: string[] = [];
  clone.find("body *").each((_, el) => {
    const direct = (el.children ?? [])
      .filter((c) => c.type === "text")
      .map((c) => (c as { data?: string }).data ?? "")
      .join(" ");
    const t = normalizeWhitespace(direct);
    if (t.length > 1) textLines.push(t);
  });
  const visibleText = textLines.join("\n");
  const wordCount = visibleText ? visibleText.replace(/\n/g, " ").split(" ").filter(Boolean).length : 0;

  // Normalized DOM: one line per meaningful element, stable ordering, no volatile attrs.
  const lines: string[] = [];
  clone.find("body *").each((_, el) => {
    const tag = el.tagName.toLowerCase();
    if (["script", "style", "noscript", "svg", "iframe", "br", "hr"].includes(tag)) return;
    const $el = clone.find(el);
    const parts = [tag];
    if (tag === "a") parts.push(`href=${stableHref($el.attr("href"), baseUrl)}`);
    if (tag === "img") parts.push(`alt=${JSON.stringify(($el.attr("alt") || "").slice(0, 80))}`);
    if (tag === "h1" || tag === "h2" || tag === "h3") {
      const t = $el.text().replace(/\s+/g, " ").trim();
      if (t) parts.push(JSON.stringify(t.slice(0, 160)));
    }
    const role = $el.attr("role");
    if (role) parts.push(`role=${role}`);
    lines.push(parts.join(" "));
  });

  return { title, metaDescription, headings, links, visibleText, normalizedDom: lines.join("\n"), wordCount };
}

function stableHref(href: string | undefined, baseUrl: string): string {
  if (!href) return "";
  try {
    const u = new URL(href, baseUrl);
    return u.origin + u.pathname.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

export function normalizeWhitespace(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/** Lines commonly varying between identical pages (timestamps, counters, session noise). */
const VOLATILE_PATTERNS = [
  /\b\d{1,2}[:.]\d{2}(:\d{2})?\s*(am|pm)?\b/i,
  /\b\d{4}-\d{2}-\d{2}\b/,
  /\b\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4}\b/i,
  /\b(session|sid|csrf|token|nonce)=[\w-]+\b/i,
  /\b\d{1,3}(,\d{3})+\s+(visitors|users online|watching)\b/i,
  /©\s*\d{4}/,
];

export function stripVolatileLines(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 1 && !VOLATILE_PATTERNS.some((re) => re.test(l)));
}
