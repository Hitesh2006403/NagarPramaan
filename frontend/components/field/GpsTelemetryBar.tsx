"use client";

import * as React from "react";
import { HelpCircle, MapPin, RefreshCw, Signal } from "lucide-react";
import { useI18n } from "@/components/shared/LanguageProvider";
import {
  formatGeoCoordinates,
  type GpsFix,
  type GpsTrackerStatus,
} from "@/lib/client/camera";
import { cn } from "@/lib/utils";

function getAccuracyProfile(accuracy: number, lang: "en" | "kn") {
  if (accuracy <= 25) {
    return {
      label: lang === "kn" ? `ಉತ್ತಮ GPS (±${accuracy} ಮೀ.)` : `High precision · ±${accuracy} m`,
      pct: 100,
      badgeCls: "border-status-green-border bg-status-green-bg text-status-green-fg",
      barCls: "bg-status-green-accent",
    };
  }
  if (accuracy <= 150) {
    return {
      label: lang === "kn" ? `ಒಳ್ಳೆಯ GPS (±${accuracy} ಮೀ.)` : `Good GPS · ±${accuracy} m`,
      pct: 75,
      badgeCls: "border-status-teal-border bg-status-teal-bg text-status-teal-fg",
      barCls: "bg-status-teal-accent",
    };
  }
  if (accuracy <= 1500) {
    return {
      label: lang === "kn" ? `ಸಾಧಾರಣ GPS (±${accuracy} ಮೀ.)` : `Moderate · ±${accuracy} m`,
      pct: 48,
      badgeCls: "border-status-amber-border bg-status-amber-bg text-status-amber-fg",
      barCls: "bg-status-amber-accent",
    };
  }
  return {
    label: lang === "kn" ? `ದುರ್ಬಲ GPS (±${accuracy} ಮೀ.)` : `Coarse · ±${accuracy} m`,
    pct: 22,
    badgeCls: "border-status-red-border bg-status-red-bg text-status-red-fg",
    barCls: "bg-status-red-accent",
  };
}

export function GpsTelemetryBar({
  gpsFix,
  gpsStatus,
  onRetryFix,
  extraTag,
}: {
  gpsFix: GpsFix | null;
  gpsStatus: GpsTrackerStatus;
  onRetryFix?: () => void;
  extraTag?: string;
}) {
  const { lang } = useI18n();
  const [showHelp, setShowHelp] = React.useState(false);

  const profile = gpsFix ? getAccuracyProfile(gpsFix.accuracy, lang) : null;

  return (
    <div className="space-y-2 rounded-xl border border-border bg-background p-3.5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-2 text-xs">
          <MapPin
            className={cn(
              "mt-0.5 h-4 w-4 shrink-0",
              gpsFix
                ? gpsFix.accuracy <= 150
                  ? "text-status-green-fg"
                  : "text-status-amber-fg"
                : gpsStatus === "unavailable"
                  ? "text-status-red-fg"
                  : "text-primary animate-pulse",
            )}
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold text-foreground break-words">
              {gpsFix
                ? gpsFix.areaName
                  ? gpsFix.areaName
                  : lang === "kn"
                    ? "ನೇರ GPS ಲಾಕ್ ಆಗಿದೆ"
                    : "Live GPS Locked"
                : gpsStatus === "unavailable"
                  ? lang === "kn"
                    ? "GPS ಲಭ್ಯವಿಲ್ಲ — ಪರಿಶೀಲನೆಗೆ ಕಾಯುತ್ತಿದೆ"
                    : "GPS Unavailable — Photo will be marked Pending Review"
                  : lang === "kn"
                    ? "ನೇರ GPS ಸ್ಥಳ ಪಡೆಯಲಾಗುತ್ತಿದೆ..."
                    : "Acquiring live GPS coordinates..."}
            </p>
            {gpsFix ? (
              <p className="font-mono text-[11px] text-foreground-secondary">
                {formatGeoCoordinates(gpsFix.latitude, gpsFix.longitude)}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {profile ? (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                profile.badgeCls,
              )}
            >
              <Signal className="h-3 w-3 shrink-0" aria-hidden="true" />
              {profile.label}
            </span>
          ) : null}

          {extraTag ? (
            <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-medium text-foreground-muted">
              {extraTag}
            </span>
          ) : null}

          {onRetryFix ? (
            <button
              type="button"
              onClick={onRetryFix}
              aria-label="Refresh GPS fix"
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2 text-[11px] font-semibold text-foreground-secondary hover:bg-muted hover:text-foreground"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              {lang === "kn" ? "ಮರುಪಡೆಯಿರಿ" : "Refresh"}
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            aria-expanded={showHelp}
            aria-label="GPS permission help"
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2 text-[11px] font-medium text-foreground-secondary hover:bg-muted hover:text-foreground"
          >
            <HelpCircle className="h-3 w-3" aria-hidden="true" />
            {lang === "kn" ? "ಸಹಾಯ" : "GPS Help"}
          </button>
        </div>
      </div>

      {profile ? (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={cn("h-full rounded-full transition-all duration-300", profile.barCls)}
            style={{ width: `${profile.pct}%` }}
          />
        </div>
      ) : null}

      {showHelp || gpsStatus === "unavailable" ? (
        <div className="rounded-lg border border-border bg-surface p-2.5 text-[11px] leading-relaxed text-foreground-secondary">
          <p className="font-semibold text-foreground">
            {lang === "kn"
              ? "ಮೊಬೈಲ್ GPS ಸಕ್ರಿಯಗೊಳಿಸುವುದು ಹೇಗೆ:"
              : "How to enable high-accuracy mobile GPS:"}
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            <li>
              <strong>Android (Chrome):</strong> Tap the lock/tune icon in the address bar →{" "}
              <em>Permissions → Location → Allow</em>, and turn on device Location.
            </li>
            <li>
              <strong>iPhone (Safari):</strong> Open <em>Settings → Privacy & Security → Location Services → Safari Websites</em> and select <em>While Using</em> + <em>Precise Location</em>.
            </li>
          </ul>
        </div>
      ) : null}
    </div>
  );
}
