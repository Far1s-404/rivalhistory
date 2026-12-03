import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function PricingPage() {
  const plans = [
    { name: "Free", price: 0, points: ["1 competitor", "5 monitored pages", "Weekly monitoring", "30-day history"] },
    { name: "Starter", price: 19, points: ["3 competitors", "30 monitored pages", "Daily monitoring", "90-day history", "Email notifications"] },
    { name: "Growth", price: 49, points: ["10 competitors", "150 monitored pages", "Checks every 6 hours", "1-year history", "AI intelligence", "Pricing intelligence", "Weekly reports"], featured: true },
    { name: "Agency", price: 149, points: ["30 competitors", "500 monitored pages", "Configurable frequency", "Extended history", "Team collaboration", "White-label reports", "Integrations"] },
  ];
  return (
    <div>
      <h1 className="text-3xl font-semibold tracking-tight">Pricing</h1>
      <p className="mt-2 text-[var(--color-muted-foreground)]">Start free. Upgrade when your market map grows. Enterprise plans are custom - <Link href="/contact" className="text-[var(--color-accent)] hover:underline">talk to us</Link>.</p>
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((p) => (
          <div key={p.name} className={`flex flex-col rounded-lg border p-5 ${p.featured ? "border-[var(--color-accent)]" : ""}`}>
            <h2 className="text-sm font-medium">{p.name}</h2>
            <p className="mt-2 text-3xl font-semibold tabular-nums">${p.price}<span className="text-sm font-normal text-[var(--color-muted-foreground)]">/mo</span></p>
            <ul className="mt-4 flex flex-col gap-1.5 text-sm text-[var(--color-muted-foreground)]">
              {p.points.map((x) => <li key={x}>{x}</li>)}
            </ul>
            <Link href="/register" className="mt-6"><Button variant={p.featured ? "default" : "outline"} className="w-full">Get started</Button></Link>
          </div>
        ))}
      </div>
      <p className="mt-6 text-xs text-[var(--color-muted-foreground)]">All paid plans start with a 14-day Growth trial. Prices and limits may adjust before launch.</p>
    </div>
  );
}
