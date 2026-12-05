"use client";

import * as React from "react";
import Link from "next/link";
import {
  Bell,
  BellRing,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  Compass,
  FileClock,
  MapPin,
  Plus,
  RefreshCw,
  ShieldCheck,
  ThumbsUp,
  Users,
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
import { useToast } from "@/components/shared/Toast";
import { VoiceReadAloudButton } from "@/components/voice/VoiceReadAloudButton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  getCitizenNotifications,
  getComplaints,
  getNearbyComplaints,
  getRatings,
  markAllNotificationsRead,
  markNotificationRead,
  voteOnComplaint,
} from "@/lib/client/api";
import type { ComplaintStatus } from "@/lib/client/contract";
import { formatComplaintId, formatTimestamp } from "@/lib/client/format";
import {
  CATEGORY_LABELS_I18N,
  DEPARTMENT_LABELS_I18N,
  PRIORITY_LABELS_I18N,
  STATUS_LABELS_I18N,
} from "@/lib/i18n/translations";
import { useWards } from "@/lib/client/use-wards";
import { cn } from "@/lib/utils";

type CitizenFilter = "ALL" | "AWAITING" | "OPEN" | "VERIFIED";

const STAGE_STEPS = ["Reported", "Assigned", "Repaired", "Closed"] as const;

function getWorkflowStage(status: ComplaintStatus): number {
  switch (status) {
    case "SUBMITTED":
      return 0;
    case "ASSIGNED":
    case "REASSIGNED":
    case "IN_PROGRESS":
    case "FURTHER_REPAIR_REQUIRED":
      return 1;
    case "EVIDENCE_SUBMITTED":
    case "AI_ASSESSED":
    case "AWAITING_CITIZEN":
    case "CITIZEN_ACCEPTS":
    case "CITIZEN_REJECTS":
    case "OFFICER_REVIEW":
    case "DISPUTE_REVIEW":
      return 2;
    case "VERIFIED_COMPLETE":
      return 3;
    default:
      return 0;
  }
}

