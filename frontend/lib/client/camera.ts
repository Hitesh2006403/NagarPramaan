import { getAccessToken } from "@/lib/supabase/client";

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
  areaName?: string | null;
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

const reverseAreaCache = new Map<string, string | null>();

export function formatGeoCoordinates(lat: number, lng: number): string {
  const latDir = lat >= 0 ? "N" : "S";
  const lngDir = lng >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(5)}° ${latDir}, ${Math.abs(lng).toFixed(5)}° ${lngDir}`;
}

export async function lookupAreaName(
  latitude: number,
  longitude: number,
): Promise<string | null> {
  const key = `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
  if (reverseAreaCache.has(key)) {
    return reverseAreaCache.get(key) ?? null;
  }

  try {
    const token = await getAccessToken().catch(() => null);
    if (!token) return null;

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch(
        `/api/geo/reverse?lat=${encodeURIComponent(latitude)}&lng=${encodeURIComponent(longitude)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        },
      );
      if (!res.ok) {
        return null;
      }
      const data = (await res.json()) as { area_name?: string | null };
      const area = data.area_name?.trim() || null;
      reverseAreaCache.set(key, area);
      return area;
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    return null;
  }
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
        "No usable camera was detected on this device. Switch to a phone or laptop with an active camera.",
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

export async function acquireFreshGpsFix(): Promise<GpsFix | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return null;
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const areaName = await lookupAreaName(
          pos.coords.latitude,
          pos.coords.longitude,
        );
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
          recordedAt: new Date(pos.timestamp || Date.now()).toISOString(),
          areaName,
        });
      },
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 4500, maximumAge: 5000 },
    );
  });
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
 * Watches live high-accuracy GPS updates and resolves neighborhood/area name.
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
    const baseFix: GpsFix = {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy: Math.round(pos.coords.accuracy),
      recordedAt: new Date(pos.timestamp || Date.now()).toISOString(),
    };
    const key = `${baseFix.latitude.toFixed(4)},${baseFix.longitude.toFixed(4)}`;
    if (reverseAreaCache.has(key)) {
      onFix({ ...baseFix, areaName: reverseAreaCache.get(key) ?? null });
      return;
    }

    onFix(baseFix);
    void lookupAreaName(baseFix.latitude, baseFix.longitude).then((areaName) => {
      if (!cancelled && areaName) {
        onFix({ ...baseFix, areaName });
      }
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

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, radius);
  } else {
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }
}

function fitTextWithEllipsis(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 4 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

function drawGeoTagStamp(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  capturedAtIso: string,
  meta?: GeoTagMeta,
) {
  if (!meta) return;

  const hasFix = Boolean(meta.gpsFix);
  const hasArea = Boolean(meta.gpsFix?.areaName);
  const margin = Math.max(12, Math.round(width * 0.022));
  const cardW = width - margin * 2;
  const cardH = Math.max(
    hasArea ? 98 : 82,
    Math.round(height * (hasArea ? 0.175 : 0.145)),
  );
  const cardX = margin;
  const cardY = height - cardH - margin;
  const radius = Math.max(12, Math.round(cardH * 0.14));
  const accentColor = hasFix ? "#14b8a6" : "#f59e0b";
  const accentSoft = hasFix ? "rgba(20, 184, 166, 0.2)" : "rgba(245, 158, 11, 0.2)";
  const accentText = hasFix ? "#5eead4" : "#fcd34d";

  ctx.save();

  // Floating glass card background + shadow
  ctx.shadowColor = "rgba(2, 6, 23, 0.45)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
  ctx.fillStyle = "rgba(11, 18, 34, 0.88)";
  ctx.fill();

  ctx.shadowColor = "transparent";
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = hasFix
    ? "rgba(45, 212, 191, 0.55)"
    : "rgba(251, 191, 36, 0.55)";
  ctx.stroke();

  // Left radar / pin emblem tile
  const innerPad = Math.max(12, Math.round(cardH * 0.14));
  const badgeSize = Math.max(38, Math.round(cardH * 0.54));
  const badgeX = cardX + innerPad;
  const badgeY = cardY + Math.round((cardH - badgeSize) / 2);

  drawRoundedRectPath(
    ctx,
    badgeX,
    badgeY,
    badgeSize,
    badgeSize,
    Math.round(badgeSize * 0.26),
  );
  ctx.fillStyle = accentSoft;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = accentColor;
  ctx.stroke();

  // Radar rings + GPS pin inside tile
  const cx = badgeX + badgeSize / 2;
  const cy = badgeY + badgeSize / 2;
  ctx.strokeStyle = hasFix ? "rgba(94, 234, 212, 0.35)" : "rgba(252, 211, 77, 0.35)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx, cy, badgeSize * 0.36, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.arc(cx, cy - badgeSize * 0.05, badgeSize * 0.17, Math.PI, 0, false);
  ctx.lineTo(cx, cy + badgeSize * 0.25);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#0b1222";
  ctx.beginPath();
  ctx.arc(cx, cy - badgeSize * 0.05, badgeSize * 0.065, 0, Math.PI * 2);
  ctx.fill();

  // Text column metrics
  const textX = badgeX + badgeSize + innerPad;
  const textMaxW = cardX + cardW - innerPad - textX;

  const fontSizeHeader = Math.max(10, Math.round(cardH * 0.13));
  const fontSizeArea = Math.max(13, Math.round(cardH * 0.19));
  const fontSizeCoords = Math.max(11, Math.round(cardH * 0.15));
  const fontSizeMeta = Math.max(10, Math.round(cardH * 0.125));

  ctx.textBaseline = "top";

  // Top header + status pill
  const pillText = hasFix ? "VERIFIED GEO-TAG" : "GPS PENDING";
  ctx.font = `700 ${Math.max(9, fontSizeHeader - 1)}px system-ui, -apple-system, sans-serif`;
  const pillW = ctx.measureText(pillText).width + 14;
  const pillH = Math.max(16, fontSizeHeader + 6);
  const pillX = cardX + cardW - innerPad - pillW;
  const pillY = cardY + innerPad - 1;

  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = accentSoft;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = accentColor;
  ctx.stroke();

  ctx.fillStyle = accentText;
  ctx.fillText(pillText, pillX + 7, pillY + Math.max(2, (pillH - fontSizeHeader) / 2));

  ctx.font = `700 ${fontSizeHeader}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = accentText;
  ctx.fillText(
    fitTextWithEllipsis(
      ctx,
      "NAGARPRAMAAN · LIVE GEO-TAGGED EVIDENCE",
      Math.max(80, textMaxW - pillW - 10),
    ),
    textX,
    cardY + innerPad,
  );

  // Area headline
  if (hasArea) {
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${fontSizeArea}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(
      fitTextWithEllipsis(ctx, `Area: ${meta.gpsFix!.areaName}`, textMaxW),
      textX,
      cardY + Math.round(cardH * 0.31),
    );
  }

  // Coordinates line
  const coordsText = meta.gpsFix
    ? `GPS: ${meta.gpsFix.latitude.toFixed(6)}, ${meta.gpsFix.longitude.toFixed(6)} (±${meta.gpsFix.accuracy} m)`
    : "GPS: LOCATION UNAVAILABLE (PENDING REVIEW)";

  ctx.fillStyle = hasArea ? "#e2e8f0" : "#ffffff";
  ctx.font = `600 ${fontSizeCoords}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(
    fitTextWithEllipsis(ctx, coordsText, textMaxW),
    textX,
    cardY + Math.round(cardH * (hasArea ? 0.56 : 0.41)),
  );

  // Ward + role + timestamp footer
  const timeFormatted = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(new Date(capturedAtIso));

  const subParts = [
    meta.wardName ? `Ward: ${meta.wardName}` : null,
    `${meta.roleLabel} (${meta.captureLabel})`,
    `Captured: ${timeFormatted}`,
  ].filter(Boolean);

  ctx.fillStyle = "#94a3b8";
  ctx.font = `500 ${fontSizeMeta}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(
    fitTextWithEllipsis(ctx, subParts.join("  ·  "), textMaxW),
    textX,
    cardY + Math.round(cardH * (hasArea ? 0.77 : 0.7)),
  );

  ctx.restore();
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
