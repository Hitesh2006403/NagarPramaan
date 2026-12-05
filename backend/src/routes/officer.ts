import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  OfficerClassificationCorrectionInputSchema,
  OfficerDecisionPayloadSchema,
  ReopenPayloadSchema,
} from '../../types/api';
import type { ComplaintStatus, OfficerDecision } from '../../types/enums';
import { applyTransition } from '../lib/audit/transition';
import { recalculateRatingsForComplaint } from '../lib/ratings/calculateRatings';
import { requireAuth, requireRole } from '../lib/permissions/auth';
import { getSupabaseAdminClient } from '../lib/supabase/admin';
import { parseWithSchema, sendError } from '../lib/validation/http';

export const officerRouter = Router();

const ALLOWED_DECISION_STATUSES: ComplaintStatus[] = [
  'EVIDENCE_SUBMITTED',
  'AI_ASSESSED',
  'AWAITING_CITIZEN',
  'OFFICER_REVIEW',
  'DISPUTE_REVIEW',
];

const DECISION_TO_STATUS: Record<OfficerDecision, ComplaintStatus> = {
  VERIFIED_COMPLETE: 'VERIFIED_COMPLETE',
  FURTHER_REPAIR_REQUIRED: 'FURTHER_REPAIR_REQUIRED',
  DISPUTE_UNDER_REVIEW: 'DISPUTE_REVIEW',
  EVIDENCE_INSUFFICIENT: 'OFFICER_REVIEW',
};

const decisionUuidSchema = OfficerDecisionPayloadSchema.extend({
  complaint_id: z.string().uuid('complaint_id must be a valid UUID'),
});

const reopenUuidSchema = ReopenPayloadSchema.extend({
  complaint_id: z.string().uuid('complaint_id must be a valid UUID'),
});

/**
 * POST /api/officer-decision (OFFICER in complaint's ward only)
 * Records an officer's decision (preserving all prior decisions) and
 * atomically updates status + hash-linked audit log.
 */
officerRouter.post(
  '/officer-decision',
  requireAuth,
  requireRole(['OFFICER']),
  async (req: Request, res: Response) => {
    const parsed = parseWithSchema(decisionUuidSchema, req.body);
    if (!parsed.ok) {
      return sendError(res, 400, parsed.message);
    }

    const { complaint_id, decision, reason } = parsed.data;
    const { supabase, user, profile } = req.auth!;

    try {
      const { data: complaint, error: compErr } = await supabase
        .from('complaints')
        .select('id, status')
        .eq('id', complaint_id)
        .maybeSingle();

      if (compErr) {
        console.error('[officer-decision] Complaint lookup error:', compErr.message);
        return sendError(res, 500, 'Failed to verify complaint');
      }

      if (!complaint) {
        return sendError(res, 404, 'Complaint not found');
      }

      const currentStatus = complaint.status as ComplaintStatus;
      if (!ALLOWED_DECISION_STATUSES.includes(currentStatus)) {
        return sendError(
          res,
          409,
          `Officer decision cannot be recorded while status is ${currentStatus}`,
        );
      }

      // Insert decision row through caller's RLS session
      const { data: decisionRow, error: insertErr } = await supabase
        .from('officer_decisions')
        .insert({
          complaint_id,
          officer_id: user.id,
          decision,
          reason,
        })
        .select('id')
        .single();

      if (insertErr || !decisionRow) {
        console.error('[officer-decision] Insert failed:', insertErr?.message);
        return sendError(res, 500, 'Failed to record officer decision');
      }

      const targetStatus = DECISION_TO_STATUS[decision];
      const transition = await applyTransition({
        complaintId: complaint_id,
        allowedFrom: ALLOWED_DECISION_STATUSES,
        steps: [
          {
            toStatus: targetStatus,
            action: `OFFICER_DECISION_${decision}`,
          },
        ],
        actor: { id: user.id, role: profile.role },
        details: {
          officer_decision_id: decisionRow.id,
          decision,
          reason,
        },
      });

      if (!transition.ok) {
        const admin = getSupabaseAdminClient();
        await admin.from('officer_decisions').delete().eq('id', decisionRow.id);
        return sendError(
          res,
          transition.statusCode === 404 ? 404 : transition.statusCode === 409 ? 409 : 500,
          transition.error,
        );
      }

      if (decision === 'VERIFIED_COMPLETE') {
        const admin = getSupabaseAdminClient();
        await admin
          .from('complaints')
          .update({ resolved_at: new Date().toISOString() })
          .eq('id', complaint_id);
      }

      // Refresh separate Ward & Contractor performance ratings automatically
      await recalculateRatingsForComplaint(complaint_id).catch((err) => {
        console.warn('[officer-decision] Rating refresh failed:', err);
      });

      return res.status(201).json({
        id: decisionRow.id,
        status: transition.status,
      });
    } catch (err) {
      console.error('[officer-decision] Unexpected error:', err);
      return sendError(res, 500, 'Failed to record officer decision');
    }
  },
);

/**
 * POST /api/reopen (OFFICER in complaint's ward only)
 * Allowed when status is FURTHER_REPAIR_REQUIRED, or when status is
 * OFFICER_REVIEW and the newest officer_decision is EVIDENCE_INSUFFICIENT.
 * Inserts a reopen_events row and moves complaint status to REASSIGNED.
 */
