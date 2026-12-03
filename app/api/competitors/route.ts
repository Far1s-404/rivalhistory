import { NextResponse } from "next/server";
import { desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { handleApiError, parseBody, requireApiContext, ApiError } from "@/lib/api";
import { fetchSiteMetadata } from "@/lib/metadata";
import { domainOf } from "@/lib/url";
import { validateOutboundUrl } from "@/lib/ssrf";
import { logger } from "@/lib/logger";

export async function GET() {
  try {
    const { workspace } = await requireApiContext();
    const db = getDb();
    const rows = await db
      .select()
      .from(schema.competitors)
      .where(eq(schema.competitors.workspaceId, workspace.id))
      .orderBy(desc(schema.competitors.createdAt));
    return NextResponse.json({ competitors: rows });
  } catch (e) {
    return handleApiError(e);
  }
}

const createSchema = z.object({
  url: z.url(),
  name: z.string().min(1).max(120).optional(),
  importance: z.enum(["low", "medium", "high", "critical"]).optional(),
});

export async function POST(req: Request) {
  try {
    const { workspace, session } = await requireApiContext();
    const body = await parseBody(req, createSchema);
    let url: string;
    try {
      url = validateOutboundUrl(body.url).toString();
    } catch {
      throw new ApiError(400, "Invalid or unsupported URL (http/https public sites only)");
    }
    const domain = domainOf(url);
    const db = getDb();
    const existing = await db
      .select({ id: schema.competitors.id })
      .from(schema.competitors)
      .where(eq(schema.competitors.workspaceId, workspace.id))
      .then((r) => r.find((c) => true));
    void existing;

    // Auto-fetch public metadata (best-effort; failure is not fatal)
    let meta = { name: null as string | null, description: null as string | null, faviconUrl: null as string | null };
    try {
      meta = await fetchSiteMetadata(url);
    } catch (e) {
      logger.warn({ url, err: String(e) }, "metadata fetch failed");
    }

    const [competitor] = await db
      .insert(schema.competitors)
      .values({
        workspaceId: workspace.id,
        url,
        domain,
        name: body.name || meta.name || domain,
        description: meta.description,
        faviconUrl: meta.faviconUrl,
        importance: body.importance ?? "medium",
      })
      .returning();

    await db.insert(schema.auditLogs).values({
      workspaceId: workspace.id,
      userId: session.user.id,
      action: "competitor.create",
      targetType: "competitor",
      targetId: competitor.id,
      detail: { url },
    });

    return NextResponse.json({ competitor }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
