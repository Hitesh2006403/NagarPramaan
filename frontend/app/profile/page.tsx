"use client";

import * as React from "react";
import {
  CheckCircle2,
  Mail,
  MapPin,
  Save,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { useI18n } from "@/components/shared/LanguageProvider";
import { getInitials } from "@/components/shared/ProfileBannerCard";
import { Skeleton } from "@/components/shared/Skeleton";
import { useToast } from "@/components/shared/Toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { updateMyProfile } from "@/lib/client/api";
import { formatTimestamp } from "@/lib/client/format";
import { ROLE_THEMES } from "@/lib/client/role-theme";
import { useSession } from "@/lib/client/session";
import { PORTAL_NAMES_I18N, ROLE_LABELS_I18N } from "@/lib/i18n/translations";
import { useWards } from "@/lib/client/use-wards";
import { cn } from "@/lib/utils";

export default function UserProfilePage() {
  const { profile, role, displayName, provider, isLoading, refreshProfile } =
    useSession();
  const { getWardName } = useWards();
  const { showToast } = useToast();
  const { lang, t } = useI18n();

  const [fullName, setFullName] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    setFullName(profile?.full_name ?? displayName ?? "");
  }, [profile?.full_name, displayName]);

  const activeRole = profile?.role ?? role ?? "CITIZEN";
  const roleTheme = ROLE_THEMES[activeRole];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      showToast({ title: "Full name cannot be empty.", tone: "error" });
      return;
    }

    setSaving(true);
    try {
      await updateMyProfile(fullName.trim());
      await refreshProfile();
      showToast({ title: "Profile updated", tone: "success" });
    } catch (err) {
      showToast({
        title: "Could not update profile",
        description: err instanceof Error ? err.message : "Update failed.",
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        eyebrow={PORTAL_NAMES_I18N[lang][activeRole]}
        title={t("accountProfileTitle")}
        description={t("accountProfileDesc")}
      />

      {isLoading && !profile ? (
        <div className="space-y-4">
          <Skeleton className="h-28 w-full" />
          <div className="grid gap-6 md:grid-cols-12">
            <Skeleton className="h-64 md:col-span-7" />
            <Skeleton className="h-64 md:col-span-5" />
          </div>
        </div>
      ) : (
      <>
      <Card className={cn("overflow-hidden", roleTheme.leftStripeClass)}>
        <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:gap-5 sm:p-6">
          {profile?.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={profile.full_name ?? "User avatar"}
              className="h-16 w-16 rounded-full border border-border object-cover"
            />
          ) : (
            <div
              className={cn(
                "flex h-16 w-16 items-center justify-center rounded-full border font-heading text-xl font-bold",
                roleTheme.badgeClasses,
              )}
            >
              {getInitials(profile?.full_name ?? displayName, profile?.email)}
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-xl font-bold text-foreground">
                {profile?.full_name || displayName || "User"}
              </h2>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                  roleTheme.badgeClasses,
                )}
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {ROLE_LABELS_I18N[lang][activeRole]}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-foreground-secondary">
              {profile?.email ? (
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-foreground-muted" aria-hidden="true" />
                  {profile.email}
                </span>
              ) : null}
              {provider ? (
                <span className="inline-flex items-center gap-1.5 capitalize">
                  <UserCheck className="h-3.5 w-3.5 text-foreground-muted" aria-hidden="true" />
                  Signed in via {provider === "google" ? "Google OAuth" : provider}
                </span>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-12">
        <Card className="md:col-span-7">
          <CardHeader>
            <CardTitle className="text-base">Account Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 text-sm">
              <div className="rounded-xl border border-border bg-background p-3.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                  Role
                </span>
                <span className="mt-1 block font-semibold text-foreground">
                  {ROLE_LABELS_I18N[lang][activeRole]}
                </span>
              </div>
              <div className="rounded-xl border border-border bg-background p-3.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                  Verification status
                </span>
                <span className="mt-1 inline-flex items-center gap-1.5 font-semibold text-status-green-fg">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Active & Verified
                </span>
              </div>
              {profile?.ward_id ? (
                <div className="rounded-xl border border-border bg-background p-3.5">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                    Assigned Ward
                  </span>
                  <span className="mt-1 inline-flex items-center gap-1.5 font-semibold text-foreground">
                    <MapPin className={cn("h-4 w-4", roleTheme.accentText)} aria-hidden="true" />
                    {getWardName(profile.ward_id)}
                  </span>
                </div>
              ) : null}
              {profile?.created_at ? (
                <div className="rounded-xl border border-border bg-background p-3.5">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                    Member since
                  </span>
                  <span className="mt-1 block font-semibold tabular-nums text-foreground">
                    {formatTimestamp(profile.created_at)}
                  </span>
                </div>
              ) : null}
            </div>

            <form onSubmit={handleSave} className="space-y-3 border-t border-border pt-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="profile-full-name"
                  className="block text-xs font-semibold uppercase tracking-wider text-foreground-secondary"
                >
                  Display Name
                </label>
                <input
                  id="profile-full-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  maxLength={120}
                  className="h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                />
              </div>

              <Button
                type="submit"
                disabled={saving}
                className={cn("w-full text-white sm:w-auto", roleTheme.primaryBg, roleTheme.primaryHover)}
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                {saving ? "Saving..." : "Save display name"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="md:col-span-5">
          <CardHeader>
            <CardTitle className="text-base">Portal Capabilities</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs leading-relaxed text-foreground-secondary">
              {roleTheme.portalTagline}
            </p>
            <ul className="space-y-2.5 border-t border-border pt-3 text-xs text-foreground">
              {roleTheme.capabilities.map((cap) => (
                <li key={cap} className="flex items-start gap-2">
                  <CheckCircle2
                    className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", roleTheme.accentText)}
                    aria-hidden="true"
                  />
                  <span>{cap}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
      </>
      )}
    </div>
  );
}
