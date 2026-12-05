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
import { useToast } from "@/components/shared/Toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { updateMyProfile } from "@/lib/client/api";
import { formatTimestamp } from "@/lib/client/format";
import { ROLE_LABELS } from "@/lib/client/navigation";
import { useSession } from "@/lib/client/session";
import { useWards } from "@/lib/client/use-wards";

export default function UserProfilePage() {
  const { profile, role, displayName, provider, refreshProfile } = useSession();
  const { getWardName } = useWards();
  const { showToast } = useToast();

  const [fullName, setFullName] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    setFullName(profile?.full_name ?? displayName ?? "");
  }, [profile?.full_name, displayName]);

  const activeRole = profile?.role ?? role ?? "CITIZEN";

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
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        title="My Profile"
        description="Your verified NagarPramaan account, role permissions, and sign-in details."
      />

      <Card>
        <CardContent className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center">
          {profile?.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={profile.full_name ?? "User avatar"}
              className="h-16 w-16 rounded-full border border-border object-cover"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary-soft font-heading text-xl font-bold text-primary">
              {(profile?.full_name || profile?.email || "NP").slice(0, 2).toUpperCase()}
            </div>
          )}

          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-lg font-bold text-foreground">
                {profile?.full_name || displayName || "User"}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-status-indigo-border bg-status-indigo-bg px-2.5 py-0.5 text-xs font-semibold text-status-indigo-fg">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {ROLE_LABELS[activeRole]}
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

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Account Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 text-sm">
            <div className="rounded-xl border border-border bg-background p-3.5">
              <span className="block text-xs text-foreground-muted">Role</span>
              <span className="mt-1 block font-semibold text-foreground">
                {ROLE_LABELS[activeRole]}
              </span>
            </div>
            <div className="rounded-xl border border-border bg-background p-3.5">
              <span className="block text-xs text-foreground-muted">
                Verification status
              </span>
              <span className="mt-1 inline-flex items-center gap-1.5 font-semibold text-status-green-fg">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Active & Verified
              </span>
            </div>
            {profile?.ward_id ? (
              <div className="rounded-xl border border-border bg-background p-3.5">
                <span className="block text-xs text-foreground-muted">
                  Assigned Ward
                </span>
                <span className="mt-1 inline-flex items-center gap-1.5 font-semibold text-foreground">
                  <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
                  {getWardName(profile.ward_id)}
                </span>
              </div>
            ) : null}
            {profile?.created_at ? (
              <div className="rounded-xl border border-border bg-background p-3.5">
                <span className="block text-xs text-foreground-muted">
                  Member since
                </span>
                <span className="mt-1 block font-semibold text-foreground">
                  {formatTimestamp(profile.created_at)}
                </span>
              </div>
            ) : null}
          </div>

          <form onSubmit={handleSave} className="space-y-3 border-t border-border pt-4">
            <div className="space-y-1.5">
              <label
                htmlFor="profile-full-name"
                className="block text-sm font-medium text-foreground"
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

            <Button type="submit" disabled={saving}>
              <Save className="h-4 w-4" aria-hidden="true" />
              {saving ? "Saving..." : "Save display name"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
