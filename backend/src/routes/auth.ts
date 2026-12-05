import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { AuthMeResponseSchema } from '../../types/api';
import { getEnv } from '../config/env';
import { requireAuth } from '../lib/permissions/auth';
import { getSupabaseAdminClient } from '../lib/supabase/admin';
import { parseWithSchema, sendError } from '../lib/validation/http';

export const authRouter = Router();

const onboardSchema = z.object({
  intended_role: z.enum(['CITIZEN', 'CONTRACTOR', 'OFFICER']),
  full_name: z.string().trim().min(1).max(120).optional(),
  ward_id: z.string().uuid().optional(),
});

const signupSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  full_name: z.string().trim().min(1, 'Full name is required').max(120),
  intended_role: z.enum(['CITIZEN', 'CONTRACTOR', 'OFFICER']),
  ward_id: z.string().uuid().optional(),
});

async function resolveOrCreateDefaultWard(
  admin: ReturnType<typeof getSupabaseAdminClient>,
  preferredWardId?: string,
): Promise<string> {
  if (preferredWardId) {
    return preferredWardId;
  }

  const { data: firstWard } = await admin
    .from('wards')
    .select('id')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (firstWard?.id) {
    return firstWard.id;
  }

  const { data: createdWard, error } = await admin
    .from('wards')
    .insert({ name: 'Ward 01 — Central' })
    .select('id')
    .single();

  if (error || !createdWard) {
    throw new Error(`Failed to initialize default ward: ${error?.message}`);
  }
  return createdWard.id;
}

/**
 * POST /api/auth/signup
 * Creates an email/password account with email_confirm: true (no verification
 * email sent) and immediately sets the allowed role (CITIZEN, CONTRACTOR, or
 * official-domain OFFICER). Never grants ADMIN.
 */
authRouter.post('/auth/signup', async (req: Request, res: Response) => {
  const parsed = parseWithSchema(signupSchema, req.body);
  if (!parsed.ok) {
    return sendError(res, 400, parsed.message);
  }

  const { email, password, full_name, intended_role, ward_id } = parsed.data;
  const normalizedEmail = email.toLowerCase();

  if (intended_role === 'OFFICER' && !isOfficialEmail(normalizedEmail)) {
    return sendError(
      res,
      403,
      `Ward Officer accounts require an official email (${getEnv().OFFICIAL_EMAIL_DOMAINS}).`,
    );
  }

  try {
    const admin = getSupabaseAdminClient();

    const { data: existingProfile } = await admin
      .from('profiles')
      .select('id')
      .ilike('email', normalizedEmail)
      .maybeSingle();

    if (existingProfile) {
      return sendError(res, 409, 'An account with this email already exists. Please sign in.');
    }

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: normalizedEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name },
    });

    if (createErr || !created.user) {
      const msg = createErr?.message ?? '';
      if (/already|registered|exists/i.test(msg)) {
        return sendError(res, 409, 'An account with this email already exists. Please sign in.');
      }
      console.error('[auth/signup] createUser failed:', msg);
      return sendError(res, 400, msg || 'Unable to create account');
    }

    const userId = created.user.id;
    let resolvedWardId: string | null = null;
    let approved = false;

    if (intended_role === 'CONTRACTOR') {
      approved = true;
    } else if (intended_role === 'OFFICER') {
      resolvedWardId = await resolveOrCreateDefaultWard(admin, ward_id);
      approved = true;
    }

    const { error: profileErr } = await admin.from('profiles').upsert(
      {
        id: userId,
        email: normalizedEmail,
        full_name,
        role: intended_role,
        ward_id: resolvedWardId,
        approved,
      },
      { onConflict: 'id' },
    );

    if (profileErr) {
      console.error('[auth/signup] profile upsert failed:', profileErr.message);
      await admin.auth.admin.deleteUser(userId);
      return sendError(res, 500, 'Failed to finalize account profile');
    }

    return res.status(201).json({
      ok: true,
      role: intended_role,
    });
  } catch (err) {
    console.error('[auth/signup] Unexpected error:', err);
    return sendError(res, 500, 'Failed to create account');
  }
});

function isOfficialEmail(email: string | null | undefined): boolean {
  if (!email) {
    return false;
  }
  const normalized = email.trim().toLowerCase();
  const domainPart = normalized.split('@')[1] ?? '';
  if (!domainPart) {
    return false;
  }

  const allowedSuffixes = getEnv()
    .OFFICIAL_EMAIL_DOMAINS.split(',')
    .map((s) => s.trim().toLowerCase().replace(/^\*/, ''))
    .filter(Boolean);

  return allowedSuffixes.some((suffix) => {
    const clean = suffix.startsWith('.') || suffix.startsWith('@') ? suffix.slice(1) : suffix;
    return domainPart === clean || domainPart.endsWith(`.${clean}`);
  });
}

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
 * POST /api/auth/onboard
 * Completes self-service role setup for newly registered CITIZEN, CONTRACTOR,
 * or verified official-domain OFFICER accounts without requiring per-user admin approval.
 * Never grants ADMIN, and never overwrites an existing non-CITIZEN role.
 */
