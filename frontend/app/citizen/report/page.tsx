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
} from "lucide-react";
import { useSWRConfig } from "swr";
import { z } from "zod";
import { AuthenticityBanner } from "@/components/evidence/AuthenticityBanner";
import { PageHeader } from "@/components/shared/PageHeader";
import { useToast } from "@/components/shared/Toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { createComplaint } from "@/lib/client/api";
import {
  type CameraErrorInfo,
  type CapturedFrame,
  captureVideoFrameToJpeg,
  classifyCameraError,
  formatGeoCoordinates,
  type GpsFix,
  type GpsTrackerStatus,
  openRearCameraStream,
  stopMediaStream,
  watchGpsTracker,
} from "@/lib/client/camera";
import {
  COMPLAINT_CATEGORIES,
  CONSENT_VERSION,
} from "@/lib/client/constants";
import type { EvidenceAuthenticity } from "@/lib/client/contract";
import { formatComplaintId } from "@/lib/client/format";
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
  category: z.string().min(1, "Please choose a category."),
  ward_id: z.string().min(1, "Please select a ward."),
});

export default function CitizenReportPage() {
  const { mutate } = useSWRConfig();
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();
  const { wards, getWardName } = useWards();

  const [step, setStep] = React.useState<1 | 2>(1);
  const [consentChecked, setConsentChecked] = React.useState(false);

  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState<string>("");
  const [wardId, setWardId] = React.useState<string>("");

  // Camera-only capture + Live GPS tracker state (no gallery file upload)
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

  // Watch live GPS coordinates automatically once Citizen moves to Step 2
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
      const frame = await captureVideoFrameToJpeg(videoRef.current, 1600, 0.85, {
        roleLabel: "Citizen",
        captureLabel: "REPORT",
        wardName: wardId ? getWardName(wardId) : null,
        gpsFix,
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
      setFieldError("Please take a live camera photo of the issue (gallery uploads are disabled).");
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
      formData.append("category", parsed.data.category);
      formData.append("ward_id", parsed.data.ward_id);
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
      setCreatedId(res.id);
      setCreatedAuthenticity(res.authenticity ?? null);
      showToast({
        title:
          res.authenticity?.verification_status === "SUSPICIOUS"
            ? "Complaint submitted — Flagged as Suspicious"
            : "Geo-tagged complaint submitted",
        description: `Reference ${formatComplaintId(res.id)}`,
        tone: res.authenticity?.verification_status === "SUSPICIOUS" ? "error" : "success",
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
      <div className="mx-auto max-w-xl space-y-4">
        <Card>
          <CardContent className="flex flex-col items-center p-8 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-status-teal-bg text-status-teal-fg">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="font-heading text-xl font-bold text-foreground">
              Complaint filed
            </h1>
            <p className="mt-1 text-sm text-foreground-secondary">
              Your reference ID is{" "}
              <span className="font-mono font-semibold text-foreground">
                {formatComplaintId(createdId)}
              </span>
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href={`/citizen/complaints/${createdId}`}
                className="inline-flex h-11 items-center rounded-xl bg-primary px-5 text-sm font-semibold text-white"
              >
                Track status
              </Link>
              <Link
                href="/citizen/dashboard"
                className="inline-flex h-11 items-center rounded-xl border border-border-strong bg-surface px-5 text-sm font-semibold text-foreground"
              >
                My complaints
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
    <div className="mx-auto max-w-xl space-y-6">
      <PageHeader
        title="Report an Issue"
        description={
          step === 1
            ? "Step 1 of 2 — Live camera & GPS verification"
            : "Step 2 of 2 — Take a geo-tagged camera photo"
        }
      />

      {step === 1 ? (
        <Card>
          <CardContent className="space-y-5 p-6">
            <ul className="space-y-3 text-sm leading-relaxed text-foreground-secondary">
              <li>
                <strong className="font-semibold text-foreground">
                  Live camera capture only:
                </strong>{" "}
                To prevent reused or doctored gallery photos, issues must be captured directly from your camera with no gallery upload option.
              </li>
              <li>
                <strong className="font-semibold text-foreground">
                  Automatic GPS geo-tagging:
                </strong>{" "}
                Your live GPS coordinates and capture timestamp are stamped onto the photo and verified by AI authenticity checks against fake GPS overlays.
              </li>
              <li>
                <strong className="font-semibold text-foreground">
                  Who can see this:
                </strong>{" "}
                Your geo-tagged photo and report are visible to the ward officer, the assigned contractor, and the automated advisory inspection.
              </li>
              <li>
                <strong className="font-semibold text-foreground">
                  Requesting deletion:
                </strong>{" "}
                Contact your ward office with your complaint reference ID to ask for removal of uploaded media.
              </li>
            </ul>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background p-4 text-sm text-foreground">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-primary"
              />
              <span>
                I agree to capture a live camera photo with GPS geo-tag metadata for civic verification.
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
                Continue to camera
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-6">
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-1.5">
                <label
                  htmlFor="issue-title"
                  className="block text-sm font-medium text-foreground"
                >
                  Short title
                </label>
                <input
                  id="issue-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Deep pothole near bus stop"
                  maxLength={120}
                  className="h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-2 focus-visible:outline-primary"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="issue-description"
                  className="block text-sm font-medium text-foreground"
                >
                  Description
                </label>
                <textarea
                  id="issue-description"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the problem and landmark nearby..."
                  maxLength={1000}
                  className="w-full rounded-xl border border-border-strong bg-surface p-3.5 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-2 focus-visible:outline-primary"
                />
              </div>

              <div className="space-y-2">
                <span className="block text-sm font-medium text-foreground">
                  Category
                </span>
                <div className="flex flex-wrap gap-2">
                  {COMPLAINT_CATEGORIES.map((cat) => {
                    const selected = category === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={cn(
                          "min-h-[44px] rounded-xl border px-4 text-sm font-medium transition-colors cursor-pointer",
                          selected
                            ? "border-primary bg-primary text-white"
                            : "border-border-strong bg-surface text-foreground hover:bg-muted",
                        )}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="issue-ward"
                  className="block text-sm font-medium text-foreground"
                >
                  Ward
                </label>
                <select
                  id="issue-ward"
                  value={wardId}
                  onChange={(e) => setWardId(e.target.value)}
                  className="h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <option value="">Select a ward</option>
                  {wards.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Live GPS Tracker status bar */}
              <div className="rounded-xl border border-border bg-background p-3.5 space-y-1.5">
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
                      ? `Live GPS Locked: ${formatGeoCoordinates(gpsFix.latitude, gpsFix.longitude)} (±${gpsFix.accuracy} m)`
                      : gpsStatus === "unavailable"
                        ? "GPS Unavailable — Allow browser location access"
                        : "GPS Tracker: Acquiring live coordinates..."}
                  </span>
                  <span className="inline-flex items-center gap-1 text-foreground-muted">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    Auto Geo-Tagged
                  </span>
                </div>
                <p className="text-[11px] text-foreground-secondary">
                  Gallery uploads are disabled. Only live camera captures stamped with your GPS tag are accepted.
                </p>
              </div>

              {/* Camera-only capture block (Zero gallery file input) */}
              <div className="space-y-3">
                <span className="block text-sm font-medium text-foreground">
                  Live Camera Photo
                </span>

                {captured ? (
                  <div className="space-y-3">
                    <div className="overflow-hidden rounded-2xl border border-border bg-black">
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
                      <div className="pointer-events-none absolute inset-x-3 bottom-3 rounded-lg bg-slate-900/75 px-3 py-1.5 text-[11px] text-white backdrop-blur">
                        {gpsFix
                          ? `GEO-TAG READY · ${gpsFix.latitude.toFixed(5)}, ${gpsFix.longitude.toFixed(5)} (±${gpsFix.accuracy} m)`
                          : "Acquiring live GPS fix before capture..."}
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

              <div className="flex items-center justify-between gap-3">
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
                  Back
                </Button>
                <Button
                  type="submit"
                  disabled={submitting || !isOnline}
                >
                  {submitting ? "Verifying & Submitting..." : "Submit complaint"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
