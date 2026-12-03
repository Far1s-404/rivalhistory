"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function NewCompetitorPage() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [importance, setImportance] = useState("medium");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const res = await fetch("/api/competitors", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: url.startsWith("http") ? url : `https://${url}`, name: name || undefined, importance }),
    });
    setLoading(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Could not add competitor");
      return;
    }
    const { competitor } = await res.json();
    router.push(`/dashboard/competitors/${competitor.id}`);
  }

  return (
    <div className="mx-auto max-w-md">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add competitor</CardTitle>
          <CardDescription>Name and description are fetched automatically from the site if left blank.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm">
              Website URL
              <Input placeholder="https://competitor.com" value={url} onChange={(e) => setUrl(e.target.value)} required />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Name (optional)
              <Input placeholder="Company name" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Importance
              <select
                className="h-9 rounded-md border bg-[var(--color-card)] px-3 text-sm"
                value={importance}
                onChange={(e) => setImportance(e.target.value)}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </label>
            {error && <p className="text-xs text-[var(--color-destructive)]">{error}</p>}
            <div className="flex gap-2">
              <Button type="submit" disabled={loading}>{loading ? "Fetching site info..." : "Add competitor"}</Button>
              <Link href="/dashboard/competitors"><Button type="button" variant="ghost">Cancel</Button></Link>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
