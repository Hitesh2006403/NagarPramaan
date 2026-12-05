"use client";

import * as React from "react";
import Link from "next/link";
import {
  BadgeCheck,
  BarChart3,
  Clock,
  MapPin,
  RefreshCw,
  Scale,
  ShieldAlert,
  Truck,
  UserPlus,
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
import { SimulatedBadge } from "@/components/shared/SimulatedBadge";
import { Skeleton } from "@/components/shared/Skeleton";
import { StatusChip } from "@/components/shared/StatusChip";
import { useToast } from "@/components/shared/Toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  ApiError,
  assignContractor,
  getAssignments,
  getRatings,
} from "@/lib/client/api";
import {
  DEPARTMENTS,
  type ComplaintStatus,
  type Department,
} from "@/lib/client/contract";
import { formatComplaintId, formatTimestamp } from "@/lib/client/format";
import { DEPARTMENT_LABELS_I18N } from "@/lib/i18n/translations";
import { useOnlineStatus } from "@/lib/client/use-online";
import { useSession } from "@/lib/client/session";
import { useWards } from "@/lib/client/use-wards";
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

type FilterKey =
  | "ALL"
  | "SUBMITTED"
  | "REVIEW"
  | "DISPUTES"
  | "OVERDUE"
  | "MANUAL"
  | "VERIFIED";

const PRIORITY_RANK = { HIGH: 3, MEDIUM: 2, LOW: 1 } as const;

