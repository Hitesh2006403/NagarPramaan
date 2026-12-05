"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Clock, Maximize2, RefreshCw, Star, X } from "lucide-react";
import useSWR from "swr";
import { AiPendingCard, AiResultCard } from "@/components/ai/AiResultCard";
import { AuditTimeline } from "@/components/audit/AuditTimeline";
import { AuthenticityBanner } from "@/components/evidence/AuthenticityBanner";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useI18n } from "@/components/shared/LanguageProvider";
import { PageHeader } from "@/components/shared/PageHeader";
import { DepartmentBadge, PriorityChip } from "@/components/shared/PriorityDepartmentChips";
import { Skeleton } from "@/components/shared/Skeleton";
import { StatusChip } from "@/components/shared/StatusChip";
import { useToast } from "@/components/shared/Toast";
import { VoiceReadAloudButton } from "@/components/voice/VoiceReadAloudButton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ApiError,
  getComplaintById,
  submitCitizenResponse,
} from "@/lib/client/api";
import { type CitizenResponseInput } from "@/lib/client/contract";
import { formatComplaintId, formatTimestamp } from "@/lib/client/format";
import {
  DEPARTMENT_LABELS_I18N,
  getCategoryDisplayLabel,
  STATUS_LABELS_I18N,
} from "@/lib/i18n/translations";
import { useOnlineStatus } from "@/lib/client/use-online";
import { useWards } from "@/lib/client/use-wards";
import { cn } from "@/lib/utils";

const RESPONSE_OPTIONS: {
  value: CitizenResponseInput;
  label: string;
  tone: string;
}[] = [
  {
    value: "FIXED",
    label: "Fixed",
    tone: "border-status-green-border bg-status-green-bg text-status-green-fg hover:opacity-90",
  },
  {
    value: "PARTIALLY_FIXED",
    label: "Partially fixed",
    tone: "border-status-amber-border bg-status-amber-bg text-status-amber-fg hover:opacity-90",
  },
  {
    value: "NOT_FIXED",
    label: "Not fixed",
    tone: "border-status-red-border bg-status-red-bg text-status-red-fg hover:opacity-90",
  },
];

