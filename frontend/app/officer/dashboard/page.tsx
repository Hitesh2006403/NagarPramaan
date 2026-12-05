"use client";

import * as React from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import useSWR from "swr";
import { AuthenticityChip } from "@/components/evidence/AuthenticityBanner";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { ProfileBannerCard } from "@/components/shared/ProfileBannerCard";
import { SimulatedBadge } from "@/components/shared/SimulatedBadge";
import { Skeleton } from "@/components/shared/Skeleton";
import { StatusChip } from "@/components/shared/StatusChip";
import { useToast } from "@/components/shared/Toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ApiError, assignContractor, getAssignments } from "@/lib/client/api";
import { type ComplaintStatus } from "@/lib/client/contract";
import { formatComplaintId } from "@/lib/client/format";
import { useOnlineStatus } from "@/lib/client/use-online";
import { cn } from "@/lib/utils";

const REVIEWABLE_OR_LATER: ReadonlySet<ComplaintStatus> = new Set([
  "EVIDENCE_SUBMITTED",
  "AI_ASSESSED",
  "AWAITING_CITIZEN",
  "CITIZEN_ACCEPTS",
  "CITIZEN_REJECTS",
  "OFFICER_REVIEW",
  "DISPUTE_REVIEW",
  "FURTHER_REPAIR_REQUIRED",
  "REASSIGNED",
  "VERIFIED_COMPLETE",
]);

type FilterKey = "ALL" | "SUBMITTED" | "REVIEW" | "VERIFIED";

export default function OfficerDashboardPage() {
  const { data, error, isLoading, mutate } = useSWR(
    "assignments.list",
    getAssignments,
  );
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();

  const [filter, setFilter] = React.useState<FilterKey>("ALL");
  const [selectedContractor, setSelectedContractor] = React.useState<
    Record<string, string>
  >({});
  const [assigningId, setAssigningId] = React.useState<string | null>(null);

  const complaints = data?.complaints ?? [];
  const contractors = data?.contractors ?? [];

  const filtered = complaints.filter((c) => {
    if (filter === "SUBMITTED") return c.status === "SUBMITTED";
    if (filter === "REVIEW")
      return c.status === "OFFICER_REVIEW" || c.status === "DISPUTE_REVIEW";
    if (filter === "VERIFIED") return c.status === "VERIFIED_COMPLETE";
    return true;
  });

  const handleAssign = async (complaintId: string) => {
    const contractorId = selectedContractor[complaintId];
    if (!contractorId) return;

    setAssigningId(complaintId);
    try {
      await assignContractor({
        complaint_id: complaintId,
        contractor_id: contractorId,
      });
      showToast({
        title: "Contractor assigned",
        description: `${formatComplaintId(complaintId)} is now assigned.`,
        tone: "success",
      });
      await mutate();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        showToast({
          title: "Already assigned",
          description: err.message,
          tone: "error",
        });
        await mutate();
      } else {
        showToast({
          title: "Assignment failed",
          description:
            err instanceof Error ? err.message : "Could not assign contractor.",
          tone: "error",
        });
      }
    } finally {
      setAssigningId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ward Complaints"
        description="Assign new complaints to contractors and review submitted repairs."
        badge={<SimulatedBadge label="Simulated contractors" />}
      />

      <ProfileBannerCard />

      {/* Simple filter tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter complaints">
        {(
          [
            { key: "ALL", label: "All" },
            { key: "SUBMITTED", label: "Needs assignment" },
            { key: "REVIEW", label: "Ready for review" },
            { key: "VERIFIED", label: "Verified" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={filter === tab.key}
            onClick={() => setFilter(tab.key)}
            className={cn(
              "h-9 rounded-full border px-4 text-xs font-semibold transition-colors cursor-pointer",
              filter === tab.key
                ? "border-primary bg-primary text-white"
                : "border-border-strong bg-surface text-foreground-secondary hover:bg-muted",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : error ? (
        <Card className="border-status-red-border">
          <CardContent className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-status-red-fg">{error.message}</p>
            <Button variant="outline" size="sm" onClick={() => mutate()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No complaints in this view"
          description="Switch filters or wait for new complaints in your ward."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const isSubmitted = item.status === "SUBMITTED";
            const canOpenReview = REVIEWABLE_OR_LATER.has(item.status);
            const isOfficerTurn =
              item.status === "OFFICER_REVIEW" ||
              item.status === "DISPUTE_REVIEW";
            const picked = selectedContractor[item.id] ?? "";
            const isRowLoading = assigningId === item.id;

            return (
              <Card key={item.id}>
                <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-4">
                    <img
                      src={item.photo_url}
                      alt={item.title}
                      onError={() => void mutate()}
                      className="h-14 w-14 shrink-0 rounded-xl border border-border object-cover bg-muted"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-foreground-muted">
                          {formatComplaintId(item.id)}
                        </span>
                        <StatusChip status={item.status} />
                        <AuthenticityChip auth={item.geo_verification?.after ?? item.geo_verification?.report} />
                      </div>
                      <h2 className="mt-1 truncate font-heading text-sm font-semibold text-foreground sm:text-base">
                        {item.title}
                      </h2>
                      <p className="text-xs text-foreground-secondary">
                        {item.category}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {isSubmitted ? (
                      <>
                        <label className="sr-only" htmlFor={`assign-${item.id}`}>
                          Simulated contractors
                        </label>
                        <select
                          id={`assign-${item.id}`}
                          aria-label="Simulated contractors"
                          value={picked}
                          disabled={isRowLoading}
                          onChange={(e) =>
                            setSelectedContractor((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          className="h-10 rounded-xl border border-border-strong bg-surface px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                        >
                          <option value="">Simulated contractors...</option>
                          {contractors.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        <Button
                          type="button"
                          size="sm"
                          disabled={!picked || isRowLoading || !isOnline}
                          onClick={() => handleAssign(item.id)}
                        >
                          {isRowLoading ? "Assigning..." : "Assign"}
                        </Button>
                      </>
                    ) : canOpenReview ? (
                      <Link
                        href={`/officer/review/${item.id}`}
                        className={cn(
                          "inline-flex h-10 items-center rounded-xl px-4 text-xs font-semibold transition-colors",
                          isOfficerTurn
                            ? "bg-primary text-white hover:bg-primary-hover"
                            : "border border-border-strong bg-surface text-foreground hover:bg-muted",
                        )}
                      >
                        {isOfficerTurn ? "Review" : "View"}
                      </Link>
                    ) : (
                      <span className="text-xs text-foreground-muted">
                        With contractor
                      </span>
                    )}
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
