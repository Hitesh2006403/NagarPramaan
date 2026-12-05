import { Router, type Request, type Response } from 'express';
import { AuthMeResponseSchema } from '../../types/api';
import { requireAuth } from '../lib/permissions/auth';
import { getSupabaseAdminClient } from '../lib/supabase/admin';
import { sendError } from '../lib/validation/http';

export const authRouter = Router();

/**
 * GET /api/auth/me
 * Verifies the caller's Supabase JWT and returns the authoritative
 * user + NagarPramaan profile (including server-verified role & approval).
 */
authRouter.get('/auth/me', requireAuth, (req: Request, res: Response) => {
  const { user, profile } = req.auth!;

  const provider =
    typeof user.app_metadata?.provider === 'string'
      ? user.app_metadata.provider
      : null;

  const payload = AuthMeResponseSchema.parse({
    user: {
      id: user.id,
      email: user.email ?? profile.email ?? null,
      provider,
    },
    profile,
  });

  return res.status(200).json(payload);
});

/**
 * POST /api/auth/logout
 * Revokes the active Supabase session server-side so the JWT/refresh session
 * is invalidated across the application.
 */
authRouter.post('/auth/logout', requireAuth, async (req: Request, res: Response) => {
  try {
    const admin = getSupabaseAdminClient();
    const { error } = await admin.auth.admin.signOut(req.auth!.accessToken, 'global');

    if (error) {
      console.error('[auth/logout] Supabase admin signOut error:', error.message);
      return sendError(res, 500, 'Failed to invalidate session');
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[auth/logout] Unexpected error:', err);
    return sendError(res, 500, 'Failed to invalidate session');
  }
});

/**
 * GET /api/wards
 * Returns the ward list readable by any authenticated user via RLS.
 */
authRouter.get('/wards', requireAuth, async (req: Request, res: Response) => {
  try {
    const { data, error } = await req.auth!.supabase
      .from('wards')
      .select('id, name')
      .order('name', { ascending: true });

    if (error) {
      console.error('[wards] Failed reading wards:', error.message);
      return sendError(res, 500, 'Failed to load wards');
    }

    return res.status(200).json({ wards: data ?? [] });
  } catch (err) {
    console.error('[wards] Unexpected error:', err);
    return sendError(res, 500, 'Failed to load wards');
  }
});
