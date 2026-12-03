import { and, desc, eq, ne } from "drizzle-orm";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { getDb, schema } from "@/db/client";
import { httpCapture } from "@/lib/crawler/http-capture";
import { browserCapture } from "@/lib/crawler/browser-capture";
import { allowedByRobots } from "@/lib/crawler/robots";
import { detectChanges } from "@/lib/changes/detect";
import { aiConfigured } from "@/lib/env";
import { analyzeChange } from "@/lib/ai/analyze-change";
import { putAsset } from "@/lib/storage";
import { resolveThumbnail } from "@/lib/images/thumb";
import { domainOf } from "@/lib/url";
import { logger } from "@/lib/logger";
import type { ExtractedContent } from "@/lib/crawler/extract";

const FREQUENCY_MS: Record<string, number> = {
  hourly: 60 * 60 * 1000,
  every_6_hours: 6 * 60 * 60 * 1000,
  every_12_hours: 12 * 60 * 60 * 1000,
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
};

// Per-domain politeness: at most one request per domain per 2 seconds.
const lastFetchByDomain = new Map<string, number>();
async function respectDomainRateLimit(domain: string) {
  const last = lastFetchByDomain.get(domain) || 0;
  const wait = 2000 - (Date.now() - last);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastFetchByDomain.set(domain, Date.now());
}

