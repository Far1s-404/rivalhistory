import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { handleApiError, requireApiContext } from "@/lib/api";
import { aiConfigured } from "@/lib/env";
import { analyzeChange } from "@/lib/ai/analyze-change";

export const dynamic = "force-dynamic";

/**
 * POST: generate (or return the existing) AI insight for one detected change.
 * Honest 409 when AI is not configured - the UI shows how to enable it.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { workspace } = await requireApiContext();
    const { id } = await params;
    const db = getDb();

    const rows = await db
      .select({ id: schema.detectedChanges.id })
      .from(schema.detectedChanges)
      .where(and(eq(schema.detectedChanges.id, id), eq(schema.detectedChanges.workspaceId, workspace.id)))
      .limit(1);
    if (!rows[0]) return NextResponse.json({ error: "Change not found" }, { status: 404 });

    const existing = await db
      .select()
      .from(schema.aiInsights)
      .where(eq(schema.aiInsights.changeId, id))
      .limit(1);
    if (existing[0]) return NextResponse.json({ insight: existing[0] });

    if (!aiConfigured()) {
      return NextResponse.json(
        {
          error: "AI is not configured",
          hint: "Set AI_PROVIDER (e.g. groq) and AI_API_KEY. Optional: AI_MODEL, AI_BASE_URL.",
        },
        { status: 409 }
      );
    }

    const insightId = await analyzeChange(id);
    if (!insightId) {
      return NextResponse.json(
        { error: "The AI provider did not return a usable analysis. Nothing was stored." },
        { status: 502 }
      );
    }
    const insight = await db.select().from(schema.aiInsights).where(eq(schema.aiInsights.id, insightId)).limit(1);
    return NextResponse.json({ insight: insight[0] });
  } catch (e) {
    return handleApiError(e);
  }
}