export default function CitizenComplaintDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();
  const { getWardName } = useWards();
  const { lang, t } = useI18n();

  const { data, error, isLoading, mutate } = useSWR(
    id ? ["complaints.detail", id] : null,
    ([, complaintId]) => getComplaintById(complaintId),
  );

  const [comment, setComment] = React.useState("");
  const [qualityRating, setQualityRating] = React.useState<number>(5);
  const [ratingTouched, setRatingTouched] = React.useState(false);
  const [confirmChoice, setConfirmChoice] =
    React.useState<CitizenResponseInput | null>(null);
  const [sending, setSending] = React.useState(false);
  const [justResponded, setJustResponded] = React.useState(false);
  const [responseError, setResponseError] = React.useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = React.useState<{
    label: string;
    url: string;
  } | null>(null);

  const handleConfirmResponse = async () => {
    if (!confirmChoice || !data) return;
    setSending(true);
    setResponseError(null);
    try {
      await submitCitizenResponse({
        complaint_id: data.id,
        response: confirmChoice,
        comment: comment.trim() || undefined,
        quality_rating: qualityRating,
      });
      setConfirmChoice(null);
      setJustResponded(true);
      showToast({ title: "Response recorded", tone: "success" });
      await mutate();
    } catch (err) {
      setResponseError(
        err instanceof Error ? err.message : "Could not send response.",
      );
    } finally {
      setSending(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-52 w-full" />
      </div>
    );
  }

  if (error) {
    const isUnavailable =
      error instanceof ApiError && (error.status === 403 || error.status === 404);
    return (
      <Card className="mx-auto max-w-lg border-status-red-border">
        <CardContent className="space-y-4 p-6 text-center">
          <p className="font-heading text-base font-semibold text-foreground">
            {isUnavailable
              ? "This complaint isn't available to you"
              : "Could not load complaint"}
          </p>
          <p className="text-sm text-foreground-secondary">{error.message}</p>
          <div className="flex justify-center gap-3">
            {!isUnavailable ? (
              <Button variant="outline" size="sm" onClick={() => mutate()}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry
              </Button>
            ) : null}
            <Link
              href="/citizen/dashboard"
              className="inline-flex h-9 items-center rounded-xl bg-primary px-4 text-xs font-semibold text-white"
            >
              My complaints
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/citizen/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground-secondary hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {t("backToMyComplaints")}
        </Link>
        <VoiceReadAloudButton
          textKn={`ದೂರು ${formatComplaintId(data.id)}: ${data.title}. ವಿವರಣೆ: ${data.description}. ಇಲಾಖೆ: ${data.department ? DEPARTMENT_LABELS_I18N.kn[data.department] : "ಪರಿಶೀಲನೆ"}. ಪ್ರಸ್ತುತ ಸ್ಥಿತಿ: ${(STATUS_LABELS_I18N.kn as Record<string, string | undefined>)[data.status] ?? data.status}.`}
          textEn={`Complaint ${formatComplaintId(data.id)}: ${data.title}. Department: ${data.department ?? "review"}. Status: ${data.status}.`}
        />
      </div>

      <PageHeader
        eyebrow={t("citizenCaseTracker")}
        title={data.title}
        description={`${formatComplaintId(data.id)} · ${getCategoryDisplayLabel(data.category, lang)} · ${getWardName(data.ward_id)}`}
        badge={<StatusChip status={data.status} />}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left column: Issue details, photos, verification & AI */}
        <div className="space-y-5 lg:col-span-7">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Reported Description</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <DepartmentBadge
                  department={data.department}
                  needsManualReview={data.needs_manual_review}
                />
                <PriorityChip priority={data.priority} voteCount={data.vote_count} />
                {data.is_overdue ? (
                  <span className="rounded-full border border-status-red-border bg-status-red-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-red-fg">
                    Overdue
                  </span>
                ) : null}
              </div>
              <p className="leading-relaxed text-foreground">{data.description}</p>
              {data.ai_classification_reason ? (
                <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-foreground-secondary">
                  AI Routing: {data.ai_classification_reason}
                </p>
              ) : null}
              <p className="text-xs tabular-nums text-foreground-muted">
                Submitted {formatTimestamp(data.created_at)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Evidence Photos & Verification
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-foreground-muted">
                  Reported problem
                </p>
                {data.photo_url ? (
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxUrl({
                        label: "Reported problem",
                        url: data.photo_url,
                      })
                    }
                    className="group relative block w-full overflow-hidden rounded-xl border border-border bg-muted text-left cursor-pointer"
                  >
                    <img
                      src={data.photo_url}
                      alt="Reported problem"
                      onError={() => void mutate()}
                      className="h-64 w-full object-cover sm:h-72"
                    />
                    <span className="flex items-center justify-between bg-surface px-3 py-2 text-xs font-semibold text-foreground">
                      <span>Tap to enlarge photo</span>
                      <Maximize2 className="h-3.5 w-3.5 text-foreground-muted" aria-hidden="true" />
                    </span>
                  </button>
                ) : (
                  <div className="flex h-48 w-full items-center justify-center rounded-xl border border-border bg-muted text-xs text-foreground-muted">
                    Photo unavailable
                  </div>
                )}
              </div>

              {data.latest_ai ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-foreground-muted">
                      Before repair
                    </p>
                    {data.latest_ai.before_photo_url ? (
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxUrl({
                            label: "Before repair",
                            url: data.latest_ai!.before_photo_url,
                          })
                        }
                        className="block w-full overflow-hidden rounded-xl border border-border bg-muted cursor-pointer"
                      >
                        <img
                          src={data.latest_ai.before_photo_url}
                          alt="Before repair"
                          onError={() => void mutate()}
                          className="h-48 w-full object-cover"
                        />
                      </button>
                    ) : (
                      <div className="flex h-48 w-full items-center justify-center rounded-xl border border-border bg-muted text-xs text-foreground-muted">
                        Photo unavailable
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-foreground-muted">
                      After repair
                    </p>
                    {data.latest_ai.after_photo_url ? (
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxUrl({
                            label: "After repair",
                            url: data.latest_ai!.after_photo_url,
                          })
                        }
                        className="block w-full overflow-hidden rounded-xl border border-border bg-muted cursor-pointer"
                      >
                        <img
                          src={data.latest_ai.after_photo_url}
                          alt="After repair"
                          onError={() => void mutate()}
                          className="h-48 w-full object-cover"
                        />
                      </button>
                    ) : (
                      <div className="flex h-48 w-full items-center justify-center rounded-xl border border-border bg-muted text-xs text-foreground-muted">
                        Photo unavailable
                      </div>
                    )}
                  </div>
                </div>
              ) : null}

              {data.geo_verification?.report ? (
                <AuthenticityBanner
                  authenticity={data.geo_verification.report}
                  label="Citizen Report Evidence"
                />
              ) : null}
              {data.geo_verification?.before ? (
                <AuthenticityBanner
                  authenticity={data.geo_verification.before}
                  label="Contractor BEFORE Evidence"
                />
              ) : null}
              {data.geo_verification?.after ? (
                <AuthenticityBanner
                  authenticity={data.geo_verification.after}
                  label="Contractor AFTER Evidence"
                />
              ) : null}
            </CardContent>
          </Card>

          {data.latest_ai ? (
            <AiResultCard assessment={data.latest_ai} />
          ) : data.status === "EVIDENCE_SUBMITTED" ? (
            <AiPendingCard />
          ) : null}
        </div>

        {/* Right column: Progress stepper, Citizen feedback, Officer decision */}
        <div className="space-y-5 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Verification Progress</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="relative space-y-4">
                {data.timeline.map((entry, idx) => (
                  <li
                    key={`${entry.step}-${idx}`}
                    className="relative flex items-start gap-3 animate-fade-up"
                    style={{ animationDelay: `${idx * 40}ms` }}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border",
                        entry.status === "DONE"
                          ? "border-primary bg-primary text-white"
                          : entry.status === "CURRENT"
                            ? "border-primary bg-primary-soft text-primary ring-4 ring-primary/15"
                            : "border-border-strong bg-surface text-foreground-muted",
                      )}
                    >
                      {entry.status === "DONE" ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <Clock className="h-3 w-3" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          "text-sm leading-tight",
                          entry.status === "CURRENT"
                            ? "font-bold text-primary"
                            : entry.status === "DONE"
                              ? "font-semibold text-foreground"
                              : "text-foreground-muted",
                        )}
                      >
                        {entry.step}
                      </p>
                      {entry.at ? (
                        <p className="mt-0.5 text-[11px] tabular-nums text-foreground-muted">
                          {formatTimestamp(entry.at)}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>

          {data.status === "AWAITING_CITIZEN" ? (
            <Card className="border-status-amber-border border-l-4 border-l-status-amber-accent">
              <CardHeader>
                <CardTitle className="text-base text-status-amber-fg">
                  Awaiting your confirmation
                </CardTitle>
                <p className="text-xs leading-relaxed text-foreground-secondary">
                  Let the ward officer know if the repair fixed your issue. Your
                  reply informs the officer’s final closure decision.
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold uppercase tracking-wider text-foreground-secondary">
                    Repair quality rating
                  </span>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => {
                          setQualityRating(star);
                          setRatingTouched(true);
                        }}
                        aria-label={`Rate ${star} stars`}
                        className="cursor-pointer rounded-lg p-1 transition-transform hover:scale-110"
                      >
                        <Star
                          className={cn(
                            "h-5 w-5",
                            star <= qualityRating
                              ? "fill-amber-400 text-amber-500"
                              : "text-border-strong",
                          )}
                        />
                      </button>
                    ))}
                    <span className="ml-2 text-xs font-medium text-foreground-secondary">
                      {qualityRating} / 5
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="citizen-comment"
                    className="block text-xs font-semibold uppercase tracking-wider text-foreground-secondary"
                  >
                    Optional note
                  </label>
                  <textarea
                    id="citizen-comment"
                    rows={2}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Share any details for the ward officer..."
                    className="w-full rounded-xl border border-border-strong bg-surface p-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                  />
                </div>

                <div className="grid gap-2">
                  {RESPONSE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={!isOnline}
                      onClick={() => {
                        setConfirmChoice(opt.value);
                        if (!ratingTouched) {
                          setQualityRating(
                            opt.value === "FIXED"
                              ? 5
                              : opt.value === "PARTIALLY_FIXED"
                                ? 3
                                : 1,
                          );
                        }
                      }}
                      className={cn(
                        "min-h-[46px] rounded-xl border px-4 text-sm font-semibold transition-transform active:scale-[0.98] disabled:opacity-50 cursor-pointer",
                        opt.tone,
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {responseError ? (
                  <p className="text-xs font-medium text-status-red-fg">
                    {responseError}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ) : justResponded ? (
            <Card className="border-status-teal-border bg-status-teal-bg/40">
              <CardContent className="p-5 text-sm text-status-teal-fg">
                <p className="font-semibold">Thank you for your feedback.</p>
                <p className="mt-1 text-xs">
                  The ward officer will review the evidence and your response
                  before issuing the final decision.
                </p>
              </CardContent>
            </Card>
          ) : data.citizen_response &&
            data.citizen_response !== "AWAITING_RESPONSE" ? (
            <Card>
              <CardContent className="p-4 text-sm">
                <span className="text-foreground-secondary">Your response: </span>
                <span className="font-semibold text-foreground">
                  {data.citizen_response.replaceAll("_", " ")}
                </span>
              </CardContent>
            </Card>
          ) : null}

          {data.nearby_verification ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">
                  {t("nearbyConsensusLabel")} ({data.nearby_verification.total_count})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <div className="grid grid-cols-3 gap-2 text-center font-semibold">
                  <div className="rounded-lg bg-status-green-bg px-2 py-1 text-status-green-fg">
                    {t("fixedBtn")}: {data.nearby_verification.fixed_count}
                  </div>
                  <div className="rounded-lg bg-status-amber-bg px-2 py-1 text-status-amber-fg">
                    {t("partialBtn")}: {data.nearby_verification.partially_fixed_count}
                  </div>
                  <div className="rounded-lg bg-status-red-bg px-2 py-1 text-status-red-fg">
                    {t("notFixedBtn")}: {data.nearby_verification.not_fixed_count}
                  </div>
                </div>
                {data.nearby_verification.recent_comments.slice(0, 3).map((rc, idx) => (
                  <div
                    key={`${rc.created_at}-${idx}`}
                    className="rounded-lg border border-border bg-background/60 p-2"
                  >
                    <span className="font-semibold text-foreground">
                      {rc.response.replaceAll("_", " ")}
                      {typeof rc.distance_meters === "number" ? ` (${rc.distance_meters}m)` : ""}
                    </span>
                    {rc.comment ? (
                      <p className="mt-0.5 text-foreground-secondary">{rc.comment}</p>
                    ) : null}
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {data.latest_decision ? (
            <Card className="border-l-4 border-l-status-teal-accent">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Officer Decision</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 text-sm">
                <p className="font-bold text-foreground">
                  {data.latest_decision.decision.replaceAll("_", " ")}
                </p>
                <p className="text-foreground-secondary">
                  {data.latest_decision.reason}
                </p>
                <p className="text-xs tabular-nums text-foreground-muted">
                  {formatTimestamp(data.latest_decision.created_at)}
                </p>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>

      <AuditTimeline complaintId={data.id} defaultCollapsed />

      <p className="text-center text-xs text-foreground-muted">
        If you disagree with the final outcome, you may escalate using the
        official municipal grievance or appeal route.
      </p>

      <ConfirmDialog
        open={Boolean(confirmChoice)}
        title="Confirm Repair Response"
        description={
          confirmChoice
            ? `Send "${RESPONSE_OPTIONS.find((o) => o.value === confirmChoice)?.label ?? confirmChoice}" (${qualityRating}/5 ★) to the ward officer? This step updates the permanent audit trail.`
            : ""
        }
        confirmLabel="Confirm & send"
        cancelLabel="Cancel"
        tone={
          confirmChoice === "NOT_FIXED"
            ? "danger"
            : confirmChoice === "PARTIALLY_FIXED"
              ? "warning"
              : "success"
        }
        busy={sending}
        onConfirm={() => void handleConfirmResponse()}
        onCancel={() => setConfirmChoice(null)}
      />

      {lightboxUrl ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxUrl.label}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 sm:p-4 backdrop-blur-xs"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="relative w-full max-w-4xl overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <span className="text-sm font-semibold text-foreground">
                {lightboxUrl.label}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setLightboxUrl(null)}
              >
                <X className="h-4 w-4" aria-hidden="true" />
                Close
              </Button>
            </div>
            <img
              src={lightboxUrl.url}
              alt={lightboxUrl.label}
              className="max-h-[75vh] w-full bg-slate-950 object-contain"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
