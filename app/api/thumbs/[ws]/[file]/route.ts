import { NextResponse } from "next/server";
import { handleApiError, requireApiContext, ApiError } from "@/lib/api";
import { getAsset } from "@/lib/storage";
import { THUMB_FILE_RE } from "@/lib/images/thumb";

/** Serves a stored product thumbnail. Tenant-checked: the key's workspace must be the caller's. */
export async function GET(_req: Request, { params }: { params: Promise<{ ws: string; file: string }> }) {
  try {
    const { ws, file } = await params;
    const { workspace } = await requireApiContext();
    if (ws !== workspace.id || !THUMB_FILE_RE.test(file)) throw new ApiError(404, "Not found");
    const data = await getAsset(`${ws}/${file}`);
    if (!data) throw new ApiError(404, "Thumbnail missing from storage");
    return new NextResponse(new Uint8Array(data), {
      headers: { "content-type": "image/webp", "cache-control": "private, max-age=31536000, immutable" },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
