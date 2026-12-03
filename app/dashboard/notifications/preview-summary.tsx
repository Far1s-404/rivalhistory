"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function PreviewSummary() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button size="sm" variant="outline" disabled={busy} title="Builds the summary for the last 7 days right now. The automatic one still arrives weekly."
      onClick={async () => { setBusy(true); await fetch("/api/notifications/heartbeat", { method: "POST" }); setBusy(false); router.refresh(); }}>
      {busy ? "Building..." : "Summary for last 7 days"}
    </Button>
  );
}
