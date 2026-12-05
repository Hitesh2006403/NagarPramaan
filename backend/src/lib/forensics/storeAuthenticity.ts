import type { SupabaseClient } from '@supabase/supabase-js';
import type { EvidenceAuthenticity, VerificationStatus } from '../../../types/api';
import { getSupabaseAdminClient } from '../supabase/admin';
import type { ExifInspectionResult } from './gpsForensics';
import {
  isInformativePerceptualHash,
  perceptualHammingDistance,
} from './perceptualHash';

export interface StoredAuthenticityRow {
  evidence_id: string;
  complaint_id: string;
  evidence_type: 'REPORT' | 'BEFORE' | 'AFTER';
  verification_status?: VerificationStatus | null;
  verdict: EvidenceAuthenticity['verdict'];
  confidence: number;
  is_fake: boolean;
  flags: string[];
  reasons: string[];
  summary: string;
  distance_from_report_m: number | null;
  sha256_hash?: string | null;
  perceptual_hash?: string | null;
  server_timestamp?: string | null;
  exif_summary?: Record<string, unknown> | null;
  model: string | null;
}

function isMissingRelationOrColumnError(
  err: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    err.code === 'PGRST205' ||
    /evidence_authenticity|perceptual_hash|verification_status|server_timestamp|sha256_hash/i.test(
      err.message ?? '',
    )
  );
}

/**
 * Checks whether a SHA-256 hash or perceptual dHash matches any previously submitted
 * evidence in the database (optionally excluding the current complaint for SHA-256 or including all prior rows).
 */
export async function findDuplicateImageMatches(params: {
  sha256Hash: string;
  perceptualHash: string | null;
  excludeComplaintId?: string;
}): Promise<{
  sha256Match: boolean;
  perceptualMatchDistance: number | null;
}> {
  const admin = getSupabaseAdminClient();

  let shaQuery = admin
    .from('evidence')
    .select('id')
    .eq('image_hash', params.sha256Hash)
    .limit(1);

  if (params.excludeComplaintId) {
    shaQuery = shaQuery.neq('complaint_id', params.excludeComplaintId);
  }

  const shaRes = await shaQuery;
  const sha256Match = Boolean(shaRes.data && shaRes.data.length > 0);

  let perceptualMatchDistance: number | null = null;
  if (isInformativePerceptualHash(params.perceptualHash)) {
    let pQuery = admin
      .from('evidence_authenticity')
      .select('complaint_id, perceptual_hash')
      .not('perceptual_hash', 'is', null)
      .order('created_at', { ascending: false })
      .limit(200);

    if (params.excludeComplaintId) {
      pQuery = pQuery.neq('complaint_id', params.excludeComplaintId);
    }

    const pRes = await pQuery;
    if (!pRes.error && pRes.data) {
      for (const row of pRes.data as Array<{ perceptual_hash: string | null }>) {
        if (!isInformativePerceptualHash(row.perceptual_hash)) continue;
        const dist = perceptualHammingDistance(params.perceptualHash, row.perceptual_hash);
        if (dist <= 5 && (perceptualMatchDistance === null || dist < perceptualMatchDistance)) {
          perceptualMatchDistance = dist;
        }
      }
    }
  }

  return { sha256Match, perceptualMatchDistance };
}

/**
 * Persists an evidence verification record using service-role privileges.
 * Falls back cleanly to base 006 columns if migration 007 has not been applied yet.
 */
export async function saveEvidenceAuthenticity(params: {
  complaintId: string;
  evidenceId: string;
  evidenceType: 'REPORT' | 'BEFORE' | 'AFTER';
  authenticity: EvidenceAuthenticity;
  exifSummary: ExifInspectionResult;
}): Promise<void> {
  try {
    const admin = getSupabaseAdminClient();
    const basePayload = {
      complaint_id: params.complaintId,
      evidence_id: params.evidenceId,
      evidence_type: params.evidenceType,
      verdict: params.authenticity.verdict,
      confidence: params.authenticity.confidence,
      is_fake: params.authenticity.is_fake,
      flags: params.authenticity.flags,
      reasons: params.authenticity.reasons,
      summary: params.authenticity.summary,
      exif_summary: {
        ...params.exifSummary,
        ...(params.authenticity.area_name ? { area_name: params.authenticity.area_name } : {}),
      },
      distance_from_report_m: params.authenticity.distance_from_report_m ?? null,
      model: params.authenticity.model ?? null,
    };

    const extendedPayload = {
      ...basePayload,
      verification_status: params.authenticity.verification_status ?? 'PENDING_REVIEW',
      sha256_hash: params.authenticity.sha256_hash ?? null,
      perceptual_hash: params.authenticity.perceptual_hash ?? null,
      server_timestamp: params.authenticity.server_timestamp ?? new Date().toISOString(),
    };

    const { error } = await admin
      .from('evidence_authenticity')
      .upsert(extendedPayload, { onConflict: 'evidence_id' });

    if (error && isMissingRelationOrColumnError(error)) {
      const retry = await admin
        .from('evidence_authenticity')
        .upsert(basePayload, { onConflict: 'evidence_id' });

      if (retry.error && !isMissingRelationOrColumnError(retry.error)) {
        console.warn('[forensics/store] Retry store failed:', retry.error.message);
      }
    } else if (error) {
      console.warn('[forensics/store] Could not store verification row:', error.message);
    }
  } catch (err) {
    console.warn('[forensics/store] Unexpected storage warning:', err);
  }
}

/**
 * Loads stored verification records for a batch of complaint IDs via caller's RLS session.
 */
export async function fetchAuthenticityForComplaints(
  supabase: SupabaseClient,
  complaintIds: string[],
): Promise<Map<string, StoredAuthenticityRow>> {
  const byEvidenceId = new Map<string, StoredAuthenticityRow>();
  if (complaintIds.length === 0) {
    return byEvidenceId;
  }

  let { data, error } = await supabase
    .from('evidence_authenticity')
    .select(
      'evidence_id, complaint_id, evidence_type, verification_status, verdict, confidence, is_fake, flags, reasons, summary, distance_from_report_m, sha256_hash, perceptual_hash, server_timestamp, exif_summary, model',
    )
    .in('complaint_id', complaintIds);

  if (error && isMissingRelationOrColumnError(error)) {
    const fallback = await supabase
      .from('evidence_authenticity')
      .select(
        'evidence_id, complaint_id, evidence_type, verdict, confidence, is_fake, flags, reasons, summary, distance_from_report_m, exif_summary, model',
      )
      .in('complaint_id', complaintIds);
    data = fallback.data as typeof data;
    error = fallback.error;
  }

  if (error) {
    if (!isMissingRelationOrColumnError(error)) {
      console.warn('[forensics/fetch] Query warning:', error.message);
    }
    return byEvidenceId;
  }

  for (const row of (data ?? []) as StoredAuthenticityRow[]) {
    byEvidenceId.set(row.evidence_id, row);
  }
  return byEvidenceId;
}
