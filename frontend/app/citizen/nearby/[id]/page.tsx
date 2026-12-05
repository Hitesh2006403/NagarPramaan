"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Star,
  Users,
} from "lucide-react";
import useSWR from "swr";
import { AiResultCard } from "@/components/ai/AiResultCard";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useI18n } from "@/components/shared/LanguageProvider";
import { PageHeader } from "@/components/shared/PageHeader";
import {
  DepartmentBadge,
  PriorityChip,
} from "@/components/shared/PriorityDepartmentChips";
import { Skeleton } from "@/components/shared/Skeleton";
import { StatusChip } from "@/components/shared/StatusChip";
import { useToast } from "@/components/shared/Toast";
import { VoiceReadAloudButton } from "@/components/voice/VoiceReadAloudButton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ApiError,
  getNearbyComplaintDetail,
  submitNearbyVerification,
} from "@/lib/client/api";
import { type CitizenResponseInput } from "@/lib/client/contract";
import { formatComplaintId, formatTimestamp } from "@/lib/client/format";
import { useOnlineStatus } from "@/lib/client/use-online";
import { useWards } from "@/lib/client/use-wards";
import {
  DEPARTMENT_LABELS_I18N,
  getCategoryDisplayLabel,
  STATUS_LABELS_I18N,
} from "@/lib/i18n/translations";
import { cn } from "@/lib/utils";

