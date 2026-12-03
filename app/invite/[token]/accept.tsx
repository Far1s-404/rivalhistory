"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";

export function AcceptInvite({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/invitations/accept", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
    }).then(async (res) => {
      if (res.ok) {
        router.push("/dashboard");
        router.refresh();
      } else {
        const d = await res.json().catch(() => ({}));
        setError(d.error || "Could not accept this invitation.");
      }
    });
  }, [token, router]);

  return (
    <Card className="w-full max-w-sm p-6 text-center">
      {error ? (
        <>
          <p className="text-sm font-medium text-[var(--color-destructive)]">{error}</p>
          <a href="/dashboard" className="mt-3 inline-block text-xs text-[var(--color-accent)] hover:underline">Go to dashboard</a>
        </>
      ) : (
        <p className="text-sm text-[var(--color-muted-foreground)]">Accepting invitation...</p>
      )}
    </Card>
  );
}
