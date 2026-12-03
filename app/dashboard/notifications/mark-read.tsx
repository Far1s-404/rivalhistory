"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function MarkAllRead() {
  const router = useRouter();
  return (
    <Button size="sm" variant="outline" onClick={async () => { await fetch("/api/notifications", { method: "PATCH" }); router.refresh(); }}>
      Mark all read
    </Button>
  );
}
