export default function PrivacyPage() {
  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-semibold tracking-tight">Privacy policy</h1>
      <div className="mt-6 flex flex-col gap-4 text-sm text-[var(--color-muted-foreground)]">
        <p>RivalHistory collects the minimum needed to run the service: your account email, workspace configuration, and the public web pages you ask us to monitor.</p>
        <p>Captured website data belongs to your workspace and is never shared with other customers. We do not sell personal data.</p>
        <p>Snapshots contain only publicly accessible page content. We honor robots.txt and site terms, and we delete workspace data on request.</p>
        <p>This policy will be reviewed by counsel before public launch. Last updated: December 2026.</p>
      </div>
    </div>
  );
}
