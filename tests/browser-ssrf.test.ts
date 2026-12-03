/**
 * Browser-capture SSRF guard: private/loopback destinations must be refused
 * fast, before navigation (no CRAWL_TEST_ALLOW_PRIVATE in this file).
 */
import { describe, it, expect } from "vitest";
import { browserCapture, closeBrowser } from "@/lib/crawler/browser-capture";

describe("browser capture SSRF", () => {
  it("refuses loopback destinations without the test override", async () => {
    const r = await browserCapture("http://127.0.0.1/");
    expect(r.ok).toBe(false);
    expect(String(r.error)).toMatch(/blocked destination/i);
    await closeBrowser();
  }, 60000);
});
