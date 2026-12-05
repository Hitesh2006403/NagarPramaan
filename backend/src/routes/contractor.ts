import { Router, type Request, type Response } from 'express';
import type { GeoVerificationSummary, JobItem } from '../../types/api';
import type {
  CitizenResponseState,
  ComplaintPriority,
  ComplaintStatus,
  Department,
} from '../../types/enums';
import {
  buildEvidenceAuthenticityItem,
  type EvidenceGeoRow,
  signEvidencePaths,
} from '../lib/complaints/buildComplaintItems';
import { fetchAuthenticityForComplaints } from '../lib/forensics/storeAuthenticity';
import { requireAuth, requireRole } from '../lib/permissions/auth';
import { sendError } from '../lib/validation/http';

export const contractorRouter = Router();

interface AssignedComplaintRow {
  id: string;
  title: string;
  category: string;
  department: Department | null;
  ward_id: string;
  status: ComplaintStatus;
  priority: ComplaintPriority;
  vote_count: number;
}

interface AssignmentRow {
  id: string;
  complaint_id: string;
  assigned_at: string;
  deadline_at: string | null;
}

interface CitizenResponseRow {
  complaint_id: string;
  response: 'FIXED' | 'PARTIALLY_FIXED' | 'NOT_FIXED';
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
 * (newest assignment row), including persistent GPS/verification status,
 * enforced by Postgres RLS.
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
        .select('id, title, category, department, ward_id, status, priority, vote_count')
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

      const [assignRes, evRes, reopenRes, authByEvId, citRes] = await Promise.all([
        supabase
          .from('assignments')
          .select('id, complaint_id, assigned_at, deadline_at')
          .in('complaint_id', complaintIds)
          .order('assigned_at', { ascending: false })
          .order('id', { ascending: false }),
        supabase
          .from('evidence')
          .select(
            'id, complaint_id, evidence_type, image_path, image_hash, latitude, longitude, gps_accuracy, captured_at, created_at',
          )
          .in('complaint_id', complaintIds)
          .order('created_at', { ascending: false }),
        supabase
          .from('reopen_events')
          .select('complaint_id, reason, created_at')
          .in('complaint_id', complaintIds)
          .order('created_at', { ascending: false }),
        fetchAuthenticityForComplaints(supabase, complaintIds),
        supabase
          .from('citizen_responses')
          .select('complaint_id, response, created_at')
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

      const newestBeforeByComplaint = new Map<string, EvidenceGeoRow>();
      const reportByComplaint = new Map<string, EvidenceGeoRow>();
      const newestAfterByComplaint = new Map<string, EvidenceGeoRow>();

      for (const ev of (evRes.data ?? []) as EvidenceGeoRow[]) {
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

      const citizenRespByComplaint = new Map<string, CitizenResponseRow[]>();
      for (const cr of (citRes.data ?? []) as CitizenResponseRow[]) {
        const list = citizenRespByComplaint.get(cr.complaint_id) ?? [];
        list.push(cr);
        citizenRespByComplaint.set(cr.complaint_id, list);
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
        const reportEv = reportByComplaint.get(c.id);
        const beforeEv = newestBeforeByComplaint.get(c.id);
        const afterEv = newestAfterByComplaint.get(c.id);
        const refEv = beforeEv ?? reportEv;
        const newestReopen = newestReopenByComplaint.get(c.id);

        const showReopenReason =
          newestReopen &&
          (!afterEv ||
            Date.parse(newestReopen.created_at) > Date.parse(afterEv.created_at));

        const reportGeo = buildEvidenceAuthenticityItem(reportEv, reportEv, authByEvId);
        const beforeGeo = buildEvidenceAuthenticityItem(beforeEv, reportEv, authByEvId);
        const afterGeo = buildEvidenceAuthenticityItem(afterEv, reportEv, authByEvId);
        const geo_verification: GeoVerificationSummary | undefined =
          reportGeo || beforeGeo || afterGeo
            ? {
                ...(reportGeo ? { report: reportGeo } : {}),
                ...(beforeGeo ? { before: beforeGeo } : {}),
                ...(afterGeo ? { after: afterGeo } : {}),
              }
            : undefined;

        const deadlineAt = newestAssign?.deadline_at ?? null;
        const isOverdue =
          c.status !== 'VERIFIED_COMPLETE' &&
          !afterEv &&
          Boolean(deadlineAt && Date.parse(deadlineAt) < Date.now());

        let citizenResponse: CitizenResponseState | undefined;
        if (afterEv) {
          const afterMs = Date.parse(afterEv.created_at);
          const matchResp = (citizenRespByComplaint.get(c.id) ?? []).find(
            (cr) => Date.parse(cr.created_at) >= afterMs,
          );
          citizenResponse = matchResp ? matchResp.response : 'AWAITING_RESPONSE';
        }

        return {
          id: newestAssign?.id ?? c.id,
          complaint_id: c.id,
          title: c.title,
          category: c.category,
          department: c.department ?? null,
          ward_id: c.ward_id,
          status: c.status,
          priority: c.priority ?? 'LOW',
          vote_count: typeof c.vote_count === 'number' ? c.vote_count : 0,
          deadline_at: deadlineAt,
          is_overdue: isOverdue,
          ...(citizenResponse ? { citizen_response: citizenResponse } : {}),
          before_photo_url: refEv ? (signedUrls.get(refEv.image_path) ?? '') : '',
          ...(showReopenReason ? { reopen_reason: newestReopen.reason } : {}),
          ...(geo_verification ? { geo_verification } : {}),
        };
      });

      return res.status(200).json({ jobs });
    } catch (err) {
      console.error('[contractor/jobs] Unexpected error:', err);
      return sendError(res, 500, 'Failed to load assigned jobs');
    }
  },
);
