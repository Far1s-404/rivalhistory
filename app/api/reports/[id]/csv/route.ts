import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { handleApiError, requireApiContext, ApiError } from "@/lib/api";
import type { ReportContent } from "@/lib/reports/generate";

export const dynamic = "force-dynamic";

function csvCell(v: string | number | null | undefined): string {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { workspace } = await requireApiContext();
    const { id } = await params;
    const db = getDb();
    const [report] = await db
      .select()
      .from(schema.reports)
      .where(and(eq(schema.reports.id, id), eq(schema.reports.workspaceId, workspace.id)))
      .limit(1);
    if (!report) throw new ApiError(404, "Report not found");
    const content = report.content as unknown as ReportContent;

    const lines: string[] = [];
    lines.push("section,competitor,category,importance,date,summary,previous,new,source_url");
    for (const s of content.sections) {
      for (const ch of s.changes) {
        lines.push([
          "change", s.competitorName, ch.category, ch.importance,
          ch.detectedAt.slice(0, 10), ch.summary, ch.previousValue, ch.newValue, ch.pageUrl,
        ].map(csvCell).join(","));
      }
      for (const p of s.pricingMovements) {
        lines.push([
          "pricing_movement", s.competitorName, "pricing", "",
          p.capturedAt.slice(0, 10), `Plan ${p.planName}`,
          p.previousPrice != null ? `${p.previousPrice} ${p.currency || ""}`.trim() : "",
          p.newPrice != null ? `${p.newPrice} ${p.currency || ""}`.trim() : "",
          "",
        ].map(csvCell).join(","));
      }
    }
    const body = lines.join("\n") + "\n";
    return new Response(body, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="rivalhistory-report-${id.slice(0, 8)}.csv"`,
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
