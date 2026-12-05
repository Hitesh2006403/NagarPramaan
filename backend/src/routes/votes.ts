import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { applyTransition } from '../lib/audit/transition';
import { signEvidencePaths } from '../lib/complaints/buildComplaintItems';
import { haversineDistanceMeters } from '../lib/forensics/gpsForensics';
import { fetchAuthenticityForComplaints } from '../lib/forensics/storeAuthenticity';
import {
  checkCitizenNearbyEligibility,
  NEARBY_VERIFIABLE_STATUSES,
  summarizeNearbyResponses,
  updateCitizenLastLocation,
  type NearbyResponseRow,
} from '../lib/notifications/nearbyVerification';
import { recalculateRatingsForComplaint } from '../lib/ratings/calculateRatings';
import { requireAuth, requireRole } from '../lib/permissions/auth';
import { getSupabaseAdminClient } from '../lib/supabase/admin';
import { parseWithSchema, sendError } from '../lib/validation/http';
import { NearbyVerifyInputSchema } from '../../types/api';
import type {
  AiOutcome,
  CitizenResponseInput,
  ComplaintPriority,
  ComplaintStatus,
  Department,
} from '../../types/enums';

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
          'id, citizen_id, title, description, category, department, ward_id, latitude, longitude, status, priority, vote_count, last_voted_at, created_at',
        )
        .order('vote_count', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(60);

      if (wardFilter) {
        query = query.eq('ward_id', wardFilter);
      }

      if (userLat !== null && userLng !== null) {
        void updateCitizenLastLocation(user.id, userLat, userLng).catch(() => {});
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
      const [evRes, myVotesRes, authByEvId, respRes] = await Promise.all([
        admin
          .from('evidence')
          .select('id, complaint_id, evidence_type, image_path, created_at')
          .in('complaint_id', ids)
          .order('created_at', { ascending: false }),
        admin
          .from('complaint_votes')
          .select('complaint_id, created_at')
          .in('complaint_id', ids)
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        fetchAuthenticityForComplaints(admin, ids),
        admin
          .from('citizen_responses')
          .select(
            'complaint_id, citizen_id, response, comment, quality_rating, verification_source, distance_meters, created_at',
          )
          .in('complaint_id', ids)
          .order('created_at', { ascending: false }),
      ]);

      const reportByComplaint = new Map<string, { id: string; image_path: string }>();
      const beforeByComplaint = new Map<string, { id: string; image_path: string }>();
      const afterByComplaint = new Map<string, { id: string; image_path: string; created_at: string }>();

      for (const ev of evRes.data ?? []) {
        if (ev.evidence_type === 'REPORT') {
          reportByComplaint.set(ev.complaint_id, ev);
        } else if (ev.evidence_type === 'BEFORE' && !beforeByComplaint.has(ev.complaint_id)) {
          beforeByComplaint.set(ev.complaint_id, ev);
        } else if (ev.evidence_type === 'AFTER' && !afterByComplaint.has(ev.complaint_id)) {
          afterByComplaint.set(ev.complaint_id, ev);
        }
      }

      const responsesByComplaint = new Map<string, NearbyResponseRow[]>();
      for (const r of (respRes.data ?? []) as NearbyResponseRow[]) {
        const arr = responsesByComplaint.get(r.complaint_id) ?? [];
        arr.push(r);
        responsesByComplaint.set(r.complaint_id, arr);
      }

      const myLastVoteByComplaint = new Map<string, string>();
      for (const v of myVotesRes.data ?? []) {
        if (!myLastVoteByComplaint.has(v.complaint_id)) {
          myLastVoteByComplaint.set(v.complaint_id, v.created_at);
        }
      }

      const paths = [
        ...Array.from(reportByComplaint.values()).map((r) => r.image_path),
        ...Array.from(beforeByComplaint.values()).map((r) => r.image_path),
        ...Array.from(afterByComplaint.values()).map((r) => r.image_path),
      ];
      const signedUrls = await signEvidencePaths(admin, paths);

      const nowMs = Date.now();
      const cooldownMs = 7 * 24 * 60 * 60 * 1000;

      const items = list.map((c) => {
        const rep = reportByComplaint.get(c.id);
        const beforeEv = beforeByComplaint.get(c.id);
        const afterEv = afterByComplaint.get(c.id);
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

        const status = c.status as ComplaintStatus;
        const roundAfterMs = afterEv ? Date.parse(afterEv.created_at) : 0;
        const compResponses = responsesByComplaint.get(c.id) ?? [];
        const myNearbyResp = compResponses.find(
          (r) =>
            r.citizen_id === user.id &&
            r.verification_source === 'NEARBY_CITIZEN' &&
            Date.parse(r.created_at) >= roundAfterMs,
        );
        const nearbyVerification = summarizeNearbyResponses(compResponses, roundAfterMs);
        const canNearbyVerify =
          c.citizen_id !== user.id &&
          Boolean(afterEv) &&
          NEARBY_VERIFIABLE_STATUSES.has(status) &&
          !myNearbyResp;

        return {
          id: c.id,
          title: c.title,
          description: c.description,
          category: c.category,
          department: (c.department ?? null) as Department | null,
          ward_id: c.ward_id,
          area_name: typeof areaName === 'string' ? areaName : null,
          status,
          priority: (c.priority ?? 'LOW') as ComplaintPriority,
          vote_count: typeof c.vote_count === 'number' ? c.vote_count : 0,
          last_voted_at: c.last_voted_at ?? null,
          citizen_can_vote: canVote,
          next_vote_available_at: nextVoteAvailableAt,
          distance_meters: distanceMeters,
          photo_url: rep ? (signedUrls.get(rep.image_path) ?? '') : '',
          ...(beforeEv ? { before_photo_url: signedUrls.get(beforeEv.image_path) ?? '' } : {}),
          ...(afterEv ? { after_photo_url: signedUrls.get(afterEv.image_path) ?? '' } : {}),
          can_nearby_verify: canNearbyVerify,
          my_nearby_response: (myNearbyResp?.response ?? null) as CitizenResponseInput | null,
          ...(nearbyVerification ? { nearby_verification: nearbyVerification } : {}),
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

/**
 * GET /api/complaints/nearby/:id (CITIZEN only)
 * Returns public repair inspection details (REPORT, BEFORE, AFTER photos, AI summary,
 * and aggregated nearby citizen feedback) for independent citizen verification, without citizen PII.
 */
votesRouter.get(
  '/complaints/nearby/:id',
  requireAuth,
  requireRole(['CITIZEN']),
  async (req: Request, res: Response) => {
    const validId = uuidSchema.safeParse(req.params.id);
    if (!validId.success) {
      return sendError(res, 400, validId.error.issues[0]?.message ?? 'Invalid complaint id');
    }

    const complaintId = validId.data;
    const { user } = req.auth!;
    const admin = getSupabaseAdminClient();

    try {
      const { data: comp, error: compErr } = await admin
        .from('complaints')
        .select(
          'id, citizen_id, ward_id, title, description, category, department, latitude, longitude, status, priority, vote_count, last_voted_at, created_at',
        )
        .eq('id', complaintId)
        .maybeSingle();

      if (compErr) {
        return sendError(res, 500, 'Failed to load nearby complaint detail');
      }
      if (!comp) {
        return sendError(res, 404, 'Complaint not found');
      }

      const [evRes, aiRes, respRes, myVotesRes, authByEvId, elig] = await Promise.all([
        admin
          .from('evidence')
          .select('id, evidence_type, image_path, created_at')
          .eq('complaint_id', complaintId)
          .order('created_at', { ascending: false }),
        admin
          .from('ai_assessments')
          .select(
            'id, complaint_id, before_evidence_id, after_evidence_id, outcome, reason, same_location_confidence, image_quality, limitations, severity, model, created_at',
          )
          .eq('complaint_id', complaintId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        admin
          .from('citizen_responses')
          .select(
            'complaint_id, citizen_id, response, comment, quality_rating, verification_source, distance_meters, created_at',
          )
          .eq('complaint_id', complaintId)
          .order('created_at', { ascending: false }),
        admin
          .from('complaint_votes')
          .select('created_at')
          .eq('complaint_id', complaintId)
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        fetchAuthenticityForComplaints(admin, [complaintId]),
        checkCitizenNearbyEligibility({ userId: user.id, complaint: comp }),
      ]);

      const evRows = evRes.data ?? [];
      const reportEv = evRows.find((e) => e.evidence_type === 'REPORT');
      const beforeEv = evRows.find((e) => e.evidence_type === 'BEFORE');
      const afterEv = evRows.find((e) => e.evidence_type === 'AFTER');

      const paths = [reportEv?.image_path, beforeEv?.image_path, afterEv?.image_path].filter(
        (p): p is string => Boolean(p),
      );
      const signed = await signEvidencePaths(admin, paths);

      const authRow = reportEv ? authByEvId.get(reportEv.id) : undefined;
      const areaName = authRow?.exif_summary?.area_name ?? null;

      const roundAfterMs = afterEv ? Date.parse(afterEv.created_at) : 0;
      const responses = (respRes.data ?? []) as NearbyResponseRow[];
      const myNearbyResp = responses.find(
        (r) =>
          r.citizen_id === user.id &&
          r.verification_source === 'NEARBY_CITIZEN' &&
          Date.parse(r.created_at) >= roundAfterMs,
      );
      const nearbyVerification = summarizeNearbyResponses(responses, roundAfterMs);

      const nowMs = Date.now();
      const cooldownMs = 7 * 24 * 60 * 60 * 1000;
      let canVote = comp.status !== 'VERIFIED_COMPLETE';
      let nextVoteAvailableAt: string | null = null;
      if (myVotesRes.data?.created_at) {
        const nextMs = Date.parse(myVotesRes.data.created_at) + cooldownMs;
        if (nextMs > nowMs) {
          canVote = false;
          nextVoteAvailableAt = new Date(nextMs).toISOString();
        }
      }

      const aiRow = aiRes.data;
      const latestAi = aiRow
        ? {
            id: aiRow.id,
            complaint_id: aiRow.complaint_id,
            outcome: aiRow.outcome as AiOutcome,
            reason: aiRow.reason,
            same_location_confidence: aiRow.same_location_confidence as 'LOW' | 'MEDIUM' | 'HIGH',
            image_quality: aiRow.image_quality as { before: 'GOOD' | 'POOR'; after: 'GOOD' | 'POOR' },
            limitations: Array.isArray(aiRow.limitations) ? (aiRow.limitations as string[]) : [],
            severity: (aiRow.severity ?? null) as 'SMALL' | 'MEDIUM' | 'SEVERE' | null,
            requires_human_review: true as const,
            model: aiRow.model,
            created_at: aiRow.created_at,
            before_photo_url: beforeEv ? (signed.get(beforeEv.image_path) ?? '') : '',
            after_photo_url: afterEv ? (signed.get(afterEv.image_path) ?? '') : '',
          }
        : undefined;

      const isOwner = comp.citizen_id === user.id;
      const alreadyVerified = Boolean(myNearbyResp);
      const status = comp.status as ComplaintStatus;
      const canNearbyVerify =
        !isOwner &&
        elig.eligible &&
        Boolean(afterEv) &&
        NEARBY_VERIFIABLE_STATUSES.has(status) &&
        !alreadyVerified;

      return res.status(200).json({
        id: comp.id,
        title: comp.title,
        description: comp.description,
        category: comp.category,
        department: (comp.department ?? null) as Department | null,
        ward_id: comp.ward_id,
        area_name: typeof areaName === 'string' ? areaName : null,
        status,
        priority: (comp.priority ?? 'LOW') as ComplaintPriority,
        vote_count: typeof comp.vote_count === 'number' ? comp.vote_count : 0,
        last_voted_at: comp.last_voted_at ?? null,
        citizen_can_vote: canVote,
        next_vote_available_at: nextVoteAvailableAt,
        distance_meters: elig.distanceMeters,
        photo_url: reportEv ? (signed.get(reportEv.image_path) ?? '') : '',
        before_photo_url: beforeEv ? (signed.get(beforeEv.image_path) ?? '') : '',
        after_photo_url: afterEv ? (signed.get(afterEv.image_path) ?? '') : '',
        can_nearby_verify: canNearbyVerify,
        my_nearby_response: (myNearbyResp?.response ?? null) as CitizenResponseInput | null,
        ...(nearbyVerification ? { nearby_verification: nearbyVerification } : {}),
        ...(latestAi ? { latest_ai: latestAi } : {}),
        is_owner: isOwner,
        eligible_to_verify: elig.eligible,
        already_verified_this_round: alreadyVerified,
        created_at: comp.created_at,
      });
    } catch (err) {
      console.error('[complaints/nearby/:id] Unexpected error:', err);
      return sendError(res, 500, 'Failed to load repair verification details');
    }
  },
);

/**
 * POST /api/complaints/:id/nearby-verify (CITIZEN non-owner only)
 * Allows nearby registered citizens to independently confirm or dispute a completed repair,
 * feeding into officer review (escalating ACCEPTED/REVIEW -> DISPUTE_REVIEW if disputed),
 * audit history, and Ward/Contractor ratings.
 */
votesRouter.post(
  '/complaints/:id/nearby-verify',
  requireAuth,
  requireRole(['CITIZEN']),
  async (req: Request, res: Response) => {
    const validId = uuidSchema.safeParse(req.params.id);
    if (!validId.success) {
      return sendError(res, 400, validId.error.issues[0]?.message ?? 'Invalid complaint id');
    }

    const parsed = parseWithSchema(NearbyVerifyInputSchema, req.body);
    if (!parsed.ok) {
      return sendError(res, 400, parsed.message);
    }

    const complaintId = validId.data;
    const { response, comment, quality_rating, latitude, longitude } = parsed.data;
    const { user, profile } = req.auth!;
    const admin = getSupabaseAdminClient();

    try {
      if (typeof latitude === 'number' && typeof longitude === 'number') {
        await updateCitizenLastLocation(user.id, latitude, longitude).catch(() => {});
      }

      const { data: comp, error: compErr } = await admin
        .from('complaints')
        .select('id, citizen_id, ward_id, latitude, longitude, status')
        .eq('id', complaintId)
        .maybeSingle();

      if (compErr) {
        return sendError(res, 500, 'Failed to verify complaint');
      }
      if (!comp) {
        return sendError(res, 404, 'Complaint not found');
      }

      if (comp.citizen_id === user.id) {
        return sendError(
          res,
          403,
          'Original complainant must use the primary repair confirmation form',
        );
      }

      const currentStatus = comp.status as ComplaintStatus;
      if (!NEARBY_VERIFIABLE_STATUSES.has(currentStatus)) {
        return sendError(
          res,
          409,
          `Nearby verification is only allowed after repair evidence is ready and before final closure (current: ${currentStatus})`,
        );
      }

      const elig = await checkCitizenNearbyEligibility({
        userId: user.id,
        complaint: comp,
        callerLat: latitude ?? null,
        callerLng: longitude ?? null,
      });

      if (!elig.eligible) {
        return sendError(
          res,
          403,
          'Only registered citizens in this ward or within 3 km of the site can independently verify this repair',
        );
      }

      const [{ data: latestAfter }, { data: existingNearby }] = await Promise.all([
        admin
          .from('evidence')
          .select('created_at')
          .eq('complaint_id', complaintId)
          .eq('evidence_type', 'AFTER')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        admin
          .from('citizen_responses')
          .select('id, created_at')
          .eq('complaint_id', complaintId)
          .eq('citizen_id', user.id)
          .eq('verification_source', 'NEARBY_CITIZEN')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (!latestAfter) {
        return sendError(res, 409, 'Repair AFTER photo has not been uploaded yet');
      }

      if (
        existingNearby &&
        Date.parse(existingNearby.created_at) >= Date.parse(latestAfter.created_at)
      ) {
        return sendError(
          res,
          409,
          'You have already submitted an independent nearby verification for this repair round',
        );
      }

      const { data: inserted, error: insertErr } = await admin
        .from('citizen_responses')
        .insert({
          complaint_id: complaintId,
          citizen_id: user.id,
          response,
          comment: comment && comment.length > 0 ? comment : null,
          ...(typeof quality_rating === 'number' ? { quality_rating } : {}),
          verification_source: 'NEARBY_CITIZEN',
          distance_meters: elig.distanceMeters,
        })
        .select('id')
        .single();

      if (insertErr || !inserted) {
        console.error('[nearby-verify] Insert failed:', insertErr?.message);
        return sendError(res, 500, 'Failed to record nearby verification');
      }

      // If original complainant already accepted / in officer review and a nearby citizen disputes,
      // escalate cleanly to DISPUTE_REVIEW so the officer investigates the independent objection.
      let finalStatus = currentStatus;
      if (
        response !== 'FIXED' &&
        (currentStatus === 'CITIZEN_ACCEPTS' || currentStatus === 'OFFICER_REVIEW')
      ) {
        const trans = await applyTransition({
          complaintId,
          allowedFrom: ['CITIZEN_ACCEPTS', 'OFFICER_REVIEW'],
          steps: [
            { toStatus: 'DISPUTE_REVIEW', action: `NEARBY_CITIZEN_DISPUTE_${response}` },
          ],
          actor: { id: user.id, role: profile.role },
          details: {
            citizen_response_id: inserted.id,
            verification_source: 'NEARBY_CITIZEN',
            response,
            distance_meters: elig.distanceMeters,
          },
        });
        if (trans.ok) {
          finalStatus = trans.status;
        }
      } else {
        const payloadHash = crypto
          .createHash('sha256')
          .update(
            JSON.stringify({
              citizen_response_id: inserted.id,
              verification_source: 'NEARBY_CITIZEN',
              response,
              distance_meters: elig.distanceMeters,
            }),
          )
          .digest('hex');

        await admin.rpc('append_audit_event', {
          p_complaint_id: complaintId,
          p_actor_id: user.id,
          p_actor_role: profile.role,
          p_action: `NEARBY_CITIZEN_VERIFIED_${response}`,
          p_payload_hash: payloadHash,
        });
      }

      // Mark caller's repair notification for this complaint as read
      await admin
        .from('citizen_notifications')
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq('user_id', user.id)
        .eq('complaint_id', complaintId)
        .eq('is_read', false);

      await recalculateRatingsForComplaint(complaintId).catch((err) => {
        console.warn('[nearby-verify] Rating refresh failed:', err);
      });

      const { data: allResp } = await admin
        .from('citizen_responses')
        .select(
          'complaint_id, citizen_id, response, comment, quality_rating, verification_source, distance_meters, created_at',
        )
        .eq('complaint_id', complaintId)
        .order('created_at', { ascending: false });

      const summary = summarizeNearbyResponses(
        (allResp ?? []) as NearbyResponseRow[],
        Date.parse(latestAfter.created_at),
      );

      return res.status(201).json({
        id: inserted.id,
        status: finalStatus,
        nearby_verification: summary,
      });
    } catch (err) {
      console.error('[nearby-verify] Unexpected error:', err);
      return sendError(res, 500, 'Failed to record nearby verification');
    }
  },
);
