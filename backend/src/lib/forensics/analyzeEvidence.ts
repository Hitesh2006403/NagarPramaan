import type {
  AuthenticityVerdict,
  EvidenceAuthenticity,
  VerificationStatus,
} from '../../../types/api';
import { getSuspiciousImageAnalyzer } from '../ai/suspiciousImageAnalyzer';
import {
  formatGeoLabel,
  runDeterministicForensics,
  type ExifInspectionResult,
} from './gpsForensics';

export interface AnalyzeEvidenceInput {
  buffer: Buffer;
  mimeType: string;
  evidenceType: 'REPORT' | 'BEFORE' | 'AFTER' | 'SCAN';
  category?: string;
  sha256Hash: string;
  perceptualHash: string | null;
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
  /** Keep false on standard uploads so AI remains a separate future-ready module. */
  runAiAnalyzer?: boolean;
}

export interface AnalyzeEvidenceOutput {
  authenticity: EvidenceAuthenticity;
  exifSummary: ExifInspectionResult;
  distanceFromReportMeters: number | null;
}

/**
 * Computes civic evidence verification status ('VERIFIED' | 'SUSPICIOUS' | 'PENDING_REVIEW')
 * from GPS coordinates, trusted server timestamp, EXIF metadata, SHA-256 & perceptual hashes,
 * and location matching against the complaint location.
 *
 * Missing GPS data -> PENDING_REVIEW (never labeled fake).
 * Location / hash / metadata mismatch -> SUSPICIOUS (never auto-labeled fake).
 * Optional future-ready AI analysis runs only when explicitly requested via `runAiAnalyzer: true`.
 */
export async function analyzeEvidenceAuthenticity(
  input: AnalyzeEvidenceInput,
): Promise<AnalyzeEvidenceOutput> {
  const det = await runDeterministicForensics({
    buffer: input.buffer,
    submittedLat: input.submittedLat,
    submittedLng: input.submittedLng,
    submittedAccuracy: input.submittedAccuracy,
    capturedAtIso: input.capturedAtIso,
    serverTimestampIso: input.serverTimestampIso,
    captureSource: input.captureSource,
    referenceReportLat: input.referenceReportLat,
    referenceReportLng: input.referenceReportLng,
    referenceBeforeLat: input.referenceBeforeLat,
    referenceBeforeLng: input.referenceBeforeLng,
    duplicateSha256Match: input.duplicateSha256Match,
    duplicatePerceptualMatchDistance: input.duplicatePerceptualMatchDistance,
  });

  let aiNotes: string[] = [];
  let aiFlags: string[] = [];
  let aiModel: string | null = null;
  let aiConfidence = 0;

  if (input.runAiAnalyzer) {
    try {
      const analyzer = getSuspiciousImageAnalyzer();
      const aiRes = await analyzer.analyze({
        imageBytes: input.buffer,
        mimeType: input.mimeType,
        evidenceType: input.evidenceType,
        category: input.category,
        submittedLat: input.submittedLat,
        submittedLng: input.submittedLng,
        gpsAccuracy: input.submittedAccuracy,
        capturedAtIso: input.capturedAtIso,
      });
      aiModel = aiRes.model;
      aiConfidence = aiRes.confidence;
      aiFlags = aiRes.flags;
      if (aiRes.suspicious || aiRes.flags.length > 0) {
        aiNotes = [`Advisory AI module: ${aiRes.summary}`];
      }
    } catch (err) {
      console.warn(
        '[forensics/analyze] Optional AI analyzer unavailable:',
        err instanceof Error ? err.message : err,
      );
    }
  }

  const combinedFlags = Array.from(new Set([...det.flags, ...aiFlags]));
  const combinedReasons = [...aiNotes, ...det.reasons];

  let verificationStatus: VerificationStatus;
  let verdict: AuthenticityVerdict;

  if (det.hasSuspiciousMismatch || aiFlags.length > 0) {
    verificationStatus = 'SUSPICIOUS';
    verdict = 'SUSPICIOUS';
  } else if (det.hasPendingGps) {
    verificationStatus = 'PENDING_REVIEW';
    verdict = 'UNVERIFIED';
  } else {
    verificationStatus = 'VERIFIED';
    verdict = 'AUTHENTIC';
  }

  const hasGps = input.submittedLat !== null && input.submittedLng !== null;
  const geoLabel = formatGeoLabel(input.submittedLat, input.submittedLng);

  const summary =
    verificationStatus === 'SUSPICIOUS'
      ? combinedReasons[0] ?? 'Location mismatch, duplicate hash, or metadata anomaly flagged for officer review.'
      : verificationStatus === 'PENDING_REVIEW'
        ? combinedReasons[0] ?? 'Photo stored securely; GPS unavailable or coarse, pending human review.'
        : 'Live camera capture, GPS coordinates, hashes, and server timestamp verified.';

  const confidence =
    verificationStatus === 'VERIFIED'
      ? Math.max(90, aiConfidence)
      : verificationStatus === 'SUSPICIOUS'
        ? Math.max(det.severityScore, aiConfidence, 65)
        : 50;

  return {
    authenticity: {
      verification_status: verificationStatus,
      verdict,
      confidence: Math.min(100, Math.max(0, confidence)),
      // Never auto-label an image as fake from missing GPS or location mismatch
      is_fake: false,
      flags: combinedFlags,
      reasons:
        combinedReasons.length > 0
          ? combinedReasons
          : [summary],
      summary,
      has_gps: hasGps,
      geo_label: geoLabel,
      gps_accuracy: input.submittedAccuracy,
      distance_from_report_m: det.distanceFromReportMeters,
      sha256_hash: input.sha256Hash,
      perceptual_hash: input.perceptualHash,
      captured_at: input.capturedAtIso,
      server_timestamp: input.serverTimestampIso,
      model: aiModel,
    },
    exifSummary: det.exifSummary,
    distanceFromReportMeters: det.distanceFromReportMeters,
  };
}
