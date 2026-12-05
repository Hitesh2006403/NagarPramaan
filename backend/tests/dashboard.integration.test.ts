import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { applyTransition } from '../src/lib/audit/transition';
import { getSupabaseAdminClient } from '../src/lib/supabase/admin';
import { createSupabaseAnonClient } from '../src/lib/supabase/client';
import { DashboardDataSchema } from '../types/api';

const app = createApp();
const admin = getSupabaseAdminClient();

const password = `Test!${crypto.randomBytes(12).toString('hex')}`;
const runId = crypto.randomBytes(4).toString('hex');

const VALID_PNG_1 = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);
const VALID_JPEG_2 = Buffer.from('ffd8ffe000104a46494600010101004800480000ffd9', 'hex');

const createdUserIds: string[] = [];
const createdWardIds: string[] = [];
const createdComplaintIds: string[] = [];
const createdStoragePaths: string[] = [];

let ward1Id: string;
let ward2Id: string;
let citizenToken: string;
let contractorId: string;
let contractorToken: string;
let officer1Token: string;
let officer2Id: string;
let officer2Token: string;
let adminToken: string;

async function makeUser(
  email: string,
  role: 'CITIZEN' | 'CONTRACTOR' | 'OFFICER' | 'ADMIN',
  options?: { wardId?: string; approved?: boolean },
) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: email.split('@')[0] },
  });
  if (error || !data.user) {
    throw new Error(`createUser failed for ${email}: ${error?.message}`);
  }
  createdUserIds.push(data.user.id);

  if (role !== 'CITIZEN') {
    await admin
      .from('profiles')
      .update({
        role,
        ward_id: options?.wardId ?? null,
        approved: options?.approved ?? false,
      })
      .eq('id', data.user.id);
  }

  const anon = createSupabaseAnonClient();
  const { data: sessionData, error: signInErr } = await anon.auth.signInWithPassword({
    email,
    password,
  });
  if (signInErr || !sessionData.session) {
    throw new Error(`signIn failed for ${email}: ${signInErr?.message}`);
  }
  return { id: data.user.id, token: sessionData.session.access_token };
}