export default function NearbyRepairVerificationPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();
  const { getWardName } = useWards();
  const { lang, t } = useI18n();

  const { data, error, isLoading, mutate } = useSWR(
    id ? ["complaints.nearby.detail", id] : null,
    ([, cid]) => getNearbyComplaintDetail(cid),
  );

  const [choice, setChoice] = React.useState<CitizenResponseInput | null>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [qualityRating, setQualityRating] = React.useState<number>(5);
  const [comment, setComment] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [submitErr, setSubmitErr] = React.useState<string | null>(null);

  const executeVerification = async () => {
    if (!choice || !data) return;
    setSubmitting(true);
    setSubmitErr(null);

    let coords: { latitude?: number; longitude?: number } = {};
    if (typeof navigator !== "undefined" && navigator.geolocation) {
      coords = await new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            resolve({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
            }),
          () => resolve({}),
          { enableHighAccuracy: true, timeout: 2500, maximumAge: 60000 },
        );
      });
    }

    try {
      await submitNearbyVerification({
        complaint_id: data.id,
        response: choice,
        quality_rating: qualityRating,
        comment: comment.trim() || undefined,
        ...coords,
      });
      setConfirmOpen(false);
      setChoice(null);
      setComment("");
      showToast({
        title:
          lang === "kn"
            ? "ಸ್ವತಂತ್ರ ಪರಿಶೀಲನೆ ದಾಖಲಾಗಿದೆ"
            : "Independent verification recorded",
        tone: "success",
      });
      await mutate();
    } catch (err) {
      setSubmitErr(
        err instanceof Error ? err.message : "Could not submit verification.",
      );
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!choice || !data) return;
    setConfirmOpen(true);
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (error || !data) {
    const isDenied =
      error instanceof ApiError && (error.status === 403 || error.status === 404);
    return (
      <Card className="mx-auto max-w-lg border-status-red-border">
        <CardContent className="space-y-4 p-6 text-center">
          <p className="font-heading text-base font-semibold text-foreground">
            {isDenied
              ? "Repair verification unavailable"
              : "Could not load repair details"}
          </p>
          <p className="text-sm text-foreground-secondary">
            {error?.message ?? "Complaint not found"}
          </p>
          <div className="flex justify-center gap-3">
            {!isDenied ? (
              <Button variant="outline" size="sm" onClick={() => void mutate()}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {t("retry")}
              </Button>
            ) : null}
            <Link
              href="/citizen/dashboard"
              className="inline-flex h-9 items-center rounded-xl bg-primary px-4 text-xs font-semibold text-white"
            >
              {t("backToMyComplaints")}
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  const photoCards = [
    { label: lang === "kn" ? "ವರದಿಯಾದ ಸಮಸ್ಯೆ" : "Reported Problem", url: data.photo_url },
    { label: lang === "kn" ? "ದುರಸ್ತಿಗೂ ಮೊದಲು (BEFORE)" : "Before Repair", url: data.before_photo_url ?? "" },
    { label: lang === "kn" ? "ದುರಸ್ತಿ ನಂತರ (AFTER)" : "After Repair", url: data.after_photo_url ?? "" },
  ].filter((p) => Boolean(p.url));

  const deptKn = data.department
    ? DEPARTMENT_LABELS_I18N.kn[data.department]
    : "ವಾರ್ಡ್ ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ";
  const statusKn =
    (STATUS_LABELS_I18N.kn as Record<string, string | undefined>)[data.status] ??
    data.status;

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
          textKn={`ಹತ್ತಿರದ ದುರಸ್ತಿ ${formatComplaintId(data.id)}: ${data.title}. ಇಲಾಖೆ: ${deptKn}. ಸ್ಥಿತಿ: ${statusKn}.`}
          textEn={`Nearby repair ${formatComplaintId(data.id)}: ${data.title}. Department: ${data.department ?? "Review"}. Status: ${data.status}.`}
        />
      </div>

      <PageHeader
        eyebrow={t("independentVerifyTitle")}
        title={data.title}
        description={`${formatComplaintId(data.id)} · ${getCategoryDisplayLabel(data.category, lang)} · ${data.area_name ?? getWardName(data.ward_id)}`}
        badge={<StatusChip status={data.status} />}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Photos + Description */}
        <div className="space-y-5 lg:col-span-7">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("reportedDescription")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm leading-relaxed text-foreground">
                {data.description}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <DepartmentBadge department={data.department} />
                <PriorityChip priority={data.priority} voteCount={data.vote_count} />
                {typeof data.distance_meters === "number" ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-[11px] font-medium text-foreground-secondary">
                    <MapPin className="h-3 w-3 text-primary" aria-hidden="true" />
                    {data.distance_meters} m away
                  </span>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("evidencePhotosVerification")}</CardTitle>
            </CardHeader>
            <CardContent>
              {photoCards.length === 0 ? (
                <p className="text-sm text-foreground-muted">{t("photoUnavailable")}</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {photoCards.map((p) => (
                    <div
                      key={p.label}
                      className="overflow-hidden rounded-xl border border-border bg-muted"
                    >
                      <img
                        src={p.url}
                        alt={p.label}
                        className="h-52 w-full object-cover"
                      />
                      <p className="bg-surface px-3 py-2 text-xs font-semibold text-foreground">
                        {p.label}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {data.latest_ai ? <AiResultCard assessment={data.latest_ai} /> : null}
        </div>

        {/* Right: Community Consensus & Verification Action */}
        <div className="space-y-5 lg:col-span-5">
          <Card className="border-t-4 border-t-primary">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4.5 w-4.5 text-primary" aria-hidden="true" />
                {t("independentVerifyTitle")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs leading-relaxed text-foreground-secondary">
                {t("independentVerifyDesc")}
              </p>

              {data.is_owner ? (
                <div className="rounded-xl border border-border bg-muted/50 p-3.5 text-xs text-foreground-secondary">
                  You submitted this complaint. Use{" "}
                  <Link
                    href={`/citizen/complaints/${data.id}`}
                    className="font-semibold text-primary underline"
                  >
                    your primary tracker page
                  </Link>{" "}
                  to confirm or dispute.
                </div>
              ) : data.already_verified_this_round && data.my_nearby_response ? (
                <div
                  data-testid="nearby-already-verified"
                  className="flex items-start gap-2.5 rounded-xl border border-status-green-border bg-status-green-bg p-3.5 text-xs text-status-green-fg"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="font-bold">{t("verifiedAlreadyBadge")}</p>
                    <p className="mt-0.5">
                      Recorded response: <strong>{data.my_nearby_response.replaceAll("_", " ")}</strong>
                    </p>
                  </div>
                </div>
              ) : !data.can_nearby_verify ? (
                <div className="rounded-xl border border-border bg-muted/50 p-3.5 text-xs text-foreground-secondary">
                  {!data.eligible_to_verify
                    ? "Only registered citizens within 3 km or this ward can verify this repair."
                    : "Nearby verification is open only after AFTER repair evidence is submitted and before final closure."}
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {(
                      [
                        {
                          value: "FIXED" as const,
                          label: t("fixedBtn"),
                          cls: "border-status-green-border bg-status-green-bg text-status-green-fg",
                        },
                        {
                          value: "PARTIALLY_FIXED" as const,
                          label: t("partialBtn"),
                          cls: "border-status-amber-border bg-status-amber-bg text-status-amber-fg",
                        },
                        {
                          value: "NOT_FIXED" as const,
                          label: t("notFixedBtn"),
                          cls: "border-status-red-border bg-status-red-bg text-status-red-fg",
                        },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        data-testid={`nearby-choice-${opt.value}`}
                        onClick={() => setChoice(opt.value)}
                        className={cn(
                          "cursor-pointer rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all",
                          choice === opt.value
                            ? cn(opt.cls, "ring-2 ring-primary")
                            : "border-border-strong bg-surface text-foreground hover:bg-muted",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-xs font-semibold uppercase tracking-wider text-foreground-secondary">
                      {t("qualityRatingLabel")}
                    </span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setQualityRating(star)}
                          aria-label={`${star} stars`}
                          className="cursor-pointer rounded-md p-1 hover:bg-muted"
                        >
                          <Star
                            className={cn(
                              "h-5 w-5",
                              star <= qualityRating
                                ? "fill-amber-400 text-amber-500"
                                : "text-slate-300",
                            )}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="nearby-verify-comment"
                      className="block text-xs font-semibold uppercase tracking-wider text-foreground-secondary"
                    >
                      Observation notes (optional)
                    </label>
                    <textarea
                      id="nearby-verify-comment"
                      rows={2}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Describe actual road/drainage/site condition after repair..."
                      className="w-full rounded-xl border border-border-strong bg-surface p-3 text-sm text-foreground"
                    />
                  </div>

                  {submitErr ? (
                    <p
                      role="alert"
                      className="rounded-xl border border-status-red-border bg-status-red-bg px-3 py-2 text-xs text-status-red-fg"
                    >
                      {submitErr}
                    </p>
                  ) : null}

                  <Button
                    type="submit"
                    disabled={!choice || submitting || !isOnline}
                    data-testid="submit-nearby-verify-btn"
                    className="w-full"
                  >
                    {submitting ? "Submitting..." : t("submitVerification")}
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                {t("nearbyConsensusLabel")} ({data.nearby_verification?.total_count ?? 0})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {!data.nearby_verification ? (
                <p className="text-xs text-foreground-muted">
                  No independent nearby citizen responses recorded yet for this repair round.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-lg bg-status-green-bg px-2 py-1.5 text-status-green-fg">
                      <p className="font-bold tabular-nums">{data.nearby_verification.fixed_count}</p>
                      <p className="text-[10px]">{t("fixedBtn")}</p>
                    </div>
                    <div className="rounded-lg bg-status-amber-bg px-2 py-1.5 text-status-amber-fg">
                      <p className="font-bold tabular-nums">{data.nearby_verification.partially_fixed_count}</p>
                      <p className="text-[10px]">{t("partialBtn")}</p>
                    </div>
                    <div className="rounded-lg bg-status-red-bg px-2 py-1.5 text-status-red-fg">
                      <p className="font-bold tabular-nums">{data.nearby_verification.not_fixed_count}</p>
                      <p className="text-[10px]">{t("notFixedBtn")}</p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {data.nearby_verification.recent_comments.map((rc, i) => (
                      <div
                        key={`${rc.created_at}-${i}`}
                        className="rounded-lg border border-border bg-background/70 p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">
                            {rc.response.replaceAll("_", " ")}
                            {typeof rc.quality_rating === "number" ? ` · ${rc.quality_rating}★` : ""}
                          </span>
                          <span className="text-[10px] text-foreground-muted">
                            {typeof rc.distance_meters === "number"
                              ? `${rc.distance_meters}m · `
                              : ""}
                            {formatTimestamp(rc.created_at)}
                          </span>
                        </div>
                        {rc.comment ? (
                          <p className="mt-1 text-foreground-secondary">{rc.comment}</p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={
          lang === "kn"
            ? "ಸ್ವತಂತ್ರ ಪರಿಶೀಲನೆಯನ್ನು ದೃಢೀಕರಿಸಿ"
            : "Confirm Independent Repair Verification"
        }
        description={
          choice
            ? `Submit "${choice.replaceAll("_", " ")}" (${qualityRating}/5 ★) for ${formatComplaintId(data.id)}? Ward officers and performance ratings will record your response.`
            : ""
        }
        confirmLabel={t("submitVerification")}
        cancelLabel={t("back")}
        tone={choice === "NOT_FIXED" ? "danger" : choice === "PARTIALLY_FIXED" ? "warning" : "primary"}
        busy={submitting}
        onConfirm={() => void executeVerification()}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
