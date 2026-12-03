import Link from "next/link";
import { Button } from "@/components/ui/button";

export function MarketingNav() {
  return (
    <header className="flex h-14 items-center justify-between border-b">
      <Link href="/" className="text-sm font-semibold tracking-tight">RivalHistory</Link>
      <nav className="flex items-center gap-4 text-sm text-[var(--color-muted-foreground)]">
        <Link href="/features" className="hover:text-foreground">Features</Link>
        <Link href="/how-it-works" className="hover:text-foreground">How it works</Link>
        <Link href="/pricing" className="hover:text-foreground">Pricing</Link>
        <Link href="/faq" className="hover:text-foreground">FAQ</Link>
        <Link href="/login" className="hover:text-foreground">Sign in</Link>
        <Link href="/register"><Button size="sm">Get started</Button></Link>
      </nav>
    </header>
  );
}

export function MarketingFooter() {
  return (
    <footer className="mt-auto border-t py-8 text-xs text-[var(--color-muted-foreground)]">
      <div className="flex flex-wrap gap-4">
        <span>RivalHistory</span>
        <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
        <Link href="/terms" className="hover:text-foreground">Terms</Link>
        <Link href="/contact" className="hover:text-foreground">Contact</Link>
        <Link href="/blog" className="hover:text-foreground">Blog</Link>
      </div>
    </footer>
  );
}
