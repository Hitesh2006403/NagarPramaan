import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../lib/permissions/auth';
import { sendError } from '../lib/validation/http';

export const notificationsRouter = Router();

const uuidSchema = z.string().uuid('Notification id must be a valid UUID');

/**
 * GET /api/notifications (CITIZEN only)
 * Returns caller's nearby repair verification notifications ordered newest-first.
 */
notificationsRouter.get(
  '/notifications',
  requireAuth,
  requireRole(['CITIZEN']),
  async (req: Request, res: Response) => {
    const { supabase } = req.auth!;
    try {
      const { data, error } = await supabase
        .from('citizen_notifications')
        .select(
          'id, complaint_id, notification_type, repair_round, title, message, title_kn, message_kn, distance_meters, is_read, read_at, created_at',
        )
        .order('created_at', { ascending: false })
        .limit(40);

      if (error) {
        console.error('[notifications/get] Query error:', error.message);
        return sendError(res, 500, 'Failed to load notifications');
      }

      const list = data ?? [];
      const unreadCount = list.filter((n) => !n.is_read).length;

      return res.status(200).json({
        notifications: list,
        unread_count: unreadCount,
      });
    } catch (err) {
      console.error('[notifications/get] Unexpected error:', err);
      return sendError(res, 500, 'Failed to load notifications');
    }
  },
);

/**
 * PATCH /api/notifications/:id/read (CITIZEN only)
 * Marks a notification as read via caller's RLS session.
 */
notificationsRouter.patch(
  '/notifications/:id/read',
  requireAuth,
  requireRole(['CITIZEN']),
  async (req: Request, res: Response) => {
    const validId = uuidSchema.safeParse(req.params.id);
    if (!validId.success) {
      return sendError(res, 400, validId.error.issues[0]?.message ?? 'Invalid notification id');
    }

    const { supabase } = req.auth!;
    try {
      const { data, error } = await supabase
        .from('citizen_notifications')
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq('id', validId.data)
        .select('id, is_read, read_at')
        .maybeSingle();

      if (error) {
        console.error('[notifications/read] Update error:', error.message);
        return sendError(res, 500, 'Failed to update notification');
      }
      if (!data) {
        return sendError(res, 404, 'Notification not found');
      }

      return res.status(200).json({ notification: data });
    } catch (err) {
      console.error('[notifications/read] Unexpected error:', err);
      return sendError(res, 500, 'Failed to update notification');
    }
  },
);

/**
 * POST /api/notifications/read-all (CITIZEN only)
 * Marks all unread notifications belonging to the authenticated citizen as read.
 */
notificationsRouter.post(
  '/notifications/read-all',
  requireAuth,
  requireRole(['CITIZEN']),
  async (req: Request, res: Response) => {
    const { supabase, user } = req.auth!;
    try {
      const { error } = await supabase
        .from('citizen_notifications')
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq('user_id', user.id)
        .eq('is_read', false);

      if (error) {
        console.error('[notifications/read-all] Update error:', error.message);
        return sendError(res, 500, 'Failed to mark notifications read');
      }

      return res.status(200).json({ ok: true });
    } catch (err) {
      console.error('[notifications/read-all] Unexpected error:', err);
      return sendError(res, 500, 'Failed to mark notifications read');
    }
  },
);
