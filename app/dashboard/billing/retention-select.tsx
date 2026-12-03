"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function RetentionSelect({ days }: { days: number | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <select disabled={busy} value={days === null ? "all" : String(days)} aria-label="Screenshot retention"
      className="h-8 rounded-md border bg-transparent px-2 text-sm"
      onChange={async (e) => {
        setBusy(true);
        await fetch("/api/workspace/retention", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ days: e.target.value === "all" ? null : Number(e.target.value) }) });
        setBusy(false);
        router.refresh();
      }}>
      <option value="30">30 days</option>
      <option value="90">90 days (default)</option>
      <option value="180">180 days</option>
      <option value="365">1 year</option>
      <option value="all">Keep everything</option>
    </select>
  );
}
