import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { applyTransition } from '../src/lib/audit/transition';
import { getSupabaseAdminClient } from '../src/lib/supabase/admin';
import { createSupabaseAnonClient } from '../src/lib/supabase/client';
import { CitizenResponseResultSchema } from '../types/api';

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

let wardId: string;
let citizen1Id: string;
let citizen1Token: string;
let citizen2Token: string;
let officerId: string;
let officerToken: string;
let contractorId: string;
let contractorToken: string;

async function makeUser(
  email: string,
  role: 'CITIZEN' | 'CONTRACTOR' | 'OFFICER',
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

async function createComplaintAtAwaitingCitizen(title: string): Promise<string> {
  const subRes = await request(app)
    .post('/api/complaints')
    .set('Authorization', `Bearer ${citizen1Token}`)
    .field('title', title)
    .field('description', 'Citizen response integration test complaint')
    .field('category', 'ROAD')
    .field('ward_id', wardId)
    .field('consent_version', 'v1.0-2026-12')
    .attach('photo', VALID_PNG_1, { filename: 'r.png', contentType: 'image/png' });
  expect(subRes.status).toBe(201);
  const cid = subRes.body.id as string;
  createdComplaintIds.push(cid);

  await request(app)
    .post('/api/assignments')
    .set('Authorization', `Bearer ${officerToken}`)
    .send({ complaint_id: cid, contractor_id: contractorId });

  await request(app)
    .post('/api/evidence')
    .set('Authorization', `Bearer ${contractorToken}`)
    .field('complaint_id', cid)
    .field('evidence_type', 'BEFORE')
    .field('captured_at', new Date().toISOString())
    .field('idempotency_key', crypto.randomUUID())
    .attach('image', VALID_JPEG_2, { filename: 'b.jpg', contentType: 'image/jpeg' });

  await request(app)
    .post('/api/evidence')
    .set('Authorization', `Bearer ${contractorToken}`)
    .field('complaint_id', cid)
    .field('evidence_type', 'AFTER')
    .field('captured_at', new Date().toISOString())
    .field('idempotency_key', crypto.randomUUID())
    .attach('image', VALID_PNG_1, { filename: 'a.png', contentType: 'image/png' });

  const tr = await applyTransition({
    complaintId: cid,
    allowedFrom: ['EVIDENCE_SUBMITTED'],
    steps: [
      { toStatus: 'AI_ASSESSED', action: 'AI_ASSESSMENT_RECORDED' },
      { toStatus: 'AWAITING_CITIZEN', action: 'AWAITING_CITIZEN_RESPONSE' },
    ],
    actor: { id: officerId, role: 'OFFICER' },
  });
  expect(tr.ok).toBe(true);
  return cid;
}

describe('Phase 5: POST /api/citizen-response', () => {
  beforeAll(async () => {
    const { data: w } = await admin
      .from('wards')
      .insert({ name: `CitizenResp Ward ${runId}` })
      .select('id')
      .single();
    wardId = w!.id;
    createdWardIds.push(wardId);

    const c1 = await makeUser(`crc1-${runId}@example.com`, 'CITIZEN');
    citizen1Id = c1.id;
    citizen1Token = c1.token;
    citizen2Token = (await makeUser(`crc2-${runId}@example.com`, 'CITIZEN')).token;

    const off = await makeUser(`croff-${runId}@example.com`, 'OFFICER', {
      wardId,
      approved: true,
    });
    officerId = off.id;
    officerToken = off.token;

    const ctr = await makeUser(`crctr-${runId}@example.com`, 'CONTRACTOR', { approved: true });
    contractorId = ctr.id;
    contractorToken = ctr.token;
  });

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

  it('keeps unanswered complaint as AWAITING_RESPONSE, denies non-owner (404), and rejects wrong state (409)', async () => {
    const cid = await createComplaintAtAwaitingCitizen('Unanswered complaint check');

    // Before reply, GET /api/complaints reports AWAITING_RESPONSE
    const getRes = await request(app)
      .get(`/api/complaints?id=${cid}`)
      .set('Authorization', `Bearer ${citizen1Token}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.complaint.citizen_response).toBe('AWAITING_RESPONSE');

    // Non-owner citizen gets 404
    const nonOwnerRes = await request(app)
      .post('/api/citizen-response')
      .set('Authorization', `Bearer ${citizen2Token}`)
      .send({ complaint_id: cid, response: 'FIXED' });
    expect(nonOwnerRes.status).toBe(404);

    // Non-citizen (officer) gets 403
    const officerRes = await request(app)
      .post('/api/citizen-response')
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ complaint_id: cid, response: 'FIXED' });
    expect(officerRes.status).toBe(403);

    // FIXED moves atomically through CITIZEN_ACCEPTS -> OFFICER_REVIEW
    const fixedRes = await request(app)
      .post('/api/citizen-response')
      .set('Authorization', `Bearer ${citizen1Token}`)
      .send({ complaint_id: cid, response: 'FIXED', comment: 'Looks repaired' });
    expect(fixedRes.status).toBe(201);
    const parsedFixed = CitizenResponseResultSchema.parse(fixedRes.body);
    expect(parsedFixed.status).toBe('OFFICER_REVIEW');

    // Second response while no longer AWAITING_CITIZEN returns 409
    const secondRes = await request(app)
      .post('/api/citizen-response')
      .set('Authorization', `Bearer ${citizen1Token}`)
      .send({ complaint_id: cid, response: 'NOT_FIXED' });
    expect(secondRes.status).toBe(409);

    // Verify both audit steps landed in order
    const auditRes = await request(app)
      .get(`/api/audit?complaint_id=${cid}`)
      .set('Authorization', `Bearer ${citizen1Token}`);
    expect(auditRes.body.chain_valid).toBe(true);
    const actions = (auditRes.body.events as Array<{ action: string }>).map((e) => e.action);
    expect(actions.slice(-2)).toEqual(['CITIZEN_RESPONSE_FIXED', 'MOVED_TO_OFFICER_REVIEW']);
  });

  it('transitions PARTIALLY_FIXED and NOT_FIXED to DISPUTE_REVIEW', async () => {
    const cidPartial = await createComplaintAtAwaitingCitizen('Partial repair check');
    const partialRes = await request(app)
      .post('/api/citizen-response')
      .set('Authorization', `Bearer ${citizen1Token}`)
      .send({ complaint_id: cidPartial, response: 'PARTIALLY_FIXED', comment: 'Still bumpy' });
    expect(partialRes.status).toBe(201);
    expect(partialRes.body.status).toBe('DISPUTE_REVIEW');

    const cidNotFixed = await createComplaintAtAwaitingCitizen('Not fixed check');
    const notFixedRes = await request(app)
      .post('/api/citizen-response')
      .set('Authorization', `Bearer ${citizen1Token}`)
      .send({ complaint_id: cidNotFixed, response: 'NOT_FIXED', comment: 'Not done' });
    expect(notFixedRes.status).toBe(201);
    expect(notFixedRes.body.status).toBe('DISPUTE_REVIEW');
  });
});
