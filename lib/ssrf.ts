/**
 * SSRF protection for every outbound fetch the app makes on user-supplied URLs.
 * - http/https only
 * - blocks loopback, private, link-local, reserved, multicast (IPv4 + IPv6)
 * - validates DNS resolutions, and re-validates every redirect hop
 * - response size cap + timeouts
 * Residual risk: DNS rebinding between validation and connect is mitigated by
 * short timeouts and per-hop revalidation; browser workers run isolated (see docs/SECURITY.md).
 */
import dns from "node:dns/promises";
import ipaddr from "ipaddr.js";

const MAX_REDIRECTS = 5;
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 15_000;

const ALLOWED_PORTS = new Set([80, 443]);
// Test-only escape hatch for controlled local test sites (never set in production).
const ALLOW_PRIVATE = process.env.CRAWL_TEST_ALLOW_PRIVATE === "1";

function isBlockedIp(ip: string): boolean {
  try {
    const addr = ipaddr.parse(ip);
    if (addr.kind() === "ipv6") {
      const v6 = addr as ipaddr.IPv6;
      if (v6.isIPv4MappedAddress()) return isBlockedIp(v6.toIPv4Address().toString());
      const range = v6.range();
      return range !== "unicast";
    }
    const v4 = addr as ipaddr.IPv4;
    const range = v4.range();
    return ["loopback", "private", "linkLocal", "multicast", "reserved", "carrierGradeNat", "broadcast", "unspecified"].includes(range);
  } catch {
    return true; // unparseable -> blocked
  }
}

export async function assertPublicHost(hostname: string): Promise<string[]> {
  if (ALLOW_PRIVATE && (hostname === "localhost" || hostname.startsWith("127."))) return [hostname];
  // Cloud metadata endpoints by name
  const lower = hostname.toLowerCase();
  if (lower === "localhost" || lower.endsWith(".localhost") || lower.endsWith(".internal") || lower === "metadata.google.internal") {
    throw new SsrfError(`blocked hostname: ${hostname}`);
  }
  let ips: string[] = [];
  try {
    const results = await dns.lookup(hostname, { all: true, verbatim: true });
    ips = results.map((r) => r.address);
  } catch {
    throw new SsrfError(`DNS resolution failed for ${hostname}`);
  }
  if (ips.length === 0) throw new SsrfError(`no DNS records for ${hostname}`);
  for (const ip of ips) {
    if (isBlockedIp(ip)) throw new SsrfError(`blocked address ${ip} for ${hostname}`);
  }
  return ips;
}

export class SsrfError extends Error {}

export function validateOutboundUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SsrfError("invalid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SsrfError(`protocol not allowed: ${url.protocol}`);
  }
  const port = url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80;
  if (!ALLOWED_PORTS.has(port) && !ALLOW_PRIVATE) throw new SsrfError(`port not allowed: ${port}`);
  if (url.username || url.password) throw new SsrfError("credentials in URL not allowed");
  return url;
}

export interface SafeFetchResult {
  status: number;
  finalUrl: string;
  headers: Headers;
  body: Buffer;
  truncated: boolean;
  durationMs: number;
}

/** Fetch with SSRF validation on the URL and every redirect hop. */
export async function safeFetch(
  rawUrl: string,
  opts: { maxBytes?: number; timeoutMs?: number; headers?: Record<string, string> } = {}
): Promise<SafeFetchResult> {
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let current = validateOutboundUrl(rawUrl);
  const started = Date.now();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHost(current.hostname);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(current, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": "RivalHistoryBot/0.1 (+https://rivalhistory.local/bot)",
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          ...opts.headers,
        },
      });
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const location = res.headers.get("location");
        if (!location) throw new SsrfError("redirect without location");
        current = validateOutboundUrl(new URL(location, current).toString());
        continue;
      }
      const reader = res.body?.getReader();
      if (!reader) return { status: res.status, finalUrl: current.toString(), headers: res.headers, body: Buffer.alloc(0), truncated: false, durationMs: Date.now() - started };
      const chunks: Buffer[] = [];
      let total = 0;
      let truncated = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          truncated = true;
          await reader.cancel();
          break;
        }
        chunks.push(Buffer.from(value));
      }
      return {
        status: res.status,
        finalUrl: current.toString(),
        headers: res.headers,
        body: Buffer.concat(chunks),
        truncated,
        durationMs: Date.now() - started,
      };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new SsrfError(`too many redirects (>${MAX_REDIRECTS})`);
}

export const __test = { isBlockedIp };
