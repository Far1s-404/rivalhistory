import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { handleApiError, requireApiContext, ApiError } from "@/lib/api";
import { getAsset } from "@/lib/storage";

/** Serves a snapshot asset (screenshot/jpeg, raw html gzip). Tenant-checked. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const kind = new URL(req.url).searchParams.get("kind");
    const { workspace } = await requireApiContext();
    const db = getDb();
    const [snap] = await db
      .select({ id: schema.snapshots.id })
      .from(schema.snapshots)
      .where(and(eq(schema.snapshots.id, id), eq(schema.snapshots.workspaceId, workspace.id)))
      .limit(1);
    if (!snap) throw new ApiError(404, "Snapshot not found");
    const assets = await db.select().from(schema.snapshotAssets).where(eq(schema.snapshotAssets.snapshotId, id));
    const asset = assets.find((a) => a.kind === kind) ?? assets[0];
    if (!asset) throw new ApiError(404, "No asset for this snapshot");
    const data = await getAsset(asset.storageKey);
    if (!data) throw new ApiError(404, "Asset missing from storage");
    return new NextResponse(new Uint8Array(data), {
      headers: { "content-type": asset.contentType, "cache-control": "private, max-age=3600" },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
