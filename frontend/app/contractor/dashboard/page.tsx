"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  HardHat,
  MapPin,
  RefreshCw,
  Wrench,
} from "lucide-react";
import useSWR from "swr";
import { AuthenticityChip } from "@/components/evidence/AuthenticityBanner";
import { EmptyState } from "@/components/shared/EmptyState";
import { useI18n } from "@/components/shared/LanguageProvider";
import {
  DepartmentBadge,
  PriorityChip,
} from "@/components/shared/PriorityDepartmentChips";
import { ProfileBannerCard } from "@/components/shared/ProfileBannerCard";
import { RatingSummaryCard } from "@/components/shared/RatingSummaryCard";
import { Skeleton } from "@/components/shared/Skeleton";
import { StatusChip } from "@/components/shared/StatusChip";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getContractorJobs, getRatings } from "@/lib/client/api";
import { formatComplaintId, formatTimestamp } from "@/lib/client/format";
import { useSession } from "@/lib/client/session";
import { useWards } from "@/lib/client/use-wards";
import { cn } from "@/lib/utils";

type ContractorFilter = "ALL" | "ACTION" | "REWORK" | "SUBMITTED";

const PRIORITY_RANK = { HIGH: 3, MEDIUM: 2, LOW: 1 } as const;

export default function ContractorDashboardPage() {
  const { getWardName } = useWards();
  const { profile } = useSession();
  const { t } = useI18n();
  const { data, error, isLoading, mutate } = useSWR(
    "contractor.jobs",
    getContractorJobs,
  );
  const { data: ratingsData } = useSWR(
    profile?.id ? ["ratings.contractor", profile.id] : null,
    ([, cid]) => getRatings({ contractorId: cid }),
  );
  const [filter, setFilter] = React.useState<ContractorFilter>("ALL");

  // Put reopened & high-priority / overdue jobs first
  const jobs = [...(data?.jobs ?? [])].sort((a, b) => {
    const aReopened = Boolean(a.reopen_reason);
    const bReopened = Boolean(b.reopen_reason);
    if (aReopened !== bReopened) return aReopened ? -1 : 1;
    const pDiff =
      (PRIORITY_RANK[b.priority ?? "LOW"] ?? 1) -
      (PRIORITY_RANK[a.priority ?? "LOW"] ?? 1);
    if (pDiff !== 0) return pDiff;
    return 0;
  });

  const needsCaptureCount = jobs.filter(
    (j) =>
      j.status === "ASSIGNED" ||
      j.status === "REASSIGNED" ||
      j.status === "IN_PROGRESS",
  ).length;
  const reworkCount = jobs.filter((j) => Boolean(j.reopen_reason)).length;
  const awaitingReviewCount = jobs.length - needsCaptureCount;
  const myRating = ratingsData?.contractor_ratings?.[0] ?? null;

  const filteredJobs = jobs.filter((job) => {
    const needsCapture =
      job.status === "ASSIGNED" ||
      job.status === "REASSIGNED" ||
      job.status === "IN_PROGRESS";
    if (filter === "ACTION") return needsCapture;
    if (filter === "REWORK") return Boolean(job.reopen_reason);
    if (filter === "SUBMITTED") return !needsCapture;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Contractor Field Operations Hero Banner */}
      <section className="rounded-2xl border border-[#D97706]/30 bg-gradient-to-br from-[#1C1917] via-[#292524] to-[#451A03] p-6 text-white shadow-sm sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-200">
              <HardHat className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              {t("contractorHeroPill")}
            </span>
            <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
              {t("contractorHeroTitle")}
            </h1>
            <p className="text-sm leading-relaxed text-stone-300">
              {t("contractorHeroDesc")}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void mutate()}
            className="self-start border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white sm:self-center"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {t("syncJobs")}
          </Button>
        </div>
      </section>

      <ProfileBannerCard />

      {/* Personal Performance Rating (read-only server calculated) */}
      {myRating ? (
        <RatingSummaryCard
          kind="contractor"
          name={profile?.full_name || "My Contractor Performance"}
          rating={myRating}
        />
      ) : null}

      {/* Field summary KPIs */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <Card className="border-border/80 transition-colors hover:border-[#D97706]/50">
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-foreground-muted">
                {t("pendingCapture")}
              </p>
              <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-foreground">
                {isLoading ? "—" : needsCaptureCount}
              </p>
              <p className="mt-0.5 text-[11px] text-foreground-secondary">
                Needs BEFORE or AFTER photo
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-[#B45309]">
              <Camera className="h-5 w-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card
          className={cn(
            "border-border/80 transition-colors",
            reworkCount > 0 && "border-status-red-border bg-status-red-bg/15",
          )}
        >
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-status-red-fg">
                {t("reworkRequired")}
              </p>
              <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-foreground">
                {isLoading ? "—" : reworkCount}
              </p>
              <p className="mt-0.5 text-[11px] text-foreground-secondary">
                Returned by Ward Officer
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-status-red-bg text-status-red-fg">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80 transition-colors hover:border-status-teal-border">
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-status-teal-fg">
                {t("awaitingClosure")}
              </p>
              <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-foreground">
                {isLoading ? "—" : awaitingReviewCount}
              </p>
              <p className="mt-0.5 text-[11px] text-foreground-secondary">
                With citizen & ward officer
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-status-teal-bg text-status-teal-fg">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Work Order Filters */}
      {jobs.length > 0 ? (
        <div
          className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap"
          role="tablist"
          aria-label="Filter contractor work orders"
        >
          {(
            [
              { key: "ALL", label: `All jobs (${jobs.length})` },
              { key: "ACTION", label: `Action required (${needsCaptureCount})` },
              { key: "REWORK", label: `Rework (${reworkCount})` },
              { key: "SUBMITTED", label: `Submitted (${awaitingReviewCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={filter === tab.key}
              onClick={() => setFilter(tab.key)}
              className={cn(
                "min-h-[40px] shrink-0 cursor-pointer whitespace-nowrap rounded-full border px-4 text-xs font-semibold transition-colors",
                filter === tab.key
                  ? "border-[#B45309] bg-[#B45309] text-white shadow-xs"
                  : "border-border-strong bg-surface text-foreground-secondary hover:bg-muted",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      ) : null}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-56 w-full" />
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
      ) : jobs.length === 0 ? (
        <EmptyState
          title="No jobs assigned yet"
          description="Assigned ward repairs will appear here once a ward officer dispatches a job to your account."
          icon={<Wrench className="h-6 w-6" aria-hidden="true" />}
        />
      ) : filteredJobs.length === 0 ? (
        <EmptyState
          title="No work orders in this filter"
          description="Switch tabs above or reset the filter to view your remaining assigned work orders."
          icon={<Wrench className="h-6 w-6" aria-hidden="true" />}
          action={
            <Button type="button" variant="outline" size="sm" onClick={() => setFilter("ALL")}>
              Show all jobs
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredJobs.map((job) => {
            const isBeforeStep =
              job.status === "ASSIGNED" || job.status === "REASSIGNED";
            const isAfterStep = job.status === "IN_PROGRESS";
            const actionLabel = isBeforeStep
              ? "Step 1 · Capture BEFORE site photo"
              : isAfterStep
                ? "Step 2 · Capture AFTER repair (same spot)"
                : "Submitted — View work order";

            const areaName =
              job.geo_verification?.after?.area_name ??
              job.geo_verification?.before?.area_name ??
              job.geo_verification?.report?.area_name;

            return (
              <Link
                key={job.id}
                href={`/contractor/jobs/${job.id}`}
                className="group block"
              >
                <Card
                  className={cn(
                    "h-full overflow-hidden transition-all group-hover:shadow-md",
                    job.reopen_reason
                      ? "border-status-amber-border border-l-4 border-l-[#D97706]"
                      : job.is_overdue
                        ? "border-status-red-border"
                        : "hover:border-[#D97706]/50",
                  )}
                >
                  <CardContent className="flex h-full flex-col justify-between gap-4 p-4">
                    <div className="space-y-3">
                      {job.reopen_reason ? (
                        <div className="rounded-xl border border-status-amber-border bg-status-amber-bg p-3 text-status-amber-fg">
                          <p className="flex items-center gap-1.5 text-xs font-bold">
                            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                            Sent back for further repair
                          </p>
                          <p className="mt-1 text-xs leading-relaxed">
                            “{job.reopen_reason}”
                          </p>
                        </div>
                      ) : null}

                      <div className="flex items-start gap-3.5">
                        {job.before_photo_url ? (
                          <img
                            src={job.before_photo_url}
                            alt={job.title}
                            className="h-20 w-24 shrink-0 rounded-xl border border-border bg-muted object-cover"
                          />
                        ) : (
                          <div className="flex h-20 w-24 shrink-0 flex-col items-center justify-center rounded-xl border border-dashed border-border-strong bg-muted/60 text-foreground-muted">
                            <Camera className="h-5 w-5" aria-hidden="true" />
                            <span className="mt-1 text-[10px] font-medium">
                              No BEFORE yet
                            </span>
                          </div>
                        )}

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-semibold text-foreground-muted">
                              {formatComplaintId(job.complaint_id)}
                            </span>
                            <StatusChip status={job.status} />
                            <PriorityChip
                              priority={job.priority}
                              voteCount={job.vote_count}
                              compact
                            />
                            {job.is_overdue ? (
                              <span className="rounded-full border border-status-red-border bg-status-red-bg px-2 py-0.5 text-[10px] font-bold text-status-red-fg">
                                OVERDUE
                              </span>
                            ) : null}
                          </div>

                          <h2 className="line-clamp-2 font-heading text-base font-semibold text-foreground group-hover:text-[#B45309]">
                            {job.title}
                          </h2>

                          <div className="flex flex-wrap items-center gap-2">
                            <DepartmentBadge department={job.department} />
                            {job.citizen_response ? (
                              <span className="rounded bg-muted px-2 py-0.5 text-[10px] font-semibold text-foreground-secondary">
                                Citizen: {job.citizen_response.replaceAll("_", " ")}
                              </span>
                            ) : null}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-foreground-secondary">
                            <span>{getWardName(job.ward_id)}</span>
                            {areaName ? (
                              <span className="inline-flex items-center gap-1 font-medium text-[#B45309]">
                                <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                                {areaName}
                              </span>
                            ) : null}
                            {job.deadline_at ? (
                              <span className="inline-flex items-center gap-1 text-foreground-muted tabular-nums">
                                <Clock className="h-3 w-3" aria-hidden="true" />
                                Due {formatTimestamp(job.deadline_at)}
                              </span>
                            ) : null}
                          </div>

                          <div className="pt-0.5">
                            <AuthenticityChip
                              auth={
                                job.geo_verification?.after ??
                                job.geo_verification?.before ??
                                job.geo_verification?.report
                              }
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    <div
                      className={cn(
                        "flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-colors",
                        isBeforeStep || isAfterStep
                          ? "border border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] group-hover:bg-[#FEF3C7]"
                          : "border border-border bg-muted/60 text-foreground-secondary",
                      )}
                    >
                      <span className="flex items-center gap-2">
                        {(isBeforeStep || isAfterStep) && (
                          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {actionLabel}
                      </span>
                      <ArrowRight
                        className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