export default function OfficerDashboardPage() {
  const { wards, getWardName } = useWards();
  const { profile } = useSession();
  const { data, error, isLoading, mutate } = useSWR(
    "assignments.list",
    getAssignments,
  );
  const { data: ratingsData } = useSWR(
    profile?.ward_id ? ["ratings.ward", profile.ward_id] : "ratings.wards",
    () => getRatings(profile?.ward_id ? { wardId: profile.ward_id } : undefined),
  );
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();
  const { lang, t } = useI18n();

  const [filter, setFilter] = React.useState<FilterKey>("ALL");
  const [deptFilter, setDeptFilter] = React.useState<Department | "ALL">("ALL");
  const [wardFilter, setWardFilter] = React.useState<string>("ALL");
  const [selectedContractor, setSelectedContractor] = React.useState<
    Record<string, string>
  >({});
  const [selectedDeadline, setSelectedDeadline] = React.useState<
    Record<string, number>
  >({});
  const [assigningId, setAssigningId] = React.useState<string | null>(null);

  const complaints = [...(data?.complaints ?? [])].sort((a, b) => {
    const pDiff =
      (PRIORITY_RANK[b.priority ?? "LOW"] ?? 1) -
      (PRIORITY_RANK[a.priority ?? "LOW"] ?? 1);
    if (pDiff !== 0) return pDiff;
    const vDiff = (b.vote_count ?? 0) - (a.vote_count ?? 0);
    if (vDiff !== 0) return vDiff;
    return Date.parse(b.created_at) - Date.parse(a.created_at);
  });
  const contractors = data?.contractors ?? [];
  const wardRating = ratingsData?.ward_ratings?.[0] ?? null;

  const needsAssignCount = complaints.filter(
    (c) => c.status === "SUBMITTED" || c.status === "REASSIGNED",
  ).length;
  const readyReviewCount = complaints.filter(
    (c) => c.status === "OFFICER_REVIEW" || c.status === "DISPUTE_REVIEW",
  ).length;
  const hasNearbyDispute = (c: { nearby_verification?: { not_fixed_count: number; partially_fixed_count: number } }) =>
    ((c.nearby_verification?.not_fixed_count ?? 0) +
      (c.nearby_verification?.partially_fixed_count ?? 0)) >
    0;

  const disputesCount = complaints.filter(
    (c) =>
      c.status === "DISPUTE_REVIEW" ||
      c.status === "CITIZEN_REJECTS" ||
      c.status === "FURTHER_REPAIR_REQUIRED" ||
      hasNearbyDispute(c),
  ).length;
  const overdueCount = complaints.filter((c) => Boolean(c.is_overdue)).length;
  const manualCount = complaints.filter(
    (c) => c.needs_manual_review || c.department === "MANUAL_REVIEW",
  ).length;
  const verifiedCount = complaints.filter(
    (c) => c.status === "VERIFIED_COMPLETE",
  ).length;
  const inFieldCount =
    complaints.length - needsAssignCount - readyReviewCount - verifiedCount;

  const filtered = complaints.filter((c) => {
    if (deptFilter !== "ALL" && c.department !== deptFilter) return false;
    if (wardFilter !== "ALL" && c.ward_id !== wardFilter) return false;
    if (filter === "SUBMITTED")
      return c.status === "SUBMITTED" || c.status === "REASSIGNED";
    if (filter === "REVIEW")
      return c.status === "OFFICER_REVIEW" || c.status === "DISPUTE_REVIEW";
    if (filter === "DISPUTES")
      return (
        c.status === "DISPUTE_REVIEW" ||
        c.status === "CITIZEN_REJECTS" ||
        c.status === "FURTHER_REPAIR_REQUIRED" ||
        hasNearbyDispute(c)
      );
    if (filter === "OVERDUE") return Boolean(c.is_overdue);
    if (filter === "MANUAL")
      return Boolean(c.needs_manual_review || c.department === "MANUAL_REVIEW");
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
        deadline_hours: selectedDeadline[complaintId],
      });
      showToast({
        title: "Contractor assigned",
        description: `${formatComplaintId(complaintId)} is now dispatched.`,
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
      {/* Municipal Forest-Teal Verification Command Header */}
      <section className="rounded-2xl border border-[#0F766E]/30 bg-gradient-to-br from-[#072B2A] via-[#0D4441] to-[#115E59] p-6 text-white shadow-sm sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-300/25 bg-teal-300/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-teal-100">
                <Scale className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
                {t("officerHeroPill")}
              </span>
              <SimulatedBadge label="Simulated contractors" />
            </div>
            <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
              {t("officerHeroTitle")}
            </h1>
            <p className="text-sm leading-relaxed text-teal-100/90">
              {t("officerHeroDesc")}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <Link
              href="/dashboard"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <BarChart3 className="h-4 w-4 text-teal-300" aria-hidden="true" />
              {t("navAccountability")}
            </Link>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void mutate()}
              className="h-10 border-white/25 bg-white text-[#072B2A] hover:bg-teal-50 hover:text-[#072B2A]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("refresh")}
            </Button>
          </div>
        </div>
      </section>

      <ProfileBannerCard />

      {/* Ward Performance Rating */}
      {wardRating ? (
        <RatingSummaryCard
          kind="ward"
          name={
            wardRating.ward_name ??
            (profile?.ward_id ? getWardName(profile.ward_id) : "Assigned Ward")
          }
          rating={wardRating}
        />
      ) : null}

      {/* 4 governance queue KPIs with icons */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <Card className="border-border/80">
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-status-amber-fg">
                Needs Assignment
              </p>
              <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-foreground">
                {isLoading ? "—" : needsAssignCount}
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-status-amber-bg text-status-amber-fg">
              <UserPlus className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80">
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0F766E]">
                In Field / Citizen
              </p>
              <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-foreground">
                {isLoading ? "—" : Math.max(0, inFieldCount)}
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#CCFBF1] text-[#0F766E]">
              <Truck className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card
          className={cn(
            "border-border/80",
            readyReviewCount > 0 && "border-[#0F766E]/40 bg-[#F0FDFA]/50",
          )}
        >
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                Ready / Disputes
              </p>
              <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-foreground">
                {isLoading ? "—" : readyReviewCount}
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary">
              <Scale className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80">
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-status-green-fg">
                Verified Closed
              </p>
              <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-foreground">
                {isLoading ? "—" : verifiedCount}
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-status-green-bg text-status-green-fg">
              <BadgeCheck className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Status + Department + Ward Filters (horizontal scroll on mobile) */}
      <div className="space-y-3">
        <div
          className="flex flex-nowrap gap-2 overflow-x-auto no-scrollbar pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
          role="tablist"
          aria-label="Filter complaints"
        >
          {(
            [
              { key: "ALL", label: `${t("all")} (${complaints.length})` },
              { key: "SUBMITTED", label: `${t("assignWork")} (${needsAssignCount})` },
              { key: "REVIEW", label: `${t("reviewCase")} (${readyReviewCount})` },
              { key: "DISPUTES", label: `${t("disputesTab")} (${disputesCount})` },
              { key: "OVERDUE", label: `${t("overdueTab")} (${overdueCount})` },
              { key: "MANUAL", label: `${t("manualReviewTab")} (${manualCount})` },
              { key: "VERIFIED", label: `${t("filterVerified")} (${verifiedCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={filter === tab.key}
              onClick={() => setFilter(tab.key)}
              className={cn(
                "min-h-[40px] sm:min-h-0 sm:h-9 shrink-0 cursor-pointer rounded-full border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors",
                filter === tab.key
                  ? "border-[#0F766E] bg-[#0F766E] text-white shadow-xs"
                  : "border-border-strong bg-surface text-foreground-secondary hover:bg-muted",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
              Dept:
            </span>
            <button
              type="button"
              onClick={() => setDeptFilter("ALL")}
              className={cn(
                "h-8 cursor-pointer rounded-lg border px-2.5 text-xs font-semibold",
                deptFilter === "ALL"
                  ? "border-[#0F766E] bg-[#CCFBF1] text-[#0F766E]"
                  : "border-border bg-surface text-foreground-secondary",
              )}
            >
              {t("allDepartments")}
            </button>
            {DEPARTMENTS.map((dept) => (
              <button
                key={dept}
                type="button"
                onClick={() => setDeptFilter(dept)}
                className={cn(
                  "h-8 cursor-pointer rounded-lg border px-2.5 text-xs font-semibold",
                  deptFilter === dept
                    ? "border-[#0F766E] bg-[#CCFBF1] text-[#0F766E]"
                    : "border-border bg-surface text-foreground-secondary hover:bg-muted",
                )}
              >
                {DEPARTMENT_LABELS_I18N[lang][dept]}
              </button>
            ))}
          </div>

          <select
            aria-label={t("allVisibleWards")}
            value={wardFilter}
            onChange={(e) => setWardFilter(e.target.value)}
            className="h-9 rounded-xl border border-border-strong bg-surface px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-[#0F766E]"
          >
            <option value="ALL">{t("allVisibleWards")}</option>
            {wards.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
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
          description="Switch status, department, or ward filters above."
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setFilter("ALL");
                setDeptFilter("ALL");
                setWardFilter("ALL");
              }}
            >
              Reset filters
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {filtered.map((item) => {
            const isAssignable =
              item.status === "SUBMITTED" || item.status === "REASSIGNED";
            const canOpenReview = REVIEWABLE_OR_LATER.has(item.status);
            const isOfficerTurn =
              item.status === "OFFICER_REVIEW" ||
              item.status === "DISPUTE_REVIEW";
            const picked = selectedContractor[item.id] ?? "";
            const defaultHours =
              item.priority === "HIGH" ? 24 : item.priority === "MEDIUM" ? 48 : 72;
            const pickedHours = selectedDeadline[item.id] ?? defaultHours;
            const isRowLoading = assigningId === item.id;
            const latestAuth =
              item.geo_verification?.after ?? item.geo_verification?.report;
            const areaName =
              item.geo_verification?.after?.area_name ??
              item.geo_verification?.report?.area_name;
            const isFlagged = latestAuth?.verification_status === "SUSPICIOUS";

            return (
              <Card
                key={item.id}
                className={cn(
                  "flex h-full flex-col justify-between overflow-hidden transition-all hover:shadow-md",
                  isOfficerTurn && "border-[#0F766E]/45 bg-[#F0FDFA]/25",
                  item.is_overdue && "border-status-red-border",
                  isFlagged && !item.is_overdue && "border-status-red-border/80",
                )}
              >
                <CardContent className="flex h-full flex-col justify-between gap-4 p-4">
                  <div className="flex items-start gap-4">
                    {item.photo_url ? (
                      <img
                        src={item.photo_url}
                        alt={item.title}
                        onError={() => void mutate()}
                        className="h-22 w-24 shrink-0 rounded-xl border border-border bg-muted object-cover"
                      />
                    ) : (
                      <div className="flex h-22 w-24 shrink-0 items-center justify-center rounded-xl border border-border bg-muted text-[11px] font-medium text-foreground-muted">
                        No photo
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold text-foreground-muted">
                          {formatComplaintId(item.id)}
                        </span>
                        <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-foreground-secondary">
                          {item.category}
                        </span>
                        <StatusChip status={item.status} />
                        <PriorityChip
                          priority={item.priority}
                          voteCount={item.vote_count}
                          compact
                        />
                        {item.is_overdue ? (
                          <span className="rounded-full border border-status-red-border bg-status-red-bg px-2 py-0.5 text-[10px] font-bold text-status-red-fg">
                            OVERDUE
                          </span>
                        ) : null}
                      </div>

                      <h2 className="line-clamp-2 font-heading text-sm font-semibold text-foreground sm:text-base">
                        {item.title}
                      </h2>

                      <div className="flex flex-wrap items-center gap-2">
                        <DepartmentBadge
                          department={item.department}
                          needsManualReview={item.needs_manual_review}
                        />
                        <span className="text-[11px] text-foreground-secondary">
                          {getWardName(item.ward_id)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-foreground-muted">
                        {areaName ? (
                          <span className="inline-flex items-center gap-1 font-medium text-[#0F766E]">
                            <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                            {areaName}
                          </span>
                        ) : null}
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {formatTimestamp(item.created_at)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <AuthenticityChip auth={latestAuth} />
                        {item.nearby_verification ? (
                          <span
                            className={cn(
                              "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                              hasNearbyDispute(item)
                                ? "border-status-red-border bg-status-red-bg text-status-red-fg"
                                : "border-status-green-border bg-status-green-bg text-status-green-fg",
                            )}
                          >
                            Nearby: {item.nearby_verification.fixed_count} Fixed ·{" "}
                            {item.nearby_verification.partially_fixed_count +
                              item.nearby_verification.not_fixed_count}{" "}
                            Disputed
                          </span>
                        ) : null}
                        {isFlagged ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-status-red-fg">
                            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                            Needs forensic inspection
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* Bottom Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                    {isAssignable ? (
                      <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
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
                          className="col-span-2 h-11 sm:h-10 min-w-0 sm:flex-1 rounded-xl border border-border-strong bg-surface px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-[#0F766E]"
                        >
                          <option value="">Assign contractor...</option>
                          {contractors.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Assignment SLA deadline"
                          value={pickedHours}
                          disabled={isRowLoading}
                          onChange={(e) =>
                            setSelectedDeadline((prev) => ({
                              ...prev,
                              [item.id]: Number(e.target.value),
                            }))
                          }
                          className="col-span-2 sm:col-span-1 h-11 sm:h-10 rounded-xl border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground"
                        >
                          <option value={24}>24h SLA</option>
                          <option value={48}>48h SLA</option>
                          <option value={72}>72h SLA</option>
                        </select>
                        <Button
                          type="button"
                          size="sm"
                          disabled={!picked || isRowLoading || !isOnline}
                          onClick={() => handleAssign(item.id)}
                          className="h-11 sm:h-10 bg-[#0F766E] px-4 text-white hover:bg-[#115E59]"
                        >
                          {isRowLoading ? "Assigning..." : "Assign Work"}
                        </Button>
                        <Link
                          href={`/officer/review/${item.id}`}
                          className="inline-flex h-11 sm:h-10 items-center justify-center rounded-xl border border-border-strong bg-surface px-3 text-xs font-semibold text-foreground hover:bg-muted"
                        >
                          Review
                        </Link>
                      </div>
                    ) : canOpenReview ? (
                      <Link
                        href={`/officer/review/${item.id}`}
                        className={cn(
                          "inline-flex h-10 w-full items-center justify-center rounded-xl px-4 text-xs font-semibold transition-colors",
                          isOfficerTurn
                            ? "bg-[#0F766E] text-white hover:bg-[#115E59]"
                            : "border border-border-strong bg-surface text-foreground hover:bg-muted",
                        )}
                      >
                        {isOfficerTurn
                          ? "Inspect Evidence & Decide"
                          : "Open Audit Record"}
                      </Link>
                    ) : (
                      <div className="flex w-full items-center justify-between text-xs text-foreground-secondary">
                        <span>Dispatched to field contractor</span>
                        <Link
                          href={`/officer/review/${item.id}`}
                          className="rounded-lg border border-border bg-muted px-3 py-1 font-medium hover:bg-muted/80"
                        >
                          View details
                        </Link>
                      </div>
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
