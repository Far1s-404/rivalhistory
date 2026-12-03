import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { handleApiError, requireApiContext } from "@/lib/api";

/** Product change feed: added / removed / price up / price down / features / trial, with dates. */
export async function GET() {
  try {
    const { workspace } = await requireApiContext();
    const db = getDb();
    const rows = await db.select({
      id: schema.productChanges.id,
      changeType: schema.productChanges.changeType,
      summary: schema.productChanges.summary,
      previousValue: schema.productChanges.previousValue,
      newValue: schema.productChanges.newValue,
      createdAt: schema.productChanges.createdAt,
      competitorName: schema.competitors.name,
      competitorId: schema.competitors.id,
    }).from(schema.productChanges)
      .innerJoin(schema.competitors, eq(schema.productChanges.competitorId, schema.competitors.id))
      .where(eq(schema.productChanges.workspaceId, workspace.id))
      .orderBy(desc(schema.productChanges.createdAt))
      .limit(200);
    return NextResponse.json({ changes: rows });
  } catch (e) {
    return handleApiError(e);
  }
}
