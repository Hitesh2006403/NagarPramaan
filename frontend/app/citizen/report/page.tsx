"use client";

import * as React from "react";
import Link from "next/link";
import {
  Camera,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { useSWRConfig } from "swr";
import { z } from "zod";
import { AuthenticityBanner } from "@/components/evidence/AuthenticityBanner";
import { useI18n } from "@/components/shared/LanguageProvider";
import { PageHeader } from "@/components/shared/PageHeader";
import { DepartmentBadge, PriorityChip } from "@/components/shared/PriorityDepartmentChips";
import { useToast } from "@/components/shared/Toast";
import { KannadaVoiceAssistant } from "@/components/voice/KannadaVoiceAssistant";
import { VoiceReadAloudButton } from "@/components/voice/VoiceReadAloudButton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { createComplaint } from "@/lib/client/api";
import {
  acquireFreshGpsFix,
  type CameraErrorInfo,
  type CapturedFrame,
  captureVideoFrameToJpeg,
  classifyCameraError,
  formatGeoCoordinates,
  type GpsFix,
  type GpsTrackerStatus,
  lookupAreaName,
  openRearCameraStream,
  stopMediaStream,
  watchGpsTracker,
} from "@/lib/client/camera";
import {
  COMPLAINT_CATEGORIES,
  CONSENT_VERSION,
} from "@/lib/client/constants";
import type { CreateComplaintResponse, EvidenceAuthenticity } from "@/lib/client/contract";
import { formatComplaintId } from "@/lib/client/format";
import { CATEGORY_LABELS_I18N, DEPARTMENT_LABELS_I18N, getCategoryDisplayLabel } from "@/lib/i18n/translations";
import { useOnlineStatus } from "@/lib/client/use-online";
import { useWards } from "@/lib/client/use-wards";
import { cn } from "@/lib/utils";

const ReportFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(5, "Title must be at least 5 characters.")
    .max(120, "Title must be 120 characters or fewer."),
  description: z
    .string()
    .trim()
    .min(10, "Please describe the problem in at least 10 characters.")
    .max(1000, "Description must be 1000 characters or fewer."),
  category: z.string().optional(),
  ward_id: z.string().optional(),
});

