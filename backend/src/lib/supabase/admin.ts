import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getEnv } from '../../config/env';

let adminClient: SupabaseClient | null = null;

/**
 * Server-only Supabase client using SUPABASE_SECRET_KEY (service_role).
 * Bypasses Row-Level Security — use ONLY after route authentication & role
 * checks, or for controlled server-only operations (seed, audit, profile sync).
 */
export function getSupabaseAdminClient(): SupabaseClient {
  if (typeof window !== 'undefined') {
    throw new Error('SUPABASE_SECRET_KEY must never be used in browser code');
  }

  if (!adminClient) {
    const env = getEnv();
    adminClient = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });
  }

  return adminClient;
}