officerRouter.post(
  '/reopen',
  requireAuth,
  requireRole(['OFFICER']),
  async (req: Request, res: Response) => {
    const parsed = parseWithSchema(reopenUuidSchema, req.body);
    if (!parsed.ok) {
      return sendError(res, 400, parsed.message);
    }

    const { complaint_id, reason } = parsed.data;
    const { supabase, user, profile } = req.auth!;

    try {
      const { data: complaint, error: compErr } = await supabase
        .from('complaints')
        .select('id, status')
        .eq('id', complaint_id)
        .maybeSingle();

      if (compErr) {
        console.error('[reopen] Complaint lookup error:', compErr.message);
        return sendError(res, 500, 'Failed to verify complaint');
      }

      if (!complaint) {
        return sendError(res, 404, 'Complaint not found');
      }

      const currentStatus = complaint.status as ComplaintStatus;
      let canReopen = currentStatus === 'FURTHER_REPAIR_REQUIRED';

      if (!canReopen && currentStatus === 'OFFICER_REVIEW') {
        const { data: newestDecision, error: decErr } = await supabase
          .from('officer_decisions')
          .select('decision')
          .eq('complaint_id', complaint_id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (decErr) {
          console.error('[reopen] Decision lookup error:', decErr.message);
          return sendError(res, 500, 'Failed to verify latest officer decision');
        }

        if (newestDecision?.decision === 'EVIDENCE_INSUFFICIENT') {
          canReopen = true;
        }
      }

      if (!canReopen) {
        return sendError(
          res,
          409,
          `Complaint can only be reopened after FURTHER_REPAIR_REQUIRED or EVIDENCE_INSUFFICIENT (current: ${currentStatus})`,
        );
      }

      const { data: reopenRow, error: insertErr } = await supabase
        .from('reopen_events')
        .insert({
          complaint_id,
          officer_id: user.id,
          reason,
        })
        .select('id')
        .single();

      if (insertErr || !reopenRow) {
        console.error('[reopen] Insert failed:', insertErr?.message);
        return sendError(res, 500, 'Failed to record reopen event');
      }

      const transition = await applyTransition({
        complaintId: complaint_id,
        allowedFrom: ['FURTHER_REPAIR_REQUIRED', 'OFFICER_REVIEW'],
        steps: [
          {
            toStatus: 'REASSIGNED',
            action: 'COMPLAINT_REOPENED',
          },
        ],
        actor: { id: user.id, role: profile.role },
        details: {
          reopen_event_id: reopenRow.id,
          reason,
        },
      });

      if (!transition.ok) {
        const admin = getSupabaseAdminClient();
        await admin.from('reopen_events').delete().eq('id', reopenRow.id);
        return sendError(
          res,
          transition.statusCode === 404 ? 404 : transition.statusCode === 409 ? 409 : 500,
          transition.error,
        );
      }

      await recalculateRatingsForComplaint(complaint_id).catch((err) => {
        console.warn('[reopen] Rating refresh failed:', err);
      });

      return res.status(200).json({ status: 'REASSIGNED' as const });
    } catch (err) {
      console.error('[reopen] Unexpected error:', err);
      return sendError(res, 500, 'Failed to reopen complaint');
    }
  },
);

/**
 * PATCH /api/complaints/:id/classification (OFFICER or ADMIN)
 * Allows an authorized officer/admin to correct an AI classification,
 * department assignment, or ward, keeping immutable history and audit logs.
 */
officerRouter.patch(
  '/complaints/:id/classification',
  requireAuth,
  requireRole(['OFFICER', 'ADMIN']),
  async (req: Request, res: Response) => {
    const parsed = parseWithSchema(OfficerClassificationCorrectionInputSchema, {
      ...req.body,
      complaint_id: req.params.id,
    });
    if (!parsed.ok) {
      return sendError(res, 400, parsed.message);
    }

    const { complaint_id, category, department, ward_id, reason } = parsed.data;
    const { supabase, user, profile } = req.auth!;
    const admin = getSupabaseAdminClient();

    try {
      // For OFFICER, enforce ward visibility via caller's RLS session first; ADMIN may edit any
      const lookupClient = profile.role === 'ADMIN' ? admin : supabase;
      const { data: existing, error: findErr } = await lookupClient
        .from('complaints')
        .select('id, category, department, ward_id')
        .eq('id', complaint_id)
        .maybeSingle();

      if (findErr) {
        return sendError(res, 500, 'Failed to load complaint');
      }
      if (!existing) {
        return sendError(res, 404, 'Complaint not found');
      }

      const targetWardId = ward_id ?? existing.ward_id;
      const { data: updated, error: updateErr } = await admin
        .from('complaints')
        .update({
          category,
          department,
          ward_id: targetWardId,
          needs_manual_review: department === 'MANUAL_REVIEW',
        })
        .eq('id', complaint_id)
        .select('id, category, department, ward_id, needs_manual_review')
        .single();

      if (updateErr || !updated) {
        return sendError(res, 400, 'Failed to update classification (check ward_id)');
      }

      await admin.from('complaint_department_history').insert({
        complaint_id,
        previous_category: existing.category,
        new_category: category,
        previous_department: existing.department ?? null,
        new_department: department,
        previous_ward_id: existing.ward_id,
        new_ward_id: targetWardId,
        changed_by: user.id,
        actor_role: profile.role,
        reason,
        is_ai_auto: false,
      });

      const payloadHash = crypto
        .createHash('sha256')
        .update(JSON.stringify({ complaint_id, category, department, ward_id: targetWardId, reason }))
        .digest('hex');

      await admin.rpc('append_audit_event', {
        p_complaint_id: complaint_id,
        p_actor_id: user.id,
        p_actor_role: profile.role,
        p_action: 'CLASSIFICATION_CORRECTED',
        p_payload_hash: payloadHash,
      });

      return res.status(200).json({ complaint: updated });
    } catch (err) {
      console.error('[classification/patch] Unexpected error:', err);
      return sendError(res, 500, 'Failed to correct complaint classification');
    }
  },
);
