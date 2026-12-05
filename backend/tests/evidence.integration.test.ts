import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { getSupabaseAdminClient } from '../src/lib/supabase/admin';
import { createSupabaseAnonClient } from '../src/lib/supabase/client';
import { UploadEvidenceResponseSchema } from '../types/api';

const app = createApp();
const admin = getSupabaseAdminClient();

const password = `Test!${crypto.randomBytes(12).toString('hex')}`;
const runId = crypto.randomBytes(4).toString('hex');

const VALID_PNG_1 = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);
// Distinct valid JPEG bytes (minimal SOI + APP0 + EOI)
const VALID_JPEG_2 = Buffer.from('ffd8ffe000104a46494600010101004800480000ffd9', 'hex');

const createdUserIds: string[] = [];
const createdWardIds: string[] = [];
const createdComplaintIds: string[] = [];
const createdStoragePaths: string[] = [];

let wardId: string;
let citizenToken: string;
let officerToken: string;
let contractor1Id: string;
let contractor1Token: string;
let contractor2Token: string;
let complaintId: string;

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

describe('Phase 3: POST /api/evidence', () => {
  beforeAll(async () => {
    const { data: w } = await admin
      .from('wards')
      .insert({ name: `Evidence Ward ${runId}` })
      .select('id')
      .single();
    wardId = w!.id;
    createdWardIds.push(wardId);

    citizenToken = (await makeUser(`ecit-${runId}@example.com`, 'CITIZEN')).token;
    officerToken = (
      await makeUser(`eoff-${runId}@example.com`, 'OFFICER', { wardId, approved: true })
    ).token;

    const c1 = await makeUser(`ectr1-${runId}@example.com`, 'CONTRACTOR', { approved: true });
    contractor1Id = c1.id;
    contractor1Token = c1.token;

    contractor2Token = (
      await makeUser(`ectr2-${runId}@example.com`, 'CONTRACTOR', { approved: true })
    ).token;

    const subRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizenToken}`)
      .field('title', 'Streetlight repair needed')
      .field('description', 'Pole fixture dark along main avenue')
      .field('category', 'STREETLIGHT')
      .field('ward_id', wardId)
      .field('consent_version', 'v1.0-2026-12')
      .attach('photo', VALID_PNG_1, { filename: 'report.png', contentType: 'image/png' });

    expect(subRes.status).toBe(201);
    complaintId = subRes.body.id;
    createdComplaintIds.push(complaintId);

    const assignRes = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ complaint_id: complaintId, contractor_id: contractor1Id });
    expect(assignRes.status).toBe(201);
  });

  afterAll(async () => {
    const { data: ev } = await admin
      .from('evidence')
      .select('image_path')
      .eq('complaint_id', complaintId);
    if (ev) {
      createdStoragePaths.push(...ev.map((r) => r.image_path));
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

  it('rejects unassigned contractor (404) and AFTER before BEFORE (409)', async () => {
    const unassignedRes = await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractor2Token}`)
      .field('complaint_id', complaintId)
      .field('evidence_type', 'BEFORE')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', crypto.randomUUID())
      .attach('image', VALID_PNG_1, { filename: 'b.png', contentType: 'image/png' });
    expect(unassignedRes.status).toBe(404);

    const afterTooEarly = await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .field('complaint_id', complaintId)
      .field('evidence_type', 'AFTER')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', crypto.randomUUID())
      .attach('image', VALID_JPEG_2, { filename: 'a.jpg', contentType: 'image/jpeg' });
    expect(afterTooEarly.status).toBe(409);
  });

  it('accepts BEFORE with missing/malformed GPS, enforces idempotency, warns on duplicate hash, and transitions to EVIDENCE_SUBMITTED on AFTER', async () => {
    const beforeKey = crypto.randomUUID();

    // 1. Upload BEFORE with malformed/missing location — must still succeed!
    const beforeRes = await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .field('complaint_id', complaintId)
      .field('evidence_type', 'BEFORE')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', beforeKey)
      .field('latitude', 'not-a-number')
      .field('gps_accuracy', '-10')
      .attach('image', VALID_JPEG_2, { filename: 'before.jpg', contentType: 'image/jpeg' });

    expect(beforeRes.status).toBe(201);
    const parsedBefore = UploadEvidenceResponseSchema.parse(beforeRes.body);
    expect(parsedBefore.status).toBe('IN_PROGRESS');
    expect(parsedBefore.image_hash).toBe(
      crypto.createHash('sha256').update(VALID_JPEG_2).digest('hex'),
    );

    // 2. Retry with the SAME idempotency_key -> returns same id/hash, creates only 1 row
    const retryRes = await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .field('complaint_id', complaintId)
      .field('evidence_type', 'BEFORE')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', beforeKey)
      .attach('image', VALID_JPEG_2, { filename: 'before.jpg', contentType: 'image/jpeg' });

    expect(retryRes.status).toBe(200);
    expect(retryRes.body.id).toBe(parsedBefore.id);
    expect(retryRes.body.image_hash).toBe(parsedBefore.image_hash);

    // Same key for a different type -> 409
    const mismatchKeyRes = await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .field('complaint_id', complaintId)
      .field('evidence_type', 'AFTER')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', beforeKey)
      .attach('image', VALID_JPEG_2, { filename: 'after.jpg', contentType: 'image/jpeg' });
    expect(mismatchKeyRes.status).toBe(409);

    // 3. Upload AFTER with the SAME image bytes & a NEW key -> stored with duplicate warning, moves to EVIDENCE_SUBMITTED
    const afterKey = crypto.randomUUID();
    const afterRes = await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .field('complaint_id', complaintId)
      .field('evidence_type', 'AFTER')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', afterKey)
      .attach('image', VALID_JPEG_2, { filename: 'after-dup.jpg', contentType: 'image/jpeg' });

    expect(afterRes.status).toBe(201);
    const parsedAfter = UploadEvidenceResponseSchema.parse(afterRes.body);
    expect(parsedAfter.status).toBe('EVIDENCE_SUBMITTED');
    expect(parsedAfter.warning).toMatch(/matches a photo already uploaded/i);
  });
});
