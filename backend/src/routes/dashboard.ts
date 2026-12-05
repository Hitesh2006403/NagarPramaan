import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { DashboardDataSchema } from '../../types/api';
import { requireAuth, requireRole } from '../lib/permissions/auth';
import { sendError } from '../lib/validation/http';

export const dashboardRouter = Router();

const wardIdQuerySchema = z.string().uuid('ward_id must be a valid UUID');

/**
 * GET /api/dashboard (?ward_id= optional)
 * Accessible by OFFICER and ADMIN only. Calls the aggregate-only Postgres
 * function get_dashboard_metrics through the caller's session and validates
 * the response against DashboardDataSchema.
 */
dashboardRouter.get(
  '/dashboard',
  requireAuth,
  requireRole(['OFFICER', 'ADMIN']),
  async (req: Request, res: Response) => {
    const rawWardId =
      typeof req.query.ward_id === 'string' ? req.query.ward_id.trim() : '';

    let wardId: string | null = null;
    if (rawWardId) {
      const validWard = wardIdQuerySchema.safeParse(rawWardId);
      if (!validWard.success) {
        return sendError(res, 400, 'ward_id must be a valid UUID');
      }
      wardId = validWard.data;
    }

    try {
      const { data, error } = await req.auth!.supabase.rpc(
        'get_dashboard_metrics',
        { p_ward_id: wardId },
      );

      if (error) {
        if (error.code === '42501') {
          return sendError(res, 403, 'You do not have permission to view dashboard metrics');
        }
        console.error('[dashboard/get] RPC error:', error.message);
        return sendError(res, 500, 'Failed to load dashboard metrics');
      }

      const parsed = DashboardDataSchema.safeParse(data);
      if (!parsed.success) {
        console.error('[dashboard/get] Schema validation failed:', parsed.error.issues);
        return sendError(res, 500, 'Dashboard metrics shape mismatch');
      }

      return res.status(200).json(parsed.data);
    } catch (err) {
      console.error('[dashboard/get] Unexpected error:', err);
      return sendError(res, 500, 'Failed to load dashboard metrics');
    }
  },
);
