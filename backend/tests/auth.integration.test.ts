import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { getSupabaseAdminClient } from '../src/lib/supabase/admin';
import { createSupabaseAnonClient } from '../src/lib/supabase/client';

const app = createApp();
const admin = getSupabaseAdminClient();

const testPassword = `Test!${crypto.randomBytes(12).toString('hex')}`;
const runId = crypto.randomBytes(4).toString('hex');

const createdUserIds: string[] = [];
let wardId: string;

let citizenToken: string;
let citizenId: string;
let citizenEmail: string;

let adminToken: string;
let adminId: string;

let unapprovedContractorToken: string;
let unapprovedContractorId: string;

function makeExpiredJwt(): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) - 3600;
  const payload = Buffer.from(
    JSON.stringify({ sub: crypto.randomUUID(), role: 'authenticated', exp }),
  ).toString('base64url');
  return `${header}.${payload}.invalid_signature`;
}

async function createTempUser(email: string, metadata?: Record<string, unknown>) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: testPassword,
    email_confirm: true,
    user_metadata: metadata ?? { full_name: 'Test User' },
  });
  if (error || !data.user) {
    throw new Error(`Failed creating temp user ${email}: ${error?.message}`);
  }
  createdUserIds.push(data.user.id);
  return data.user;
}

async function signInAndGetToken(email: string): Promise<string> {
  const anon = createSupabaseAnonClient();
  const { data, error } = await anon.auth.signInWithPassword({
    email,
    password: testPassword,
  });
  if (error || !data.session) {
    throw new Error(`Sign-in failed for ${email}: ${error?.message}`);
  }
  return data.session.access_token;
}

