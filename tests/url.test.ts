import { describe, it, expect } from "vitest";
import { normalizeUrl, domainOf } from "@/lib/url";
import { guessCategory } from "@/lib/page-category";

describe("url normalization", () => {
  it("normalizes host case, default ports, hash and trailing slash", () => {
    expect(normalizeUrl("HTTPS://Example.COM:443/pricing/#plans")).toBe("https://example.com/pricing");
    expect(normalizeUrl("http://Example.com:80/a/")).toBe("http://example.com/a");
  });
  it("keeps query strings", () => {
    expect(normalizeUrl("https://x.com/p?utm_source=a")).toBe("https://x.com/p?utm_source=a");
  });
  it("extracts domains", () => {
    expect(domainOf("https://Sub.Example.co.uk/x")).toBe("sub.example.co.uk");
  });
});

describe("page category guessing", () => {
  it("classifies known page types", () => {
    expect(guessCategory("https://x.com/")).toBe("homepage");
    expect(guessCategory("https://x.com/pricing")).toBe("pricing");
    expect(guessCategory("https://x.com/features")).toBe("features");
    expect(guessCategory("https://x.com/blog/post")).toBe("blog");
    expect(guessCategory("https://x.com/careers")).toBe("careers");
    expect(guessCategory("https://x.com/docs/api")).toBe("documentation");
    expect(guessCategory("https://x.com/terms-of-service")).toBe("terms");
    expect(guessCategory("https://x.com/privacy")).toBe("privacy");
    expect(guessCategory("https://x.com/something-else")).toBe("other");
  });
});
