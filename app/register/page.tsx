"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signUp } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }
    setLoading(true);
    const { error } = await signUp.email({ name, email, password });
    setLoading(false);
    if (error) {
      setError(error.message || "Sign up failed");
      return;
    }
    const next = new URLSearchParams(window.location.search).get("next");
    router.push(next && next.startsWith("/") ? next : "/dashboard");
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <Link href="/" className="text-sm font-semibold tracking-tight">RivalHistory</Link>
          <CardTitle className="text-base">Create your account</CardTitle>
          <CardDescription>Start monitoring your competitors.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="flex flex-col gap-3">
            <Input placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
            <Input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
            <Input type="password" placeholder="Password (min 8 characters)" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="new-password" />
            {error && <p className="text-xs text-[var(--color-destructive)]">{error}</p>}
            <Button type="submit" disabled={loading}>{loading ? "Creating account..." : "Create account"}</Button>
          </form>
          <p className="mt-4 text-xs text-[var(--color-muted-foreground)]">
            Already have an account? <Link href="/login" className="text-[var(--color-accent)] hover:underline">Sign in</Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
