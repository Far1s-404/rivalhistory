import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { handleApiError, requireApiContext } from "@/lib/api";

export async function GET(req: Request) {
  try {
    const { workspace } = await requireApiContext();
    const pageId = new URL(req.url).searchParams.get("pageId");
    if (!pageId) return NextResponse.json({ error: "pageId required" }, { status: 400 });
    const db = getDb();
    const rows = await db
      .select({
        id: schema.snapshots.id,
        capturedAt: schema.snapshots.capturedAt,
        httpStatus: schema.snapshots.httpStatus,
        method: schema.snapshots.method,
        title: schema.snapshots.title,
        wordCount: schema.snapshots.wordCount,
        contentHash: schema.snapshots.contentHash,
        isDuplicate: schema.snapshots.isDuplicate,
      })
      .from(schema.snapshots)
      .where(and(eq(schema.snapshots.pageId, pageId), eq(schema.snapshots.workspaceId, workspace.id)))
      .orderBy(desc(schema.snapshots.capturedAt))
      .limit(200);
    return NextResponse.json({ snapshots: rows });
  } catch (e) {
    return handleApiError(e);
  }
}
