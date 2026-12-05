import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { AiAssessmentSchema, AiCompareInputSchema } from '../../types/api';
import type { ComplaintStatus } from '../../types/enums';
import { applyTransition } from '../lib/audit/transition';
import { signEvidencePaths } from '../lib/complaints/buildComplaintItems';
import { analyzeEvidenceAuthenticity } from '../lib/forensics/analyzeEvidence';
import { haversineDistanceMeters } from '../lib/forensics/gpsForensics';
import { computePerceptualHash } from '../lib/forensics/perceptualHash';
import {
  fetchAuthenticityForComplaints,
  saveEvidenceAuthenticity,
} from '../lib/forensics/storeAuthenticity';
import { compareEvidenceImages } from '../lib/gemini/compareImages';
import { notifyNearbyCitizensOfRepair } from '../lib/notifications/nearbyVerification';
import { requireAuth, requireRole } from '../lib/permissions/auth';
import { getSupabaseAdminClient } from '../lib/supabase/admin';
import { parseWithSchema, sendError } from '../lib/validation/http';
import { singleImageUpload, validateImageBuffer } from '../lib/validation/image';

export const aiRouter = Router();

const aiCompareUuidSchema = AiCompareInputSchema.extend({
  complaint_id: z.string().uuid('complaint_id must be a valid UUID'),
});

interface EvidenceRow {
  id: string;
  evidence_type: 'REPORT' | 'BEFORE' | 'AFTER';
  image_path: string;
  latitude: number | null;
  longitude: number | null;
  gps_accuracy: number | null;
  captured_at: string;
  created_at: string;
}

/**
 * POST /api/ai/compare (CONTRACTOR on EVIDENCE_SUBMITTED, or OFFICER before VERIFIED_COMPLETE)
 * Compares the newest BEFORE (or REPORT) image against the newest AFTER image
 * using Gemini Vision, validates output with Zod, stores the advisory assessment,
 * and updates status/audit atomically. On any failure, stores nothing and leaves
 * complaint status unchanged.
 */