export async function handleCrawlPage(payload: { pageId: string; workspaceId: string }) {
  const db = getDb();
  const [page] = await db.select().from(schema.monitoredPages).where(eq(schema.monitoredPages.id, payload.pageId)).limit(1);
  if (!page || page.workspaceId !== payload.workspaceId) throw new Error("page not found for workspace");
  if (page.status === "paused") return { skipped: "paused" };
  const [comp] = await db.select().from(schema.competitors).where(eq(schema.competitors.id, page.competitorId)).limit(1);
  if (comp?.archivedAt) return { skipped: "competitor_archived" };

  const [crawlJob] = await db
    .insert(schema.crawlJobs)
    .values({ workspaceId: page.workspaceId, pageId: page.id, type: "crawl_page", status: "running", startedAt: new Date() })
    .returning();

  const finish = async (status: "succeeded" | "failed", error?: string) => {
    await db.update(schema.crawlJobs).set({ status, finishedAt: new Date(), lastError: error ?? null }).where(eq(schema.crawlJobs.id, crawlJob.id));
  };

  try {
    // 1. robots.txt
    if (!(await allowedByRobots(page.url))) {
      await db.update(schema.monitoredPages).set({ status: "error", lastError: "Blocked by robots.txt", updatedAt: new Date() }).where(eq(schema.monitoredPages.id, page.id));
      await finish("failed", "blocked by robots.txt");
      return { blocked: "robots" };
    }

    // 2. capture
    const domain = domainOf(page.url);
    await respectDomainRateLimit(domain);
    const attemptStarted = new Date();
    let method: "http" | "browser" = "http";
    let capture = await httpCapture(page.url);
    type Shots = {
      desktop: Buffer | null; mobile: Buffer | null;
      desktopSize: { width: number; height: number } | null;
      mobileSize: { width: number; height: number } | null;
    };
    let screenshots: Shots;
    let needShots = false;

    const looksJsHeavy =
      capture.ok && capture.content.wordCount < 40 && /(id=["']root["']|id=["']app["']|id=["']__next["']|data-reactroot)/.test(capture.html);
    if (page.requiresJs || looksJsHeavy || (!capture.ok && capture.status === 0)) {
      method = "browser";
      const bc = await browserCapture(page.url);
      capture = {
        ok: bc.ok, status: bc.status, finalUrl: bc.finalUrl, html: bc.html, content: bc.content,
        durationMs: bc.durationMs, bytes: bc.bytes, truncated: false, error: bc.error,
      };
      screenshots = { desktop: bc.screenshotDesktop, mobile: bc.screenshotMobile, desktopSize: bc.desktopSize, mobileSize: bc.mobileSize };
    } else if (capture.ok) {
      // Screenshots are change-only: an unchanged page writes nothing, so we do not even take one
      // until the content hash says this is a new version (see below).
      needShots = true;
      screenshots = { desktop: null, mobile: null, desktopSize: null, mobileSize: null };
    } else {
      screenshots = { desktop: null, mobile: null, desktopSize: null, mobileSize: null };
    }

    await db.insert(schema.crawlAttempts).values({
      jobId: crawlJob.id,
      attemptNumber: 1,
      startedAt: attemptStarted,
      finishedAt: new Date(),
      httpStatus: capture.status,
      method,
      durationMs: capture.durationMs,
      bytesFetched: capture.bytes,
      error: capture.error ?? null,
    });

    // Anti-bot blocks and challenge pages: say so plainly, do not retry-horse
    // a page that will never yield content, and do not diff a challenge page.
    const { detectBlocked } = await import("@/lib/crawler/blocked");
    const blockedMessage = detectBlocked(capture.status, capture.html);
    if (blockedMessage) {
      await db.update(schema.monitoredPages).set({
        lastCrawledAt: new Date(),
        nextCrawlAt: new Date(Date.now() + (FREQUENCY_MS[page.frequency] || FREQUENCY_MS.daily)),
        lastHttpStatus: capture.status || null,
        lastError: blockedMessage,
        consecutiveFailures: page.consecutiveFailures + 1,
        status: "error",
        updatedAt: new Date(),
      }).where(eq(schema.monitoredPages.id, page.id));
      await finish("failed", blockedMessage);
      return { blocked: "anti-bot" };
    }

    if (!capture.ok && !capture.html) {
      const failures = page.consecutiveFailures + 1;
      await db.update(schema.monitoredPages).set({
        lastCrawledAt: new Date(),
        nextCrawlAt: new Date(Date.now() + (FREQUENCY_MS[page.frequency] || FREQUENCY_MS.daily)),
        lastHttpStatus: capture.status || null,
        lastError: capture.error || `HTTP ${capture.status}`,
        consecutiveFailures: failures,
        status: failures >= 3 ? "error" : "active",
        updatedAt: new Date(),
      }).where(eq(schema.monitoredPages.id, page.id));
      await finish("failed", capture.error || `HTTP ${capture.status}`);
      return { failed: true };
    }

    // 2b. apply user ignore rules (selectors removed before hashing/diffing)
    const ignoreRules = await db.select().from(schema.pageIgnoreRules).where(eq(schema.pageIgnoreRules.pageId, page.id));
    if (ignoreRules.length > 0 && capture.html) {
      const cheerio = await import("cheerio");
      const $ = cheerio.load(capture.html);
      for (const r of ignoreRules) {
        try { $(r.selector).remove(); } catch { /* bad selector: skip */ }
      }
      capture.html = $.html();
      const { extractContent } = await import("@/lib/crawler/extract");
      capture.content = extractContent(capture.html, capture.finalUrl);
    }

    // 3. content hashing + duplicate prevention
    const contentHash = crypto.createHash("sha256").update(capture.content.normalizedDom + "\n" + capture.content.visibleText).digest("hex");
    const textHash = crypto.createHash("sha256").update(capture.content.visibleText).digest("hex");

    const [previous] = await db
      .select()
      .from(schema.snapshots)
      .where(and(eq(schema.snapshots.pageId, page.id), eq(schema.snapshots.isDuplicate, false)))
      .orderBy(desc(schema.snapshots.capturedAt))
      .limit(1);

    if (previous && previous.contentHash === contentHash) {
      await db.update(schema.monitoredPages).set({
        lastCrawledAt: new Date(),
        nextCrawlAt: new Date(Date.now() + (FREQUENCY_MS[page.frequency] || FREQUENCY_MS.daily)),
        lastHttpStatus: capture.status,
        lastError: null,
        consecutiveFailures: 0,
        status: "active",
        updatedAt: new Date(),
      }).where(eq(schema.monitoredPages.id, page.id));
      await finish("succeeded");
      return { duplicate: true };
    }

    // 4. new version: now take the screenshots (a failed screenshot pass never fails the crawl), then store assets
    if (needShots) {
      try {
        const bc = await browserCapture(page.url);
        if (bc.ok) screenshots = { desktop: bc.screenshotDesktop, mobile: bc.screenshotMobile, desktopSize: bc.desktopSize, mobileSize: bc.mobileSize };
      } catch { /* keep the version without screenshots */ }
    }
    const [snapshot] = await db.insert(schema.snapshots).values({
      workspaceId: page.workspaceId,
      pageId: page.id,
      jobId: crawlJob.id,
      httpStatus: capture.status,
      method,
      finalUrl: capture.finalUrl,
      title: capture.content.title,
      metaDescription: capture.content.metaDescription,
      headings: capture.content.headings,
      links: capture.content.links,
      visibleText: capture.content.visibleText,
      normalizedDom: capture.content.normalizedDom,
      contentHash,
      textHash,
      wordCount: capture.content.wordCount,
      fetchDurationMs: capture.durationMs,
    }).returning();

    const gzHtml = zlib.gzipSync(Buffer.from(capture.html, "utf8"));
    const htmlAsset = await putAsset(page.workspaceId, gzHtml, "html.gz", "application/gzip");
    await db.insert(schema.snapshotAssets).values({
      snapshotId: snapshot.id, kind: "raw_html", storageKey: htmlAsset.key,
      contentType: "application/gzip", byteSize: htmlAsset.byteSize,
    });

    if (screenshots.desktop) {
      const a = await putAsset(page.workspaceId, screenshots.desktop, "jpg", "image/jpeg");
      await db.insert(schema.snapshotAssets).values({
        snapshotId: snapshot.id, kind: "screenshot_desktop", storageKey: a.key,
        contentType: "image/jpeg", byteSize: a.byteSize,
        width: screenshots.desktopSize?.width ?? null, height: screenshots.desktopSize?.height ?? null,
      });
    }
    if (screenshots.mobile) {
      const a = await putAsset(page.workspaceId, screenshots.mobile, "jpg", "image/jpeg");
      await db.insert(schema.snapshotAssets).values({
        snapshotId: snapshot.id, kind: "screenshot_mobile", storageKey: a.key,
        contentType: "image/jpeg", byteSize: a.byteSize,
        width: screenshots.mobileSize?.width ?? null, height: screenshots.mobileSize?.height ?? null,
      });
    }

    // 4c. structured pricing/product extraction. Pricing pages are the
    // catalog authority (they also own removal detection). Product and
    // collection pages add and update products but never remove them, so a
    // store's catalog grows from its product pages without flip-flopping.
    // Homepage extraction runs only when the competitor has no pricing or
    // product pages at all (e.g. a one-page store).
    let productFound = false;
    let dupOfUrl: string | null = null; // set when this product page repeats another watched page
    let extractionEligible = page.category === "pricing" || page.category === "products";
    if (!extractionEligible && page.category === "homepage") {
      const siblings = await db.select({ category: schema.monitoredPages.category }).from(schema.monitoredPages)
        .where(and(eq(schema.monitoredPages.competitorId, page.competitorId), eq(schema.monitoredPages.workspaceId, page.workspaceId)));
      extractionEligible = !siblings.some((s) => s.category === "pricing" || s.category === "products");
    }
    if (capture.ok && extractionEligible && capture.html) {
      try {
        const { extractPlans } = await import("@/lib/pricing/extract");
        const { addedEvent, removedEvent, diffPlanState } = await import("@/lib/pricing/diff");
        let plans = extractPlans(capture.html);
        if (page.category !== "pricing") {
          // store product/home pages: only trust what the page declares (no heuristics, no invented prices)
          const { extractStructuredProduct } = await import("@/lib/pricing/structured");
          const sp = extractStructuredProduct(capture.html, capture.finalUrl || page.url);
          plans = sp ? [sp] : [];
        }
        const seen = new Set<string>();
        const recordEvent = async (ev: { changeType: string; summary: string; previousValue?: unknown; newValue?: unknown }, planId: string | null) => {
          await db.insert(schema.productChanges).values({
            workspaceId: page.workspaceId, competitorId: page.competitorId, planId,
            changeType: ev.changeType, summary: ev.summary,
            previousValue: ev.previousValue ?? null, newValue: ev.newValue ?? null,
            snapshotId: snapshot.id, thumbKey: thumbForEvent,
          });
        };
        let thumbForEvent: string | null = null;
        for (const pl of plans) {
          seen.add(pl.name);
          productFound = true;
          thumbForEvent = null;
          const nextState = {
            priceMonthly: pl.priceMonthly, priceAnnual: pl.priceAnnual, currency: pl.currency,
            interval: pl.interval, hasFreeTrial: pl.hasFreeTrial, isFreePlan: pl.isFreePlan, features: pl.features,
          };
          let [plan] = await db.select().from(schema.pricingPlans)
            .where(and(eq(schema.pricingPlans.competitorId, page.competitorId), eq(schema.pricingPlans.name, pl.name))).limit(1);
          const prevImg = plan
            ? (await db.select({ imageUrl: schema.pricingHistory.imageUrl, thumbKey: schema.pricingHistory.thumbKey, thumbBytes: schema.pricingHistory.thumbBytes }).from(schema.pricingHistory)
                .where(eq(schema.pricingHistory.planId, plan.id)).orderBy(desc(schema.pricingHistory.capturedAt)).limit(1))[0]
            : undefined;
          const thumb = await resolveThumbnail(page.workspaceId, pl.imageUrl, prevImg);
          thumbForEvent = thumb.thumbKey;
          if (!plan) {
            [plan] = await db.insert(schema.pricingPlans).values({
              workspaceId: page.workspaceId, competitorId: page.competitorId, name: pl.name,
              firstSeenSnapshotId: snapshot.id, lastSeenSnapshotId: snapshot.id,
            }).returning();
            await recordEvent(addedEvent(pl.name, nextState), plan.id);
          } else {
            const [prevRow] = await db.select().from(schema.pricingHistory)
              .where(eq(schema.pricingHistory.planId, plan.id))
              .orderBy(desc(schema.pricingHistory.capturedAt)).limit(1);
            if (!plan.isCurrent) {
              await db.update(schema.pricingPlans).set({ isCurrent: true }).where(eq(schema.pricingPlans.id, plan.id));
              await recordEvent(addedEvent(pl.name, nextState), plan.id);
            } else if (prevRow) {
              const events = diffPlanState(pl.name, {
                priceMonthly: prevRow.priceMonthly, priceAnnual: prevRow.priceAnnual, currency: prevRow.currency,
                interval: prevRow.interval, hasFreeTrial: prevRow.hasFreeTrial, isFreePlan: prevRow.isFreePlan,
                features: prevRow.features ?? [],
              }, nextState);
              for (const ev of events) await recordEvent(ev, plan.id);
              if (prevRow.availability && pl.availability && prevRow.availability !== pl.availability) {
                await recordEvent(pl.availability === "OutOfStock"
                  ? { changeType: "sold_out", summary: `${pl.name} is now sold out`, previousValue: { availability: prevRow.availability }, newValue: { availability: pl.availability } }
                  : { changeType: "back_in_stock", summary: `${pl.name} is back in stock`, previousValue: { availability: prevRow.availability }, newValue: { availability: pl.availability } }, plan.id);
              }
            }
            await db.update(schema.pricingPlans).set({ lastSeenSnapshotId: snapshot.id }).where(eq(schema.pricingPlans.id, plan.id));
          }
          if (thumb.imageUrl) {
            await db.update(schema.pricingPlans).set({ imageUrl: thumb.imageUrl, thumbKey: thumb.thumbKey ?? plan.thumbKey }).where(eq(schema.pricingPlans.id, plan.id));
          }
          await db.insert(schema.pricingHistory).values({
            planId: plan.id, snapshotId: snapshot.id,
            imageUrl: thumb.imageUrl, thumbKey: thumb.thumbKey, thumbBytes: thumb.thumbBytes, availability: pl.availability ?? null,
            priceMonthly: pl.priceMonthly, priceAnnual: pl.priceAnnual, currency: pl.currency,
            interval: pl.interval, hasFreeTrial: pl.hasFreeTrial, isFreePlan: pl.isFreePlan, features: pl.features,
          });
          if (page.category === "products" && plans.length === 1 && pl.priceMonthly !== null) {
            // same product name and price already captured from another page we watch -> this page is a duplicate
            const others = await db.select({ pageId: schema.snapshots.pageId, url: schema.monitoredPages.url, status: schema.monitoredPages.status, price: schema.pricingHistory.priceMonthly })
              .from(schema.pricingHistory)
              .innerJoin(schema.snapshots, eq(schema.pricingHistory.snapshotId, schema.snapshots.id))
              .innerJoin(schema.monitoredPages, eq(schema.snapshots.pageId, schema.monitoredPages.id))
              .where(eq(schema.pricingHistory.planId, plan.id));
            const twin = others.find((o) => o.pageId !== page.id && o.status !== "paused" && o.price === pl.priceMonthly);
            if (twin) dupOfUrl = twin.url;
          }
        }
        if (plans.length > 0 && page.category === "pricing") {
          const current = await db.select().from(schema.pricingPlans)
            .where(and(eq(schema.pricingPlans.competitorId, page.competitorId), eq(schema.pricingPlans.isCurrent, true)));
          for (const cp of current) {
            if (!seen.has(cp.name)) {
              await db.update(schema.pricingPlans).set({ isCurrent: false }).where(eq(schema.pricingPlans.id, cp.id));
              const [lastRow] = await db.select().from(schema.pricingHistory)
                .where(eq(schema.pricingHistory.planId, cp.id))
                .orderBy(desc(schema.pricingHistory.capturedAt)).limit(1);
              await recordEvent(removedEvent(cp.name, lastRow ? {
                priceMonthly: lastRow.priceMonthly, priceAnnual: lastRow.priceAnnual, currency: lastRow.currency,
                interval: lastRow.interval, hasFreeTrial: lastRow.hasFreeTrial, isFreePlan: lastRow.isFreePlan,
                features: lastRow.features ?? [],
              } : { priceMonthly: null, priceAnnual: null, currency: null, interval: null, hasFreeTrial: null, isFreePlan: false, features: [] }), cp.id);
            }
          }
        }
      } catch (e) {
        logger.warn({ pageId: page.id, err: String(e) }, "pricing extraction failed (non-fatal)");
      }
    }

    // 5. change detection vs previous snapshot
    let changeCount = 0;
    let maxImportance = 0;
    let topSummary = "";
    if (previous) {
      const prevContent: ExtractedContent = {
        title: previous.title, metaDescription: previous.metaDescription,
        headings: previous.headings, links: previous.links,
        visibleText: previous.visibleText || "", normalizedDom: previous.normalizedDom || "",
        wordCount: previous.wordCount || 0,
      };
      const changes = detectChanges(prevContent, capture.content);
      const insertedChanges: { id: string; importance: number }[] = [];
      for (const c of changes) {
        const [change] = await db.insert(schema.detectedChanges).values({
          workspaceId: page.workspaceId,
          pageId: page.id,
          previousSnapshotId: previous.id,
          newSnapshotId: snapshot.id,
          changeType: c.changeType,
          category: c.category,
          importanceScore: c.importanceScore,
          confidenceScore: c.confidenceScore,
          summary: c.summary,
          previousValue: c.previousValue,
          newValue: c.newValue,
        }).returning();
        await db.insert(schema.changeEvidence).values({
          changeId: change.id,
          kind: "text_diff",
          detail: { previous: c.previousValue, next: c.newValue, category: c.category },
        });
        changeCount++;
        insertedChanges.push({ id: change.id, importance: c.importanceScore });
        if (c.importanceScore > maxImportance) { maxImportance = c.importanceScore; topSummary = c.summary; }
      }
      // AI analysis for significant changes only (spec: analyze meaningful
      // changes, not every capture). Skipped entirely when AI is unconfigured.
      if (aiConfigured()) {
        for (const ic of insertedChanges.filter((x) => x.importance >= 40)) {
          try {
            await analyzeChange(ic.id);
          } catch (e) {
            logger.warn({ changeId: ic.id, err: String(e) }, "AI analysis failed (non-fatal)");
          }
        }
      }
      if (changeCount > 0) await notifyWorkspace(page.workspaceId, page.id, changeCount, maxImportance, topSummary);
    }

    // 6. page state + usage
    await db.update(schema.monitoredPages).set({
      lastCrawledAt: new Date(),
      nextCrawlAt: new Date(Date.now() + (FREQUENCY_MS[page.frequency] || FREQUENCY_MS.daily)),
      lastHttpStatus: capture.status,
      lastError: null,
      note: dupOfUrl
        ? `Duplicate of ${dupOfUrl} (same product name and price), so it is paused. History is kept.`
        : pageNote(page.url, page.category, capture.finalUrl, extractionEligible, productFound),
      consecutiveFailures: 0,
      status: dupOfUrl ? "paused" : "active",
      requiresJs: method === "browser",
      updatedAt: new Date(),
    }).where(eq(schema.monitoredPages.id, page.id));

    await db.insert(schema.usageRecords).values({
      workspaceId: page.workspaceId,
      periodStart: new Date(new Date().toISOString().slice(0, 10)),
      kind: "crawl",
      quantity: 1,
    });

    await finish("succeeded");
    logger.info({ pageId: page.id, method, changeCount, snapshotId: snapshot.id }, "crawl complete");
    return { snapshotId: snapshot.id, method, changeCount };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await finish("failed", msg);
    throw e;
  }
}

