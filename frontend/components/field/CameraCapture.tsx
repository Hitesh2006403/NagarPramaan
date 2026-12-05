"use client";

import * as React from "react";
import {
  Camera,
  Clock,
  Eye,
  EyeOff,
  MapPin,
  RefreshCw,
  RotateCcw,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { UploadEvidenceResponse } from "@/lib/client/contract";
import { uploadEvidence } from "@/lib/client/api";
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
import { useOnlineStatus } from "@/lib/client/use-online";

export interface CameraCaptureProps {
  complaintId: string;
  evidenceType: "BEFORE" | "AFTER";
  wardName?: string;
  referencePhotoUrl?: string;
  onSuccess: (
    evidenceType: "BEFORE" | "AFTER",
    response?: UploadEvidenceResponse,
  ) => void;
  onCancel: () => void;
}

export function CameraCapture({
  complaintId,
  evidenceType,
  wardName,
  referencePhotoUrl,
  onSuccess,
  onCancel,
}: CameraCaptureProps) {
  const isOnline = useOnlineStatus();
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);

  const [cameraError, setCameraError] = React.useState<CameraErrorInfo | null>(
    null,
  );
  const [streamReady, setStreamReady] = React.useState(false);
  const [showOverlay, setShowOverlay] = React.useState(
    evidenceType === "AFTER" && Boolean(referencePhotoUrl),
  );

  const [gpsFix, setGpsFix] = React.useState<GpsFix | null>(null);
  const [gpsStatus, setGpsStatus] = React.useState<GpsTrackerStatus>("acquiring");

  const [captured, setCaptured] = React.useState<CapturedFrame | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);

  const startCamera = React.useCallback(async () => {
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
    void startCamera();
    const stopWatch = watchGpsTracker(
      (fix) => {
        setGpsFix(fix);
      },
      (status) => {
        setGpsStatus(status);
        if (status === "unavailable") {
          setGpsFix(null);
        }
      },
    );

    return () => {
      stopWatch();
      stopMediaStream(streamRef.current);
      streamRef.current = null;
    };
  }, [startCamera]);

  React.useEffect(() => {
    return () => {
      if (captured?.previewUrl) {
        URL.revokeObjectURL(captured.previewUrl);
      }
    };
  }, [captured]);

  const handleCapture = async () => {
    if (!videoRef.current) return;
    setUploadError(null);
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
        roleLabel: "Contractor",
        captureLabel: evidenceType,
        wardName: wardName ?? null,
        gpsFix: resolvedFix,
      });
      // Stop tracks immediately once a capture is accepted
      stopMediaStream(streamRef.current);
      streamRef.current = null;
      setStreamReady(false);
      setCaptured(frame);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Could not capture frame.",
      );
    }
  };

  const handleRetake = () => {
    if (captured?.previewUrl) {
      URL.revokeObjectURL(captured.previewUrl);
    }
    setCaptured(null);
    setUploadError(null);
    void startCamera();
  };

  const handleUpload = async () => {
    if (!captured) return;
    setUploading(true);
    setUploadError(null);
    try {
      const formData = new FormData();
      formData.append(
        "image",
        new File([captured.blob], `${evidenceType.toLowerCase()}.jpg`, {
          type: "image/jpeg",
        }),
      );
      formData.append("complaint_id", complaintId);
      formData.append("evidence_type", evidenceType);
      formData.append("captured_at", captured.capturedAt);
      formData.append("idempotency_key", captured.idempotencyKey);
      const activeFix = captured.gpsFix ?? gpsFix;
      if (activeFix) {
        formData.append("latitude", String(activeFix.latitude));
        formData.append("longitude", String(activeFix.longitude));
        formData.append("gps_accuracy", String(activeFix.accuracy));
      }

      const uploadRes = await uploadEvidence(formData);
      stopMediaStream(streamRef.current);
      streamRef.current = null;
      onSuccess(evidenceType, uploadRes);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Upload failed. Try again.",
      );
    } finally {
      setUploading(false);
    }
  };

  const formattedTime = new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(captured?.capturedAt ?? gpsFix?.recordedAt ?? Date.now()));

  return (
    <Card>
      <CardContent className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-heading text-base font-semibold text-foreground">
            Capture {evidenceType} photo
          </p>
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Close
          </Button>
        </div>

        {/* Live GPS & time chips */}
        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-foreground-secondary">
            <MapPin
              className={`h-3.5 w-3.5 ${gpsFix ? "text-status-green-fg" : "text-primary"}`}
              aria-hidden="true"
            />
            {gpsFix
              ? `${gpsFix.areaName ? `${gpsFix.areaName} · ` : ""}${formatGeoCoordinates(gpsFix.latitude, gpsFix.longitude)} (±${gpsFix.accuracy} m)`
              : gpsStatus === "unavailable"
                ? "GPS unavailable — enable location for verified geo-tag"
                : "Acquiring live GPS fix..."}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-foreground-secondary">
            <Clock className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
            {formattedTime}
          </span>
        </div>

        {captured ? (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl border border-border bg-black">
              <img
                src={captured.previewUrl}
                alt={`Captured ${evidenceType} preview`}
                className="max-h-[60vh] w-full object-contain"
              />
            </div>

            {uploadError ? (
              <p
                role="alert"
                className="rounded-xl border border-status-red-border bg-status-red-bg px-3.5 py-2.5 text-xs font-medium text-status-red-fg"
              >
                {uploadError}
              </p>
            ) : null}

            <div className="grid grid-cols-2 gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={uploading}
                onClick={handleRetake}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Retake
              </Button>
              <Button
                type="button"
                disabled={uploading || !isOnline}
                onClick={handleUpload}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                {uploading
                  ? "Uploading..."
                  : uploadError
                    ? "Retry upload"
                    : "Upload"}
              </Button>
            </div>
          </div>
        ) : cameraError ? (
          <div className="rounded-2xl border border-status-red-border bg-status-red-bg p-5 text-status-red-fg">
            <h3 className="font-heading text-base font-semibold">
              {cameraError.title}
            </h3>
            <p className="mt-1 text-sm leading-relaxed">
              {cameraError.guidance}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void startCamera()}
              className="mt-4 bg-surface"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry camera
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="relative overflow-hidden rounded-2xl border border-border bg-slate-950">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="aspect-[3/4] max-h-[60vh] w-full object-cover sm:aspect-video"
              />

              {/* Ghost reference overlay for AFTER capture (separate element, never drawn onto canvas) */}
              {evidenceType === "AFTER" && referencePhotoUrl && showOverlay ? (
                <img
                  src={referencePhotoUrl}
                  alt="Reference angle guide"
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30"
                />
              ) : null}

              {evidenceType === "AFTER" && referencePhotoUrl ? (
                <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 rounded-xl bg-slate-900/75 px-3 py-2 text-xs text-white backdrop-blur">
                  <span>Match the reference angle</span>
                  <button
                    type="button"
                    onClick={() => setShowOverlay((v) => !v)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-white/15 px-2.5 font-semibold hover:bg-white/25 cursor-pointer"
                  >
                    {showOverlay ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        Hide guide
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Show guide
                      </>
                    )}
                  </button>
                </div>
              ) : null}
            </div>

            <Button
              type="button"
              size="lg"
              disabled={!streamReady}
              onClick={handleCapture}
              className="w-full"
            >
              <Camera className="h-5 w-5" aria-hidden="true" />
              {streamReady ? `Take ${evidenceType} photo` : "Starting camera..."}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
