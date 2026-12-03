/**
 * Duplicate product pages. Stores (Shopify especially) end up with copies of one product under
 * handles like `socks`, `socks-1`, `socks-2`. Watching all of them wastes checks and shows the
 * same product twice. Two layers:
 *  1. by URL, before anything is fetched: same /products/<handle> after stripping trailing -<number>
 *  2. by identity, after a capture: same product name and price as another page we watch (see crawl-page)
 */

/** Key shared by handle variants of one product, or null for URLs that are not /products/<handle> pages. */
export function productHandleKey(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    const m = u.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?products\/([^/]+)\/?$/i);
    if (!m) return null;
    const handle = decodeURIComponent(m[1]).toLowerCase();
    const base = handle.replace(/(?:-\d+)+$/, "");
    return `${u.hostname.replace(/^www\./, "")}/products/${base || handle}`;
  } catch {
    return null;
  }
}

function isBaseHandle(rawUrl: string) {
  try {
    const h = new URL(rawUrl).pathname.split("/").filter(Boolean).pop() ?? "";
    return !/-\d+$/.test(h);
  } catch { return false; }
}

/**
 * Keeps one URL per product. Prefers the handle without a numeric suffix, else the first seen.
 * URLs whose product is already watched (existing) are dropped. Order of non-product URLs is kept.
 */
export function collapseProductUrls<T extends { url: string }>(items: T[], existingUrls: string[] = []): { kept: T[]; dropped: { url: string; keptUrl: string }[] } {
  const watched = new Map<string, string>();
  for (const e of existingUrls) { const k = productHandleKey(e); if (k && !watched.has(k)) watched.set(k, e); }
  const best = new Map<string, T>();
  for (const it of items) {
    const k = productHandleKey(it.url);
    if (!k || watched.has(k)) continue;
    const cur = best.get(k);
    if (!cur || (!isBaseHandle(cur.url) && isBaseHandle(it.url))) best.set(k, it);
  }
  const kept: T[] = [];
  const dropped: { url: string; keptUrl: string }[] = [];
  for (const it of items) {
    const k = productHandleKey(it.url);
    if (!k) { kept.push(it); continue; }
    const w = watched.get(k);
    if (w && w !== it.url) { dropped.push({ url: it.url, keptUrl: w }); continue; }
    const b = best.get(k);
    if (b === it) kept.push(it);
    else if (b) dropped.push({ url: it.url, keptUrl: b.url });
    else kept.push(it); // already watched under the exact same URL: leave to the caller's conflict handling
  }
  return { kept, dropped };
}