authRouter.post('/auth/onboard', requireAuth, async (req: Request, res: Response) => {
  const parsed = parseWithSchema(onboardSchema, req.body);
  if (!parsed.ok) {
    return sendError(res, 400, parsed.message);
  }

  const { user, profile } = req.auth!;
  const { intended_role, full_name, ward_id } = parsed.data;
  const provider =
    typeof user.app_metadata?.provider === 'string'
      ? user.app_metadata.provider
      : null;

  // If user already holds a role different from CITIZEN, keep their existing DB role
  if (profile.role !== 'CITIZEN') {
    if (profile.role !== intended_role) {
      return sendError(
        res,
        403,
        `This account is already registered as ${profile.role} and cannot switch to ${intended_role}.`,
      );
    }

    const payload = AuthMeResponseSchema.parse({
      user: { id: user.id, email: user.email ?? profile.email ?? null, provider },
      profile,
    });
    return res.status(200).json(payload);
  }

  if (intended_role === 'OFFICER' && !isOfficialEmail(user.email ?? profile.email)) {
    return sendError(
      res,
      403,
      `Ward Officer access requires an official email (${getEnv().OFFICIAL_EMAIL_DOMAINS}).`,
    );
  }

  try {
    const admin = getSupabaseAdminClient();
    const updates: {
      role?: string;
      approved?: boolean;
      ward_id?: string | null;
      full_name?: string;
    } = {};

    if (full_name && !profile.full_name) {
      updates.full_name = full_name;
    }

    if (intended_role === 'CONTRACTOR') {
      updates.role = 'CONTRACTOR';
      updates.approved = true;
    } else if (intended_role === 'OFFICER') {
      let resolvedWardId = ward_id ?? profile.ward_id ?? null;
      if (!resolvedWardId) {
        const { data: firstWard } = await admin
          .from('wards')
          .select('id')
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        resolvedWardId = firstWard?.id ?? null;
      }

      if (!resolvedWardId) {
        const { data: createdWard, error: wardCreateErr } = await admin
          .from('wards')
          .insert({ name: 'Ward 01 — Central' })
          .select('id')
          .single();

        if (wardCreateErr || !createdWard) {
          console.error('[auth/onboard] Default ward creation failed:', wardCreateErr?.message);
          return sendError(res, 500, 'Failed to initialize default ward for officer');
        }
        resolvedWardId = createdWard.id;
      }

      updates.role = 'OFFICER';
      updates.ward_id = resolvedWardId;
      updates.approved = true;
    }

    let finalProfile = profile;
    if (Object.keys(updates).length > 0) {
      const { data: updated, error: updErr } = await admin
        .from('profiles')
        .update(updates)
        .eq('id', user.id)
        .select('id, email, full_name, avatar_url, role, ward_id, approved, created_at, updated_at')
        .single();

      if (updErr || !updated) {
        console.error('[auth/onboard] Update failed:', updErr?.message);
        return sendError(res, 500, 'Failed to finalize account role');
      }
      finalProfile = updated as typeof profile;
    }

    const payload = AuthMeResponseSchema.parse({
      user: {
        id: user.id,
        email: user.email ?? finalProfile.email ?? null,
        provider,
      },
      profile: finalProfile,
    });

    return res.status(200).json(payload);
  } catch (err) {
    console.error('[auth/onboard] Unexpected error:', err);
    return sendError(res, 500, 'Failed to finalize account role');
  }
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

const profileUpdateSchema = z.object({
  full_name: z.string().trim().min(1, 'Full name cannot be empty').max(120),
});

/**
 * PATCH /api/auth/profile
 * Updates the authenticated user's editable profile fields (full_name).
 * Enforces column privileges and guard_profile_updates() trigger via RLS session.
 */
authRouter.patch('/auth/profile', requireAuth, async (req: Request, res: Response) => {
  const parsed = parseWithSchema(profileUpdateSchema, req.body);
  if (!parsed.ok) {
    return sendError(res, 400, parsed.message);
  }

  const { supabase, user } = req.auth!;
  const provider =
    typeof user.app_metadata?.provider === 'string'
      ? user.app_metadata.provider
      : null;

  try {
    const { data: updated, error } = await supabase
      .from('profiles')
      .update({ full_name: parsed.data.full_name })
      .eq('id', user.id)
      .select('id, email, full_name, avatar_url, role, ward_id, approved, created_at, updated_at')
      .single();

    if (error || !updated) {
      console.error('[auth/profile] Update failed:', error?.message);
      return sendError(res, 500, 'Failed to update profile');
    }

    const payload = AuthMeResponseSchema.parse({
      user: {
        id: user.id,
        email: user.email ?? updated.email ?? null,
        provider,
      },
      profile: updated,
    });

    return res.status(200).json(payload);
  } catch (err) {
    console.error('[auth/profile] Unexpected error:', err);
    return sendError(res, 500, 'Failed to update profile');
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
      .select('id, name, center_lat, center_lng, radius_m, keywords')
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