export default function CitizenDashboardPage() {
  const { wards, getWardName } = useWards();
  const { showToast } = useToast();
  const { lang, t } = useI18n();
  const { data, error, isLoading, mutate } = useSWR(
    "complaints.list",
    getComplaints,
  );
  const [nearbyWardId, setNearbyWardId] = React.useState<string>("");
  const [userCoords, setUserCoords] = React.useState<{ lat: number; lng: number } | null>(null);

  React.useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        setUserCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        }),
      () => {},
      { enableHighAccuracy: false, timeout: 3000, maximumAge: 120_000 },
    );
  }, []);

  const {
    data: nearbyData,
    isLoading: nearbyLoading,
    mutate: mutateNearby,
  } = useSWR(
    ["complaints.nearby", nearbyWardId, userCoords?.lat ?? null, userCoords?.lng ?? null],
    ([, wid, lat, lng]) =>
      getNearbyComplaints({
        ...(wid ? { wardId: wid } : {}),
        ...(typeof lat === "number" && typeof lng === "number" ? { lat, lng } : {}),
      }),
  );
  const { data: notifData, mutate: mutateNotifs } = useSWR(
    "citizen.notifications",
    getCitizenNotifications,
  );
  const { data: ratingsData, isLoading: ratingsLoading } = useSWR(
    "ratings.overview",
    () => getRatings(),
  );

  const [filter, setFilter] = React.useState<CitizenFilter>("ALL");
  const [votingId, setVotingId] = React.useState<string | null>(null);

  const complaints = data?.complaints ?? [];
  const nearbyComplaints = nearbyData?.complaints ?? [];
  const notifications = notifData?.notifications ?? [];
  const unreadNotifications = notifications.filter((n) => !n.is_read);
  const unreadNotifs = unreadNotifications.length;
  const wardRatings = (ratingsData?.ward_ratings ?? []).filter(
    (w) => w.total_complaints > 0,
  );
  const contractorRatings = (ratingsData?.contractor_ratings ?? []).filter(
    (c) => c.total_assignments > 0,
  );

  const openCount = complaints.filter(
    (c) => c.status !== "VERIFIED_COMPLETE",
  ).length;
  const awaitingCount = complaints.filter(
    (c) => c.status === "AWAITING_CITIZEN",
  ).length;
  const verifiedCount = complaints.filter(
    (c) => c.status === "VERIFIED_COMPLETE",
  ).length;

  const filtered = complaints.filter((c) => {
    if (filter === "AWAITING") return c.status === "AWAITING_CITIZEN";
    if (filter === "OPEN") return c.status !== "VERIFIED_COMPLETE";
    if (filter === "VERIFIED") return c.status === "VERIFIED_COMPLETE";
    return true;
  });

  const handleVote = async (complaintId: string) => {
    setVotingId(complaintId);
    try {
      const res = await voteOnComplaint(complaintId);
      showToast({
        title: `Vote recorded (${res.vote_count} support${res.vote_count === 1 ? "" : "s"})`,
        description: `Priority is now ${res.priority}.`,
        tone: "success",
      });
      await Promise.all([mutateNearby(), mutate()]);
    } catch (err) {
      showToast({
        title: "Could not submit vote",
        description: err instanceof Error ? err.message : "Vote rejected.",
        tone: "error",
      });
    } finally {
      setVotingId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Citizen Hero Command Card */}
      <section className="relative overflow-hidden rounded-2xl border border-[#1E40AF]/25 bg-gradient-to-br from-[#0F2647] via-[#17396D] to-[#1E40AF] p-6 text-white shadow-sm sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-xl space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-blue-100">
              <ShieldCheck className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
              {t("citizenHeroPill")}
            </span>
            <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
              {t("citizenHeroTitle")}
            </h1>
            <p className="text-sm leading-relaxed text-blue-100/90">
              {t("citizenHeroDesc")}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <Link
              href="/citizen/report"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-[#0F2647] shadow-sm transition-colors hover:bg-blue-50"
            >
              <Camera className="h-4 w-4 text-primary" aria-hidden="true" />
              {t("reportNewIssue")}
            </Link>
          </div>
        </div>
      </section>

      <ProfileBannerCard />

      {/* Nearby Citizen Repair Verification Alerts */}
      {unreadNotifications.length > 0 ? (
        <section
          data-testid="nearby-alerts-section"
          className="rounded-2xl border border-status-amber-border bg-status-amber-bg/25 p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-status-amber-bg text-status-amber-fg">
                <Bell className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-heading text-sm font-bold text-foreground sm:text-base">
                  {t("nearbyAlertsTitle")}
                  {unreadNotifs > 0 ? (
                    <span className="ml-2 inline-flex items-center rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-white">
                      {unreadNotifs}
                    </span>
                  ) : null}
                </h2>
                <p className="text-xs text-foreground-secondary">
                  {t("nearbyAlertsDesc")}
                </p>
              </div>
            </div>
            {unreadNotifs > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void markAllNotificationsRead().then(() => mutateNotifs())}
              >
                {t("markAllRead")}
              </Button>
            ) : null}
          </div>

          <div className="grid gap-2.5 md:grid-cols-2">
            {unreadNotifications.slice(0, 4).map((n) => (
              <div
                key={n.id}
                className={cn(
                  "flex flex-col justify-between gap-2.5 rounded-xl border bg-surface p-3.5 transition-colors",
                  n.is_read ? "border-border opacity-85" : "border-primary/40 ring-1 ring-primary/15",
                )}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground">
                      {lang === "kn" && n.title_kn ? n.title_kn : n.title}
                    </span>
                    {!n.is_read ? (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />
                    ) : null}
                  </div>
                  <p className="text-xs leading-relaxed text-foreground-secondary">
                    {lang === "kn" && n.message_kn ? n.message_kn : n.message}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-foreground-muted">
                    {formatTimestamp(n.created_at)}
                  </span>
                  <div className="flex items-center gap-2">
                    {!n.is_read ? (
                      <button
                        type="button"
                        onClick={() =>
                          void markNotificationRead(n.id).then(() => mutateNotifs())
                        }
                        className="cursor-pointer text-[11px] font-medium text-foreground-secondary hover:text-foreground"
                      >
                        Mark read
                      </button>
                    ) : null}
                    <Link
                      href={`/citizen/nearby/${n.complaint_id}`}
                      onClick={() => {
                        if (!n.is_read) {
                          void markNotificationRead(n.id).then(() => mutateNotifs());
                        }
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-hover"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("verifyRepairAction")}
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* 3 Icon-Backed KPI Metrics */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <Card className="border-border/80 transition-colors hover:border-primary/40">
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-foreground-muted">
                {t("activeInWard")}
              </p>
              <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-foreground">
                {isLoading ? "—" : openCount}
              </p>
              <p className="mt-0.5 text-[11px] text-foreground-secondary">
                {t("ongoingInspection")}
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary">
              <FileClock className="h-5 w-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card
          className={cn(
            "border-border/80 transition-colors",
            awaitingCount > 0 && "border-status-amber-border bg-status-amber-bg/20",
          )}
        >
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-status-amber-fg">
                {t("awaitingYourReply")}
              </p>
              <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-foreground">
                {isLoading ? "—" : awaitingCount}
              </p>
              <p className="mt-0.5 text-[11px] text-foreground-secondary">
                {awaitingCount > 0 ? t("confirmOrDispute") : t("noPendingConfirm")}
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-status-amber-bg text-status-amber-fg">
              <BellRing className="h-5 w-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80 transition-colors hover:border-status-green-border">
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-status-green-fg">
                {t("verifiedClosed")}
              </p>
              <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-foreground">
                {isLoading ? "—" : verifiedCount}
              </p>
              <p className="mt-0.5 text-[11px] text-foreground-secondary">
                {t("officerClosedAudited")}
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-status-green-bg text-status-green-fg">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filter pills for My Complaints */}
      {complaints.length > 0 ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3"
          role="tablist"
          aria-label="Filter complaints"
        >
          <div className="flex flex-nowrap gap-2 overflow-x-auto no-scrollbar pb-1 max-w-full sm:flex-wrap sm:overflow-visible sm:pb-0">
            {(
              [
                { key: "ALL", label: `${t("filterAll")} (${complaints.length})` },
                { key: "AWAITING", label: `${t("filterAwaiting")} (${awaitingCount})` },
                { key: "OPEN", label: `${t("filterInProgress")} (${openCount})` },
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
                  "min-h-[40px] sm:min-h-0 sm:h-9 shrink-0 cursor-pointer rounded-full border px-4 text-xs font-semibold whitespace-nowrap transition-colors",
                  filter === tab.key
                    ? "border-primary bg-primary text-white shadow-xs"
                    : "border-border-strong bg-surface text-foreground-secondary hover:bg-muted",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <Button variant="ghost" size="sm" onClick={() => void mutate()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {t("refresh")}
          </Button>
        </div>
      ) : null}

      {/* My Complaints grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : error ? (
        <Card className="border-status-red-border">
          <CardContent className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-status-red-fg">{error.message}</p>
            <Button variant="outline" size="sm" onClick={() => mutate()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("retry")}
            </Button>
          </CardContent>
        </Card>
      ) : complaints.length === 0 ? (
        <EmptyState
          title={t("noComplaintsYet")}
          description={t("noComplaintsYetDesc")}
          action={
            <Link
              href="/citizen/report"
              className="inline-flex h-10.5 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-hover"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("reportNewIssue")}
            </Link>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={t("noComplaintsFilter")}
          description={t("noComplaintsFilterDesc")}
          action={
            <Button type="button" variant="outline" size="sm" onClick={() => setFilter("ALL")}>
              {t("filterAll")}
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((item, idx) => {
            const stageIdx = getWorkflowStage(item.status);
            const areaName =
              item.geo_verification?.after?.area_name ??
              item.geo_verification?.report?.area_name;

            return (
              <Link
                key={item.id}
                href={`/citizen/complaints/${item.id}`}
                className="group block animate-fade-up"
                style={{ animationDelay: `${idx * 45}ms` }}
              >
                <Card
                  className={cn(
                    "h-full overflow-hidden transition-all group-hover:border-primary/50 group-hover:shadow-md",
                    item.status === "AWAITING_CITIZEN" &&
                      "border-status-amber-border ring-1 ring-status-amber-border/50",
                  )}
                >
                  <div className="relative h-44 w-full overflow-hidden bg-muted">
                    {item.photo_url ? (
                      <img
                        src={item.photo_url}
                        alt={item.title}
                        onError={() => void mutate()}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs text-foreground-muted">
                        {t("photoUnavailable")}
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-slate-950/75 via-slate-950/30 to-transparent" />

                    <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-lg bg-slate-950/80 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-xs">
                        {item.category}
                      </span>
                    </div>

                    <div className="absolute top-3 right-3">
                      <AuthenticityChip
                        auth={
                          item.geo_verification?.after ??
                          item.geo_verification?.report
                        }
                      />
                    </div>

                    {areaName ? (
                      <div className="absolute bottom-2.5 left-3 right-3 flex items-center gap-1.5 text-xs font-medium text-white">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-teal-300" aria-hidden="true" />
                        <span className="truncate">{areaName}</span>
                      </div>
                    ) : null}
                  </div>

                  <CardContent className="space-y-3.5 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-foreground-muted">
                        {formatComplaintId(item.id)}
                      </span>
                      <StatusChip status={item.status} />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <DepartmentBadge
                        department={item.department}
                        needsManualReview={item.needs_manual_review}
                      />
                      <PriorityChip
                        priority={item.priority}
                        voteCount={item.vote_count}
                      />
                    </div>

                    <div>
                      <h2 className="line-clamp-1 font-heading text-base font-semibold text-foreground group-hover:text-primary">
                        {item.title}
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-foreground-secondary">
                        <span>{getWardName(item.ward_id)}</span>
                        <span className="inline-flex items-center gap-1 text-foreground-muted tabular-nums">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {formatTimestamp(item.created_at)}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <div className="grid grid-cols-4 gap-1.5">
                        {STAGE_STEPS.map((label, sIdx) => {
                          const completed = sIdx <= stageIdx;
                          return (
                            <div key={label} className="space-y-1">
                              <div
                                className={cn(
                                  "h-1.5 w-full rounded-full transition-colors",
                                  completed ? "bg-primary" : "bg-muted",
                                )}
                              />
                              <p
                                className={cn(
                                  "text-[10px] font-medium",
                                  completed
                                    ? "text-foreground"
                                    : "text-foreground-muted",
                                )}
                              >
                                {label}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-border/60 pt-2.5 text-xs font-semibold text-primary">
                      <span>
                        {item.status === "AWAITING_CITIZEN"
                          ? "Review completed repair now"
                          : "Inspect evidence & timeline"}
                      </span>
                      <ChevronRight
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

      {/* Nearby Public Issues + Citizen Support Voting */}
      <section className="space-y-4 border-t border-border pt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              {t("communityPriorityFeed")}
            </p>
            <h2 className="font-heading text-xl font-bold text-foreground">
              {t("nearbyIssuesTitle")}
            </h2>
            <p className="text-xs text-foreground-secondary">
              {t("nearbyIssuesDesc")}
            </p>
          </div>
          <select
            aria-label={t("allWards")}
            value={nearbyWardId}
            onChange={(e) => setNearbyWardId(e.target.value)}
            className="h-10 rounded-xl border border-border-strong bg-surface px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-primary"
          >
            <option value="">{t("allWards")}</option>
            {wards.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>

        {nearbyLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Skeleton className="h-60 w-full" />
            <Skeleton className="h-60 w-full" />
          </div>
        ) : nearbyComplaints.length === 0 ? (
          <EmptyState
            title={t("noNearbyTitle")}
            description={t("noNearbyDesc")}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {nearbyComplaints.map((issue) => {
              const isResolved = issue.status === "VERIFIED_COMPLETE";
              const isVoting = votingId === issue.id;
              const deptNameKn = issue.department
                ? DEPARTMENT_LABELS_I18N.kn[issue.department]
                : "ವಾರ್ಡ್ ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ";
              const statusKn =
                (STATUS_LABELS_I18N.kn as Record<string, string | undefined>)[
                  issue.status
                ] ?? issue.status;
              const priorityKn = PRIORITY_LABELS_I18N.kn[issue.priority];
              return (
                <Card key={issue.id} className="overflow-hidden border-border/80">
                  <div className="relative h-40 w-full overflow-hidden bg-muted">
                    {issue.photo_url ? (
                      <img
                        src={issue.photo_url}
                        alt={issue.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs text-foreground-muted">
                        {t("photoUnavailable")}
                      </div>
                    )}
                    <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                      <span className="rounded-lg bg-slate-950/80 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
                        {(CATEGORY_LABELS_I18N[lang] as Record<string, string | undefined>)[
                          issue.category
                        ] ?? issue.category}
                      </span>
                    </div>
                    <div className="absolute top-3 right-3">
                      <PriorityChip priority={issue.priority} voteCount={issue.vote_count} />
                    </div>
                  </div>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-foreground-muted">
                        {formatComplaintId(issue.id)}
                      </span>
                      <StatusChip status={issue.status} />
                    </div>
                    <h3 className="line-clamp-1 font-heading text-base font-semibold text-foreground">
                      {issue.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2">
                      <DepartmentBadge department={issue.department} />
                      <span className="inline-flex items-center gap-1 text-xs text-foreground-secondary">
                        <MapPin className="h-3 w-3 text-primary" aria-hidden="true" />
                        {issue.area_name ?? getWardName(issue.ward_id)}
                      </span>
                      {issue.nearby_verification && issue.nearby_verification.total_count > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-semibold text-foreground-secondary">
                          <Users className="h-3 w-3 text-primary" aria-hidden="true" />
                          {issue.nearby_verification.fixed_count} Fixed ·{" "}
                          {issue.nearby_verification.partially_fixed_count +
                            issue.nearby_verification.not_fixed_count}{" "}
                          Disputed
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                      <div className="text-[11px] text-foreground-muted">
                        <p className="font-semibold text-foreground">
                          {issue.vote_count}{" "}
                          {issue.vote_count === 1
                            ? t("citizenSupportSingular")
                            : t("citizenSupportPlural")}
                        </p>
                        {issue.last_voted_at ? (
                          <p>
                            {lang === "kn" ? "ಕೊನೆಯ ಮತ" : "Latest vote"}:{" "}
                            {formatTimestamp(issue.last_voted_at)}
                          </p>
                        ) : (
                          <p>
                            {lang === "kn" ? "ಮೊದಲ ಬೆಂಬಲ ನೀಡಿ" : "Be the first to support"}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <VoiceReadAloudButton
                          size="xs"
                          textKn={`ದೂರು ${issue.title}. ಇಲಾಖೆ: ${deptNameKn}. ಸ್ಥಿತಿ: ${statusKn}. ${priorityKn}, ಒಟ್ಟು ಬೆಂಬಲ: ${issue.vote_count}.`}
                          textEn={`Issue ${issue.title}. Department ${issue.department ?? "Review"}. Status ${issue.status}. Priority ${issue.priority} with ${issue.vote_count} votes.`}
                        />
                        {issue.can_nearby_verify ? (
                          <Link
                            href={`/citizen/nearby/${issue.id}`}
                            data-testid={`nearby-verify-link-${issue.id}`}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-status-amber-border bg-status-amber-bg px-2.5 text-xs font-semibold text-status-amber-fg hover:opacity-90"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            {t("verifyRepairAction")}
                          </Link>
                        ) : issue.my_nearby_response ? (
                          <Link
                            href={`/citizen/nearby/${issue.id}`}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-status-green-border bg-status-green-bg px-2.5 text-xs font-semibold text-status-green-fg"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            {t("verifiedAlreadyBadge")}
                          </Link>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          disabled={!issue.citizen_can_vote || isVoting || isResolved}
                          variant={issue.citizen_can_vote ? "primary" : "outline"}
                          onClick={() => void handleVote(issue.id)}
                        >
                          <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                          {isResolved
                            ? t("resolvedClosed")
                            : isVoting
                              ? t("submittingVote")
                              : issue.citizen_can_vote
                                ? t("supportIssue")
                                : t("votedCooldown")}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Ward & Contractor Performance Ratings */}
      <section className="space-y-4 border-t border-border pt-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-primary">
            {t("performanceRatingsEyebrow")}
          </p>
          <h2 className="font-heading text-xl font-bold text-foreground">
            {t("wardContractorRatingsTitle")}
          </h2>
          <p className="text-xs text-foreground-secondary">
            {t("wardContractorRatingsDesc")}
          </p>
        </div>

        {ratingsLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : wardRatings.length === 0 && contractorRatings.length === 0 ? (
          <p className="text-sm text-foreground-muted">
            No active ward or contractor ratings yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {wardRatings.map((wr) => (
              <RatingSummaryCard
                key={wr.ward_id}
                kind="ward"
                name={wr.ward_name ?? getWardName(wr.ward_id)}
                rating={wr}
              />
            ))}
            {contractorRatings.map((cr) => (
              <RatingSummaryCard
                key={cr.contractor_id}
                kind="contractor"
                name={cr.contractor_name ?? "Approved Contractor"}
                rating={cr}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
