import robotsParser from "robots-parser";
import { safeFetch } from "@/lib/ssrf";

const UA = "RivalHistoryBot";
const cache = new Map<string, { robots: ReturnType<typeof robotsParser>; fetchedAt: number }>();
const TTL_MS = 60 * 60 * 1000;

/** True if our crawler may fetch this URL per robots.txt. Unreachable robots.txt = allowed. */
export async function allowedByRobots(url: string): Promise<boolean> {
  const u = new URL(url);
  const origin = u.origin;
  let entry = cache.get(origin);
  if (!entry || Date.now() - entry.fetchedAt > TTL_MS) {
    try {
      const res = await safeFetch(`${origin}/robots.txt`, { maxBytes: 256 * 1024, timeoutMs: 8000 });
      entry = {
        robots: robotsParser(`${origin}/robots.txt`, res.status < 400 ? res.body.toString("utf8") : ""),
        fetchedAt: Date.now(),
      };
    } catch {
      entry = { robots: robotsParser(`${origin}/robots.txt`, ""), fetchedAt: Date.now() };
    }
    cache.set(origin, entry);
  }
  return entry.robots.isDisallowed(url, UA) !== true;
}
