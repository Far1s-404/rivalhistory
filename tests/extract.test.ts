import { describe, it, expect } from "vitest";
import { extractContent, stripVolatileLines } from "@/lib/crawler/extract";

const HTML = `
<html><head>
<title>Acme - Project management</title>
<meta name="description" content="Acme helps teams ship.">
</head><body>
<h1>Ship faster with Acme</h1>
<h2>Pricing</h2>
<p>Pro plan: $29/month</p>
<a href="/pricing">See pricing</a>
<a href="#local">anchor</a>
<a href="javascript:void(0)">bad</a>
<script>var x=1;</script>
<div class="cookie-banner">We use cookies!</div>
</body></html>`;

describe("content extraction", () => {
  const c = extractContent(HTML, "https://acme.example/");

  it("extracts title and meta description", () => {
    expect(c.title).toBe("Acme - Project management");
    expect(c.metaDescription).toBe("Acme helps teams ship.");
  });

  it("extracts headings with levels", () => {
    expect(c.headings).toContainEqual({ level: 1, text: "Ship faster with Acme" });
    expect(c.headings).toContainEqual({ level: 2, text: "Pricing" });
  });

  it("resolves links to absolute http(s) and skips javascript/anchor links", () => {
    const hrefs = c.links.map((l) => l.href);
    expect(hrefs).toContain("https://acme.example/pricing");
    expect(hrefs.every((h) => h.startsWith("http"))).toBe(true);
  });

  it("strips scripts and cookie banners from visible text", () => {
    expect(c.visibleText).not.toContain("var x=1");
    expect(c.visibleText).not.toContain("We use cookies!");
    expect(c.visibleText).toContain("$29/month");
  });

  it("produces a normalized DOM without volatile content", () => {
    expect(c.normalizedDom).toContain("h1 \"Ship faster with Acme\"");
    expect(c.normalizedDom).toContain("a href=https://acme.example/pricing");
  });
});

describe("volatile line stripping", () => {
  it("removes timestamps, dates, session ids and counters", () => {
    const text = "Plan costs $29. Last updated 2026-12-03. Time: 14:32. session=abc123xyz. 1,234 visitors. © 2026 Acme";
    const lines = stripVolatileLines(text);
    expect(lines.join(" ")).toContain("Plan costs $29.");
    expect(lines.join(" ")).not.toContain("2026-12-03");
    expect(lines.join(" ")).not.toContain("session=");
  });
});
