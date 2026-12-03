import { safeFetch } from "@/lib/ssrf";
import { extractContent, type ExtractedContent } from "./extract";

export interface HttpCaptureResult {
  ok: boolean;
  status: number;
  finalUrl: string;
  html: string;
  content: ExtractedContent;
  durationMs: number;
  bytes: number;
  truncated: boolean;
  error?: string;
}

/** Fast static capture for pages that don't need JS rendering. */
export async function httpCapture(url: string): Promise<HttpCaptureResult> {
  try {
    const res = await safeFetch(url);
    const contentType = res.headers.get("content-type") || "";
    const html = contentType.includes("text/html") ? res.body.toString("utf8") : "";
    const content = html
      ? extractContent(html, res.finalUrl)
      : { title: null, metaDescription: null, headings: [], links: [], visibleText: "", normalizedDom: "", wordCount: 0 };
    return {
      ok: res.status < 400,
      status: res.status,
      finalUrl: res.finalUrl,
      html,
      content,
      durationMs: res.durationMs,
      bytes: res.body.length,
      truncated: res.truncated,
    };
  } catch (e) {
    return {
      ok: false, status: 0, finalUrl: url, html: "",
      content: { title: null, metaDescription: null, headings: [], links: [], visibleText: "", normalizedDom: "", wordCount: 0 },
      durationMs: 0, bytes: 0, truncated: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}
