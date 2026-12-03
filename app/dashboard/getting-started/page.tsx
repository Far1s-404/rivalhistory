import { GettingStartedContent } from "@/components/getting-started-content";

export default function GettingStartedPage() {
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Getting started</h1>
        <p className="text-sm text-[var(--color-muted-foreground)]">How RivalHistory works, in six steps.</p>
      </div>
      <GettingStartedContent />
    </div>
  );
}
