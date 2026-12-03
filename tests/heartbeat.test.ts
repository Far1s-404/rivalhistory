import { describe, it, expect } from "vitest";

describe("heartbeat wording with zero checked pages", () => {
  it("does not claim nothing is watched when pages are paused or demo", async () => {
    const { formatSummary } = await import("@/lib/heartbeat");
    const b = formatSummary({ competitors: 3, pages: 0, checks: 0, failedChecks: 0, changeCount: 0, perCompetitor: [] }, "x").body;
    expect(b).toContain("paused or demo pages");
    expect(b).not.toContain("watched yet");
  });
});
