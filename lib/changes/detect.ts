/**
 * Multi-layer change detection (Phase 1: text + structure + metadata).
 * Input: previous and next extracted content. Output: classified, scored changes
 * with evidence. Volatile lines (timestamps, session ids, counters) are stripped
 * before comparison to suppress false positives.
 */
import { diffLines, diffWords } from "diff";
import type { ExtractedContent } from "@/lib/crawler/extract";
import { stripVolatileLines } from "@/lib/crawler/extract";

export interface DetectedChange {
  changeType: "added" | "removed" | "modified";
  category: "headline" | "pricing" | "feature" | "cta" | "marketing_message" | "navigation" | "layout" | "branding" | "image" | "content" | "structure" | "metadata" | "other";
  importanceScore: number; // 0-100
  confidenceScore: number; // 0-1
  summary: string;
  previousValue: string | null;
  newValue: string | null;
}

const PRICE_RE = /(?:[$€£]|EGP|USD|EUR|GBP)\s?\d[\d,.]*|\b\d[\d,.]*\s?(?:[$€£]|EGP|USD|EUR|GBP)\b/i;
const CTA_RE = /\b(get started|sign up|try (it )?free|start (your )?free|start free trial|book a demo|request (a )?demo|buy now|subscribe|contact sales|start now|try now|join now)\b/i;
const FEATURE_RE = /\b(introducing|new feature|now (supports?|available)|launching|announcing|integration with)\b/i;

function clip(s: string, n = 220) {
  return s.length > n ? s.slice(0, n) + "…" : s;
}

function classifyLine(line: string): DetectedChange["category"] {
  if (PRICE_RE.test(line)) return "pricing";
  if (CTA_RE.test(line)) return "cta";
  if (FEATURE_RE.test(line)) return "feature";
  return "content";
}

const CATEGORY_IMPORTANCE: Record<DetectedChange["category"], number> = {
  pricing: 85, headline: 75, feature: 70, cta: 55, navigation: 50, marketing_message: 40,
  structure: 45, layout: 40, branding: 60, image: 30, content: 25, metadata: 15, other: 10,
};

