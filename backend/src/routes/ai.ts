import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { AiAssessmentSchema, AiCompareInputSchema } from '../../types/api';
import type { ComplaintStatus } from '../../types/enums';
import { applyTransition } from '../lib/audit/transition';
import { signEvidencePaths } from '../lib/complaints/buildComplaintItems';
import { compareEvidenceImages } from '../lib/gemini/compareImages';
import { requireAuth, requireRole } from '../lib/permissions/auth';
import { getSupabaseAdminClient } from '../lib/supabase/admin';
import { parseWithSchema, sendError } from '../lib/validation/http';
import { validateImageBuffer } from '../lib/validation/image';

export const aiRouter = Router();

const aiCompareUuidSchema = AiCompareInputSchema.extend({
  complaint_id: z.string().uuid('complaint_id must be a valid UUID'),
});

interface EvidenceRow {
  id: string;
  evidence_type: 'REPORT' | 'BEFORE' | 'AFTER';
  image_path: string;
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
        .select('id, evidence_type, image_path, created_at')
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
          limitations: result.limitations,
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
