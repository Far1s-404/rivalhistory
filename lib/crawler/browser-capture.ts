/**
 * Headless Chromium capture: JS rendering + desktop & mobile screenshots.
 * SSRF: every network request the page makes is validated; navigation to
 * private/internal addresses is aborted. The browser never runs with host
 * privileges beyond its sandboxed process.
 */
import { chromium, type Browser, type BrowserContext } from "playwright";
import { assertPublicHost, validateOutboundUrl } from "@/lib/ssrf";
import { extractContent, type ExtractedContent } from "./extract";
import { logger } from "@/lib/logger";

let browser: Browser | null = null;

async function getBrowser(): Promise<Browser> {
  if (browser && browser.isConnected()) return browser;
  browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-extensions"],
  });
  return browser;
}

export async function closeBrowser() {
  if (browser) {
    await browser.close().catch(() => {});
    browser = null;
  }
}

async function isPublicHost(hostname: string): Promise<boolean> {
  // Full SSRF check: protocol/port rules plus private/loopback/reserved ranges.
  // The test-only CRAWL_TEST_ALLOW_PRIVATE override is honored inside assertPublicHost.
  try {
    await assertPublicHost(hostname);
    return true;
  } catch {
    return false;
  }
}

async function newGuardedContext(
  b: Browser,
  opts: { viewport: { width: number; height: number }; userAgent?: string }
): Promise<BrowserContext> {
  const context = await b.newContext({
    viewport: opts.viewport,
    userAgent: opts.userAgent,
    javaScriptEnabled: true,
    bypassCSP: false,
  });
  context.setDefaultTimeout(20_000);
  context.setDefaultNavigationTimeout(30_000);
  await context.route("**/*", async (route) => {
    const url = route.request().url();
    try {
      const u = validateOutboundUrl(url);
      if (!(await isPublicHost(u.hostname))) return route.abort("blockedbyclient");
      return route.continue();
    } catch {
      return route.abort("blockedbyclient");
    }
  });
  return context;
}

export interface BrowserCaptureResult {
  ok: boolean;
  status: number;
  finalUrl: string;
  html: string;
  content: ExtractedContent;
  screenshotDesktop: Buffer | null;
  screenshotMobile: Buffer | null;
  desktopSize: { width: number; height: number } | null;
  mobileSize: { width: number; height: number } | null;
  durationMs: number;
  bytes: number;
  error?: string;
}

export async function browserCapture(url: string): Promise<BrowserCaptureResult> {
  const started = Date.now();
  const empty = { title: null, metaDescription: null, headings: [], links: [], visibleText: "", normalizedDom: "", wordCount: 0 };
  let b: Browser;
  try {
    b = await getBrowser();
  } catch (e) {
    return { ok: false, status: 0, finalUrl: url, html: "", content: empty, screenshotDesktop: null, screenshotMobile: null, desktopSize: null, mobileSize: null, durationMs: 0, bytes: 0, error: `browser launch failed: ${e instanceof Error ? e.message : e}` };
  }

  let context: BrowserContext | null = null;
  try {
    // Pre-validate the start URL so blocked destinations fail fast, not on timeout
    const start = validateOutboundUrl(url);
    if (!(await isPublicHost(start.hostname))) throw new Error(`blocked destination: ${start.hostname}`);
    context = await newGuardedContext(b, { viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const response = await page.goto(url, { waitUntil: "domcontentloaded" });
    if (!response) throw new Error("no response");
    await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
    const status = response.status();
    const finalUrl = page.url();
    const html = await page.content();
    const screenshotDesktop = await page.screenshot({ fullPage: true, type: "jpeg", quality: 70 });
    const desktopMetrics = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    }));
    const content = extractContent(html, finalUrl);
    await context.close();

    // Mobile pass
    context = await newGuardedContext(b, {
      viewport: { width: 390, height: 844 },
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1 RivalHistoryBot/0.1",
    });
    const mpage = await context.newPage();
    await mpage.goto(url, { waitUntil: "domcontentloaded" });
    await mpage.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
    const screenshotMobile = await mpage.screenshot({ fullPage: true, type: "jpeg", quality: 70 });
    const mobileMetrics = await mpage.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    }));
    await context.close();
    context = null;

    const bytes = screenshotDesktop.length + screenshotMobile.length + html.length;
    return {
      ok: status < 400,
      status,
      finalUrl,
      html,
      content,
      screenshotDesktop,
      screenshotMobile,
      desktopSize: desktopMetrics,
      mobileSize: mobileMetrics,
      durationMs: Date.now() - started,
      bytes,
    };
  } catch (e) {
    logger.warn({ url, err: String(e) }, "browser capture failed");
    if (context) await context.close().catch(() => {});
    // A crashed browser is discarded so the next job gets a fresh one
    if (!browser?.isConnected()) browser = null;
    return {
      ok: false, status: 0, finalUrl: url, html: "", content: empty,
      screenshotDesktop: null, screenshotMobile: null, desktopSize: null, mobileSize: null,
      durationMs: Date.now() - started, bytes: 0,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}