export function detectChanges(
  prev: ExtractedContent,
  next: ExtractedContent,
  opts: { ignoreSelectors?: string[] } = {}
): DetectedChange[] {
  const changes: DetectedChange[] = [];

  // --- Headline changes (h1/h2 sets) ---
  const prevH = prev.headings.filter((h) => h.level <= 2).map((h) => h.text);
  const nextH = next.headings.filter((h) => h.level <= 2).map((h) => h.text);
  const removedH = prevH.filter((h) => !nextH.includes(h));
  const addedH = nextH.filter((h) => !prevH.includes(h));
  const pairs = Math.min(removedH.length, addedH.length);
  for (let i = 0; i < pairs; i++) {
    changes.push({
      changeType: "modified", category: "headline",
      importanceScore: CATEGORY_IMPORTANCE.headline, confidenceScore: 0.9,
      summary: `Headline changed: "${clip(removedH[i], 80)}" → "${clip(addedH[i], 80)}"`,
      previousValue: removedH[i], newValue: addedH[i],
    });
  }
  for (const h of removedH.slice(pairs)) {
    changes.push({ changeType: "removed", category: "headline", importanceScore: 65, confidenceScore: 0.8, summary: `Headline removed: "${clip(h, 80)}"`, previousValue: h, newValue: null });
  }
  for (const h of addedH.slice(pairs)) {
    changes.push({ changeType: "added", category: "headline", importanceScore: 65, confidenceScore: 0.8, summary: `New headline: "${clip(h, 80)}"`, previousValue: null, newValue: h });
  }

  // --- Text body changes (volatile lines stripped) ---
  const prevLines = stripVolatileLines(prev.visibleText);
  const nextLines = stripVolatileLines(next.visibleText);
  // trailing "\n" avoids diffLines treating a final line without newline as changed
  const parts = diffLines(prevLines.join("\n") + "\n", nextLines.join("\n") + "\n");
  const totalLines = Math.max(prevLines.length, nextLines.length, 1);
  let changedLines = 0;

  interface Hunk { removed: string[]; added: string[] }
  const hunks: Hunk[] = [];
  let current: Hunk = { removed: [], added: [] };
  for (const p of parts) {
    if (p.added) current.added.push(...p.value.split("\n").filter(Boolean));
    else if (p.removed) current.removed.push(...p.value.split("\n").filter(Boolean));
    else {
      if (current.added.length || current.removed.length) hunks.push(current);
      current = { removed: [], added: [] };
    }
  }
  if (current.added.length || current.removed.length) hunks.push(current);

  const headlineValues = new Set(changes.map((c) => c.previousValue).concat(changes.map((c) => c.newValue)));
  for (const hunk of hunks) {
    changedLines += hunk.added.length + hunk.removed.length;
    const removedText = hunk.removed.join(" ").trim();
    const addedText = hunk.added.join(" ").trim();
    if (!removedText && !addedText) continue;
    // Skip hunks already covered by headline detection
    if (headlineValues.has(removedText) || headlineValues.has(addedText)) continue;

    const category = classifyLine(addedText || removedText);
    const type = !removedText ? "added" : !addedText ? "removed" : "modified";
    changes.push({
      changeType: type,
      category,
      importanceScore: CATEGORY_IMPORTANCE[category],
      confidenceScore: 0.7,
      summary:
        type === "modified"
          ? `${category === "pricing" ? "Pricing text" : "Text"} changed: "${clip(removedText, 60)}" → "${clip(addedText, 60)}"`
          : type === "added"
            ? `New ${category} content: "${clip(addedText, 100)}"`
            : `${category} content removed: "${clip(removedText, 100)}"`,
      previousValue: removedText || null,
      newValue: addedText || null,
    });
  }

  // Confidence drops when a large fraction of the page changed (likely a rendering artifact)
  const churn = changedLines / totalLines;
  if (churn > 0.4) {
    for (const c of changes) c.confidenceScore = Math.min(c.confidenceScore, 0.4);
  }

  // --- Structural changes (nav links) ---
  const prevNav = new Set(prev.links.slice(0, 60).map((l) => l.href));
  const nextNav = new Set(next.links.slice(0, 60).map((l) => l.href));
  const addedLinks = [...nextNav].filter((h) => !prevNav.has(h));
  const removedLinks = [...prevNav].filter((h) => !nextNav.has(h));
  if (addedLinks.length + removedLinks.length >= 3) {
    changes.push({
      changeType: "modified", category: "navigation",
      importanceScore: CATEGORY_IMPORTANCE.navigation, confidenceScore: 0.6,
      summary: `Navigation changed: ${addedLinks.length} links added, ${removedLinks.length} removed`,
      previousValue: removedLinks.slice(0, 10).join("\n") || null,
      newValue: addedLinks.slice(0, 10).join("\n") || null,
    });
  }

  // --- Metadata ---
  if (prev.title !== next.title) {
    changes.push({
      changeType: "modified", category: "metadata",
      importanceScore: CATEGORY_IMPORTANCE.metadata, confidenceScore: 0.95,
      summary: `Page title changed: "${clip(prev.title || "", 60)}" → "${clip(next.title || "", 60)}"`,
      previousValue: prev.title, newValue: next.title,
    });
  }
  if (prev.metaDescription !== next.metaDescription) {
    changes.push({
      changeType: "modified", category: "metadata",
      importanceScore: CATEGORY_IMPORTANCE.metadata, confidenceScore: 0.95,
      summary: "Meta description changed",
      previousValue: prev.metaDescription, newValue: next.metaDescription,
    });
  }

  return changes;
}

export const __test = { classifyLine, stripVolatileLines, diffWords };
