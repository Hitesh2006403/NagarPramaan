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
import { reverseGeocodeArea } from './reverseGeocode';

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
  isCivicIssue: boolean;
  aiUnavailable?: boolean;
}

/**
 * Enables live Gemini visual checks automatically in non-test environments,
 * or in tests when `x-enforce-ai-verification: true` is sent.
 */
export function shouldEnforceAiVerification(explicitHeader?: string | string[]): boolean {
  const headerVal = Array.isArray(explicitHeader) ? explicitHeader[0] : explicitHeader;
  if (headerVal === 'true') return true;
  if (headerVal === 'false') return false;
  return process.env.NODE_ENV !== 'test';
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
  let aiVerdict: AuthenticityVerdict | null = null;
  let aiIsFake = false;
  let aiIsCivicIssue = true;
  let aiUnavailable = false;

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
      aiVerdict = aiRes.verdict;
      aiIsFake = aiRes.isFake;
      aiIsCivicIssue = aiRes.isCivicIssue;
      if (aiIsFake || !aiIsCivicIssue || aiRes.suspicious || aiRes.flags.length > 0) {
        aiNotes = [`AI visual check (${aiRes.verdict}): ${aiRes.summary}`];
      }
    } catch (err) {
      aiUnavailable = true;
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

  if (aiIsFake || aiVerdict === 'FAKE') {
    verificationStatus = 'SUSPICIOUS';
    verdict = 'FAKE';
  } else if (det.hasSuspiciousMismatch || aiFlags.length > 0 || aiVerdict === 'SUSPICIOUS') {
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
  const coordsLabel = formatGeoLabel(input.submittedLat, input.submittedLng);
  const areaName = hasGps
    ? await reverseGeocodeArea(input.submittedLat, input.submittedLng, { timeoutMs: 1500 })
    : null;
  const geoLabel =
    areaName && coordsLabel ? `${areaName} · ${coordsLabel}` : coordsLabel;

  const summary =
    verdict === 'FAKE'
      ? combinedReasons[0] ?? 'AI visual forensics detected manipulated, recaptured, or spoofed photo evidence.'
      : verificationStatus === 'SUSPICIOUS'
        ? combinedReasons[0] ?? 'Location mismatch, duplicate hash, or metadata anomaly flagged for officer review.'
        : verificationStatus === 'PENDING_REVIEW'
          ? combinedReasons[0] ?? 'Photo stored securely; GPS unavailable or coarse, pending human review.'
          : areaName
            ? `Live camera capture in ${areaName}, GPS coordinates, hashes, and server timestamp verified.`
            : 'Live camera capture, GPS coordinates, hashes, and server timestamp verified.';

  const confidence =
    verdict === 'FAKE'
      ? Math.max(aiConfidence, 85)
      : verificationStatus === 'VERIFIED'
        ? Math.max(90, aiConfidence)
        : verificationStatus === 'SUSPICIOUS'
          ? Math.max(det.severityScore, aiConfidence, 65)
          : 50;

  return {
    authenticity: {
      verification_status: verificationStatus,
      verdict,
      confidence: Math.min(100, Math.max(0, confidence)),
      // Only set true when AI visual forensics detects a spoof/manipulation, never solely from missing GPS or distance
      is_fake: aiIsFake,
      flags: combinedFlags,
      reasons:
        combinedReasons.length > 0
          ? combinedReasons
          : [summary],
      summary,
      has_gps: hasGps,
      area_name: areaName,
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
    isCivicIssue: aiIsCivicIssue,
    aiUnavailable,
  };
}
