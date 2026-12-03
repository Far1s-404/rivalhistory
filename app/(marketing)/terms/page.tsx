export default function TermsPage() {
  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-semibold tracking-tight">Terms of service</h1>
      <div className="mt-6 flex flex-col gap-4 text-sm text-[var(--color-muted-foreground)]">
        <p>RivalHistory provides monitoring and analysis of publicly accessible web pages for lawful competitive research.</p>
        <p>You agree not to use the service to violate website terms, access controls, or applicable law. We respect robots.txt and rate limits and expect the same intent from users.</p>
        <p>Historical data reflects what our systems captured and when; capture dates are not publication dates. AI-generated analysis is interpretation, clearly separated from observed facts, and should be verified before business decisions.</p>
        <p>These terms will be reviewed by counsel before public launch. Last updated: December 2026.</p>
      </div>
    </div>
  );
}
