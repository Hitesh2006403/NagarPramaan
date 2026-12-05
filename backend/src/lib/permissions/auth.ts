import type { User } from '@supabase/supabase-js';
import type { NextFunction, Request, Response } from 'express';
import type { Role, UserProfile } from '../../../types/api';
import { getSupabaseAdminClient } from '../supabase/admin';
import { createSupabaseAnonClient } from '../supabase/client';
import { sendError } from '../validation/http';

export interface AuthContext {
  user: User;
  profile: UserProfile;
  accessToken: string;
  supabase: ReturnType<typeof createSupabaseAnonClient>;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

/**
 * Extracts a Bearer token from the Authorization header.
 */
export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') {
    return null;
  }
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    return null;
  }
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

function getMetadataString(user: User, keys: string[]): string | null {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  for (const key of keys) {
    const val = meta[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return null;
}

/**
 * Ensures a NagarPramaan profile exists for the verified Supabase Auth user,
 * applying B.md rules:
 * - New users (including first-time Google OAuth) always default to role = 'CITIZEN'
 *   and approved = false.
 * - Never overwrites role, approved, or ward_id on existing profiles.
 * - Prevents duplicate profiles via auth user ID and unique email check.
 */
async function ensureAndSyncProfile(
  user: User,
  callerClient: ReturnType<typeof createSupabaseAnonClient>,
): Promise<UserProfile> {
  const { data: existing, error: fetchError } = await callerClient
    .from('profiles')
    .select('id, email, full_name, avatar_url, role, ward_id, approved, created_at, updated_at')
    .eq('id', user.id)
    .maybeSingle();

  if (fetchError) {
    throw new Error(`Profile lookup failed: ${fetchError.message}`);
  }

  const verifiedEmail = user.email ?? null;
  const displayName = getMetadataString(user, ['full_name', 'name']);
  const avatarUrl = getMetadataString(user, ['avatar_url', 'picture']);

  if (existing) {
    // Only backfill missing non-privileged profile fields from verified Auth user
    const updates: Record<string, string> = {};
    if (!existing.email && verifiedEmail) {
      updates.email = verifiedEmail;
    }
    if (!existing.full_name && displayName) {
      updates.full_name = displayName;
    }
    if (!existing.avatar_url && avatarUrl) {
      updates.avatar_url = avatarUrl;
    }

    if (Object.keys(updates).length > 0) {
      const admin = getSupabaseAdminClient();
      const { data: updated, error: updateError } = await admin
        .from('profiles')
        .update(updates)
        .eq('id', user.id)
        .select('id, email, full_name, avatar_url, role, ward_id, approved, created_at, updated_at')
        .single();

      if (!updateError && updated) {
        return updated as UserProfile;
      }
    }

    return existing as UserProfile;
  }

  // Fallback creation if user existed before trigger: always CITIZEN, approved = false
  const admin = getSupabaseAdminClient();
  const { data: inserted, error: insertError } = await admin
    .from('profiles')
    .upsert(
      {
        id: user.id,
        email: verifiedEmail,
        full_name: displayName,
        avatar_url: avatarUrl,
        role: 'CITIZEN',
        ward_id: null,
        approved: false,
      },
      { onConflict: 'id', ignoreDuplicates: true },
    )
    .select('id, email, full_name, avatar_url, role, ward_id, approved, created_at, updated_at')
    .maybeSingle();

  if (insertError) {
    throw new Error(`Profile creation failed: ${insertError.message}`);
  }

  if (inserted) {
    return inserted as UserProfile;
  }

  // Re-fetch in case of concurrent creation
  const { data: refetched, error: refetchError } = await callerClient
    .from('profiles')
    .select('id, email, full_name, avatar_url, role, ward_id, approved, created_at, updated_at')
    .eq('id', user.id)
    .single();

  if (refetchError || !refetched) {
    throw new Error('Unable to load user profile after creation');
  }

  return refetched as UserProfile;
}

/**
 * Verifies the Supabase JWT via Supabase Auth (`getUser`), loads/validates
 * the NagarPramaan profile, and attaches `req.auth`.
 * Rejects missing, invalid, or expired tokens with 401.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    return sendError(res, 401, 'Missing or malformed Authorization bearer token');
  }

  try {
    const callerClient = createSupabaseAnonClient(token);
    const { data, error } = await callerClient.auth.getUser(token);

    if (error || !data?.user) {
      return sendError(res, 401, 'Invalid or expired authentication token');
    }

    const profile = await ensureAndSyncProfile(data.user, callerClient);

    req.auth = {
      user: data.user,
      profile,
      accessToken: token,
      supabase: callerClient,
    };

    return next();
  } catch (err) {
    console.error('[auth] Token verification error:', err);
    return sendError(res, 500, 'Authentication verification failed');
  }
}

/**
 * Enforces role-based permissions from the database profile (never frontend claims).
 * Also requires `approved === true` for CONTRACTOR accounts.
 */
export function requireRole(allowedRoles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return sendError(res, 401, 'Authentication required');
    }

    const { profile } = req.auth;
    if (!allowedRoles.includes(profile.role)) {
      return sendError(res, 403, 'You do not have permission to access this resource');
    }

    if (profile.role === 'CONTRACTOR' && !profile.approved) {
      return sendError(res, 403, 'Contractor account is pending administrative approval');
    }

    return next();
  };
}
