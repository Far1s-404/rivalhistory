import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { handleApiError, requireApiContext, ApiError } from "@/lib/api";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { workspace } = await requireApiContext();
    const db = getDb();
    const [snap] = await db
      .select()
      .from(schema.snapshots)
      .where(and(eq(schema.snapshots.id, id), eq(schema.snapshots.workspaceId, workspace.id)))
      .limit(1);
    if (!snap) throw new ApiError(404, "Snapshot not found");
    const assets = await db.select().from(schema.snapshotAssets).where(eq(schema.snapshotAssets.snapshotId, id));
    return NextResponse.json({ snapshot: snap, assets });
  } catch (e) {
    return handleApiError(e);
  }
}