/** Plain-language remark for a page that works but is not doing what its URL suggests. Never an error. */
export function pageNote(url: string, category: string, finalUrl: string | null | undefined, extractionEligible: boolean, productFound: boolean): string | null {
  try {
    const want = new URL(url);
    const got = new URL(finalUrl || url);
    const isRoot = (u: URL) => /^\/?([a-z]{2}(-[a-z]{2})?\/?)?$/i.test(u.pathname);
    if (!isRoot(want) && isRoot(got) && got.hostname.replace(/^www\./, "") === want.hostname.replace(/^www\./, "")) {
      return "Not a product page: this address redirects to the homepage, so it will never show a product.";
    }
    if (category === "products" && extractionEligible && !productFound && /\/products\/[^/]+\/?$/i.test(want.pathname)) {
      return "No product found: this page does not declare a product with a price.";
    }
  } catch { /* ignore malformed urls */ }
  return null;
}

async function memberPref(db: ReturnType<typeof getDb>, userId: string, channel: "in_app" | "email") {
  const [pref] = await db.select().from(schema.notificationPreferences)
    .where(and(eq(schema.notificationPreferences.userId, userId), eq(schema.notificationPreferences.channel, channel)))
    .limit(1);
  return pref ?? null;
}

async function notifyWorkspace(workspaceId: string, pageId: string, changeCount: number, maxImportance: number, topSummary: string) {
  const db = getDb();
  const members = await db.select().from(schema.workspaceMembers).where(eq(schema.workspaceMembers.workspaceId, workspaceId));
  const [page] = await db.select().from(schema.monitoredPages).where(eq(schema.monitoredPages.id, pageId)).limit(1);
  for (const m of members) {
    // In-app: respect the member's enabled flag and minimum importance.
    const inApp = await memberPref(db, m.userId, "in_app");
    const allowInApp = !inApp || (inApp.enabled && maxImportance >= inApp.minImportance);
    if (allowInApp) {
      await db.insert(schema.notifications).values({
        workspaceId,
        userId: m.userId,
        channel: "in_app",
        title: `${changeCount} change${changeCount > 1 ? "s" : ""} detected`,
        body: `${page.url} changed in the latest check.${topSummary ? " Top: " + topSummary : ""}`,
        dedupKey: `changes-${pageId}-${new Date().toISOString().slice(0, 13)}`,
      }).onConflictDoNothing();
    }
    // Email: only "instant" sends here; daily/weekly are handled by the digest job.
    const emailPref = await memberPref(db, m.userId, "email");
    if (emailPref?.enabled && emailPref.digest === "instant" && maxImportance >= emailPref.minImportance) {
      const [user] = await db.select().from(schema.users).where(eq(schema.users.id, m.userId)).limit(1);
      if (user) {
        const { sendEmail } = await import("@/lib/email");
        await sendEmail(
          user.email,
          `${changeCount} change${changeCount > 1 ? "s" : ""} on ${page.url}`,
          `RivalHistory detected ${changeCount} change${changeCount > 1 ? "s" : ""} on ${page.url}.\n\nTop change: ${topSummary}\n\nOpen the dashboard to review.`,
        );
      }
    }
  }
}
