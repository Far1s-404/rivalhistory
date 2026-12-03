/**
 * Splits an assistant answer into text parts and citation markers, replacing
 * raw [CO:n]/[CH:n]/... tokens with the 1-based index of the matching
 * citation so the UI can render a superscript number instead of the token.
 */
export interface CitationRef {
  kind: string;
  id: string;
  label: string;
  tag?: string;
}

export type AnswerPart =
  | { type: "text"; text: string }
  | { type: "cite"; index: number; tag: string };

const TAG_RE = /\[(CO|PG|CH|PL):(\d+)\]/g;

export function splitAnswer(content: string, citations: CitationRef[]): AnswerPart[] {
  const indexByTag = new Map<string, number>();
  citations.forEach((c, i) => {
    if (c.tag) indexByTag.set(c.tag, i + 1);
  });
  // fallback for messages stored before tags were kept: assign numbers by
  // order of first appearance in the text
  let nextFallback = citations.length + 1;
  const fallbackByTag = new Map<string, number>();

  const parts: AnswerPart[] = [];
  let last = 0;
  for (const m of content.matchAll(TAG_RE)) {
    const tag = `${m[1]}:${m[2]}`;
    const at = m.index!;
    if (at > last) parts.push({ type: "text", text: content.slice(last, at) });
    let index = indexByTag.get(tag);
    if (index === undefined) {
      if (!fallbackByTag.has(tag)) fallbackByTag.set(tag, nextFallback++);
      index = fallbackByTag.get(tag)!;
    }
    parts.push({ type: "cite", index, tag });
    last = at + m[0].length;
  }
  if (last < content.length) parts.push({ type: "text", text: content.slice(last) });
  return parts;
}
