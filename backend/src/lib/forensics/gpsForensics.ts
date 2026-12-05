import exifr from 'exifr';

export interface ExifInspectionResult {
  hasExif: boolean;
  exifLat: number | null;
  exifLng: number | null;
  software: string | null;
  cameraMake: string | null;
  cameraModel: string | null;
  dateTimeOriginal: string | null;
  flaggedSoftware: string | null;
}

export interface DeterministicForensicsInput {
  buffer: Buffer;
  submittedLat: number | null;
  submittedLng: number | null;
  submittedAccuracy: number | null;
  capturedAtIso: string;
  serverTimestampIso: string;
  captureSource?: string | null;
  referenceReportLat?: number | null;
  referenceReportLng?: number | null;
  referenceBeforeLat?: number | null;
  referenceBeforeLng?: number | null;
  duplicateSha256Match?: boolean;
  duplicatePerceptualMatchDistance?: number | null;
}

export interface DeterministicForensicsResult {
  flags: string[];
  reasons: string[];
  exifSummary: ExifInspectionResult;
  distanceFromReportMeters: number | null;
  distanceFromBeforeMeters: number | null;
  hasSuspiciousMismatch: boolean;
  hasPendingGps: boolean;
  severityScore: number;
}

const SUSPECT_SOFTWARE_PATTERN =
  /\b(photoshop|gimp|canva|snapseed|picsart|lightroom|pixelmator|fotor|midjourney|dall-?e|stable\s*diffusion|comfyui|firefly|imagen|fake\s*gps|gps\s*emulator|mock\s*location|lexa|lockito|fly\s*gps|gps\s*joystick)\b/i;

/**
 * Computes great-circle distance between two WGS84 coordinates in meters.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Formats coordinates into a display-safe geo label (e.g. "12.97160° N, 77.59460° E").
 */
