/**
 * Snapshot asset storage.
 * - S3 configured  -> S3-compatible object storage (Cloudflare R2 etc.)
 * - otherwise      -> local disk under .data/storage (dev)
 * Keys are content-addressed: <workspaceId>/<sha256>.<ext>
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { env, s3Configured } from "./env";

export function contentKey(workspaceId: string, data: Buffer, ext: string) {
  const hash = crypto.createHash("sha256").update(data).digest("hex");
  return { key: `${workspaceId}/${hash}.${ext}`, hash };
}

export async function putAsset(workspaceId: string, data: Buffer, ext: string, contentType: string) {
  const { key, hash } = contentKey(workspaceId, data, ext);
  if (s3Configured()) {
    await putS3(key, data, contentType);
  } else {
    const full = path.resolve(env.dataDir, "storage", key);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    if (!fs.existsSync(full)) fs.writeFileSync(full, data); // content-addressed: dedup built in
  }
  return { key, hash, byteSize: data.length };
}

export async function getAsset(key: string): Promise<Buffer | null> {
  if (s3Configured()) {
    const res = await fetch(`${env.s3.endpoint.replace(/\/$/, "")}/${env.s3.bucket}/${key}`, {
      headers: signedHeaders("GET", key),
    });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  }
  const full = path.resolve(env.dataDir, "storage", key);
  if (!full.startsWith(path.resolve(env.dataDir, "storage"))) return null; // path traversal guard
  try {
    return fs.readFileSync(full);
  } catch {
    return null;
  }
}

/** Minimal SigV4 signing for S3-compatible PUT/GET (R2, MinIO, AWS). */
function signedHeaders(method: string, key: string, payload?: Buffer) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[-:]/g, "").replace(/\..+/, "") + "Z";
  const dateStamp = amzDate.slice(0, 8);
  const region = "auto";
  const service = "s3";
  const host = new URL(env.s3.endpoint).host;
  const payloadHash = crypto.createHash("sha256").update(payload ?? Buffer.alloc(0)).digest("hex");
  const canonicalRequest = [
    method, `/${env.s3.bucket}/${key}`, "",
    `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`,
    "host;x-amz-content-sha256;x-amz-date", payloadHash,
  ].join("\n");
  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, crypto.createHash("sha256").update(canonicalRequest).digest("hex")].join("\n");
  const hmac = (key2: string | Buffer, data: string) => crypto.createHmac("sha256", key2).update(data).digest();
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${env.s3.secretAccessKey}`, dateStamp), region), service), "aws4_request");
  const signature = crypto.createHmac("sha256", signingKey).update(stringToSign).digest("hex");
  return {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    authorization: `AWS4-HMAC-SHA256 Credential=${env.s3.accessKeyId}/${scope}, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=${signature}`,
  };
}

async function putS3(key: string, data: Buffer, contentType: string) {
  const res = await fetch(`${env.s3.endpoint.replace(/\/$/, "")}/${env.s3.bucket}/${key}`, {
    method: "PUT",
    headers: { ...signedHeaders("PUT", key, data), "content-type": contentType },
    body: new Uint8Array(data),
  });
  if (!res.ok) throw new Error(`S3 put failed: ${res.status} ${await res.text()}`);
}

/** Removes a stored object. Callers must make sure no other record references the key (keys are content-addressed and shared). */
export async function deleteAsset(key: string): Promise<void> {
  if (s3Configured()) {
    await fetch(`${env.s3.endpoint.replace(/\/$/, "")}/${env.s3.bucket}/${key}`, { method: "DELETE", headers: signedHeaders("DELETE", key) });
    return;
  }
  const root = path.resolve(env.dataDir, "storage");
  const full = path.resolve(root, key);
  if (!full.startsWith(root)) return; // path traversal guard
  try { fs.unlinkSync(full); } catch { /* already gone */ }
}
