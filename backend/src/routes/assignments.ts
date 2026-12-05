import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { AssignContractorInputSchema } from '../../types/api';
import { applyTransition } from '../lib/audit/transition';
import {
  buildComplaintItems,
  type ComplaintRow,
} from '../lib/complaints/buildComplaintItems';
import { requireAuth, requireRole } from '../lib/permissions/auth';
import { getSupabaseAdminClient } from '../lib/supabase/admin';
import { parseWithSchema, sendError } from '../lib/validation/http';

export const assignmentsRouter = Router();

const assignInputUuidSchema = AssignContractorInputSchema.extend({
  complaint_id: z.string().uuid('complaint_id must be a valid UUID'),
  contractor_id: z.string().uuid('contractor_id must be a valid UUID'),
});

interface ApprovedContractorRow {
  id: string;
  full_name: string;
}

/**
 * GET /api/assignments (OFFICER only)
 * Returns complaints in the officer's ward (enforced by RLS) and
 * approved contractors ({ id, name }[]) from list_approved_contractors().
 */
assignmentsRouter.get(
  '/assignments',
  requireAuth,
  requireRole(['OFFICER']),
  async (req: Request, res: Response) => {
    try {
      const { supabase } = req.auth!;

      const [complaintsRes, contractorsRes] = await Promise.all([
        supabase
          .from('complaints')
          .select('id, title, description, category, ward_id, status, created_at')
          .order('created_at', { ascending: false }),
        supabase.rpc('list_approved_contractors'),
      ]);

      if (complaintsRes.error) {
        console.error('[assignments/get] Complaints error:', complaintsRes.error.message);
        return sendError(res, 500, 'Failed to load ward complaints');
      }

      if (contractorsRes.error) {
        console.error('[assignments/get] Contractors error:', contractorsRes.error.message);
        return sendError(res, 500, 'Failed to load approved contractors');
      }

      const items = await buildComplaintItems(
        supabase,
        (complaintsRes.data ?? []) as ComplaintRow[],
      );

      const contractors = ((contractorsRes.data ?? []) as ApprovedContractorRow[]).map(
        (c) => ({
          id: c.id,
          name: c.full_name,
        }),
      );

      return res.status(200).json({
        complaints: items,
        contractors,
      });
    } catch (err) {
      console.error('[assignments/get] Unexpected error:', err);
      return sendError(res, 500, 'Failed to load assignments');
    }
  },
);

/**
 * POST /api/assignments (OFFICER only)
 * Assigns an approved contractor to a SUBMITTED or REASSIGNED complaint
 * in the officer's ward and transitions status to ASSIGNED.
 */
assignmentsRouter.post(
  '/assignments',
  requireAuth,
  requireRole(['OFFICER']),
  async (req: Request, res: Response) => {
    const parsed = parseWithSchema(assignInputUuidSchema, req.body);
    if (!parsed.ok) {
      return sendError(res, 400, parsed.message);
    }

    const { complaint_id, contractor_id } = parsed.data;
    const { supabase, user, profile } = req.auth!;

    try {
      // 1. Confirm complaint is visible to this officer via RLS (else 404)
      const { data: complaint, error: complaintErr } = await supabase
        .from('complaints')
        .select('id, status')
        .eq('id', complaint_id)
        .maybeSingle();

      if (complaintErr) {
        console.error('[assignments/post] Complaint lookup error:', complaintErr.message);
        return sendError(res, 500, 'Failed to verify complaint');
      }

      if (!complaint) {
        return sendError(res, 404, 'Complaint not found');
      }

      if (complaint.status !== 'SUBMITTED' && complaint.status !== 'REASSIGNED') {
        return sendError(
          res,
          409,
          `Complaint cannot be assigned while status is ${complaint.status}`,
        );
      }

      // 2. Confirm contractor_id is an approved contractor
      const { data: approvedList, error: contractorErr } = await supabase.rpc(
        'list_approved_contractors',
      );

      if (contractorErr) {
        console.error('[assignments/post] Contractor check error:', contractorErr.message);
        return sendError(res, 500, 'Failed to validate contractor');
      }

      const isApproved = ((approvedList ?? []) as ApprovedContractorRow[]).some(
        (c) => c.id === contractor_id,
      );
      if (!isApproved) {
        return sendError(res, 400, 'Selected contractor is not an approved contractor');
      }

      // 3. Insert assignment row through caller's RLS session
      const { data: assignment, error: insertErr } = await supabase
        .from('assignments')
        .insert({
          complaint_id,
          contractor_id,
          officer_id: user.id,
        })
        .select('id')
        .single();

      if (insertErr || !assignment) {
        console.error('[assignments/post] Assignment insert failed:', insertErr?.message);
        return sendError(res, 500, 'Failed to create assignment');
      }

      // 4. Transition status to ASSIGNED + record audit event
      const transition = await applyTransition({
        complaintId: complaint_id,
        allowedFrom: ['SUBMITTED', 'REASSIGNED'],
        steps: [{ toStatus: 'ASSIGNED', action: 'CONTRACTOR_ASSIGNED' }],
        actor: { id: user.id, role: profile.role },
        details: {
          assignment_id: assignment.id,
          contractor_id,
        },
      });

      if (!transition.ok) {
        const admin = getSupabaseAdminClient();
        await admin.from('assignments').delete().eq('id', assignment.id);
        return sendError(
          res,
          transition.statusCode === 404 ? 404 : transition.statusCode === 409 ? 409 : 500,
          transition.error,
        );
      }

      return res.status(201).json({
        id: assignment.id,
        status: 'ASSIGNED' as const,
      });
    } catch (err) {
      console.error('[assignments/post] Unexpected error:', err);
      return sendError(res, 500, 'Failed to assign contractor');
    }
  },
);