export function formatGeoLabel(
  lat: number | null | undefined,
  lng: number | null | undefined,
): string | null {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(5)}° ${latDir}, ${Math.abs(lng).toFixed(5)}° ${lngDir}`;
}

/**
 * Extracts EXIF GPS, camera metadata, capture timestamp, and software tags from raw image bytes.
 */
export async function inspectExifMetadata(buffer: Buffer): Promise<ExifInspectionResult> {
  const empty: ExifInspectionResult = {
    hasExif: false,
    exifLat: null,
    exifLng: null,
    software: null,
    cameraMake: null,
    cameraModel: null,
    dateTimeOriginal: null,
    flaggedSoftware: null,
  };

  try {
    const parsed = (await exifr.parse(buffer, {
      gps: true,
      tiff: true,
      exif: true,
      xmp: true,
      icc: false,
    })) as Record<string, unknown> | null | undefined;

    if (!parsed || typeof parsed !== 'object') {
      return empty;
    }

    const exifLat =
      typeof parsed.latitude === 'number' && Number.isFinite(parsed.latitude)
        ? parsed.latitude
        : null;
    const exifLng =
      typeof parsed.longitude === 'number' && Number.isFinite(parsed.longitude)
        ? parsed.longitude
        : null;

    const softwareCandidates = [
      parsed.Software,
      parsed.ProcessingSoftware,
      parsed.CreatorTool,
      parsed.HostComputer,
    ]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map((s) => s.trim());
    const software = softwareCandidates.length > 0 ? softwareCandidates.join(' / ') : null;

    const textBlob = [
      software,
      typeof parsed.ImageDescription === 'string' ? parsed.ImageDescription : null,
      typeof parsed.UserComment === 'string' ? parsed.UserComment : null,
      typeof parsed.Artist === 'string' ? parsed.Artist : null,
    ]
      .filter(Boolean)
      .join(' ');

    const softwareMatch = textBlob.match(SUSPECT_SOFTWARE_PATTERN);

    let dateTimeOriginal: string | null = null;
    const rawDate = parsed.DateTimeOriginal ?? parsed.CreateDate ?? parsed.ModifyDate;
    if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
      dateTimeOriginal = rawDate.toISOString();
    } else if (typeof rawDate === 'string' && rawDate.trim().length > 0) {
      const dt = new Date(rawDate);
      if (!Number.isNaN(dt.getTime())) {
        dateTimeOriginal = dt.toISOString();
      }
    }

    return {
      hasExif: Boolean(
        exifLat !== null ||
          exifLng !== null ||
          software ||
          parsed.Make ||
          parsed.Model ||
          dateTimeOriginal,
      ),
      exifLat,
      exifLng,
      software,
      cameraMake: typeof parsed.Make === 'string' ? parsed.Make.trim() : null,
      cameraModel: typeof parsed.Model === 'string' ? parsed.Model.trim() : null,
      dateTimeOriginal,
      flaggedSoftware: softwareMatch ? softwareMatch[0] : null,
    };
  } catch {
    return empty;
  }
}

/**
 * Runs deterministic GPS, EXIF, location geo-fence, clock skew, and duplicate-hash verification.
 * Flags suspicious mismatches as SUSPICIOUS and missing/coarse GPS as PENDING_REVIEW;
 * never labels missing GPS or location mismatches as fake.
 */
export async function runDeterministicForensics(
  input: DeterministicForensicsInput,
): Promise<DeterministicForensicsResult> {
  const flags: string[] = [];
  const reasons: string[] = [];
  let severityScore = 0;
  let hasSuspiciousMismatch = false;
  let hasPendingGps = false;

  const exifSummary = await inspectExifMetadata(input.buffer);

  // 1. Editing / spoofing software tag in metadata
  if (exifSummary.flaggedSoftware) {
    flags.push('EXIF_TAMPERED');
    reasons.push(
      `Image metadata contains suspicious editing or spoofing software tag (${exifSummary.flaggedSoftware}).`,
    );
    hasSuspiciousMismatch = true;
    severityScore += 60;
  }

  // 2. Live GPS presence & telemetry anomalies
  const hasSubmittedGps =
    input.submittedLat !== null &&
    input.submittedLng !== null &&
    Number.isFinite(input.submittedLat) &&
    Number.isFinite(input.submittedLng);

  if (!hasSubmittedGps) {
    flags.push('MISSING_GPS');
    reasons.push('GPS coordinates were unavailable during capture; manual review recommended.');
    hasPendingGps = true;
    severityScore += 20;
  } else {
    const lat = input.submittedLat!;
    const lng = input.submittedLng!;

    if (Math.abs(lat) < 0.001 && Math.abs(lng) < 0.001) {
      flags.push('FAKE_GPS_COORDINATES');
      reasons.push('Submitted coordinates point to (0°, 0°), flagged as a suspicious GPS anomaly.');
      hasSuspiciousMismatch = true;
      severityScore += 70;
    }

    if (Math.abs(lat - Math.round(lat)) < 1e-6 && Math.abs(lng - Math.round(lng)) < 1e-6) {
      flags.push('FAKE_GPS_COORDINATES');
      reasons.push('Coordinates lack sub-degree precision, flagged for review.');
      hasSuspiciousMismatch = true;
      severityScore += 50;
    }

    if (input.submittedAccuracy !== null && input.submittedAccuracy === 0) {
      flags.push('MOCK_GPS_ACCURACY');
      reasons.push('GPS reported 0 m error radius, flagged as a suspicious telemetry anomaly.');
      hasSuspiciousMismatch = true;
      severityScore += 45;
    } else if (input.submittedAccuracy !== null && input.submittedAccuracy > 1500) {
      flags.push('LOW_GPS_ACCURACY');
      reasons.push(
        `GPS accuracy radius is coarse (±${Math.round(input.submittedAccuracy)} m); pending review.`,
      );
      hasPendingGps = true;
      severityScore += 20;
    }
  }

  // 3. EXIF GPS vs Submitted GPS mismatch (> 500 m)
  if (hasSubmittedGps && exifSummary.exifLat !== null && exifSummary.exifLng !== null) {
    const exifDistance = haversineDistanceMeters(
      exifSummary.exifLat,
      exifSummary.exifLng,
      input.submittedLat!,
      input.submittedLng!,
    );
    if (exifDistance > 500) {
      flags.push('EXIF_GPS_MISMATCH');
      reasons.push(
        `Embedded EXIF GPS location differs by ${exifDistance} m from submitted coordinates.`,
      );
      hasSuspiciousMismatch = true;
      severityScore += 65;
    }
  }

  // 4. Stale EXIF original timestamp (> 30 min older than server receipt time)
  if (exifSummary.dateTimeOriginal) {
    const exifMs = Date.parse(exifSummary.dateTimeOriginal);
    const srvMs = Date.parse(input.serverTimestampIso);
    if (Number.isFinite(exifMs) && Number.isFinite(srvMs)) {
      const ageMinutes = (srvMs - exifMs) / 60_000;
      if (ageMinutes > 30) {
        flags.push('STALE_CAPTURE_TIMESTAMP');
        reasons.push(
          `Photo EXIF capture time is ${Math.round(ageMinutes)} minutes older than server upload time.`,
        );
        hasSuspiciousMismatch = true;
        severityScore += 55;
      }
    }
  }

  // 5. Client capture_at vs trusted server upload timestamp clock skew (> 15 min)
  const capMs = Date.parse(input.capturedAtIso);
  const srvMs = Date.parse(input.serverTimestampIso);
  if (Number.isFinite(capMs) && Number.isFinite(srvMs)) {
    const skewMinutes = Math.abs(srvMs - capMs) / 60_000;
    if (skewMinutes > 15) {
      flags.push('TIMESTAMP_SKEW');
      reasons.push(
        `Reported capture timestamp differs from trusted server upload time by ${Math.round(skewMinutes)} minutes.`,
      );
      hasSuspiciousMismatch = true;
      severityScore += 45;
    }
  }

  // 6. Location verification against Complaint location (> 500 m)
  let distanceFromReportMeters: number | null = null;
  if (
    hasSubmittedGps &&
    input.referenceReportLat != null &&
    input.referenceReportLng != null &&
    Number.isFinite(input.referenceReportLat) &&
    Number.isFinite(input.referenceReportLng)
  ) {
    distanceFromReportMeters = haversineDistanceMeters(
      input.referenceReportLat,
      input.referenceReportLng,
      input.submittedLat!,
      input.submittedLng!,
    );
    if (distanceFromReportMeters > 500) {
      flags.push('GPS_SITE_MISMATCH');
      reasons.push(
        `Captured location is ${distanceFromReportMeters} m away from the complaint location (> 500 m threshold).`,
      );
      hasSuspiciousMismatch = true;
      severityScore += 65;
    }
  }

  // 7. BEFORE vs AFTER repair GPS shift (> 300 m)
  let distanceFromBeforeMeters: number | null = null;
  if (
    hasSubmittedGps &&
    input.referenceBeforeLat != null &&
    input.referenceBeforeLng != null &&
    Number.isFinite(input.referenceBeforeLat) &&
    Number.isFinite(input.referenceBeforeLng)
  ) {
    distanceFromBeforeMeters = haversineDistanceMeters(
      input.referenceBeforeLat,
      input.referenceBeforeLng,
      input.submittedLat!,
      input.submittedLng!,
    );
    if (distanceFromBeforeMeters > 300) {
      flags.push('BEFORE_AFTER_GPS_MISMATCH');
      reasons.push(
        `AFTER capture location shifted ${distanceFromBeforeMeters} m from BEFORE repair location.`,
      );
      hasSuspiciousMismatch = true;
      severityScore += 60;
    }
  }

  // 8. Duplicate SHA-256 and Perceptual Hash matching
  if (input.duplicateSha256Match) {
    flags.push('DUPLICATE_IMAGE');
    reasons.push('Exact SHA-256 hash matches a previously submitted image.');
    hasSuspiciousMismatch = true;
    severityScore += 80;
  }

  if (
    input.duplicatePerceptualMatchDistance !== null &&
    input.duplicatePerceptualMatchDistance !== undefined &&
    input.duplicatePerceptualMatchDistance <= 5
  ) {
    flags.push('DUPLICATE_PERCEPTUAL_HASH');
    reasons.push(
      `Perceptual image hash closely matches a previously submitted image (Hamming distance ${input.duplicatePerceptualMatchDistance}/64).`,
    );
    hasSuspiciousMismatch = true;
    severityScore += 75;
  }

  return {
    flags: Array.from(new Set(flags)),
    reasons,
    exifSummary,
    distanceFromReportMeters,
    distanceFromBeforeMeters,
    hasSuspiciousMismatch,
    hasPendingGps,
    severityScore: Math.min(100, severityScore),
  };
}