describe('Phase 8: GET /api/dashboard (Aggregate-only metrics & RBAC)', () => {
  beforeAll(async () => {
    const { data: w1 } = await admin
      .from('wards')
      .insert({ name: `Dash Ward 1 ${runId}` })
      .select('id')
      .single();
    ward1Id = w1!.id;
    createdWardIds.push(ward1Id);

    const { data: w2 } = await admin
      .from('wards')
      .insert({ name: `Dash Ward 2 ${runId}` })
      .select('id')
      .single();
    ward2Id = w2!.id;
    createdWardIds.push(ward2Id);

    citizenToken = (await makeUser(`dcit-${runId}@example.com`, 'CITIZEN')).token;
    const ctr = await makeUser(`dctr-${runId}@example.com`, 'CONTRACTOR', { approved: true });
    contractorId = ctr.id;
    contractorToken = ctr.token;

    officer1Token = (
      await makeUser(`doff1-${runId}@example.com`, 'OFFICER', { wardId: ward1Id, approved: true })
    ).token;

    const o2 = await makeUser(`doff2-${runId}@example.com`, 'OFFICER', {
      wardId: ward2Id,
      approved: true,
    });
    officer2Id = o2.id;
    officer2Token = o2.token;

    adminToken = (
      await makeUser(`dadm-${runId}@example.com`, 'ADMIN', { approved: true })
    ).token;

    // Complaint 1 in Ward 1: BEFORE + AFTER + VERIFIED_COMPLETE (marked simulated)
    const c1Res = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizenToken}`)
      .field('title', 'Dash Ward 1 Verified')
      .field('description', 'Verified road fix for dashboard metric check')
      .field('category', 'ROAD')
      .field('ward_id', ward1Id)
      .field('consent_version', 'v1.0-2026-12')
      .attach('photo', VALID_PNG_1, { filename: 'r1.png', contentType: 'image/png' });
    const c1Id = c1Res.body.id as string;
    createdComplaintIds.push(c1Id);
    await admin.from('complaints').update({ is_simulated: true }).eq('id', c1Id);

    await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${officer1Token}`)
      .send({ complaint_id: c1Id, contractor_id: contractorId });
    await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractorToken}`)
      .field('complaint_id', c1Id)
      .field('evidence_type', 'BEFORE')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', crypto.randomUUID())
      .attach('image', VALID_JPEG_2, { filename: 'b1.jpg', contentType: 'image/jpeg' });
    await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractorToken}`)
      .field('complaint_id', c1Id)
      .field('evidence_type', 'AFTER')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', crypto.randomUUID())
      .attach('image', VALID_PNG_1, { filename: 'a1.png', contentType: 'image/png' });
    await request(app)
      .post('/api/officer-decision')
      .set('Authorization', `Bearer ${officer1Token}`)
      .send({ complaint_id: c1Id, decision: 'VERIFIED_COMPLETE', reason: 'Verified for dash' });

    // Complaint 2 in Ward 2: BEFORE + AFTER + AWAITING_CITIZEN (must NOT count as verified)
    const c2Res = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizenToken}`)
      .field('title', 'Dash Ward 2 Awaiting')
      .field('description', 'Awaiting citizen response must not inflate closure rate')
      .field('category', 'DRAINAGE')
      .field('ward_id', ward2Id)
      .field('consent_version', 'v1.0-2026-12')
      .attach('photo', VALID_PNG_1, { filename: 'r2.png', contentType: 'image/png' });
    const c2Id = c2Res.body.id as string;
    createdComplaintIds.push(c2Id);

    await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${officer2Token}`)
      .send({ complaint_id: c2Id, contractor_id: contractorId });
    await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractorToken}`)
      .field('complaint_id', c2Id)
      .field('evidence_type', 'BEFORE')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', crypto.randomUUID())
      .attach('image', VALID_JPEG_2, { filename: 'b2.jpg', contentType: 'image/jpeg' });
    await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractorToken}`)
      .field('complaint_id', c2Id)
      .field('evidence_type', 'AFTER')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', crypto.randomUUID())
      .attach('image', VALID_PNG_1, { filename: 'a2.png', contentType: 'image/png' });
    await applyTransition({
      complaintId: c2Id,
      allowedFrom: ['EVIDENCE_SUBMITTED'],
      steps: [
        { toStatus: 'AI_ASSESSED', action: 'AI_ASSESSMENT_COMPLETED' },
        { toStatus: 'AWAITING_CITIZEN', action: 'MOVED_TO_AWAITING_CITIZEN' },
      ],
      actor: { id: officer2Id, role: 'OFFICER' },
    });
  }, 40000);

  afterAll(async () => {
    if (createdComplaintIds.length > 0) {
      const { data: ev } = await admin
        .from('evidence')
        .select('image_path')
        .in('complaint_id', createdComplaintIds);
      if (ev) createdStoragePaths.push(...ev.map((r) => r.image_path));
    }
    if (createdStoragePaths.length > 0) {
      await admin.storage.from('evidence').remove(createdStoragePaths);
    }
    for (const cid of createdComplaintIds) {
      await admin.from('complaints').delete().eq('id', cid);
    }
    if (createdUserIds.length > 0) {
      await admin.from('consent_records').delete().in('user_id', createdUserIds);
    }
    for (const uid of createdUserIds) {
      await admin.auth.admin.deleteUser(uid);
    }
    for (const wid of createdWardIds) {
      await admin.from('wards').delete().eq('id', wid);
    }
  });

  it('denies citizen and contractor (403) and blocks direct citizen RPC execution', async () => {
    const citRes = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${citizenToken}`);
    expect(citRes.status).toBe(403);

    const ctrRes = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${contractorToken}`);
    expect(ctrRes.status).toBe(403);

    const citClient = createSupabaseAnonClient(citizenToken);
    const { error: rpcErr } = await citClient.rpc('get_dashboard_metrics', {
      p_ward_id: null,
    });
    expect(rpcErr).not.toBeNull();
  });

  it('returns accurate ward-filtered aggregates for ADMIN and OFFICER without PII', async () => {
    const adminRes = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminRes.status).toBe(200);
    const parsedAll = DashboardDataSchema.parse(adminRes.body);
    expect(parsedAll.simulated).toBe(true);
    expect(parsedAll.counts.total).toBeGreaterThanOrEqual(2);
    expect(parsedAll.counts.claimed_complete).toBeGreaterThanOrEqual(2);
    expect(parsedAll.counts.verified_complete).toBeGreaterThanOrEqual(1);
    expect(parsedAll.counts.awaiting_citizen_response).toBeGreaterThanOrEqual(1);

    // Filter strictly to Ward 1: 1 claimed, 1 verified -> 100%, simulated: true
    const ward1Res = await request(app)
      .get(`/api/dashboard?ward_id=${ward1Id}`)
      .set('Authorization', `Bearer ${officer1Token}`);
    expect(ward1Res.status).toBe(200);
    const parsedW1 = DashboardDataSchema.parse(ward1Res.body);
    expect(parsedW1.counts.total).toBe(1);
    expect(parsedW1.counts.claimed_complete).toBe(1);
    expect(parsedW1.counts.verified_complete).toBe(1);
    expect(parsedW1.verified_closure_rate).toEqual({
      numerator: 1,
      denominator: 1,
      percent: 100,
    });
    expect(parsedW1.by_ward).toHaveLength(1);
    expect(parsedW1.by_ward[0]!.ward_id).toBe(ward1Id);
    expect(parsedW1.simulated).toBe(true);

    // Filter strictly to Ward 2: 1 claimed, 0 verified, 1 awaiting -> 0%, simulated: false
    const ward2Res = await request(app)
      .get(`/api/dashboard?ward_id=${ward2Id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ward2Res.status).toBe(200);
    const parsedW2 = DashboardDataSchema.parse(ward2Res.body);
    expect(parsedW2.counts.total).toBe(1);
    expect(parsedW2.counts.claimed_complete).toBe(1);
    expect(parsedW2.counts.verified_complete).toBe(0);
    expect(parsedW2.counts.awaiting_citizen_response).toBe(1);
    expect(parsedW2.verified_closure_rate).toEqual({
      numerator: 0,
      denominator: 1,
      percent: 0,
    });
    expect(parsedW2.simulated).toBe(false);
  });
});
