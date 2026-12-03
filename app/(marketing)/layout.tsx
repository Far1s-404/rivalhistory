import { MarketingNav, MarketingFooter } from "@/components/marketing-nav";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col px-6">
      <MarketingNav />
      <div className="py-16">{children}</div>
      <MarketingFooter />
    </main>
  );
}
