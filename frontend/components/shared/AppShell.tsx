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
import { BrandLogo } from "@/components/shared/BrandLogo";
import { useI18n } from "@/components/shared/LanguageProvider";
import { LanguageSwitcher } from "@/components/shared/LanguageSwitcher";
import { getInitials } from "@/components/shared/ProfileBannerCard";
import { USE_MOCKS_MASTER } from "@/lib/client/api-config";
import { ROLES, type Role } from "@/lib/client/contract";
import {
  ROLE_HOME_ROUTE,
  ROLE_LOGIN_ROUTE,
  ROLE_NAV_ITEMS,
  type NavItem,
} from "@/lib/client/navigation";
import { ROLE_THEMES } from "@/lib/client/role-theme";
import { useSession } from "@/lib/client/session";
import {
  getNavLabel,
  PORTAL_NAMES_I18N,
  ROLE_LABELS_I18N,
} from "@/lib/i18n/translations";
import { cn } from "@/lib/utils";

function NavIcon({ icon }: { icon: NavItem["icon"] }) {
  switch (icon) {
    case "home":
      return <Home className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case "plus":
      return <PlusCircle className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case "clipboard":
      return <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case "wrench":
      return <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case "barChart":
      return <BarChart3 className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case "shield":
      return <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case "user":
      return <User className="h-4 w-4 shrink-0" aria-hidden="true" />;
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
  const roleTheme = ROLE_THEMES[activeRole];
  const navItems = ROLE_NAV_ITEMS[activeRole] ?? [];
  const { lang, t } = useI18n();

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
      <header
        className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <div className="mx-auto flex h-14 sm:h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link
              href={ROLE_HOME_ROUTE[activeRole]}
              className="shrink-0 focus-visible:outline-2 focus-visible:outline-primary rounded-xl"
            >
              <BrandLogo subtitle={PORTAL_NAMES_I18N[lang][activeRole]} />
            </Link>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <LanguageSwitcher compact />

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
                <span
                  className={cn(
                    "flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold",
                    roleTheme.softBg,
                    roleTheme.accentText,
                  )}
                >
                  {getInitials(displayName, profile?.email)}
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
                className={cn(
                  "h-8 rounded-full border px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-primary cursor-pointer",
                  roleTheme.badgeClasses,
                )}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS_I18N[lang][r]}
                  </option>
                ))}
              </select>
            ) : (
              <span
                className={cn(
                  "hidden min-[430px]:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold",
                  roleTheme.badgeClasses,
                )}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                {ROLE_LABELS_I18N[lang][activeRole]}
              </span>
            )}

            <button
              type="button"
              onClick={handleSignOut}
              aria-label={t("signOut")}
              className="inline-flex h-10 sm:h-8 items-center gap-1.5 rounded-lg border border-border/60 sm:border-transparent px-2.5 text-xs font-medium text-foreground-secondary transition-colors hover:border-border hover:bg-muted hover:text-foreground cursor-pointer"
            >
              <LogOut className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t("signOut")}</span>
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
            {t("offlineAlert")}
          </span>
        </div>
      ) : null}

      <div className="mx-auto flex w-full max-w-6xl flex-1 gap-7 px-3.5 py-5 pb-28 sm:px-6 md:py-8 md:pb-12">
        {navItems.length > 0 ? (
          <aside
            aria-label="Primary navigation"
            className="hidden w-56 shrink-0 md:block"
          >
            <div className="sticky top-24 space-y-4">
              <div className="rounded-2xl border border-border bg-surface p-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                <div className="mb-2 px-2.5 pt-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-muted">
                    {t("workspace")}
                  </p>
                </div>
                <nav className="flex flex-col gap-1">
                  {navItems.map((item) => {
                    const active =
                      pathname === item.href ||
                      pathname.startsWith(`${item.href}/`);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={cn(
                          "flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                          active
                            ? cn("font-semibold", roleTheme.navActiveClasses)
                            : "text-foreground-secondary hover:bg-muted/70 hover:text-foreground",
                        )}
                      >
                        <NavIcon icon={item.icon} />
                        <span>{getNavLabel(item.href, item.label, lang)}</span>
                      </Link>
                    );
                  })}
                </nav>
              </div>

              <div className="rounded-2xl border border-border bg-surface/70 p-3.5 text-xs">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  <ShieldCheck
                    className={cn("h-4 w-4 shrink-0", roleTheme.accentText)}
                    aria-hidden="true"
                  />
                  <span>{t("evidenceIntegrity")}</span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-foreground-secondary">
                  {t("evidenceIntegrityDesc")}
                </p>
              </div>
            </div>
          </aside>
        ) : null}

        <main className="min-w-0 flex-1">{children}</main>
      </div>

      {navItems.length > 0 ? (
        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur md:hidden"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="mx-auto flex max-w-md items-stretch justify-around gap-1 px-2 py-1.5">
            {navItems.map((item) => {
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex min-h-[48px] flex-1 flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-medium transition-colors",
                    active
                      ? cn("font-semibold", roleTheme.softBg, roleTheme.accentText)
                      : "text-foreground-secondary hover:bg-muted/60",
                  )}
                >
                  <NavIcon icon={item.icon} />
                  <span className="max-w-full truncate">
                    {getNavLabel(item.href, item.label, lang)}
                  </span>
                </Link>
              );
            })}
          </div>
        </nav>
      ) : null}
    </div>
  );
}
