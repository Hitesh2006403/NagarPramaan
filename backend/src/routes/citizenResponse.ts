import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { CitizenResponsePayloadSchema } from '../../types/api';
import { applyTransition, type TransitionStep } from '../lib/audit/transition';
import { recalculateRatingsForComplaint } from '../lib/ratings/calculateRatings';
import { requireAuth, requireRole } from '../lib/permissions/auth';
import { getSupabaseAdminClient } from '../lib/supabase/admin';
import { parseWithSchema, sendError } from '../lib/validation/http';

export const citizenResponseRouter = Router();

const citizenResponseInputUuidSchema = CitizenResponsePayloadSchema.extend({
  complaint_id: z.string().uuid('complaint_id must be a valid UUID'),
});

/**
 * POST /api/citizen-response (CITIZEN owner only)
 * Records the citizen's response (FIXED | PARTIALLY_FIXED | NOT_FIXED) while
 * status is AWAITING_CITIZEN and performs an atomic two-step audit transition:
 * - FIXED -> CITIZEN_ACCEPTS -> OFFICER_REVIEW
 * - PARTIALLY_FIXED / NOT_FIXED -> CITIZEN_REJECTS -> DISPUTE_REVIEW
 */
citizenResponseRouter.post(
  '/citizen-response',
  requireAuth,
  requireRole(['CITIZEN']),
  async (req: Request, res: Response) => {
    const parsed = parseWithSchema(citizenResponseInputUuidSchema, req.body);
    if (!parsed.ok) {
      return sendError(res, 400, parsed.message);
    }

    const { complaint_id, response, comment, quality_rating } = parsed.data;
    const { supabase, user, profile } = req.auth!;

    try {
      // 1. Verify ownership via caller's RLS session (404 if not owner / not found)
      const { data: complaint, error: compErr } = await supabase
        .from('complaints')
        .select('id, status')
        .eq('id', complaint_id)
        .maybeSingle();

      if (compErr) {
        console.error('[citizen-response] Complaint lookup error:', compErr.message);
        return sendError(res, 500, 'Failed to verify complaint');
      }

      if (!complaint) {
        return sendError(res, 404, 'Complaint not found');
      }

      if (complaint.status !== 'AWAITING_CITIZEN') {
        return sendError(
          res,
          409,
          `Citizen response is only allowed while status is AWAITING_CITIZEN (current: ${complaint.status})`,
        );
      }

      // Guard against duplicate feedback for the same repair round
      const [{ data: latestAfter }, { data: existingResp }] = await Promise.all([
        supabase
          .from('evidence')
          .select('created_at')
          .eq('complaint_id', complaint_id)
          .eq('evidence_type', 'AFTER')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('citizen_responses')
          .select('id, created_at')
          .eq('complaint_id', complaint_id)
          .eq('citizen_id', user.id)
          .eq('verification_source', 'OWNER')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (
        existingResp &&
        (!latestAfter || Date.parse(existingResp.created_at) >= Date.parse(latestAfter.created_at))
      ) {
        return sendError(res, 409, 'Feedback already submitted for this completed repair');
      }

      // 2. Insert citizen response through caller's RLS session (preserve prior responses)
      const { data: inserted, error: insertErr } = await supabase
        .from('citizen_responses')
        .insert({
          complaint_id,
          citizen_id: user.id,
          response,
          comment: comment && comment.length > 0 ? comment : null,
          ...(typeof quality_rating === 'number' ? { quality_rating } : {}),
        })
        .select('id')
        .single();

      if (insertErr || !inserted) {
        console.error('[citizen-response] Insert failed:', insertErr?.message);
        return sendError(res, 500, 'Failed to record citizen response');
      }

      // 3. Atomic 2-step transition
      const steps: TransitionStep[] =
        response === 'FIXED'
          ? [
              { toStatus: 'CITIZEN_ACCEPTS', action: 'CITIZEN_RESPONSE_FIXED' },
              { toStatus: 'OFFICER_REVIEW', action: 'MOVED_TO_OFFICER_REVIEW' },
            ]
          : [
              {
                toStatus: 'CITIZEN_REJECTS',
                action: `CITIZEN_RESPONSE_${response}`,
              },
              { toStatus: 'DISPUTE_REVIEW', action: 'MOVED_TO_DISPUTE_REVIEW' },
            ];

      const transition = await applyTransition({
        complaintId: complaint_id,
        allowedFrom: ['AWAITING_CITIZEN'],
        steps,
        actor: { id: user.id, role: profile.role },
        details: {
          citizen_response_id: inserted.id,
          response,
          has_comment: Boolean(comment && comment.length > 0),
        },
      });

      if (!transition.ok) {
        const admin = getSupabaseAdminClient();
        await admin.from('citizen_responses').delete().eq('id', inserted.id);
        return sendError(
          res,
          transition.statusCode === 404 ? 404 : transition.statusCode === 409 ? 409 : 500,
          transition.error,
        );
      }

      await recalculateRatingsForComplaint(complaint_id).catch((err) => {
        console.warn('[citizen-response] Rating refresh failed:', err);
      });

      return res.status(201).json({
        id: inserted.id,
        status: transition.status,
      });
    } catch (err) {
      console.error('[citizen-response] Unexpected error:', err);
      return sendError(res, 500, 'Failed to submit citizen response');
    }
  },
);
