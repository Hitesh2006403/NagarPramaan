"use client";

import {
  AlertTriangle,
  Clock,
  Fingerprint,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import type {
  EvidenceAuthenticity,
  VerificationStatus,
} from "@/lib/client/contract";
import { formatTimestamp } from "@/lib/client/format";
import { cn } from "@/lib/utils";

const FLAG_LABELS: Record<string, string> = {
  FAKE_GPS_OVERLAY: "Unusual GPS overlay pattern detected",
  SCREEN_RECAPTURE: "Possible photo of another screen detected",
  SCREENSHOT_UI: "Screenshot framing detected",
  AI_GENERATED: "Possible synthetic image artifacts detected",
  DIGITAL_MANIPULATION: "Possible digital manipulation detected",
  STOCK_WATERMARK: "Stock watermark detected",
  GPS_OVERLAY_MISMATCH: "Printed overlay coordinates mismatch telemetry",
  EXIF_GPS_MISMATCH: "Embedded EXIF GPS differs from submitted coordinates",
  EXIF_TAMPERED: "Image editing or GPS software tag found in EXIF metadata",
  FAKE_GPS_COORDINATES: "GPS telemetry anomaly (0,0 or low-precision coordinates)",
  MOCK_GPS_ACCURACY: "0 m GPS error radius anomaly",
  LOW_GPS_ACCURACY: "Coarse GPS accuracy radius",
  GPS_SITE_MISMATCH: "Captured location is >500 m from complaint location",
  BEFORE_AFTER_GPS_MISMATCH: "AFTER capture location shifted >300 m from BEFORE",
  STALE_CAPTURE_TIMESTAMP: "EXIF capture timestamp is older than server upload time",
  TIMESTAMP_SKEW: "Device capture time differs significantly from server upload time",
  DUPLICATE_IMAGE: "SHA-256 hash matches a previously submitted image",
  DUPLICATE_PERCEPTUAL_HASH: "Perceptual hash matches a previously submitted image",
  MISSING_GPS: "GPS coordinates unavailable during capture",
  OFF_TOPIC_SCENE: "Scene may not match reported category",
};

export function resolveVerificationStatus(
  auth: EvidenceAuthenticity,
): VerificationStatus {
  if (auth.verification_status) {
    return auth.verification_status;
  }
  if (auth.verdict === "SUSPICIOUS" || auth.verdict === "FAKE") {
    return "SUSPICIOUS";
  }
  if (auth.verdict === "AUTHENTIC") {
    return "VERIFIED";
  }
  return "PENDING_REVIEW";
}

export function AuthenticityChip({
  auth,
}: {
  auth?: EvidenceAuthenticity;
}) {
  if (!auth) return null;

  const status = resolveVerificationStatus(auth);

  if (status === "VERIFIED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-status-green-border bg-status-green-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-green-fg">
        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
        Verified
      </span>
    );
  }

  if (status === "SUSPICIOUS") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-status-red-border bg-status-red-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-red-fg">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        Suspicious
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-status-amber-border bg-status-amber-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-amber-fg">
      <Clock className="h-3 w-3" aria-hidden="true" />
      Pending Review
    </span>
  );
}

export function AuthenticityBanner({
  authenticity,
  label = "Evidence Verification",
}: {
  authenticity: EvidenceAuthenticity;
  label?: string;
}) {
  const status = resolveVerificationStatus(authenticity);
  const isVerified = status === "VERIFIED";
  const isSuspicious = status === "SUSPICIOUS";

  const statusLabel = isVerified
    ? "Verified"
    : isSuspicious
      ? "Suspicious"
      : "Pending Review";

  return (
    <div
      role={isSuspicious ? "alert" : "status"}
      className={cn(
        "rounded-2xl border p-4 text-sm",
        isSuspicious
          ? "border-status-red-border bg-status-red-bg text-status-red-fg"
          : isVerified
            ? "border-status-green-border bg-status-green-bg text-status-green-fg"
            : "border-status-amber-border bg-status-amber-bg text-status-amber-fg",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-heading text-sm font-bold">
          {isSuspicious ? (
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : isVerified ? (
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>
            {label}: {statusLabel}
          </span>
        </div>

        <span className="rounded-full border border-current/25 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide">
          {statusLabel}
        </span>
      </div>

      <p className="mt-1.5 text-xs leading-relaxed opacity-95">
        {authenticity.summary}
      </p>

      {/* GPS, area name, trusted server timestamp, and cryptographic/perceptual hash summary */}
      <div className="mt-2.5 flex flex-wrap gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1 rounded-lg bg-white/75 px-2.5 py-1 font-medium text-slate-800">
          <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
          {authenticity.has_gps && authenticity.geo_label
            ? `${authenticity.geo_label}${
                authenticity.gps_accuracy != null
                  ? ` (±${Math.round(authenticity.gps_accuracy)} m)`
                  : ""
              }`
            : "GPS coordinates unavailable"}
        </span>

        {authenticity.distance_from_report_m != null ? (
          <span
            className={cn(
              "inline-flex items-center rounded-lg px-2.5 py-1 font-semibold",
              authenticity.distance_from_report_m > 500
                ? "bg-red-100 text-red-800"
                : "bg-white/70 text-slate-800",
            )}
          >
            {authenticity.distance_from_report_m} m from complaint site
          </span>
        ) : null}

        {authenticity.server_timestamp ? (
          <span className="inline-flex items-center gap-1 rounded-lg bg-white/70 px-2.5 py-1 text-slate-800">
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            Server verified: {formatTimestamp(authenticity.server_timestamp)}
          </span>
        ) : authenticity.captured_at ? (
          <span className="inline-flex items-center gap-1 rounded-lg bg-white/70 px-2.5 py-1 text-slate-800">
            Captured {formatTimestamp(authenticity.captured_at)}
          </span>
        ) : null}

        {authenticity.sha256_hash ? (
          <span
            className="inline-flex items-center gap-1 rounded-lg bg-white/70 px-2.5 py-1 font-mono text-[10px] text-slate-700"
            title={authenticity.sha256_hash}
          >
            <Fingerprint className="h-3 w-3 shrink-0" aria-hidden="true" />
            SHA-256: {authenticity.sha256_hash.slice(0, 12)}…
            {authenticity.perceptual_hash
              ? ` · dHash: ${authenticity.perceptual_hash}`
              : ""}
          </span>
        ) : null}
      </div>

      {authenticity.flags.length > 0 ? (
        <ul className="mt-2.5 space-y-1 border-t border-current/15 pt-2 text-xs">
          {authenticity.flags.map((flag) => (
            <li key={flag} className="flex items-start gap-1.5 font-medium">
              <span>•</span>
              <span>{FLAG_LABELS[flag] ?? flag}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
