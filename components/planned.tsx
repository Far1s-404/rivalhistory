import { Card } from "@/components/ui/card";

/** Honest placeholder: states exactly what is planned, no fake functionality. */
export function Planned({ title, phase, what }: { title: string; phase: string; what: string }) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-[var(--color-muted-foreground)]">{phase}</p>
      </div>
      <Card className="flex flex-col items-center gap-2 p-10 text-center">
        <p className="text-sm font-medium">Not built yet - {phase}</p>
        <p className="max-w-md text-sm text-[var(--color-muted-foreground)]">{what}</p>
      </Card>
    </div>
  );
}
