import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { signEvidencePaths } from '../lib/complaints/buildComplaintItems';
import { haversineDistanceMeters } from '../lib/forensics/gpsForensics';
import { fetchAuthenticityForComplaints } from '../lib/forensics/storeAuthenticity';
import { requireAuth, requireRole } from '../lib/permissions/auth';
import { getSupabaseAdminClient } from '../lib/supabase/admin';
import { sendError } from '../lib/validation/http';
import type { ComplaintPriority, ComplaintStatus, Department } from '../../types/enums';

export const votesRouter = Router();

const uuidSchema = z.string().uuid('complaint id must be a valid UUID');

const PRIORITY_SLA_HOURS: Record<ComplaintPriority, number> = {
  HIGH: 24,
  MEDIUM: 48,
  LOW: 72,
};

const PRIORITY_RANK: Record<ComplaintPriority, number> = {
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

/**
 * GET /api/complaints/nearby (CITIZEN only)
 * Public nearby-issues feed with citizen PII stripped.
 * Computes 7-day per-citizen voting eligibility and optional distance from `?lat=&lng=`.
 */
votesRouter.get(
  '/complaints/nearby',
  requireAuth,
  requireRole(['CITIZEN']),
  async (req: Request, res: Response) => {
    try {
      const admin = getSupabaseAdminClient();
      const { user } = req.auth!;
      const wardFilter =
        typeof req.query.ward_id === 'string' && uuidSchema.safeParse(req.query.ward_id.trim()).success
          ? req.query.ward_id.trim()
          : null;

      const userLat =
        typeof req.query.lat === 'string' && Number.isFinite(Number(req.query.lat))
          ? Number(req.query.lat)
          : null;
      const userLng =
        typeof req.query.lng === 'string' && Number.isFinite(Number(req.query.lng))
          ? Number(req.query.lng)
          : null;

      let query = admin
        .from('complaints')
        .select(
          'id, title, description, category, department, ward_id, latitude, longitude, status, priority, vote_count, last_voted_at, created_at',
        )
        .order('vote_count', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(60);

      if (wardFilter) {
        query = query.eq('ward_id', wardFilter);
      }

      const { data: rows, error } = await query;
      if (error) {
        console.error('[complaints/nearby] Query error:', error.message);
        return sendError(res, 500, 'Failed to load nearby complaints');
      }

      const list = rows ?? [];
      if (list.length === 0) {
        return res.status(200).json({ complaints: [] });
      }

      const ids = list.map((r) => r.id);
      const [evRes, myVotesRes, authByEvId] = await Promise.all([
        admin
          .from('evidence')
          .select('id, complaint_id, image_path, created_at')
          .in('complaint_id', ids)
          .eq('evidence_type', 'REPORT')
          .order('created_at', { ascending: true }),
        admin
          .from('complaint_votes')
          .select('complaint_id, created_at')
          .in('complaint_id', ids)
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        fetchAuthenticityForComplaints(admin, ids),
      ]);

      const reportByComplaint = new Map<string, { id: string; image_path: string }>();
      for (const ev of evRes.data ?? []) {
        if (!reportByComplaint.has(ev.complaint_id)) {
          reportByComplaint.set(ev.complaint_id, ev);
        }
      }

      const myLastVoteByComplaint = new Map<string, string>();
      for (const v of myVotesRes.data ?? []) {
        if (!myLastVoteByComplaint.has(v.complaint_id)) {
          myLastVoteByComplaint.set(v.complaint_id, v.created_at);
        }
      }

      const paths = Array.from(reportByComplaint.values()).map((r) => r.image_path);
      const signedUrls = await signEvidencePaths(admin, paths);

      const nowMs = Date.now();
      const cooldownMs = 7 * 24 * 60 * 60 * 1000;

      const items = list.map((c) => {
        const rep = reportByComplaint.get(c.id);
        const authRow = rep ? authByEvId.get(rep.id) : undefined;
        const areaName = authRow?.exif_summary?.area_name ?? null;

        const lastVoteAt = myLastVoteByComplaint.get(c.id);
        let canVote = c.status !== 'VERIFIED_COMPLETE';
        let nextVoteAvailableAt: string | null = null;

        if (lastVoteAt) {
          const nextMs = Date.parse(lastVoteAt) + cooldownMs;
          if (nextMs > nowMs) {
            canVote = false;
            nextVoteAvailableAt = new Date(nextMs).toISOString();
          }
        }

        const distanceMeters =
          userLat !== null &&
          userLng !== null &&
          typeof c.latitude === 'number' &&
          typeof c.longitude === 'number'
            ? Math.round(haversineDistanceMeters(userLat, userLng, c.latitude, c.longitude))
            : null;

        return {
          id: c.id,
          title: c.title,
          description: c.description,
          category: c.category,
          department: (c.department ?? null) as Department | null,
          ward_id: c.ward_id,
          area_name: typeof areaName === 'string' ? areaName : null,
          status: c.status as ComplaintStatus,
          priority: (c.priority ?? 'LOW') as ComplaintPriority,
          vote_count: typeof c.vote_count === 'number' ? c.vote_count : 0,
          last_voted_at: c.last_voted_at ?? null,
          citizen_can_vote: canVote,
          next_vote_available_at: nextVoteAvailableAt,
          distance_meters: distanceMeters,
          photo_url: rep ? (signedUrls.get(rep.image_path) ?? '') : '',
          created_at: c.created_at,
        };
      });

      // Sort by proximity if coordinates supplied, else Priority DESC then Votes DESC
      items.sort((a, b) => {
        const pDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
        if (pDiff !== 0) return pDiff;
        if (b.vote_count !== a.vote_count) return b.vote_count - a.vote_count;
        if (a.distance_meters !== null && b.distance_meters !== null) {
          return a.distance_meters - b.distance_meters;
        }
        return Date.parse(b.created_at) - Date.parse(a.created_at);
      });

      return res.status(200).json({ complaints: items });
    } catch (err) {
      console.error('[complaints/nearby] Unexpected error:', err);
      return sendError(res, 500, 'Failed to load nearby complaints');
    }
  },
);

/**
 * POST /api/complaints/:id/vote (CITIZEN only)
 * Records a support vote atomically via `cast_complaint_vote` RPC:
 * - Rejects resolved complaints (409)
 * - Enforces strict 7-day cooldown per citizen per complaint (409)
 * - Auto-updates priority (1=LOW, 2=MEDIUM, >=3=HIGH), never decreasing priority
 * - Appends tamper-evident audit event
 */
votesRouter.post(
  '/complaints/:id/vote',
  requireAuth,
  requireRole(['CITIZEN']),
  async (req: Request, res: Response) => {
    const validId = uuidSchema.safeParse(req.params.id);
    if (!validId.success) {
      return sendError(res, 400, validId.error.issues[0]?.message ?? 'Invalid complaint id');
    }

    const complaintId = validId.data;
    const { user, profile } = req.auth!;
    const admin = getSupabaseAdminClient();

    try {
      const { data, error } = await admin.rpc('cast_complaint_vote', {
        p_complaint_id: complaintId,
        p_citizen_id: user.id,
      });

      if (error) {
        if (error.code === 'P0002' || error.message.includes('COMPLAINT_NOT_FOUND')) {
          return sendError(res, 404, 'Complaint not found');
        }
        if (error.message.includes('COMPLAINT_RESOLVED')) {
          return sendError(res, 409, 'Voting is disabled on resolved complaints');
        }
        if (error.message.includes('VOTE_COOLDOWN')) {
          const untilIso = error.message.split('VOTE_COOLDOWN:')[1]?.trim();
          return sendError(
            res,
            409,
            untilIso
              ? `You already supported this complaint within the last 7 days. Next vote allowed after ${untilIso}.`
              : 'You already supported this complaint within the last 7 days.',
          );
        }
        console.error('[complaints/vote] RPC error:', error.message);
        return sendError(res, 500, 'Failed to record vote');
      }

      const result = data as {
        vote_id: string;
        complaint_id: string;
        vote_count: number;
        priority: ComplaintPriority;
        voted_at: string;
        next_vote_available_at: string;
      };

      // Update SLA deadline cleanly if escalated to MEDIUM/HIGH
      const targetSlaHours = PRIORITY_SLA_HOURS[result.priority] ?? 72;
      const { data: compTiming } = await admin
        .from('complaints')
        .select('created_at, sla_deadline_at')
        .eq('id', complaintId)
        .maybeSingle();

      if (compTiming?.created_at) {
        const escalatedDeadline =
          Date.parse(compTiming.created_at) + targetSlaHours * 3_600_000;
        if (
          !compTiming.sla_deadline_at ||
          escalatedDeadline < Date.parse(compTiming.sla_deadline_at)
        ) {
          await admin
            .from('complaints')
            .update({
              sla_deadline_at: new Date(
                Math.max(Date.now(), escalatedDeadline),
              ).toISOString(),
            })
            .eq('id', complaintId);
        }
      }

      // Append hash-linked audit log entry
      const payloadHash = crypto
        .createHash('sha256')
        .update(JSON.stringify(result))
        .digest('hex');

      await admin.rpc('append_audit_event', {
        p_complaint_id: complaintId,
        p_actor_id: user.id,
        p_actor_role: profile.role,
        p_action: `CITIZEN_VOTE_${result.priority}`,
        p_payload_hash: payloadHash,
      });

      return res.status(201).json(result);
    } catch (err) {
      console.error('[complaints/vote] Unexpected error:', err);
      return sendError(res, 500, 'Failed to cast vote');
    }
  },
);
