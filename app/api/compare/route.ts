import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { handleApiError, requireApiContext, ApiError } from "@/lib/api";
import { detectChanges } from "@/lib/changes/detect";
import type { ExtractedContent } from "@/lib/crawler/extract";

function toContent(s: typeof schema.snapshots.$inferSelect): ExtractedContent {
  return {
    title: s.title, metaDescription: s.metaDescription, headings: s.headings, links: s.links,
    visibleText: s.visibleText || "", normalizedDom: s.normalizedDom || "", wordCount: s.wordCount || 0,
  };
}

/** Compare any two snapshots (capture dates, not publication dates). */
export async function GET(req: Request) {
  try {
    const { workspace } = await requireApiContext();
    const url = new URL(req.url);
    const a = url.searchParams.get("a");
    const b = url.searchParams.get("b");
    if (!a || !b) throw new ApiError(400, "a and b snapshot ids required");
    const db = getDb();
    const rows = await db
      .select()
      .from(schema.snapshots)
      .where(and(inArray(schema.snapshots.id, [a, b]), eq(schema.snapshots.workspaceId, workspace.id)));
    const older = rows.find((r) => r.id === a);
    const newer = rows.find((r) => r.id === b);
    if (!older || !newer) throw new ApiError(404, "Snapshot not found");
    if (older.pageId !== newer.pageId) throw new ApiError(400, "Snapshots must belong to the same monitored page");
    if (older.capturedAt > newer.capturedAt) throw new ApiError(400, "a must be the earlier snapshot");

    const changes = detectChanges(toContent(older), toContent(newer));
    const assets = await db
      .select()
      .from(schema.snapshotAssets)
      .where(inArray(schema.snapshotAssets.snapshotId, [a, b]));
    return NextResponse.json({
      older: { ...older, visibleText: undefined, normalizedDom: undefined },
      newer: { ...newer, visibleText: undefined, normalizedDom: undefined },
      changes,
      assets,
      note: "Dates are capture dates (when RivalHistory recorded the page), not publication dates.",
    });
  } catch (e) {
    return handleApiError(e);
  }
}
