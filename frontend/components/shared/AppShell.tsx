"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  ClipboardCheck,
  Home,
  LogOut,
  PlusCircle,
  Shield,
  ShieldCheck,
  User,
  WifiOff,
  Wrench,
} from "lucide-react";
import { USE_MOCKS_MASTER } from "@/lib/client/api-config";
import { ROLES, type Role } from "@/lib/client/contract";
import {
  ROLE_HOME_ROUTE,
  ROLE_LABELS,
  ROLE_LOGIN_ROUTE,
  ROLE_NAV_ITEMS,
  type NavItem,
} from "@/lib/client/navigation";
import { useSession } from "@/lib/client/session";
import { cn } from "@/lib/utils";

function NavIcon({ icon }: { icon: NavItem["icon"] }) {
  switch (icon) {
    case "home":
      return <Home className="h-4 w-4" aria-hidden="true" />;
    case "plus":
      return <PlusCircle className="h-4 w-4" aria-hidden="true" />;
    case "clipboard":
      return <ClipboardCheck className="h-4 w-4" aria-hidden="true" />;
    case "wrench":
      return <Wrench className="h-4 w-4" aria-hidden="true" />;
    case "barChart":
      return <BarChart3 className="h-4 w-4" aria-hidden="true" />;
    case "shield":
      return <Shield className="h-4 w-4" aria-hidden="true" />;
    case "user":
      return <User className="h-4 w-4" aria-hidden="true" />;
  }
}

export interface AppShellProps {
  children: React.ReactNode;
  expectedRole?: Role;
}

export function AppShell({ children, expectedRole }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { role: sessionRole, displayName, profile, signInAsMockRole, signOut } =
    useSession();
  const [isOnline, setIsOnline] = React.useState(true);

  React.useEffect(() => {
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  const activeRole: Role = sessionRole ?? expectedRole ?? "CITIZEN";
  const navItems = ROLE_NAV_ITEMS[activeRole] ?? [];

  const handleSignOut = async () => {
    await signOut();
    router.push(ROLE_LOGIN_ROUTE[activeRole]);
  };

  const handleMockRoleSwitch = (nextRole: Role) => {
    signInAsMockRole(nextRole);
    router.push(ROLE_HOME_ROUTE[nextRole]);
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4">
          <Link
            href={ROLE_HOME_ROUTE[activeRole]}
            className="flex items-center gap-2.5 font-heading text-base font-bold tracking-tight text-foreground"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary text-white">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>NagarPramaan</span>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              href="/profile"
              className="hidden sm:inline-flex items-center gap-2 rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              title={profile?.email ?? displayName ?? "Profile"}
            >
              {profile?.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={displayName ?? "Profile"}
                  className="h-5 w-5 rounded-full object-cover"
                />
              ) : (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary-soft text-[10px] font-bold text-primary">
                  {(displayName || profile?.email || "NP").slice(0, 2).toUpperCase()}
                </span>
              )}
              <span className="max-w-[140px] truncate">
                {displayName ?? profile?.email ?? "Profile"}
              </span>
            </Link>

            {USE_MOCKS_MASTER ? (
              <select
                aria-label="Switch demo role"
                value={activeRole}
                onChange={(e) => handleMockRoleSwitch(e.target.value as Role)}
                className="h-8 rounded-full border border-status-indigo-border bg-status-indigo-bg px-3 text-xs font-semibold text-status-indigo-fg focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            ) : (
              <span className="inline-flex items-center rounded-full border border-status-indigo-border bg-status-indigo-bg px-3 py-1 text-xs font-semibold text-status-indigo-fg">
                {ROLE_LABELS[activeRole]}
              </span>
            )}

            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-foreground-secondary transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      {!isOnline ? (
        <div
          role="alert"
          className="border-b border-status-red-border bg-status-red-bg px-4 py-2 text-center text-xs font-medium text-status-red-fg"
        >
          <span className="inline-flex items-center gap-1.5">
            <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            You are offline. Reconnect to submit changes.
          </span>
        </div>
      ) : null}

      <div className="mx-auto flex w-full max-w-5xl flex-1 gap-8 px-4 py-6 pb-24 md:py-8 md:pb-10">
        {navItems.length > 0 ? (
          <aside
            aria-label="Primary navigation"
            className="hidden w-48 shrink-0 md:block"
          >
            <nav className="sticky top-20 flex flex-col gap-1">
              {navItems.map((item) => {
                const active =
                  pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors",
                      active
                        ? "bg-primary-soft font-semibold text-primary"
                        : "text-foreground-secondary hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <NavIcon icon={item.icon} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </aside>
        ) : null}

        <main className="min-w-0 flex-1">{children}</main>
      </div>

      {navItems.length > 0 ? (
        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 backdrop-blur md:hidden"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="mx-auto flex max-w-md items-center justify-around px-2 py-1.5">
            {navItems.map((item) => {
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex min-h-[44px] min-w-[72px] flex-col items-center justify-center gap-1 rounded-xl px-3 py-1 text-xs font-medium",
                    active
                      ? "font-semibold text-primary"
                      : "text-foreground-secondary",
                  )}
                >
                  <NavIcon icon={item.icon} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      ) : null}
    </div>
  );
}
