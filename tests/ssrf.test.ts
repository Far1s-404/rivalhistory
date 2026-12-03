import { describe, it, expect } from "vitest";
import { validateOutboundUrl, __test } from "@/lib/ssrf";

describe("SSRF protection", () => {
  it("rejects non-http protocols", () => {
    for (const u of ["file:///etc/passwd", "ftp://example.com/x", "gopher://x", "javascript:alert(1)"]) {
      expect(() => validateOutboundUrl(u)).toThrow();
    }
  });

  it("rejects URLs with credentials", () => {
    expect(() => validateOutboundUrl("https://user:pass@example.com")).toThrow();
  });

  it("rejects non-standard ports", () => {
    expect(() => validateOutboundUrl("https://example.com:8080/")).toThrow();
    expect(() => validateOutboundUrl("http://example.com:22/")).toThrow();
  });

  it("accepts normal public URLs", () => {
    expect(validateOutboundUrl("https://example.com/page").hostname).toBe("example.com");
    expect(validateOutboundUrl("http://example.com").hostname).toBe("example.com");
  });

  it("blocks private, loopback, link-local, reserved IPv4 ranges", () => {
    const blocked = ["127.0.0.1", "10.0.0.5", "172.16.0.1", "192.168.1.1", "169.254.169.254", "0.0.0.0", "100.64.0.1", "224.0.0.1", "192.0.0.1"];
    for (const ip of blocked) expect(__test.isBlockedIp(ip)).toBe(true);
  });

  it("blocks IPv6 loopback, link-local and IPv4-mapped private addresses", () => {
    expect(__test.isBlockedIp("::1")).toBe(true);
    expect(__test.isBlockedIp("fe80::1")).toBe(true);
    expect(__test.isBlockedIp("::ffff:127.0.0.1")).toBe(true);
    expect(__test.isBlockedIp("::ffff:10.1.2.3")).toBe(true);
  });

  it("allows public IPs", () => {
    expect(__test.isBlockedIp("93.184.216.34")).toBe(false);
    expect(__test.isBlockedIp("2606:2800:220:1:248:1893:25c8:1946")).toBe(false);
  });

  it("blocks unparseable addresses", () => {
    expect(__test.isBlockedIp("not-an-ip")).toBe(true);
  });
});
