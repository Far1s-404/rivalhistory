/**
 * Product thumbnails. We download the image the page declared once, shrink it
 * to a small webp and keep it in our own storage, so history survives the
 * competitor swapping photos, our users' visits never hit their CDN, and old
 * versions still show the photo they had.
 */
import { safeFetch } from "@/lib/ssrf";
import { putAsset } from "@/lib/storage";
import { logger } from "@/lib/logger";

export const THUMB_WIDTH = 480;
const MAX_DOWNLOAD_BYTES = 6 * 1024 * 1024;

export const THUMB_FILE_RE = /^[a-f0-9]{64}\.webp$/;

export async function makeThumbnail(data: Buffer): Promise<Buffer> {
  // sharp ships with Next.js as an optional dependency; if it is missing we skip thumbnails rather than fail the capture.
  const sharp = (await import("sharp")).default;
  return sharp(data, { failOn: "none", limitInputPixels: 80_000_000 })
    .rotate()
    .resize({ width: THUMB_WIDTH, height: THUMB_WIDTH, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 72 })
    .toBuffer();
}

/** Returns the storage key of a stored thumbnail, or null if the image could not be fetched or decoded. */
export async function fetchAndStoreThumbnail(workspaceId: string, imageUrl: string): Promise<{ key: string; bytes: number } | null> {
  try {
    const res = await safeFetch(imageUrl, { maxBytes: MAX_DOWNLOAD_BYTES, timeoutMs: 12_000 });
    if (res.status < 200 || res.status >= 300 || res.truncated) return null;
    const type = (res.headers.get("content-type") || "").toLowerCase();
    if (!type.startsWith("image/") || type.includes("svg")) return null;
    const thumb = await makeThumbnail(res.body);
    const a = await putAsset(workspaceId, thumb, "webp", "image/webp");
    return { key: a.key, bytes: a.byteSize };
  } catch (e) {
    logger.warn({ imageUrl, err: String(e) }, "thumbnail failed (non-fatal)");
    return null;
  }
}

/** Reuse the previous thumbnail when the declared image URL has not changed. */
export async function resolveThumbnail(
  workspaceId: string,
  imageUrl: string | null | undefined,
  prev: { imageUrl: string | null; thumbKey: string | null; thumbBytes?: number | null } | undefined,
): Promise<{ imageUrl: string | null; thumbKey: string | null; thumbBytes: number | null; reused: boolean }> {
  if (!imageUrl) return { imageUrl: null, thumbKey: null, thumbBytes: null, reused: false };
  if (prev && prev.imageUrl === imageUrl && prev.thumbKey) return { imageUrl, thumbKey: prev.thumbKey, thumbBytes: prev.thumbBytes ?? null, reused: true };
  const t = await fetchAndStoreThumbnail(workspaceId, imageUrl);
  return { imageUrl, thumbKey: t?.key ?? null, thumbBytes: t?.bytes ?? null, reused: false };
}

export function thumbSrc(key: string | null | undefined): string | null {
  return key ? `/api/thumbs/${key}` : null;
}