aiRouter.post(
  '/ai/compare',
  requireAuth,
  requireRole(['CONTRACTOR', 'OFFICER']),
  async (req: Request, res: Response) => {
    const parsed = parseWithSchema(aiCompareUuidSchema, req.body);
    if (!parsed.ok) {
      return sendError(res, 400, parsed.message);
    }

    const { complaint_id } = parsed.data;
    const { supabase, user, profile } = req.auth!;

    try {
      // 1. Verify complaint visibility via caller's RLS session (else 404)
      const { data: complaint, error: compErr } = await supabase
        .from('complaints')
        .select('id, category, description, status')
        .eq('id', complaint_id)
        .maybeSingle();

      if (compErr) {
        console.error('[ai/compare] Complaint lookup error:', compErr.message);
        return sendError(res, 500, 'Failed to verify complaint');
      }

      if (!complaint) {
        return sendError(res, 404, 'Complaint not found');
      }

      const currentStatus = complaint.status as ComplaintStatus;

      // 2. Role-specific state and assignment guards
      if (profile.role === 'CONTRACTOR') {
        const { data: newestAssign } = await supabase
          .from('assignments')
          .select('contractor_id')
          .eq('complaint_id', complaint_id)
          .order('assigned_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!newestAssign || newestAssign.contractor_id !== user.id) {
          return sendError(res, 403, 'You are not the assigned contractor for this complaint');
        }

        if (currentStatus !== 'EVIDENCE_SUBMITTED') {
          return sendError(
            res,
            409,
            `Contractors may run AI comparison only when status is EVIDENCE_SUBMITTED (current: ${currentStatus})`,
          );
        }
      } else if (profile.role === 'OFFICER') {
        if (currentStatus === 'VERIFIED_COMPLETE') {
          return sendError(
            res,
            409,
            'AI comparison cannot run after complaint is VERIFIED_COMPLETE',
          );
        }
      }

      // 3. Pick newest BEFORE (or REPORT fallback) and newest AFTER photo
      const { data: evRows, error: evErr } = await supabase
        .from('evidence')
        .select(
          'id, evidence_type, image_path, latitude, longitude, gps_accuracy, captured_at, created_at',
        )
        .eq('complaint_id', complaint_id)
        .order('created_at', { ascending: false });

      if (evErr) {
        console.error('[ai/compare] Evidence query error:', evErr.message);
        return sendError(res, 500, 'Failed to load complaint evidence');
      }

      const evidenceList = (evRows ?? []) as EvidenceRow[];
      const afterEv = evidenceList.find((e) => e.evidence_type === 'AFTER');
      if (!afterEv) {
        return sendError(
          res,
          409,
          'An AFTER photo must be uploaded before running AI comparison',
        );
      }

      const beforeEv =
        evidenceList.find((e) => e.evidence_type === 'BEFORE') ??
        evidenceList.find((e) => e.evidence_type === 'REPORT');

      if (!beforeEv) {
        return sendError(
          res,
          409,
          'A BEFORE or REPORT reference photo is required before running AI comparison',
        );
      }

      // 4. Download both photos on the server via caller's RLS-enforced storage session
      const [beforeDl, afterDl] = await Promise.all([
        supabase.storage.from('evidence').download(beforeEv.image_path),
        supabase.storage.from('evidence').download(afterEv.image_path),
      ]);

      if (beforeDl.error || !beforeDl.data || afterDl.error || !afterDl.data) {
        console.error(
          '[ai/compare] Storage download failed:',
          beforeDl.error?.message,
          afterDl.error?.message,
        );
        return sendError(res, 500, 'Failed to load evidence photos for AI comparison');
      }

      const beforeBytes = Buffer.from(await beforeDl.data.arrayBuffer());
      const afterBytes = Buffer.from(await afterDl.data.arrayBuffer());

      const beforeCheck = validateImageBuffer(beforeBytes);
      const afterCheck = validateImageBuffer(afterBytes);
      if (!beforeCheck.ok || !afterCheck.ok) {
        return sendError(res, 500, 'Stored evidence image format is invalid');
      }

      // 5. Call Gemini API (never returns fake/fallback output on error)
      const { result, model } = await compareEvidenceImages({
        beforeBytes,
        beforeMimeType: beforeCheck.image.mimeType,
        afterBytes,
        afterMimeType: afterCheck.image.mimeType,
        category: complaint.category,
        description: complaint.description,
      });

      // Merge any GPS distance or stored authenticity warnings into limitations
      const mergedLimitations = [...result.limitations];
      if (
        beforeEv.latitude !== null &&
        beforeEv.longitude !== null &&
        afterEv.latitude !== null &&
        afterEv.longitude !== null
      ) {
        const distM = haversineDistanceMeters(
          beforeEv.latitude,
          beforeEv.longitude,
          afterEv.latitude,
          afterEv.longitude,
        );
        if (distM > 300) {
          mergedLimitations.push(
            `GPS distance warning: BEFORE and AFTER coordinates are ${distM} m apart.`,
          );
        }
      }

      const storedAuth = await fetchAuthenticityForComplaints(supabase, [complaint_id]);
      for (const ev of [beforeEv, afterEv]) {
        const authRow = storedAuth.get(ev.id);
        if (authRow?.is_fake) {
          mergedLimitations.push(
            `Fake/spoofed ${ev.evidence_type} photo flag: ${authRow.summary}`,
          );
        }
      }

      // 6. Store assessment using service role (clients cannot insert ai_assessments)
      const admin = getSupabaseAdminClient();
      const { data: savedAi, error: saveErr } = await admin
        .from('ai_assessments')
        .insert({
          complaint_id,
          before_evidence_id: beforeEv.id,
          after_evidence_id: afterEv.id,
          outcome: result.outcome,
          reason: result.reason,
          same_location_confidence: result.same_location_confidence,
          image_quality: result.image_quality,
          limitations: Array.from(new Set(mergedLimitations)),
          severity: result.severity,
          model,
        })
        .select(
          'id, complaint_id, outcome, reason, same_location_confidence, image_quality, limitations, severity, model, created_at',
        )
        .single();

      if (saveErr || !savedAi) {
        console.error('[ai/compare] Failed storing assessment:', saveErr?.message);
        return sendError(res, 500, 'Failed to store AI assessment');
      }

      // 7. Transition status & record audit event
      const transition =
        currentStatus === 'EVIDENCE_SUBMITTED'
          ? await applyTransition({
              complaintId: complaint_id,
              allowedFrom: ['EVIDENCE_SUBMITTED'],
              steps: [
                { toStatus: 'AI_ASSESSED', action: 'AI_ASSESSMENT_COMPLETED' },
                { toStatus: 'AWAITING_CITIZEN', action: 'MOVED_TO_AWAITING_CITIZEN' },
              ],
              actor: { id: user.id, role: profile.role },
              details: {
                ai_assessment_id: savedAi.id,
                outcome: savedAi.outcome,
                model,
              },
            })
          : await applyTransition({
              complaintId: complaint_id,
              allowedFrom: [currentStatus],
              steps: [{ action: 'AI_ASSESSMENT_RERUN' }],
              actor: { id: user.id, role: profile.role },
              details: {
                ai_assessment_id: savedAi.id,
                outcome: savedAi.outcome,
                model,
              },
            });

      if (!transition.ok) {
        await admin.from('ai_assessments').delete().eq('id', savedAi.id);
        return sendError(
          res,
          transition.statusCode === 404 ? 404 : transition.statusCode === 409 ? 409 : 500,
          transition.error,
        );
      }

      if (transition.status === 'AWAITING_CITIZEN') {
        await notifyNearbyCitizensOfRepair(complaint_id).catch((err) => {
          console.warn('[ai/compare] Nearby citizen notification failed:', err);
        });
      }

      const signed = await signEvidencePaths(supabase, [
        beforeEv.image_path,
        afterEv.image_path,
      ]);

      const responsePayload = AiAssessmentSchema.parse({
        id: savedAi.id,
        complaint_id: savedAi.complaint_id,
        outcome: savedAi.outcome,
        reason: savedAi.reason,
        same_location_confidence: savedAi.same_location_confidence,
        image_quality: savedAi.image_quality,
        limitations: Array.isArray(savedAi.limitations) ? savedAi.limitations : [],
        severity: savedAi.severity ?? null,
        requires_human_review: true,
        model: savedAi.model,
        created_at: savedAi.created_at,
        before_photo_url: signed.get(beforeEv.image_path) ?? '',
        after_photo_url: signed.get(afterEv.image_path) ?? '',
      });

      return res.status(200).json(responsePayload);
    } catch (err) {
      console.error('[ai/compare] Comparison error:', err);
      return sendError(res, 500, 'AI image comparison failed. Please try again.');
    }
  },
);

