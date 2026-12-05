"use client";

import * as React from "react";
import { Building2, Plus, RefreshCw, ShieldCheck, Users } from "lucide-react";
import useSWR from "swr";
import { EmptyState } from "@/components/shared/EmptyState";
import { useI18n } from "@/components/shared/LanguageProvider";
import { PageHeader } from "@/components/shared/PageHeader";
import { ProfileBannerCard } from "@/components/shared/ProfileBannerCard";
import { Skeleton } from "@/components/shared/Skeleton";
import { useToast } from "@/components/shared/Toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type AdminUser,
  createAdminWard,
  getAdminUsers,
  getWards,
  updateAdminUserRole,
} from "@/lib/client/api";
import { ROLES, type Role } from "@/lib/client/contract";
import { ROLE_THEMES } from "@/lib/client/role-theme";
import { ROLE_LABELS_I18N } from "@/lib/i18n/translations";
import { cn } from "@/lib/utils";

interface RowDraft {
  role: Role;
  ward_id: string;
  approved: boolean;
}

export default function AdminPanelPage() {
  const { showToast } = useToast();
  const { lang, t } = useI18n();
  const {
    data: users,
    error: usersError,
    isLoading: usersLoading,
    mutate: mutateUsers,
  } = useSWR("admin.users", getAdminUsers);
  const {
    data: wards,
    error: wardsError,
    isLoading: wardsLoading,
    mutate: mutateWards,
  } = useSWR("admin.wards", getWards);

  const [drafts, setDrafts] = React.useState<Record<string, RowDraft>>({});
  const [savingId, setSavingId] = React.useState<string | null>(null);
  const [newWardName, setNewWardName] = React.useState("");
  const [newWardLat, setNewWardLat] = React.useState("");
  const [newWardLng, setNewWardLng] = React.useState("");
  const [newWardRadius, setNewWardRadius] = React.useState("3000");
  const [newWardKeywords, setNewWardKeywords] = React.useState("");
  const [creatingWard, setCreatingWard] = React.useState(false);

  const getDraft = (user: AdminUser): RowDraft =>
    drafts[user.id] ?? {
      role: user.role,
      ward_id: user.ward_id ?? "",
      approved: user.approved,
    };

  const setDraft = (user: AdminUser, patch: Partial<RowDraft>) => {
    const current = getDraft(user);
    setDrafts((prev) => ({
      ...prev,
      [user.id]: { ...current, ...patch },
    }));
  };

  const handleSaveUser = async (user: AdminUser) => {
    const draft = getDraft(user);
    if (draft.role === "OFFICER" && !draft.ward_id) {
      showToast({
        title: "Select a ward before saving a Ward Officer role.",
        tone: "error",
      });
      return;
    }

    setSavingId(user.id);
    try {
      await updateAdminUserRole(user.id, {
        role: draft.role,
        ward_id: draft.role === "OFFICER" ? draft.ward_id : null,
        approved: draft.approved,
      });
      showToast({ title: "User role updated.", tone: "success" });
      await mutateUsers();
    } catch (err) {
      showToast({
        title: err instanceof Error ? err.message : "Failed to update user role.",
        tone: "error",
      });
    } finally {
      setSavingId(null);
    }
  };

  const handleCreateWard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWardName.trim()) {
      return;
    }
    setCreatingWard(true);
    try {
      const latNum = newWardLat.trim() ? Number(newWardLat.trim()) : undefined;
      const lngNum = newWardLng.trim() ? Number(newWardLng.trim()) : undefined;
      const radNum = newWardRadius.trim() ? Number(newWardRadius.trim()) : undefined;
      const kws = newWardKeywords
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await createAdminWard({
        name: newWardName.trim(),
        ...(Number.isFinite(latNum) ? { center_lat: latNum } : {}),
        ...(Number.isFinite(lngNum) ? { center_lng: lngNum } : {}),
        ...(Number.isFinite(radNum) ? { radius_m: radNum } : {}),
        ...(kws.length > 0 ? { keywords: kws } : {}),
      });
      setNewWardName("");
      setNewWardLat("");
      setNewWardLng("");
      setNewWardKeywords("");
      showToast({ title: "Ward created with geo-routing config.", tone: "success" });
      await mutateWards();
    } catch (err) {
      showToast({
        title: err instanceof Error ? err.message : "Failed to create ward.",
        tone: "error",
      });
    } finally {
      setCreatingWard(false);
    }
  };

  const isLoading = usersLoading || wardsLoading;
  const loadError = usersError || wardsError;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("adminHeroPill")}
        title={t("adminHeroTitle")}
        description={t("adminHeroDesc")}
        badge={
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Server-Enforced RBAC
          </span>
        }
      />

      <ProfileBannerCard />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-4 w-4 text-slate-700" aria-hidden="true" />
            {t("municipalWardsTitle")} ({wards?.length ?? 0})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={handleCreateWard}
            className="space-y-3"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <input
                type="text"
                value={newWardName}
                onChange={(e) => setNewWardName(e.target.value)}
                placeholder="e.g. Ward 07 — Indiranagar Park"
                aria-label="New ward name"
                className="h-11 min-h-[44px] w-full rounded-xl border border-border-strong bg-surface px-3.5 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-2 focus-visible:outline-slate-800 sm:flex-1"
              />
              <Button
                type="submit"
                disabled={creatingWard || !newWardName.trim()}
                size="sm"
                className="bg-[#1E293B] text-white hover:bg-[#0F172A]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {creatingWard ? "Adding..." : "Add ward"}
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <input
                type="number"
                step="any"
                value={newWardLat}
                onChange={(e) => setNewWardLat(e.target.value)}
                placeholder="Center Lat (opt)"
                aria-label="Ward center latitude"
                className="h-10 sm:h-9 rounded-xl border border-border bg-surface px-3 text-xs text-foreground"
              />
              <input
                type="number"
                step="any"
                value={newWardLng}
                onChange={(e) => setNewWardLng(e.target.value)}
                placeholder="Center Lng (opt)"
                aria-label="Ward center longitude"
                className="h-10 sm:h-9 rounded-xl border border-border bg-surface px-3 text-xs text-foreground"
              />
              <input
                type="number"
                value={newWardRadius}
                onChange={(e) => setNewWardRadius(e.target.value)}
                placeholder="Radius meters (3000)"
                aria-label="Ward radius in meters"
                className="h-10 sm:h-9 rounded-xl border border-border bg-surface px-3 text-xs text-foreground"
              />
              <input
                type="text"
                value={newWardKeywords}
                onChange={(e) => setNewWardKeywords(e.target.value)}
                placeholder="Area keywords (comma sep)"
                aria-label="Ward area keywords"
                className="h-10 sm:h-9 rounded-xl border border-border bg-surface px-3 text-xs text-foreground"
              />
            </div>
          </form>

          {wards && wards.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {wards.map((w) => (
                <span
                  key={w.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-foreground-secondary"
                >
                  <span>{w.name}</span>
                  {typeof w.center_lat === "number" && typeof w.center_lng === "number" ? (
                    <span className="font-mono text-[10px] text-primary">
                      ({w.center_lat.toFixed(3)}, {w.center_lng.toFixed(3)} · {w.radius_m ?? 3500}m)
                    </span>
                  ) : null}
                </span>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div className="space-y-3">
        <div className="flex items-center gap-2 px-1">
          <Users className="h-4 w-4 text-slate-700" aria-hidden="true" />
          <h2 className="font-heading text-base font-semibold text-foreground">
            Registered Accounts ({users?.length ?? 0})
          </h2>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : loadError ? (
          <Card className="border-status-red-border">
            <CardContent className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-status-red-fg">{loadError.message}</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void mutateUsers();
                  void mutateWards();
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : !users || users.length === 0 ? (
          <EmptyState
            title="No users found"
            description="Users appear here after they register or sign in with Google."
          />
        ) : (
          <div className="space-y-3">
            {users.map((u) => {
              const draft = getDraft(u);
              const isSaving = savingId === u.id;
              const roleBadge = ROLE_THEMES[u.role].badgeClasses;
              return (
                <Card key={u.id}>
                  <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-heading text-sm font-bold text-foreground">
                          {u.full_name || "Unnamed user"}
                        </p>
                        <span
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                            roleBadge,
                          )}
                        >
                          {ROLE_LABELS_I18N[lang][u.role]}
                        </span>
                      </div>
                      <p className="truncate text-xs text-foreground-secondary">
                        {u.email || u.id}
                      </p>
                      <p className="text-[11px] text-foreground-muted">
                        {u.role === "CONTRACTOR"
                          ? u.approved
                            ? "Approved contractor"
                            : "Pending contractor approval"
                          : u.approved
                            ? "Verified access"
                            : "Standard access"}
                      </p>
                    </div>

                    <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3 lg:w-auto">
                      <select
                        aria-label={`Role for ${u.email ?? u.id}`}
                        value={draft.role}
                        onChange={(e) =>
                          setDraft(u, { role: e.target.value as Role })
                        }
                        className="h-11 sm:h-10 w-full sm:w-auto rounded-xl border border-border-strong bg-surface px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-slate-800"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS_I18N[lang][r]}
                          </option>
                        ))}
                      </select>

                      {draft.role === "OFFICER" ? (
                        <select
                          aria-label={`Ward for ${u.email ?? u.id}`}
                          value={draft.ward_id}
                          onChange={(e) =>
                            setDraft(u, { ward_id: e.target.value })
                          }
                          className="h-11 sm:h-10 w-full sm:w-auto rounded-xl border border-border-strong bg-surface px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-slate-800"
                        >
                          <option value="">Select ward...</option>
                          {(wards ?? []).map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.name}
                            </option>
                          ))}
                        </select>
                      ) : null}

                      <div className="flex items-center justify-between gap-3 sm:justify-start">
                        <label className="inline-flex min-h-[40px] items-center gap-2 text-xs font-medium text-foreground">
                          <input
                            type="checkbox"
                            checked={draft.approved}
                            onChange={(e) =>
                              setDraft(u, { approved: e.target.checked })
                            }
                            className="h-4 w-4 rounded border-border-strong accent-slate-800"
                          />
                          Approved
                        </label>

                        <Button
                          type="button"
                          size="sm"
                          disabled={isSaving}
                          onClick={() => void handleSaveUser(u)}
                          className="bg-[#1E293B] text-white hover:bg-[#0F172A]"
                        >
                          {isSaving ? "Saving..." : "Save"}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
