import { getEnv } from '../src/config/env';
import { getSupabaseAdminClient } from '../src/lib/supabase/admin';
import type { Role } from '../types/enums';

interface SeedAccount {
  key: string;
  email: string;
  fullName: string;
  role: Role;
  wardIndex: 0 | 1 | null;
  approved: boolean;
}

const SEED_WARDS = [
  'Ward 07 — Indiranagar Park',
  'Ward 12 — Malleswaram East',
] as const;

const SEED_ACCOUNTS: SeedAccount[] = [
  {
    key: 'citizen',
    email: 'citizen@nagarpramaan.test',
    fullName: 'Asha Citizen (Simulated)',
    role: 'CITIZEN',
    wardIndex: null,
    approved: false,
  },
  {
    key: 'citizen2',
    email: 'citizen2@nagarpramaan.test',
    fullName: 'Ravi Citizen Two (Simulated)',
    role: 'CITIZEN',
    wardIndex: null,
    approved: false,
  },
  {
    key: 'contractor',
    email: 'contractor@nagarpramaan.test',
    fullName: 'Sri Lakshmi Civic Works (Simulated)',
    role: 'CONTRACTOR',
    wardIndex: null,
    approved: true,
  },
  {
    key: 'officer',
    email: 'officer@nagarpramaan.test',
    fullName: 'Ward 07 Officer (Simulated)',
    role: 'OFFICER',
    wardIndex: 0,
    approved: true,
  },
  {
    key: 'officer2',
    email: 'officer2@nagarpramaan.test',
    fullName: 'Ward 12 Officer (Simulated)',
    role: 'OFFICER',
    wardIndex: 1,
    approved: true,
  },
  {
    key: 'admin',
    email: 'admin@nagarpramaan.test',
    fullName: 'Municipal Admin (Simulated)',
    role: 'ADMIN',
    wardIndex: null,
    approved: true,
  },
];

async function findUserByEmail(email: string) {
  const admin = getSupabaseAdminClient();
  let page = 1;
  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) {
      throw new Error(`listUsers failed: ${error.message}`);
    }
    const found = data.users.find(
      (u) => u.email?.toLowerCase() === email.toLowerCase(),
    );
    if (found) {
      return found;
    }
    if (data.users.length < 200) {
      return null;
    }
    page += 1;
  }
}

async function main() {
  const env = getEnv();
  const seedPassword = env.SEED_PASSWORD;
  if (!seedPassword || seedPassword.length < 8) {
    throw new Error(
      'SEED_PASSWORD must be set (at least 8 chars) in backend/.env before running seed',
    );
  }

  const admin = getSupabaseAdminClient();

  // 1. Ensure wards exist
  const wardIds: string[] = [];
  for (const name of SEED_WARDS) {
    const { data: existingWard, error: wardSelectErr } = await admin
      .from('wards')
      .select('id, name')
      .eq('name', name)
      .maybeSingle();

    if (wardSelectErr) {
      throw new Error(`Failed querying ward "${name}": ${wardSelectErr.message}`);
    }

    if (existingWard) {
      wardIds.push(existingWard.id);
    } else {
      const { data: insertedWard, error: wardInsertErr } = await admin
        .from('wards')
        .insert({ name })
        .select('id')
        .single();

      if (wardInsertErr || !insertedWard) {
        throw new Error(`Failed inserting ward "${name}": ${wardInsertErr?.message}`);
      }
      wardIds.push(insertedWard.id);
    }
  }
  console.log(`Wards ready: ${wardIds.length}`);

  // 2. Ensure all 6 accounts exist (already confirmed) and have proper roles
  const accountIds = new Map<string, string>();
  for (const acc of SEED_ACCOUNTS) {
    let user = await findUserByEmail(acc.email);
    if (!user) {
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email: acc.email,
        password: seedPassword,
        email_confirm: true,
        user_metadata: { full_name: acc.fullName },
      });
      if (createErr || !created.user) {
        throw new Error(`Failed creating ${acc.email}: ${createErr?.message}`);
      }
      user = created.user;
      console.log(`Created auth user: ${acc.email}`);
    } else {
      console.log(`Existing auth user: ${acc.email}`);
    }

    const wardId = acc.wardIndex !== null ? wardIds[acc.wardIndex] ?? null : null;
    const { error: profileErr } = await admin.from('profiles').upsert(
      {
        id: user.id,
        email: acc.email,
        full_name: acc.fullName,
        role: acc.role,
        ward_id: wardId,
        approved: acc.approved,
      },
      { onConflict: 'id' },
    );

    if (profileErr) {
      throw new Error(`Failed updating profile for ${acc.email}: ${profileErr.message}`);
    }
    accountIds.set(acc.key, user.id);
  }

  // 3. Ensure 4 simulated demo complaints exist (idempotent by title)
  const citizenId = accountIds.get('citizen')!;
  const demoComplaints = [
    {
      title: '[Simulated] Deep pothole near Indiranagar bus stop',
      description:
        'Large waterlogged pothole on 4th Main Road creating two-wheeler hazard.',
      category: 'ROAD',
      ward_id: wardIds[0]!,
      status: 'SUBMITTED',
    },
    {
      title: '[Simulated] Blocked stormwater drain near school gate',
      description:
        'Silt and debris blocking the culvert causing stagnant water along the kerb.',
      category: 'DRAINAGE',
      ward_id: wardIds[0]!,
      status: 'SUBMITTED',
    },
    {
      title: '[Simulated] Broken footpath slabs along Malleswaram 8th Cross',
      description:
        'Missing concrete slabs over open utility trench along pedestrian walkway.',
      category: 'FOOTPATH',
      ward_id: wardIds[1]!,
      status: 'SUBMITTED',
    },
    {
      title: '[Simulated] Non-functional streetlamp near junction',
      description:
        'LED fixture has been off for three nights leaving the pedestrian crossing dark.',
      category: 'STREETLIGHT',
      ward_id: wardIds[0]!,
      status: 'SUBMITTED',
    },
  ];

  let insertedCount = 0;
  for (const item of demoComplaints) {
    const { data: existingComplaint, error: checkErr } = await admin
      .from('complaints')
      .select('id')
      .eq('title', item.title)
      .maybeSingle();

    if (checkErr) {
      throw new Error(`Failed checking demo complaint: ${checkErr.message}`);
    }

    if (!existingComplaint) {
      const { error: insertErr } = await admin.from('complaints').insert({
        citizen_id: citizenId,
        title: item.title,
        description: item.description,
        category: item.category,
        ward_id: item.ward_id,
        status: item.status,
        is_simulated: true,
      });

      if (insertErr) {
        throw new Error(`Failed inserting demo complaint: ${insertErr.message}`);
      }
      insertedCount += 1;
    }
  }

  console.log(
    `Seed complete. Accounts ready: ${SEED_ACCOUNTS.length}, new simulated complaints added: ${insertedCount}`,
  );
}

main().catch((err) => {
  console.error('Seed failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
