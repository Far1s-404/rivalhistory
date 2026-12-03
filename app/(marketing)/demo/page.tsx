import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function DemoPage() {
  return (
    <div className="flex flex-col items-start gap-4">
      <h1 className="text-3xl font-semibold tracking-tight">See it working</h1>
      <p className="max-w-xl text-[var(--color-muted-foreground)]">
        The fastest honest demo is a real one: create a free account, add one competitor,
        and watch the first snapshots land within a minute. No sample data presented as real -
        what you see is what the product captured.
      </p>
      <Link href="/register"><Button size="lg">Try it on a real competitor</Button></Link>
    </div>
  );
}
