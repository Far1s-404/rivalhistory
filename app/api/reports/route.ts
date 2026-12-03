import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { handleApiError, parseBody, requireApiContext } from "@/lib/api";
import { generateReport } from "@/lib/reports/generate";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { workspace } = await requireApiContext();
    const db = getDb();
    const rows = await db
      .select({
        id: schema.reports.id,
        kind: schema.reports.kind,
        title: schema.reports.title,
        periodStart: schema.reports.periodStart,
        periodEnd: schema.reports.periodEnd,
        createdAt: schema.reports.createdAt,
      })
      .from(schema.reports)
      .where(eq(schema.reports.workspaceId, workspace.id))
      .orderBy(desc(schema.reports.createdAt))
      .limit(50);
    return NextResponse.json({ reports: rows });
  } catch (e) {
    return handleApiError(e);
  }
}

const createSchema = z.object({
  periodDays: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(7),
});

export async function POST(req: Request) {
  try {
    const { session, workspace } = await requireApiContext();
    const body = await parseBody(req, createSchema);
    const periodEnd = new Date();
    const periodStart = new Date(periodEnd.getTime() - body.periodDays * 24 * 3600 * 1000);
    const kind = body.periodDays === 7 ? "weekly" : body.periodDays === 30 ? "monthly" : "on_demand";
    const id = await generateReport({
      workspaceId: workspace.id,
      userId: session.user.id,
      kind,
      periodStart,
      periodEnd,
    });
    return NextResponse.json({ id });
  } catch (e) {
    return handleApiError(e);
  }
}
