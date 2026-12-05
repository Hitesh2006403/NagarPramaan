export type CameraErrorKind =
  | "INSECURE_CONTEXT"
  | "PERMISSION_DENIED"
  | "NO_CAMERA"
  | "CAMERA_IN_USE"
  | "UNSUPPORTED"
  | "UNKNOWN";

export interface CameraErrorInfo {
  kind: CameraErrorKind;
  title: string;
  guidance: string;
}

export interface GpsFix {
  latitude: number;
  longitude: number;
  accuracy: number;
  recordedAt: string;
}

export interface CapturedFrame {
  blob: Blob;
  previewUrl: string;
  capturedAt: string;
  idempotencyKey: string;
  gpsFix: GpsFix | null;
}

export interface GeoTagMeta {
  roleLabel: string;
  captureLabel: string;
  wardName?: string | null;
  gpsFix: GpsFix | null;
}

export type GpsTrackerStatus = "acquiring" | "locked" | "unavailable";

export function formatGeoCoordinates(lat: number, lng: number): string {
  const latDir = lat >= 0 ? "N" : "S";
  const lngDir = lng >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(5)}° ${latDir}, ${Math.abs(lng).toFixed(5)}° ${lngDir}`;
}

export function isCameraContextSecure(): boolean {
  if (typeof window === "undefined") return true;
  return window.isSecureContext;
}

export function classifyCameraError(err: unknown): CameraErrorInfo {
  if (!isCameraContextSecure()) {
    return {
      kind: "INSECURE_CONTEXT",
      title: "HTTPS required for live camera",
      guidance:
        "Open NagarPramaan on its secure HTTPS URL so the browser allows rear camera access.",
    };
  }
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    return {
      kind: "UNSUPPORTED",
      title: "Camera unavailable in this browser",
      guidance:
        "Use a modern mobile browser such as Chrome or Safari to capture live field evidence.",
    };
  }

  const name =
    err && typeof err === "object" && "name" in err
      ? String((err as { name: unknown }).name)
      : "";

  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return {
      kind: "PERMISSION_DENIED",
      title: "Camera permission denied",
      guidance:
        "Tap the lock or site-settings icon in your browser address bar, allow Camera access, and tap Retry camera.",
    };
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return {
      kind: "NO_CAMERA",
      title: "No camera found",
      guidance:
        "No usable camera was detected on this device. Switch to a phone with a rear camera.",
    };
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return {
      kind: "CAMERA_IN_USE",
      title: "Camera is in use",
      guidance:
        "Another app or tab is currently using the camera. Close it and tap Retry camera.",
    };
  }

  return {
    kind: "UNKNOWN",
    title: "Could not start camera",
    guidance:
      err instanceof Error
        ? err.message
        : "An unexpected error occurred while opening the camera.",
  };
}

export async function openRearCameraStream(): Promise<MediaStream> {
  if (!isCameraContextSecure()) {
    throw new Error("INSECURE_CONTEXT");
  }
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    throw new Error("UNSUPPORTED");
  }
  return navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: "environment" } },
    audio: false,
  });
}

export function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

export function requestGpsFix(
  onFix: (fix: GpsFix) => void,
  onUnavailable: () => void,
): () => void {
  return watchGpsTracker(onFix, (status) => {
    if (status === "unavailable") {
      onUnavailable();
    }
  });
}

/**
 * Watches live high-accuracy GPS updates while camera capture is active.
 */
export function watchGpsTracker(
  onFix: (fix: GpsFix) => void,
  onStatusChange?: (status: GpsTrackerStatus) => void,
): () => void {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    onStatusChange?.("unavailable");
    return () => {};
  }

  let cancelled = false;
  let hasFix = false;
  onStatusChange?.("acquiring");

  const handlePos = (pos: GeolocationPosition) => {
    if (cancelled) return;
    hasFix = true;
    onStatusChange?.("locked");
    onFix({
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy: Math.round(pos.coords.accuracy),
      recordedAt: new Date(pos.timestamp || Date.now()).toISOString(),
    });
  };

  const handleErr = () => {
    if (cancelled || hasFix) return;
    onStatusChange?.("unavailable");
  };

  navigator.geolocation.getCurrentPosition(handlePos, handleErr, {
    enableHighAccuracy: true,
    timeout: 10000,
    maximumAge: 3000,
  });

  const watchId = navigator.geolocation.watchPosition(handlePos, handleErr, {
    enableHighAccuracy: true,
    timeout: 15000,
    maximumAge: 2000,
  });

  return () => {
    cancelled = true;
    navigator.geolocation.clearWatch(watchId);
  };
}

function drawGeoTagStamp(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  capturedAtIso: string,
  meta?: GeoTagMeta,
) {
  if (!meta) return;

  const barHeight = Math.max(66, Math.round(height * 0.12));
  const y = height - barHeight;
  const padX = Math.max(14, Math.round(width * 0.025));

  // Translucent slate backdrop matching GPS Map Camera layout
  ctx.fillStyle = "rgba(15, 23, 42, 0.84)";
  ctx.fillRect(0, y, width, barHeight);

  // Accent bar on left edge
  ctx.fillStyle = meta.gpsFix ? "#14b8a6" : "#f59e0b";
  ctx.fillRect(0, y, 6, barHeight);

  const fontSizeTitle = Math.max(11, Math.round(barHeight * 0.2));
  const fontSizeMain = Math.max(12, Math.round(barHeight * 0.24));
  const fontSizeSub = Math.max(10, Math.round(barHeight * 0.18));

  ctx.textBaseline = "top";
  ctx.fillStyle = meta.gpsFix ? "#5eead4" : "#fcd34d";
  ctx.font = `700 ${fontSizeTitle}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(
    `NAGARPRAMAAN LIVE GEO-TAG · ${meta.roleLabel.toUpperCase()} (${meta.captureLabel.toUpperCase()})`,
    padX + 6,
    y + Math.round(barHeight * 0.13),
  );

  const coordsText = meta.gpsFix
    ? `GPS: ${meta.gpsFix.latitude.toFixed(6)}, ${meta.gpsFix.longitude.toFixed(6)} (±${meta.gpsFix.accuracy} m)`
    : "GPS: LOCATION UNAVAILABLE (UNVERIFIED)";

  ctx.fillStyle = "#ffffff";
  ctx.font = `600 ${fontSizeMain}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(coordsText, padX + 6, y + Math.round(barHeight * 0.41));

  const timeFormatted = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(new Date(capturedAtIso));

  const subParts = [
    meta.wardName ? `Ward: ${meta.wardName}` : null,
    `Captured: ${timeFormatted}`,
  ].filter(Boolean);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = `500 ${fontSizeSub}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(subParts.join("  |  "), padX + 6, y + Math.round(barHeight * 0.72));
}

export async function captureVideoFrameToJpeg(
  video: HTMLVideoElement,
  maxEdge = 1600,
  quality = 0.85,
  geoTag?: GeoTagMeta,
): Promise<CapturedFrame> {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) {
    throw new Error("Camera preview is not ready yet.");
  }

  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const targetWidth = Math.round(width * scale);
  const targetHeight = Math.round(height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to capture image frame.");
  }

  ctx.drawImage(video, 0, 0, targetWidth, targetHeight);

  const capturedAt = new Date().toISOString();
  drawGeoTagStamp(ctx, targetWidth, targetHeight, capturedAt, geoTag);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", quality),
  );
  if (!blob) {
    throw new Error("Failed to encode captured frame.");
  }

  const idempotencyKey = crypto.randomUUID();
  const previewUrl = URL.createObjectURL(blob);

  return {
    blob,
    previewUrl,
    capturedAt,
    idempotencyKey,
    gpsFix: geoTag?.gpsFix ?? null,
  };
}
