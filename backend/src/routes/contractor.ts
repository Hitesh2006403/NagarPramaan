import { Router, type Request, type Response } from 'express';
import type { JobItem } from '../../types/api';
import type { ComplaintStatus } from '../../types/enums';
import { signEvidencePaths } from '../lib/complaints/buildComplaintItems';
import { requireAuth, requireRole } from '../lib/permissions/auth';
import { sendError } from '../lib/validation/http';

export const contractorRouter = Router();

interface AssignedComplaintRow {
  id: string;
  title: string;
  ward_id: string;
  status: ComplaintStatus;
}

interface AssignmentRow {
  id: string;
  complaint_id: string;
  assigned_at: string;
}

interface EvidenceRow {
  complaint_id: string;
  evidence_type: 'REPORT' | 'BEFORE' | 'AFTER';
  image_path: string;
  created_at: string;
}

interface ReopenRow {
  complaint_id: string;
  reason: string;
  created_at: string;
}

/**
 * GET /api/contractor/jobs (approved CONTRACTOR only)
 * Returns one JobItem per complaint where the caller is the current contractor
 * (newest assignment row), enforced by Postgres RLS.
 */
contractorRouter.get(
  '/contractor/jobs',
  requireAuth,
  requireRole(['CONTRACTOR']),
  async (req: Request, res: Response) => {
    try {
      const { supabase } = req.auth!;

      const { data: complaints, error: compErr } = await supabase
        .from('complaints')
        .select('id, title, ward_id, status')
        .order('created_at', { ascending: false });

      if (compErr) {
        console.error('[contractor/jobs] Complaints query error:', compErr.message);
        return sendError(res, 500, 'Failed to load assigned jobs');
      }

      const rows = (complaints ?? []) as AssignedComplaintRow[];
      if (rows.length === 0) {
        return res.status(200).json({ jobs: [] });
      }

      const complaintIds = rows.map((r) => r.id);

      const [assignRes, evRes, reopenRes] = await Promise.all([
        supabase
          .from('assignments')
          .select('id, complaint_id, assigned_at')
          .in('complaint_id', complaintIds)
          .order('assigned_at', { ascending: false })
          .order('id', { ascending: false }),
        supabase
          .from('evidence')
          .select('complaint_id, evidence_type, image_path, created_at')
          .in('complaint_id', complaintIds)
          .order('created_at', { ascending: false }),
        supabase
          .from('reopen_events')
          .select('complaint_id, reason, created_at')
          .in('complaint_id', complaintIds)
          .order('created_at', { ascending: false }),
      ]);

      if (assignRes.error) throw new Error(assignRes.error.message);
      if (evRes.error) throw new Error(evRes.error.message);
      if (reopenRes.error) throw new Error(reopenRes.error.message);

      const newestAssignmentByComplaint = new Map<string, AssignmentRow>();
      for (const a of (assignRes.data ?? []) as AssignmentRow[]) {
        if (!newestAssignmentByComplaint.has(a.complaint_id)) {
          newestAssignmentByComplaint.set(a.complaint_id, a);
        }
      }

      const newestBeforeByComplaint = new Map<string, EvidenceRow>();
      const reportByComplaint = new Map<string, EvidenceRow>();
      const newestAfterByComplaint = new Map<string, EvidenceRow>();

      for (const ev of (evRes.data ?? []) as EvidenceRow[]) {
        if (ev.evidence_type === 'BEFORE' && !newestBeforeByComplaint.has(ev.complaint_id)) {
          newestBeforeByComplaint.set(ev.complaint_id, ev);
        } else if (ev.evidence_type === 'REPORT' && !reportByComplaint.has(ev.complaint_id)) {
          reportByComplaint.set(ev.complaint_id, ev);
        } else if (ev.evidence_type === 'AFTER' && !newestAfterByComplaint.has(ev.complaint_id)) {
          newestAfterByComplaint.set(ev.complaint_id, ev);
        }
      }

      const newestReopenByComplaint = new Map<string, ReopenRow>();
      for (const r of (reopenRes.data ?? []) as ReopenRow[]) {
        if (!newestReopenByComplaint.has(r.complaint_id)) {
          newestReopenByComplaint.set(r.complaint_id, r);
        }
      }

      const pathsToSign: string[] = [];
      for (const c of rows) {
        const refEv =
          newestBeforeByComplaint.get(c.id) ?? reportByComplaint.get(c.id);
        if (refEv) {
          pathsToSign.push(refEv.image_path);
        }
      }

      const signedUrls = await signEvidencePaths(supabase, pathsToSign);

      const jobs: JobItem[] = rows.map((c) => {
        const newestAssign = newestAssignmentByComplaint.get(c.id);
        const refEv =
          newestBeforeByComplaint.get(c.id) ?? reportByComplaint.get(c.id);
        const newestReopen = newestReopenByComplaint.get(c.id);
        const newestAfter = newestAfterByComplaint.get(c.id);

        const showReopenReason =
          newestReopen &&
          (!newestAfter ||
            Date.parse(newestReopen.created_at) > Date.parse(newestAfter.created_at));

        return {
          id: newestAssign?.id ?? c.id,
          complaint_id: c.id,
          title: c.title,
          ward_id: c.ward_id,
          status: c.status,
          before_photo_url: refEv ? (signedUrls.get(refEv.image_path) ?? '') : '',
          ...(showReopenReason ? { reopen_reason: newestReopen.reason } : {}),
        };
      });

      return res.status(200).json({ jobs });
    } catch (err) {
      console.error('[contractor/jobs] Unexpected error:', err);
      return sendError(res, 500, 'Failed to load assigned jobs');
    }
  },
);
