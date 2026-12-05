import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../lib/permissions/auth';
import { sendError } from '../lib/validation/http';

export const auditRouter = Router();

const uuidSchema = z.string().uuid('complaint_id must be a valid UUID');

/**
 * GET /api/audit?complaint_id=
 * Returns hash-linked audit events in sequence order and live chain verification
 * (`chain_valid`), scoped by caller RLS (404 if complaint is missing or hidden).
 */
auditRouter.get('/audit', requireAuth, async (req: Request, res: Response) => {
  const rawId =
    typeof req.query.complaint_id === 'string' ? req.query.complaint_id.trim() : '';

  const validId = uuidSchema.safeParse(rawId);
  if (!validId.success) {
    return sendError(res, 400, 'complaint_id query parameter must be a valid UUID');
  }

  const complaintId = validId.data;
  const { supabase } = req.auth!;

  try {
    // Confirm the caller can see this complaint via RLS
    const { data: complaint, error: compErr } = await supabase
      .from('complaints')
      .select('id')
      .eq('id', complaintId)
      .maybeSingle();

    if (compErr) {
      console.error('[audit/get] Complaint lookup failed:', compErr.message);
      return sendError(res, 500, 'Failed to verify complaint');
    }

    if (!complaint) {
      return sendError(res, 404, 'Complaint not found');
    }

    const [eventsRes, verifyRes] = await Promise.all([
      supabase
        .from('audit_logs')
        .select(
          'complaint_id, sequence, actor_id, actor_role, action, payload_hash, previous_hash, current_hash, created_at',
        )
        .eq('complaint_id', complaintId)
        .order('sequence', { ascending: true }),
      supabase.rpc('verify_audit_chain', { p_complaint_id: complaintId }),
    ]);

    if (eventsRes.error) {
      console.error('[audit/get] Events query failed:', eventsRes.error.message);
      return sendError(res, 500, 'Failed to load audit events');
    }

    if (verifyRes.error) {
      console.error('[audit/get] Verification failed:', verifyRes.error.message);
      return sendError(res, 500, 'Failed to verify audit chain');
    }

    return res.status(200).json({
      events: eventsRes.data ?? [],
      chain_valid: Boolean(verifyRes.data),
    });
  } catch (err) {
    console.error('[audit/get] Unexpected error:', err);
    return sendError(res, 500, 'Failed to load audit trail');
  }
});
