/** URL normalization for dedup: lowercase host, strip hash, drop default ports, trim trailing slash. */
export function normalizeUrl(raw: string): string {
  const u = new URL(raw);
  u.hostname = u.hostname.toLowerCase();
  u.hash = "";
  if ((u.protocol === "https:" && u.port === "443") || (u.protocol === "http:" && u.port === "80")) u.port = "";
  let path = u.pathname.replace(/\/+$/, "");
  return `${u.protocol}//${u.host}${path}${u.search}`;
}

export function domainOf(raw: string): string {
  return new URL(raw).hostname.toLowerCase();
}