describe('Phase 0D: Supabase Auth, JWT Verification, Profile Sync & RBAC', () => {
  beforeAll(async () => {
    // Ensure at least one ward exists for officer/ward tests
    const { data: existingWards } = await admin.from('wards').select('id').limit(1);
    if (existingWards && existingWards[0]) {
      wardId = existingWards[0].id;
    } else {
      const { data: newWard, error } = await admin
        .from('wards')
        .insert({ name: `Test Ward ${runId}` })
        .select('id')
        .single();
      if (error || !newWard) {
        throw new Error(`Failed creating test ward: ${error?.message}`);
      }
      wardId = newWard.id;
    }

    // Create citizen attempting metadata privilege escalation (must still become CITIZEN, approved=false)
    citizenEmail = `citizen-${runId}@example.com`;
    const citizenUser = await createTempUser(citizenEmail, {
      full_name: 'OAuth Citizen Test',
      avatar_url: 'https://example.com/avatar.png',
      role: 'ADMIN',
      approved: true,
    });
    citizenId = citizenUser.id;
    citizenToken = await signInAndGetToken(citizenEmail);

    // Create admin user (promoted via server-side admin client)
    const adminEmail = `admin-${runId}@example.com`;
    const adminUser = await createTempUser(adminEmail, { full_name: 'Test Admin' });
    adminId = adminUser.id;
    await admin
      .from('profiles')
      .update({ role: 'ADMIN', approved: true })
      .eq('id', adminId);
    adminToken = await signInAndGetToken(adminEmail);

    // Create unapproved contractor
    const contractorEmail = `contractor-${runId}@example.com`;
    const contractorUser = await createTempUser(contractorEmail, {
      full_name: 'Unapproved Contractor',
    });
    unapprovedContractorId = contractorUser.id;
    await admin
      .from('profiles')
      .update({ role: 'CONTRACTOR', approved: false })
      .eq('id', unapprovedContractorId);
    unapprovedContractorToken = await signInAndGetToken(contractorEmail);
  });

  afterAll(async () => {
    for (const uid of createdUserIds) {
      await admin.auth.admin.deleteUser(uid);
    }
  });

  it('rejects missing, invalid, and expired JWTs with 401', async () => {
    const noAuth = await request(app).get('/api/auth/me');
    expect(noAuth.status).toBe(401);

    const invalidJwt = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not-a-real-jwt');
    expect(invalidJwt.status).toBe(401);

    const expiredJwt = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${makeExpiredJwt()}`);
    expect(expiredJwt.status).toBe(401);
  });

  it('accepts valid Supabase JWT, ignores signup metadata role, and creates default CITIZEN profile', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${citizenToken}`);

    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(citizenId);
    expect(res.body.user.email).toBe(citizenEmail);
    expect(res.body.profile.role).toBe('CITIZEN');
    expect(res.body.profile.approved).toBe(false);
    expect(res.body.profile.full_name).toBe('OAuth Citizen Test');
    expect(res.body.profile.avatar_url).toBe('https://example.com/avatar.png');
  });

  it('prevents duplicate profiles for the same user ID or email', async () => {
    const { data: rows, error } = await admin
      .from('profiles')
      .select('id')
      .eq('email', citizenEmail);

    expect(error).toBeNull();
    expect(rows).toHaveLength(1);

    // Attempting a second profile insert with the same email must fail unique constraint
    const { error: dupError } = await admin.from('profiles').insert({
      id: adminId,
      email: citizenEmail.toUpperCase(),
      role: 'CITIZEN',
      approved: false,
    });
    expect(dupError).not.toBeNull();
  });

  it('blocks direct self-escalation of role/approved through Supabase client (RLS + column privileges)', async () => {
    const citizenClient = createSupabaseAnonClient(citizenToken);

    const { error: roleErr } = await citizenClient
      .from('profiles')
      .update({ role: 'ADMIN' })
      .eq('id', citizenId);
    expect(roleErr).not.toBeNull();

    const { error: approvedErr } = await citizenClient
      .from('profiles')
      .update({ approved: true })
      .eq('id', citizenId);
    expect(approvedErr).not.toBeNull();

    // Verify full_name update by owner still succeeds
    const { error: nameErr } = await citizenClient
      .from('profiles')
      .update({ full_name: 'Updated Citizen Name' })
      .eq('id', citizenId);
    expect(nameErr).toBeNull();
  });

  it('blocks non-admin and unapproved contractor from privileged admin role assignment (403)', async () => {
    const citizenRes = await request(app)
      .patch(`/api/admin/users/${citizenId}/role`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ role: 'OFFICER', ward_id: wardId });
    expect(citizenRes.status).toBe(403);

    const contractorRes = await request(app)
      .patch(`/api/admin/users/${citizenId}/role`)
      .set('Authorization', `Bearer ${unapprovedContractorToken}`)
      .send({ role: 'ADMIN' });
    expect(contractorRes.status).toBe(403);
  });

  it('allows authorized ADMIN to assign privileged roles and approval', async () => {
    const res = await request(app)
      .patch(`/api/admin/users/${unapprovedContractorId}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'CONTRACTOR', approved: true });

    expect(res.status).toBe(200);
    expect(res.body.profile.role).toBe('CONTRACTOR');
    expect(res.body.profile.approved).toBe(true);
  });

  it('supports self-service onboarding for CONTRACTOR and official-domain OFFICER while blocking Gmail/ADMIN escalation', async () => {
    // Reject ADMIN in onboard payload
    const adminOnboard = await request(app)
      .post('/api/auth/onboard')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ intended_role: 'ADMIN' });
    expect(adminOnboard.status).toBe(400);

    // Reject non-official email (@example.com) from OFFICER onboarding
    const nonOfficialOfficer = await request(app)
      .post('/api/auth/onboard')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ intended_role: 'OFFICER' });
    expect(nonOfficialOfficer.status).toBe(403);

    // Official .ac.in user automatically becomes OFFICER with a ward
    const officialEmail = `officer-${runId}@demo.ac.in`;
    const officialUser = await createTempUser(officialEmail, { full_name: 'Official Demo' });
    const officialToken = await signInAndGetToken(officialEmail);
    const officialRes = await request(app)
      .post('/api/auth/onboard')
      .set('Authorization', `Bearer ${officialToken}`)
      .send({ intended_role: 'OFFICER' });
    expect(officialRes.status).toBe(200);
    expect(officialRes.body.profile.id).toBe(officialUser.id);
    expect(officialRes.body.profile.role).toBe('OFFICER');
    expect(officialRes.body.profile.ward_id).toBeTruthy();
    expect(officialRes.body.profile.approved).toBe(true);

    // Contractor self-onboarding grants CONTRACTOR with approved = true
    const ctrEmail = `self-ctr-${runId}@example.com`;
    await createTempUser(ctrEmail, { full_name: 'Self Contractor' });
    const ctrToken = await signInAndGetToken(ctrEmail);
    const ctrRes = await request(app)
      .post('/api/auth/onboard')
      .set('Authorization', `Bearer ${ctrToken}`)
      .send({ intended_role: 'CONTRACTOR' });
    expect(ctrRes.status).toBe(200);
    expect(ctrRes.body.profile.role).toBe('CONTRACTOR');
    expect(ctrRes.body.profile.approved).toBe(true);

    // Existing CONTRACTOR cannot switch role to OFFICER via onboard
    const switchAttempt = await request(app)
      .post('/api/auth/onboard')
      .set('Authorization', `Bearer ${ctrToken}`)
      .send({ intended_role: 'OFFICER' });
    expect(switchAttempt.status).toBe(403);
  });

  it('creates accounts via POST /api/auth/signup without email confirmation and allows immediate sign-in', async () => {
    const signupCitizenEmail = `signup-cit-${runId}@example.com`;
    const signupOfficerEmail = `signup-off-${runId}@demo.ac.in`;

    // Reject ADMIN signup
    const adminSignup = await request(app)
      .post('/api/auth/signup')
      .send({
        email: `bad-admin-${runId}@example.com`,
        password: testPassword,
        full_name: 'Bad Admin',
        intended_role: 'ADMIN',
      });
    expect(adminSignup.status).toBe(400);

    // Reject non-official email for OFFICER signup
    const badOfficer = await request(app)
      .post('/api/auth/signup')
      .send({
        email: signupCitizenEmail,
        password: testPassword,
        full_name: 'Fake Officer',
        intended_role: 'OFFICER',
      });
    expect(badOfficer.status).toBe(403);

    // Citizen signup succeeds immediately with email confirmed
    const citRes = await request(app)
      .post('/api/auth/signup')
      .send({
        email: signupCitizenEmail,
        password: testPassword,
        full_name: 'Instant Citizen',
        intended_role: 'CITIZEN',
      });
    expect(citRes.status).toBe(201);
    expect(citRes.body).toEqual({ ok: true, role: 'CITIZEN' });

    // Duplicate email rejected with 409
    const dupRes = await request(app)
      .post('/api/auth/signup')
      .send({
        email: signupCitizenEmail,
        password: testPassword,
        full_name: 'Dup Citizen',
        intended_role: 'CITIZEN',
      });
    expect(dupRes.status).toBe(409);

    // Immediate password sign-in works with no email confirmation click
    const citToken = await signInAndGetToken(signupCitizenEmail);
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${citToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.profile.role).toBe('CITIZEN');
    createdUserIds.push(meRes.body.user.id);

    // Official .ac.in OFFICER signup succeeds immediately
    const offRes = await request(app)
      .post('/api/auth/signup')
      .send({
        email: signupOfficerEmail,
        password: testPassword,
        full_name: 'Instant Officer',
        intended_role: 'OFFICER',
      });
    expect(offRes.status).toBe(201);
    expect(offRes.body).toEqual({ ok: true, role: 'OFFICER' });

    const offToken = await signInAndGetToken(signupOfficerEmail);
    const offMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${offToken}`);
    expect(offMe.status).toBe(200);
    expect(offMe.body.profile.role).toBe('OFFICER');
    expect(offMe.body.profile.approved).toBe(true);
    createdUserIds.push(offMe.body.user.id);
  });

  it('invalidates the session on logout so the revoked JWT is rejected', async () => {
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${citizenToken}`);
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body).toEqual({ ok: true });

    const afterLogout = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${citizenToken}`);
    expect(afterLogout.status).toBe(401);
  });
});