const verifyStoredSchema = z.object({
  complaint_id: z.string().uuid('complaint_id must be a valid UUID'),
  evidence_type: z.enum(['REPORT', 'BEFORE', 'AFTER']).optional(),
});

/**
 * POST /api/ai/verify-photo
 * Runs the AI Fake Image & Fake GPS-Tag detector either on:
 *  - an existing visible complaint's stored evidence (JSON { complaint_id, evidence_type? }), or
 *  - a directly uploaded test image for OFFICER/ADMIN/CONTRACTOR (multipart `image`).
 */
aiRouter.post(
  '/ai/verify-photo',
  requireAuth,
  (req, res, next) => {
    if (req.is('multipart/form-data')) {
      return singleImageUpload('image')(req, res, next);
    }
    return next();
  },
  async (req: Request, res: Response) => {
    const { supabase, profile } = req.auth!;

    // Mode 1: Direct multipart inspection (OFFICER, ADMIN, CONTRACTOR only; Citizen stays camera-only)
    if (req.file) {
      if (profile.role === 'CITIZEN') {
        return sendError(
          res,
          403,
          'Citizens must submit live camera captures through complaint reporting.',
        );
      }

      const imageCheck = validateImageBuffer(req.file.buffer);
      if (!imageCheck.ok) {
        return sendError(res, 400, imageCheck.message);
      }

      const rawLat = req.body?.latitude;
      const rawLng = req.body?.longitude;
      const rawAcc = req.body?.gps_accuracy;
      const lat =
        rawLat !== undefined && rawLat !== '' && Number.isFinite(Number(rawLat))
          ? Number(rawLat)
          : null;
      const lng =
        rawLng !== undefined && rawLng !== '' && Number.isFinite(Number(rawLng))
          ? Number(rawLng)
          : null;
      const acc =
        rawAcc !== undefined && rawAcc !== '' && Number.isFinite(Number(rawAcc))
          ? Number(rawAcc)
          : null;

      const serverTimestampIso = new Date().toISOString();
      const perceptualHash = await computePerceptualHash(imageCheck.image.buffer);

      const scan = await analyzeEvidenceAuthenticity({
        buffer: imageCheck.image.buffer,
        mimeType: imageCheck.image.mimeType,
        evidenceType: 'SCAN',
        sha256Hash: imageCheck.image.sha256,
        perceptualHash,
        submittedLat: lat,
        submittedLng: lng,
        submittedAccuracy: acc,
        capturedAtIso: serverTimestampIso,
        serverTimestampIso,
        runAiAnalyzer: true,
      });

      return res.status(200).json({ authenticity: scan.authenticity });
    }

    // Mode 2: Re-scan stored evidence of a complaint visible to caller
    const parsed = parseWithSchema(verifyStoredSchema, req.body);
    if (!parsed.ok) {
      return sendError(res, 400, parsed.message);
    }

    try {
      const { complaint_id, evidence_type } = parsed.data;
      const { data: complaint, error: compErr } = await supabase
        .from('complaints')
        .select('id, category, latitude, longitude')
        .eq('id', complaint_id)
        .maybeSingle();

      if (compErr) {
        return sendError(res, 500, 'Failed to query complaint');
      }
      if (!complaint) {
        return sendError(res, 404, 'Complaint not found');
      }

      const { data: evRows, error: evErr } = await supabase
        .from('evidence')
        .select(
          'id, evidence_type, image_path, latitude, longitude, gps_accuracy, captured_at, created_at',
        )
        .eq('complaint_id', complaint_id)
        .order('created_at', { ascending: false });

      if (evErr) {
        return sendError(res, 500, 'Failed to query complaint evidence');
      }

      const list = (evRows ?? []) as EvidenceRow[];
      const targetTypes: Array<'REPORT' | 'BEFORE' | 'AFTER'> = evidence_type
        ? [evidence_type]
        : ['REPORT', 'BEFORE', 'AFTER'];

      const reportEv = list.find((e) => e.evidence_type === 'REPORT');
      const beforeEv = list.find((e) => e.evidence_type === 'BEFORE');

      const results: Record<string, unknown> = {};

      for (const t of targetTypes) {
        const ev = list.find((e) => e.evidence_type === t);
        if (!ev) continue;

        const dl = await supabase.storage.from('evidence').download(ev.image_path);
        if (dl.error || !dl.data) continue;

        const bytes = Buffer.from(await dl.data.arrayBuffer());
        const check = validateImageBuffer(bytes);
        if (!check.ok) continue;

        const pHash = await computePerceptualHash(bytes);
        const scan = await analyzeEvidenceAuthenticity({
          buffer: bytes,
          mimeType: check.image.mimeType,
          evidenceType: t,
          category: complaint.category,
          sha256Hash: check.image.sha256,
          perceptualHash: pHash,
          submittedLat: ev.latitude,
          submittedLng: ev.longitude,
          submittedAccuracy: ev.gps_accuracy,
          capturedAtIso: ev.captured_at,
          serverTimestampIso: ev.created_at,
          referenceReportLat:
            t !== 'REPORT' ? (reportEv?.latitude ?? complaint.latitude ?? null) : null,
          referenceReportLng:
            t !== 'REPORT' ? (reportEv?.longitude ?? complaint.longitude ?? null) : null,
          referenceBeforeLat: t === 'AFTER' ? (beforeEv?.latitude ?? null) : null,
          referenceBeforeLng: t === 'AFTER' ? (beforeEv?.longitude ?? null) : null,
          runAiAnalyzer: true,
        });

        await saveEvidenceAuthenticity({
          complaintId: complaint_id,
          evidenceId: ev.id,
          evidenceType: t,
          authenticity: scan.authenticity,
          exifSummary: scan.exifSummary,
        });

        results[t.toLowerCase()] = scan.authenticity;
      }

      return res.status(200).json({ geo_verification: results });
    } catch (err) {
      console.error('[ai/verify-photo] Unexpected error:', err);
      return sendError(res, 500, 'Failed to verify evidence photos');
    }
  },
);
