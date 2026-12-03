"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Users, Activity, History, DollarSign, Radar, Bot, Package,
  FileText, Bell, Puzzle, UsersRound, Settings, CreditCard, CircleUser,
  Plus, Search, Command, PanelLeftClose, PanelLeftOpen, LogOut, HelpCircle, X,
} from "lucide-react";
import { signOut } from "@/lib/auth-client";
import { CommandPalette } from "@/components/command-palette";
import { GettingStartedContent } from "@/components/getting-started-content";
import { cn } from "@/components/ui/button";

const navGroups: { label: string | null; items: { href: string; label: string; icon: typeof LayoutDashboard; exact?: boolean }[] }[] = [
  {
    label: null,
    items: [
      { href: "/dashboard", label: "Overview", icon: LayoutDashboard, exact: true },
      { href: "/dashboard/competitors", label: "Competitors", icon: Users },
      { href: "/dashboard/products", label: "Products & Pricing", icon: Package },
      { href: "/dashboard/time-machine", label: "Time Machine", icon: History },
      { href: "/dashboard/activity", label: "Activity", icon: Activity },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { href: "/dashboard/assistant", label: "AI Assistant", icon: Bot },
      { href: "/dashboard/reports", label: "Reports", icon: FileText },
      { href: "/dashboard/radar", label: "Market Radar", icon: Radar },
    ],
  },
  {
    label: null,
    items: [
      { href: "/dashboard/notifications", label: "Notifications", icon: Bell },
      { href: "/dashboard/team", label: "Team", icon: UsersRound },
      { href: "/dashboard/billing", label: "Billing & usage", icon: CreditCard },
      { href: "/dashboard/settings", label: "Settings", icon: Settings },
    ],
  },
];

function ShortcutHint() {
  const [isMac, setIsMac] = useState(true);
  useEffect(() => {
    setIsMac(/mac/i.test(navigator.platform || navigator.userAgent));
  }, []);
  return (
    <span className="ml-auto flex items-center gap-1 text-xs">
      {isMac ? <Command size={12} /> : <span className="rounded border px-1 text-[10px] leading-4">Ctrl</span>}K
    </span>
  );
}

export function AppShell({
  user,
  workspaceName,
  isAdmin = false,
  children,
}: {
  user: { name: string; email: string };
  isAdmin?: boolean;
  workspaceName: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  return (
    <div className="flex min-h-screen">
      <aside
        className={cn(
          "flex flex-col border-r bg-[var(--color-card)] transition-[width] duration-150",
          collapsed ? "w-12" : "w-56"
        )}
      >
        <div className="flex h-14 items-center justify-between border-b px-3">
          {!collapsed && <span className="text-sm font-semibold tracking-tight">RivalHistory</span>}
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-md p-1.5 text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)]"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto p-2">
          {navGroups.map((group, gi) => (
            <div key={gi} className={gi > 0 ? "mt-3" : ""}>
              {group.label && !collapsed && (
                <p className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-[var(--color-muted-foreground)] opacity-70">
                  {group.label}
                </p>
              )}
              {gi > 0 && collapsed && <div className="mx-2 mb-2 border-t" />}
              {group.items.map((item) => {
                const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={item.label}
                    className={cn(
                      "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm",
                      active
                        ? "bg-[var(--color-accent-subtle)] text-foreground"
                        : "text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)] hover:text-foreground"
                    )}
                  >
                    <item.icon size={15} className="shrink-0" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        {isAdmin && (
          <div className="border-t p-2">
            <Link
              href="/admin"
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)] hover:text-foreground"
              title="Platform admin"
            >
              <Command size={15} className="shrink-0" />
              {!collapsed && <span>Admin</span>}
            </Link>
          </div>
        )}
        <div className="border-t p-2">
          <Link
            href="/dashboard/getting-started"
            className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)] hover:text-foreground"
            title="Getting started"
          >
            <HelpCircle size={15} className="shrink-0" />
            {!collapsed && <span>Getting started</span>}
          </Link>
          <button
            onClick={() => signOut().then(() => (window.location.href = "/"))}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)] hover:text-foreground"
            title="Sign out"
          >
            <LogOut size={15} className="shrink-0" />
            {!collapsed && "Sign out"}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center gap-3 border-b px-4">
          <span className="rounded-md border px-2 py-1 text-xs text-[var(--color-muted-foreground)]">{workspaceName}</span>
          <button onClick={() => window.dispatchEvent(new Event("open-command-palette"))} className="flex h-8 flex-1 max-w-md items-center gap-2 rounded-md border bg-[var(--color-card)] px-3 text-sm text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)]">
            <Search size={14} /> Search...
            <ShortcutHint />
          </button>
          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/dashboard/competitors/new"
              className="flex h-8 items-center gap-1.5 rounded-md bg-[var(--color-accent)] px-3 text-xs font-medium text-[var(--color-accent-foreground)] hover:opacity-90"
            >
              <Plus size={14} /> Add competitor
            </Link>
            <button
              onClick={() => setHelpOpen(true)}
              aria-label="How it works"
              title="How it works"
              className="flex h-8 w-8 items-center justify-center rounded-md border text-sm text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)] hover:text-foreground"
            >
              ?
            </button>
            <span className="flex items-center gap-1.5 text-xs text-[var(--color-muted-foreground)]">
              <CircleUser size={16} /> {!collapsed && user.name}
            </span>
          </div>
        </header>
        <main className="min-w-0 flex-1 p-6">{children}</main>
        <CommandPalette />
        {helpOpen && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onClick={() => setHelpOpen(false)}>
            <aside className="h-full w-full max-w-md overflow-y-auto border-l bg-[var(--color-background)] p-5" onClick={(e) => e.stopPropagation()}>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-semibold">How it works</h2>
                <button onClick={() => setHelpOpen(false)} aria-label="Close" className="rounded-md p-1 text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)]"><X size={16} /></button>
              </div>
              <GettingStartedContent compact />
              <Link href="/dashboard/getting-started" onClick={() => setHelpOpen(false)} className="mt-4 inline-block text-xs text-[var(--color-accent)] hover:underline">Open as a page</Link>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
