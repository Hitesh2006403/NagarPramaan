"use client";

import Link from "next/link";
import { CheckCircle2, Mail, MapPin, ShieldCheck, UserCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { ROLE_LABELS } from "@/lib/client/navigation";
import { ROLE_THEMES } from "@/lib/client/role-theme";
import { useSession } from "@/lib/client/session";
import { useWards } from "@/lib/client/use-wards";
import { cn } from "@/lib/utils";

export function getInitials(
  name: string | null | undefined,
  email: string | null | undefined,
): string {
  const source = (name || email || "NP").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function ProfileBannerCard() {
  const { profile, displayName, provider, role } = useSession();
  const { getWardName } = useWards();

  if (!role && !profile) {
    return null;
  }

  const activeRole = profile?.role ?? role ?? "CITIZEN";
  const roleTheme = ROLE_THEMES[activeRole];
  const nameToShow =
    profile?.full_name || displayName || profile?.email || "Signed-in User";
  const emailToShow = profile?.email;
  const wardLabel = profile?.ward_id ? getWardName(profile.ward_id) : null;

  return (
    <Card className={cn("overflow-hidden bg-surface", roleTheme.leftStripeClass)}>
      <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3.5">
          {profile?.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={nameToShow}
              className="h-11 w-11 shrink-0 rounded-full border border-border object-cover"
            />
          ) : (
            <span
              className={cn(
                "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border font-heading text-sm font-bold",
                roleTheme.badgeClasses,
              )}
            >
              {getInitials(profile?.full_name, profile?.email)}
            </span>
          )}

          <div className="min-w-0 flex-1 overflow-hidden">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate font-heading text-sm font-bold text-foreground">
                {nameToShow}
              </p>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                  roleTheme.badgeClasses,
                )}
              >
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                {ROLE_LABELS[activeRole]}
              </span>
              {profile?.approved !== false ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-status-green-border bg-status-green-bg px-2 py-0.5 text-[11px] font-medium text-status-green-fg">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Verified account
                </span>
              ) : null}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-foreground-secondary">
              {emailToShow ? (
                <span className="inline-flex min-w-0 max-w-full items-center gap-1">
                  <Mail
                    className="h-3 w-3 shrink-0 text-foreground-muted"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 truncate">{emailToShow}</span>
                </span>
              ) : null}
              {wardLabel ? (
                <span className="inline-flex items-center gap-1 font-medium text-foreground">
                  <MapPin
                    className={cn("h-3 w-3 shrink-0", roleTheme.accentText)}
                    aria-hidden="true"
                  />
                  {wardLabel}
                </span>
              ) : null}
              {provider ? (
                <span className="inline-flex items-center gap-1 capitalize text-foreground-muted">
                  <UserCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {provider === "google" ? "Google OAuth" : provider}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <Link
          href="/profile"
          className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl border border-border-strong bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
        >
          Account settings
        </Link>
      </CardContent>
    </Card>
  );
}
