import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { AdminAssignRoleInputSchema } from '../../types/api';
import { requireAuth, requireRole } from '../lib/permissions/auth';
import { getSupabaseAdminClient } from '../lib/supabase/admin';
import { parseWithSchema, sendError } from '../lib/validation/http';

export const adminRouter = Router();

const userIdParamSchema = z.string().uuid('Invalid user id');
const updateRoleBodySchema = AdminAssignRoleInputSchema.omit({ user_id: true });
const createWardBodySchema = z.object({
  name: z.string().trim().min(2, 'Ward name is required').max(120),
});

/**
 * POST /api/admin/wards
 * Allows an authorized ADMIN to create a municipal ward.
 */
adminRouter.post(
  '/admin/wards',
  requireAuth,
  requireRole(['ADMIN']),
  async (req: Request, res: Response) => {
    const bodyCheck = parseWithSchema(createWardBodySchema, req.body);
    if (!bodyCheck.ok) {
      return sendError(res, 400, bodyCheck.message);
    }

    try {
      const admin = getSupabaseAdminClient();
      const { data: ward, error } = await admin
        .from('wards')
        .insert({ name: bodyCheck.data.name })
        .select('id, name')
        .single();

      if (error) {
        if (error.code === '23505') {
          return sendError(res, 409, 'A ward with this name already exists');
        }
        console.error('[admin/wards] Insert error:', error.message);
        return sendError(res, 500, 'Failed to create ward');
      }

      return res.status(201).json({ ward });
    } catch (err) {
      console.error('[admin/wards] Unexpected error:', err);
      return sendError(res, 500, 'Failed to create ward');
    }
  },
);

/**
 * GET /api/admin/users
 * Lists all NagarPramaan user profiles for authorized administrators so they
 * can review and assign CONTRACTOR, OFFICER, or ADMIN roles.
 */
adminRouter.get(
  '/admin/users',
  requireAuth,
  requireRole(['ADMIN']),
  async (req: Request, res: Response) => {
    try {
      const { data, error } = await req.auth!.supabase
        .from('profiles')
        .select('id, email, full_name, avatar_url, role, ward_id, approved, created_at, updated_at')
        .order('created_at', { ascending: false });

      if (error) {
        console.error('[admin/users] Query error:', error.message);
        return sendError(res, 500, 'Failed to load users');
      }

      return res.status(200).json({ users: data ?? [] });
    } catch (err) {
      console.error('[admin/users] Unexpected error:', err);
      return sendError(res, 500, 'Failed to load users');
    }
  },
);

/**
 * PATCH /api/admin/users/:id/role
 * Authorized administrative process to assign privileged roles (OFFICER,
 * CONTRACTOR, ADMIN), ward assignments, and contractor approval status.
 */
adminRouter.patch(
  '/admin/users/:id/role',
  requireAuth,
  requireRole(['ADMIN']),
  async (req: Request, res: Response) => {
    const paramCheck = parseWithSchema(userIdParamSchema, req.params.id);
    if (!paramCheck.ok) {
      return sendError(res, 400, paramCheck.message);
    }

    const bodyCheck = parseWithSchema(updateRoleBodySchema, req.body);
    if (!bodyCheck.ok) {
      return sendError(res, 400, bodyCheck.message);
    }

    const targetUserId = paramCheck.data;
    const { role, ward_id, approved } = bodyCheck.data;

    if (role === 'OFFICER' && !ward_id) {
      return sendError(res, 400, 'ward_id is required when assigning OFFICER role');
    }

    try {
      const admin = getSupabaseAdminClient();

      const { data: existing, error: findError } = await admin
        .from('profiles')
        .select('id, role, approved, ward_id')
        .eq('id', targetUserId)
        .maybeSingle();

      if (findError) {
        console.error('[admin/role] Lookup error:', findError.message);
        return sendError(res, 500, 'Failed to look up user profile');
      }

      if (!existing) {
        return sendError(res, 404, 'User profile not found');
      }

      const updateValues: {
        role: string;
        ward_id?: string | null;
        approved?: boolean;
      } = { role };

      if (ward_id !== undefined) {
        updateValues.ward_id = ward_id;
      }
      if (approved !== undefined) {
        updateValues.approved = approved;
      }

      const { data: updated, error: updateError } = await admin
        .from('profiles')
        .update(updateValues)
        .eq('id', targetUserId)
        .select('id, email, full_name, avatar_url, role, ward_id, approved, created_at, updated_at')
        .single();

      if (updateError) {
        console.error('[admin/role] Update error:', updateError.message);
        return sendError(res, 500, 'Failed to update user role');
      }

      return res.status(200).json({ profile: updated });
    } catch (err) {
      console.error('[admin/role] Unexpected error:', err);
      return sendError(res, 500, 'Failed to update user role');
    }
  },
);