export default function CitizenReportPage() {
  const { mutate } = useSWRConfig();
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();
  const { wards, getWardName } = useWards();
  const { lang, t } = useI18n();

  const [step, setStep] = React.useState<1 | 2>(1);
  const [consentChecked, setConsentChecked] = React.useState(false);

  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState<string>("AUTO");
  const [wardId, setWardId] = React.useState<string>("");

  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const [cameraOpen, setCameraOpen] = React.useState(false);
  const [streamReady, setStreamReady] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<CameraErrorInfo | null>(
    null,
  );
  const [captured, setCaptured] = React.useState<CapturedFrame | null>(null);

  const [gpsFix, setGpsFix] = React.useState<GpsFix | null>(null);
  const [gpsStatus, setGpsStatus] = React.useState<GpsTrackerStatus>("acquiring");

  const [fieldError, setFieldError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [createdId, setCreatedId] = React.useState<string | null>(null);
  const [createdMeta, setCreatedMeta] = React.useState<CreateComplaintResponse | null>(null);
  const [createdAuthenticity, setCreatedAuthenticity] =
    React.useState<EvidenceAuthenticity | null>(null);

  const startLiveCamera = React.useCallback(async () => {
    setCameraOpen(true);
    setCameraError(null);
    setStreamReady(false);
    stopMediaStream(streamRef.current);
    streamRef.current = null;

    try {
      const stream = await openRearCameraStream();
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setStreamReady(true);
    } catch (err) {
      setCameraError(classifyCameraError(err));
    }
  }, []);

  React.useEffect(() => {
    if (step !== 2 || createdId) return;

    const stopWatch = watchGpsTracker(
      (fix) => setGpsFix(fix),
      (status) => {
        setGpsStatus(status);
        if (status === "unavailable") {
          setGpsFix(null);
        }
      },
    );

    return () => {
      stopWatch();
    };
  }, [step, createdId]);

  React.useEffect(() => {
    return () => {
      stopMediaStream(streamRef.current);
      streamRef.current = null;
      if (captured?.previewUrl) {
        URL.revokeObjectURL(captured.previewUrl);
      }
    };
  }, [captured]);

  const handleCapturePhoto = async () => {
    if (!videoRef.current) return;
    setFieldError(null);
    try {
      let resolvedFix = gpsFix;
      if (!resolvedFix) {
        resolvedFix = await acquireFreshGpsFix();
        if (resolvedFix) setGpsFix(resolvedFix);
      } else if (!resolvedFix.areaName) {
        const areaName = await lookupAreaName(
          resolvedFix.latitude,
          resolvedFix.longitude,
        );
        if (areaName) {
          resolvedFix = { ...resolvedFix, areaName };
          setGpsFix(resolvedFix);
        }
      }

      const frame = await captureVideoFrameToJpeg(videoRef.current, 1600, 0.85, {
        roleLabel: "Citizen",
        captureLabel: "REPORT",
        wardName: wardId ? getWardName(wardId) : null,
        gpsFix: resolvedFix,
      });
      stopMediaStream(streamRef.current);
      streamRef.current = null;
      setStreamReady(false);
      setCameraOpen(false);
      setCaptured(frame);
    } catch (err) {
      setFieldError(
        err instanceof Error ? err.message : "Could not capture camera photo.",
      );
    }
  };

  const handleRetakePhoto = () => {
    if (captured?.previewUrl) {
      URL.revokeObjectURL(captured.previewUrl);
    }
    setCaptured(null);
    void startLiveCamera();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldError(null);
    setSubmitError(null);

    const parsed = ReportFormSchema.safeParse({
      title,
      description,
      category,
      ward_id: wardId,
    });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? "Please check your inputs.");
      return;
    }
    if (!captured) {
      setFieldError(
        "Please take a live camera photo of the issue (gallery uploads are disabled).",
      );
      return;
    }

    setSubmitting(true);
    try {
      const photoFile = new File([captured.blob], "citizen-report.jpg", {
        type: "image/jpeg",
      });
      const formData = new FormData();
      formData.append("title", parsed.data.title);
      formData.append("description", parsed.data.description);
      formData.append("category", category || "AUTO");
      if (wardId) {
        formData.append("ward_id", wardId);
      }
      formData.append("ai_classify", "true");
      formData.append("consent_version", CONSENT_VERSION);
      formData.append("photo", photoFile);
      formData.append("captured_at", captured.capturedAt);
      formData.append("capture_source", "LIVE_CAMERA");

      const activeFix = captured.gpsFix ?? gpsFix;
      if (activeFix) {
        formData.append("latitude", String(activeFix.latitude));
        formData.append("longitude", String(activeFix.longitude));
        formData.append("gps_accuracy", String(activeFix.accuracy));
      }

      const res = await createComplaint(formData);
      await mutate("complaints.list");
      await mutate("complaints.nearby");
      setCreatedId(res.id);
      setCreatedMeta(res);
      setCreatedAuthenticity(res.authenticity ?? null);
      showToast({
        title:
          res.authenticity?.verification_status === "SUSPICIOUS"
            ? "Complaint submitted — Flagged as Suspicious"
            : "Geo-tagged complaint submitted",
        description: `Reference ${formatComplaintId(res.id)}`,
        tone:
          res.authenticity?.verification_status === "SUSPICIOUS"
            ? "error"
            : "success",
      });
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not submit your complaint.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (createdId) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <Card className="border-t-4 border-t-status-green-accent">
          <CardContent className="flex flex-col items-center p-8 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-status-green-bg text-status-green-fg">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="font-heading text-2xl font-bold text-foreground">
              {t("complaintSubmitted")}
            </h1>
            <p className="mt-1.5 text-sm text-foreground-secondary">
              {lang === "kn" ? "ನಿಮ್ಮ ದೂರು ಸಂಖ್ಯೆ" : "Your tracking reference is"}{" "}
              <span className="rounded-md bg-muted px-2 py-0.5 font-mono font-bold text-foreground">
                {formatComplaintId(createdId)}
              </span>
            </p>
            {createdMeta ? (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {createdMeta.category ? (
                  <span className="rounded-md bg-muted px-2.5 py-1 text-xs font-semibold text-foreground">
                    {lang === "kn" ? "ವರ್ಗ" : "Category"}:{" "}
                    {(CATEGORY_LABELS_I18N[lang] as Record<string, string | undefined>)[
                      createdMeta.category
                    ] ?? createdMeta.category}
                  </span>
                ) : null}
                <DepartmentBadge
                  department={createdMeta.department}
                  needsManualReview={createdMeta.needs_manual_review}
                />
                {createdMeta.ward_id ? (
                  <span className="rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground-secondary">
                    {getWardName(createdMeta.ward_id)}
                  </span>
                ) : null}
                <PriorityChip priority={createdMeta.priority} voteCount={createdMeta.vote_count} />
              </div>
            ) : null}
            <div className="mt-5">
              <VoiceReadAloudButton
                textKn={`ನಿಮ್ಮ ದೂರು ${formatComplaintId(createdId)} ಯಶಸ್ವಿಯಾಗಿ ದಾಖಲಾಗಿದೆ. ಸಂಬಂಧಿತ ಇಲಾಖೆ: ${createdMeta?.department ? DEPARTMENT_LABELS_I18N.kn[createdMeta.department] : "ವಾರ್ಡ್ ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ"}.`}
                textEn={`Complaint ${formatComplaintId(createdId)} filed successfully and routed to ${createdMeta?.department ?? "review"}.`}
              />
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href={`/citizen/complaints/${createdId}`}
                className="inline-flex h-10.5 items-center rounded-xl bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-hover"
              >
                {t("trackProgress")}
              </Link>
              <Link
                href="/citizen/dashboard"
                className="inline-flex h-10.5 items-center rounded-xl border border-border-strong bg-surface px-5 text-sm font-semibold text-foreground hover:bg-muted"
              >
                {t("navCitizenComplaints")}
              </Link>
            </div>
          </CardContent>
        </Card>

        {createdAuthenticity ? (
          <AuthenticityBanner
            authenticity={createdAuthenticity}
            label="Photo Verification Status"
          />
        ) : null}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        eyebrow={t("reportEyebrow")}
        title={t("reportTitle")}
        description={t("reportDesc")}
      />

      {/* Clean 2-step stepper */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-border bg-surface p-2">
        {[
          { num: 1 as const, label: t("stepPrivacy") },
          { num: 2 as const, label: t("stepCameraDetails") },
        ].map((item) => {
          const active = step === item.num;
          const completed = step > item.num;
          return (
            <div
              key={item.num}
              className={cn(
                "flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-colors",
                active
                  ? "bg-primary-soft text-primary"
                  : completed
                    ? "bg-status-green-bg/60 text-status-green-fg"
                    : "text-foreground-muted",
              )}
            >
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                  active
                    ? "bg-primary text-white"
                    : completed
                      ? "bg-status-green-accent text-white"
                      : "bg-muted text-foreground-muted",
                )}
              >
                {completed ? "✓" : item.num}
              </span>
              <span className="truncate">{item.label}</span>
            </div>
          );
        })}
      </div>

      {step === 1 ? (
        <Card>
          <CardContent className="space-y-5 p-6 sm:p-7">
            <div className="flex items-center gap-2.5 text-sm font-bold text-foreground">
              <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
              <span>{t("howVerificationWorks")}</span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {[
                {
                  title: "Live camera capture only",
                  body: "Gallery uploads are disabled so all reports represent real on-site conditions.",
                },
                {
                  title: "Automatic GPS geo-tagging",
                  body: "Your browser coordinates and accuracy radius are captured at shutter time.",
                },
                {
                  title: "Hash & timestamp proof",
                  body: "Server receipt time, SHA-256 hash, and perceptual hash prevent duplicate reuse.",
                },
                {
                  title: "Data & privacy rights",
                  body: "Media is stored privately and visible only to you, your ward officer, and assigned contractor.",
                },
              ].map((card) => (
                <div
                  key={card.title}
                  className="rounded-xl border border-border bg-background/70 p-3.5"
                >
                  <p className="text-xs font-bold text-foreground">{card.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-foreground-secondary">
                    {card.body}
                  </p>
                </div>
              ))}
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-primary/25 bg-primary-soft/40 p-4 text-sm text-foreground">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-primary"
              />
              <span className="text-xs leading-relaxed sm:text-sm">
                {t("consentAcceptText")}
              </span>
            </label>

            <div className="flex justify-end">
              <Button
                type="button"
                disabled={!consentChecked}
                onClick={() => {
                  setStep(2);
                  void startLiveCamera();
                }}
              >
                {t("continueToCamera")}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-6 sm:p-7">
            <form onSubmit={handleSubmit} className="space-y-5">
              <KannadaVoiceAssistant
                onApplyStructured={({ title: nextTitle, description: nextDesc, category: nextCat }) => {
                  setTitle(nextTitle);
                  setDescription(nextDesc);
                  setCategory(nextCat);
                }}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <label
                    htmlFor="issue-title"
                    className="block text-xs font-semibold uppercase tracking-wider text-foreground-secondary"
                  >
                    {t("shortTitleLabel")}
                  </label>
                  <input
                    id="issue-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={t("shortTitlePlaceholder")}
                    maxLength={120}
                    className="h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-2 focus-visible:outline-primary"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label
                    htmlFor="issue-description"
                    className="block text-xs font-semibold uppercase tracking-wider text-foreground-secondary"
                  >
                    {t("descLabel")}
                  </label>
                  <textarea
                    id="issue-description"
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t("descPlaceholder")}
                    maxLength={1000}
                    className="w-full rounded-xl border border-border-strong bg-surface p-3.5 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-2 focus-visible:outline-primary"
                  />
                </div>

                <div className="space-y-2 sm:col-span-2">
                  <span className="block text-xs font-semibold uppercase tracking-wider text-foreground-secondary">
                    {t("categoryLabel")}
                  </span>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <button
                      type="button"
                      onClick={() => setCategory("AUTO")}
                      className={cn(
                        "h-10.5 cursor-pointer rounded-xl border px-3 text-xs font-semibold transition-all",
                        category === "AUTO"
                          ? "border-primary bg-primary text-white shadow-xs"
                          : "border-border-strong bg-surface text-foreground hover:bg-muted",
                      )}
                    >
                      {CATEGORY_LABELS_I18N[lang].AUTO}
                    </button>
                    {COMPLAINT_CATEGORIES.map((cat) => {
                      const selected = category === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCategory(cat)}
                          className={cn(
                            "h-10.5 cursor-pointer rounded-xl border px-3 text-xs font-semibold transition-all",
                            selected
                              ? "border-primary bg-primary text-white shadow-xs"
                              : "border-border-strong bg-surface text-foreground hover:bg-muted",
                          )}
                        >
                          {getCategoryDisplayLabel(cat, lang)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label
                    htmlFor="issue-ward"
                    className="block text-xs font-semibold uppercase tracking-wider text-foreground-secondary"
                  >
                    {t("wardLabel")}
                  </label>
                  <select
                    id="issue-ward"
                    value={wardId}
                    onChange={(e) => setWardId(e.target.value)}
                    className="h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <option value="">{t("autoDetectWardOpt")}</option>
                    {wards.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Live GPS Telemetry Bar */}
              <div className="rounded-xl border border-border bg-background p-3.5 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                    <MapPin
                      className={cn(
                        "h-4 w-4",
                        gpsFix ? "text-status-green-fg" : "text-primary",
                      )}
                      aria-hidden="true"
                    />
                    {gpsFix
                      ? `${gpsFix.areaName ? `${gpsFix.areaName} · ` : "Live GPS Locked: "}${formatGeoCoordinates(gpsFix.latitude, gpsFix.longitude)} (±${gpsFix.accuracy} m)`
                      : gpsStatus === "unavailable"
                        ? "GPS Unavailable — Photo will be marked Pending Review"
                        : "GPS Tracker: Acquiring live coordinates..."}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-foreground-muted">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    Camera-only
                  </span>
                </div>
              </div>

              {/* Live camera capture (Zero file input) */}
              <div className="space-y-3">
                <span className="block text-xs font-semibold uppercase tracking-wider text-foreground-secondary">
                  Live camera evidence
                </span>

                {captured ? (
                  <div className="space-y-3">
                    <div className="overflow-hidden rounded-2xl border border-border bg-slate-950">
                      <img
                        src={captured.previewUrl}
                        alt="Captured geo-tagged complaint preview"
                        className="max-h-[55vh] w-full object-contain"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleRetakePhoto}
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      Retake camera photo
                    </Button>
                  </div>
                ) : cameraError ? (
                  <div className="rounded-2xl border border-status-red-border bg-status-red-bg p-4 text-status-red-fg">
                    <h3 className="font-heading text-sm font-semibold">
                      {cameraError.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed">
                      {cameraError.guidance}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void startLiveCamera()}
                      className="mt-3 bg-surface"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Retry camera
                    </Button>
                  </div>
                ) : cameraOpen ? (
                  <div className="space-y-3">
                    <div className="relative overflow-hidden rounded-2xl border border-border bg-slate-950">
                      <video
                        ref={videoRef}
                        playsInline
                        muted
                        autoPlay
                        className="aspect-[3/4] max-h-[52vh] w-full object-cover sm:aspect-video"
                      />
                      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 rounded-xl bg-slate-900/80 px-3 py-2 text-[11px] font-mono text-white backdrop-blur">
                        <span className="truncate">
                          {gpsFix
                            ? `GEO-TAG · ${gpsFix.areaName ? `${gpsFix.areaName} · ` : ""}${gpsFix.latitude.toFixed(5)}, ${gpsFix.longitude.toFixed(5)} (±${gpsFix.accuracy} m)`
                            : "Acquiring GPS coordinates..."}
                        </span>
                        <span className="h-2 w-2 shrink-0 rounded-full bg-teal-400" aria-hidden="true" />
                      </div>
                    </div>

                    <Button
                      type="button"
                      size="lg"
                      disabled={!streamReady}
                      onClick={handleCapturePhoto}
                      className="w-full"
                    >
                      <Camera className="h-5 w-5" aria-hidden="true" />
                      {streamReady
                        ? "Take Geo-Tagged Photo"
                        : "Starting camera..."}
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={() => void startLiveCamera()}
                    className="w-full border-dashed py-8"
                  >
                    <Camera className="h-5 w-5 text-primary" aria-hidden="true" />
                    Open Camera to Take Photo
                  </Button>
                )}
              </div>

              {fieldError || submitError ? (
                <p
                  role="alert"
                  className="rounded-xl border border-status-red-border bg-status-red-bg px-3.5 py-2.5 text-xs font-medium text-status-red-fg"
                >
                  {fieldError ?? submitError}
                </p>
              ) : null}

              {!isOnline ? (
                <p className="text-xs text-status-red-fg">
                  You are offline. Reconnect to submit this report.
                </p>
              ) : null}

              <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    stopMediaStream(streamRef.current);
                    streamRef.current = null;
                    setCameraOpen(false);
                    setStep(1);
                  }}
                >
                  {t("back")}
                </Button>
                <Button
                  type="submit"
                  disabled={submitting || !isOnline}
                >
                  {submitting ? t("submittingComplaint") : t("submitComplaint")}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
