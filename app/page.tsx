import Link from "next/link";
import { Button } from "@/components/ui/button";

const pillars = [
  {
    title: "Monitor",
    body: "Track competitor websites page by page: pricing, features, messaging, design. Scheduled captures, desktop and mobile.",
  },
  {
    title: "Remember",
    body: "Every version is stored. Travel back through any competitor's history and compare any two dates side by side.",
  },
  {
    title: "Understand",
    body: "Meaningful changes are detected, classified and explained with evidence. No noise, no speculation presented as fact.",
  },
];

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col px-6">
      <header className="flex h-14 items-center justify-between border-b">
        <span className="text-sm font-semibold tracking-tight">RivalHistory</span>
        <nav className="flex items-center gap-4 text-sm text-[var(--color-muted-foreground)]">
          <Link href="/pricing" className="hover:text-foreground">Pricing</Link>
          <Link href="/login" className="hover:text-foreground">Sign in</Link>
          <Link href="/register"><Button size="sm">Get started</Button></Link>
        </nav>
      </header>

      <section className="flex flex-col items-start gap-5 py-24">
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight">
          The internet changes. <span className="text-[var(--color-accent)]">We remember.</span>
        </h1>
        <p className="max-w-xl text-base text-[var(--color-muted-foreground)]">
          RivalHistory records your competitors&apos; websites over time, detects what actually changed,
          and turns raw captures into evidence-backed competitive intelligence.
        </p>
        <div className="flex gap-3">
          <Link href="/register"><Button size="lg">Start monitoring</Button></Link>
          <Link href="/pricing"><Button size="lg" variant="outline">See pricing</Button></Link>
        </div>
      </section>

      <section className="grid gap-4 border-t py-16 sm:grid-cols-3">
        {pillars.map((p) => (
          <div key={p.title} className="rounded-lg border p-5">
            <h2 className="text-sm font-medium">{p.title}</h2>
            <p className="mt-2 text-sm text-[var(--color-muted-foreground)]">{p.body}</p>
          </div>
        ))}
      </section>

      <footer className="border-t py-8 text-xs text-[var(--color-muted-foreground)]">
        RivalHistory - competitive intelligence with a historical record.
      </footer>
    </main>
  );
}
