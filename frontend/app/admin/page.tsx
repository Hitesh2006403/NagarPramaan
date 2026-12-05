"use client";

import * as React from "react";
import { Plus, RefreshCw, ShieldCheck } from "lucide-react";
import useSWR from "swr";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { ProfileBannerCard } from "@/components/shared/ProfileBannerCard";
import { Skeleton } from "@/components/shared/Skeleton";
import { useToast } from "@/components/shared/Toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  type AdminUser,
  createAdminWard,
  getAdminUsers,
  getWards,
  updateAdminUserRole,
} from "@/lib/client/api";
import { ROLES, type Role } from "@/lib/client/contract";
import { ROLE_LABELS } from "@/lib/client/navigation";

interface RowDraft {
  role: Role;
  ward_id: string;
  approved: boolean;
}

export default function AdminPanelPage() {
  const { showToast } = useToast();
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
      await createAdminWard(newWardName.trim());
      setNewWardName("");
      showToast({ title: "Ward created.", tone: "success" });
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
        title="Admin Panel"
        description="Assign roles, approve contractors, and allocate ward officers."
      />

      <ProfileBannerCard />

      <Card>
        <CardContent className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="font-heading text-base font-semibold text-foreground">
              Municipal Wards ({wards?.length ?? 0})
            </h2>
          </div>

          <form
            onSubmit={handleCreateWard}
            className="flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            <input
              type="text"
              value={newWardName}
              onChange={(e) => setNewWardName(e.target.value)}
              placeholder="e.g. Ward 07 — Indiranagar Park"
              aria-label="New ward name"
              className="h-10 flex-1 rounded-xl border border-border-strong bg-surface px-3.5 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-2 focus-visible:outline-primary"
            />
            <Button
              type="submit"
              disabled={creatingWard || !newWardName.trim()}
              size="sm"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {creatingWard ? "Adding..." : "Add ward"}
            </Button>
          </form>

          {wards && wards.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {wards.map((w) => (
                <span
                  key={w.id}
                  className="inline-flex items-center rounded-full border border-border bg-muted px-3 py-1 text-xs font-medium text-foreground-secondary"
                >
                  {w.name}
                </span>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>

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
          description="Users appear here after they sign in with Google for the first time."
        />
      ) : (
        <div className="space-y-3">
          {users.map((u) => {
            const draft = getDraft(u);
            const isSaving = savingId === u.id;
            return (
              <Card key={u.id}>
                <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0 space-y-1">
                    <p className="truncate font-heading text-sm font-semibold text-foreground">
                      {u.full_name || "Unnamed user"}
                    </p>
                    <p className="truncate text-xs text-foreground-secondary">
                      {u.email || u.id}
                    </p>
                    <p className="text-[11px] text-foreground-muted">
                      Current: {ROLE_LABELS[u.role]}
                      {u.role === "CONTRACTOR"
                        ? ` • ${u.approved ? "Approved" : "Pending approval"}`
                        : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      aria-label={`Role for ${u.email ?? u.id}`}
                      value={draft.role}
                      onChange={(e) =>
                        setDraft(u, { role: e.target.value as Role })
                      }
                      className="h-10 rounded-xl border border-border-strong bg-surface px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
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
                        className="h-10 rounded-xl border border-border-strong bg-surface px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                      >
                        <option value="">Select ward...</option>
                        {(wards ?? []).map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name}
                          </option>
                        ))}
                      </select>
                    ) : null}

                    <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
                      <input
                        type="checkbox"
                        checked={draft.approved}
                        onChange={(e) =>
                          setDraft(u, { approved: e.target.checked })
                        }
                        className="h-4 w-4 rounded border-border-strong accent-primary"
                      />
                      Approved
                    </label>

                    <Button
                      type="button"
                      size="sm"
                      disabled={isSaving}
                      onClick={() => void handleSaveUser(u)}
                    >
                      {isSaving ? "Saving..." : "Save"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
