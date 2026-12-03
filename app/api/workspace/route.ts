import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { handleApiError, parseBody, requireApiContext } from "@/lib/api";

const patchSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  companyName: z.string().max(120).optional(),
  companyUrl: z.string().max(300).optional(),
});

export async function PATCH(req: Request) {
  try {
    const { workspace, session } = await requireApiContext();
    const body = await parseBody(req, patchSchema);
    const db = getDb();
    const [updated] = await db
      .update(schema.workspaces)
      .set({ ...body, updatedAt: new Date() })
      .where(eq(schema.workspaces.id, workspace.id))
      .returning();
    await db.insert(schema.auditLogs).values({
      workspaceId: workspace.id, userId: session.user.id,
      action: "workspace.update", targetType: "workspace", targetId: workspace.id, detail: body,
    });
    return NextResponse.json({ workspace: updated });
  } catch (e) {
    return handleApiError(e);
  }
}
