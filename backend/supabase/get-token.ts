import { getEnv } from '../src/config/env';
import { createSupabaseAnonClient } from '../src/lib/supabase/client';

const ROLE_EMAILS: Record<string, string> = {
  citizen: 'citizen@nagarpramaan.test',
  citizen2: 'citizen2@nagarpramaan.test',
  contractor: 'contractor@nagarpramaan.test',
  officer: 'officer@nagarpramaan.test',
  officer2: 'officer2@nagarpramaan.test',
  admin: 'admin@nagarpramaan.test',
};

async function main() {
  const roleKey = process.argv[2] ?? 'citizen';
  const email = ROLE_EMAILS[roleKey] ?? roleKey;

  const env = getEnv();
  if (!env.SEED_PASSWORD) {
    throw new Error('SEED_PASSWORD is not set in backend/.env');
  }

  const supabase = createSupabaseAnonClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password: env.SEED_PASSWORD,
  });

  if (error || !data.session) {
    throw new Error(`Sign-in failed for ${email}: ${error?.message ?? 'no session'}`);
  }

  console.log(data.session.access_token);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
