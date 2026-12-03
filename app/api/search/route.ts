import { NextResponse } from "next/server";
import { and, eq, ilike, or } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { handleApiError, requireApiContext } from "@/lib/api";

export async function GET(req: Request) {
  try {
    const { workspace } = await requireApiContext();
    const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
    if (q.length < 1) return NextResponse.json({ competitors: [], pages: [] });
    const like = `%${q.replace(/[%_]/g, "")}%`;
    const db = getDb();
    const competitors = await db
      .select({ id: schema.competitors.id, name: schema.competitors.name, domain: schema.competitors.domain })
      .from(schema.competitors)
      .where(and(eq(schema.competitors.workspaceId, workspace.id), or(ilike(schema.competitors.name, like), ilike(schema.competitors.domain, like))))
      .limit(8);
    const pages = await db
      .select({ id: schema.monitoredPages.id, url: schema.monitoredPages.url, competitorId: schema.monitoredPages.competitorId })
      .from(schema.monitoredPages)
      .where(and(eq(schema.monitoredPages.workspaceId, workspace.id), ilike(schema.monitoredPages.url, like)))
      .limit(8);
    return NextResponse.json({ competitors, pages });
  } catch (e) {
    return handleApiError(e);
  }
}
