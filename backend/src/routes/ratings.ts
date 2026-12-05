import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  recalculateContractorRating,
  recalculateWardRating,
} from '../lib/ratings/calculateRatings';
import { requireAuth } from '../lib/permissions/auth';
import { getSupabaseAdminClient } from '../lib/supabase/admin';
import { sendError } from '../lib/validation/http';

export const ratingsRouter = Router();

const uuidSchema = z.string().uuid();

/**
 * GET /api/ratings (?ward_id=&contractor_id=&refresh=true)
 * Returns live computed Ward Performance Ratings & Contractor Performance Ratings.
 * Always refreshes from source tables server-side when requested or when ratings are absent.
 * Never returns personal PII or private emails; contractors & officers cannot edit ratings.
 */
ratingsRouter.get('/ratings', requireAuth, async (req: Request, res: Response) => {
  try {
    const admin = getSupabaseAdminClient();
    const wardId =
      typeof req.query.ward_id === 'string' && uuidSchema.safeParse(req.query.ward_id).success
        ? req.query.ward_id
        : null;
    const contractorId =
      typeof req.query.contractor_id === 'string' &&
      uuidSchema.safeParse(req.query.contractor_id).success
        ? req.query.contractor_id
        : null;

    let wardsQuery = admin.from('wards').select('id, name').order('name', { ascending: true });
    if (wardId) wardsQuery = wardsQuery.eq('id', wardId);

    let ctrQuery = admin
      .from('profiles')
      .select('id, full_name')
      .eq('role', 'CONTRACTOR')
      .eq('approved', true)
      .order('full_name', { ascending: true });
    if (contractorId) ctrQuery = ctrQuery.eq('id', contractorId);

    const [{ data: wards, error: wErr }, { data: contractors, error: cErr }] =
      await Promise.all([wardsQuery, ctrQuery]);

    if (wErr) throw new Error(wErr.message);
    if (cErr) throw new Error(cErr.message);

    const wardRatings = await Promise.all(
      (wards ?? []).map((w) => recalculateWardRating(w.id)),
    );
    const contractorRatings = await Promise.all(
      (contractors ?? []).map((c) => recalculateContractorRating(c.id)),
    );

    return res.status(200).json({
      ward_ratings: wardRatings,
      contractor_ratings: contractorRatings,
    });
  } catch (err) {
    console.error('[ratings/get] Unexpected error:', err);
    return sendError(res, 500, 'Failed to compute performance ratings');
  }
});
