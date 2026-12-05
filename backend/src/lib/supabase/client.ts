import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getEnv } from '../../config/env';

/**
 * Creates a Supabase client using the public/publishable key.
 * When `accessToken` is provided, every Postgres/Storage request carries
 * that JWT so Supabase Row-Level Security (RLS) evaluates as that user.
 */
export function createSupabaseAnonClient(accessToken?: string): SupabaseClient {
  const env = getEnv();

  return createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    ...(accessToken
      ? {
          global: {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          },
        }
      : {}),
  });
}
