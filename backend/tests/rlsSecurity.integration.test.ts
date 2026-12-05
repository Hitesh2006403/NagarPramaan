import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { getEnv } from '../src/config/env';
import { getSupabaseAdminClient } from '../src/lib/supabase/admin';
import { createSupabaseAnonClient } from '../src/lib/supabase/client';

const app = createApp();
const admin = getSupabaseAdminClient();

const password = `Test!${crypto.randomBytes(12).toString('hex')}`;
const runId = crypto.randomBytes(4).toString('hex');

const VALID_PNG_1 = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

const createdUserIds: string[] = [];
const createdWardIds: string[] = [];
const createdComplaintIds: string[] = [];
const createdStoragePaths: string[] = [];

let wardId: string;
let citizen1Token: string;
let citizen2Token: string;
let complaintId: string;
let storagePath: string;
let storedSha256: string;

async function makeCitizen(email: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: email.split('@')[0] },
  });
  if (error || !data.user) {
    throw new Error(`createUser failed: ${error?.message}`);
  }
  createdUserIds.push(data.user.id);

  const anon = createSupabaseAnonClient();
  const { data: sessionData, error: signInErr } = await anon.auth.signInWithPassword({
    email,
    password,
  });
  if (signInErr || !sessionData.session) {
    throw new Error(`signIn failed: ${signInErr?.message}`);
  }
  return sessionData.session.access_token;
}

describe('Phase 9: Direct RLS, Storage Isolation (T18) & SHA-256 Integrity (T12)', () => {
  beforeAll(async () => {
    const { data: w } = await admin
      .from('wards')
      .insert({ name: `RLS Audit Ward ${runId}` })
      .select('id')
      .single();
    wardId = w!.id;
    createdWardIds.push(wardId);

    citizen1Token = await makeCitizen(`rls1-${runId}@example.com`);
    citizen2Token = await makeCitizen(`rls2-${runId}@example.com`);

    const subRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizen1Token}`)
      .field('title', 'RLS & Storage security check')
      .field('description', 'Testing direct client RLS and private bucket URLs')
      .field('category', 'ROAD')
      .field('ward_id', wardId)
      .field('consent_version', 'v1.0-2026-12')
      .attach('photo', VALID_PNG_1, { filename: 'r.png', contentType: 'image/png' });

    expect(subRes.status).toBe(201);
    complaintId = subRes.body.id;
    createdComplaintIds.push(complaintId);

    const { data: ev } = await admin
      .from('evidence')
      .select('image_path, image_hash')
      .eq('complaint_id', complaintId)
      .single();
    storagePath = ev!.image_path;
    storedSha256 = ev!.image_hash;
    createdStoragePaths.push(storagePath);
  });

  afterAll(async () => {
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

  it('blocks direct Supabase client tampering across complaints, ai_assessments, officer_decisions, and audit_logs', async () => {
    const c1Client = createSupabaseAnonClient(citizen1Token);

    const { error: updCompErr, data: updCompData } = await c1Client
      .from('complaints')
      .update({ status: 'VERIFIED_COMPLETE' })
      .eq('id', complaintId)
      .select('id');
    // Either error or 0 rows updated due to no UPDATE RLS policy
    expect(Boolean(updCompErr) || (updCompData?.length ?? 0) === 0).toBe(true);

    const { error: delCompErr, data: delCompData } = await c1Client
      .from('complaints')
      .delete()
      .eq('id', complaintId)
      .select('id');
    expect(Boolean(delCompErr) || (delCompData?.length ?? 0) === 0).toBe(true);

    const { error: insAiErr } = await c1Client.from('ai_assessments').insert({
      complaint_id: complaintId,
      before_evidence_id: complaintId,
      after_evidence_id: complaintId,
      outcome: 'VISIBLE_IMPROVEMENT',
      reason: 'fake',
      same_location_confidence: 'HIGH',
      image_quality: { before: 'GOOD', after: 'GOOD' },
      limitations: [],
      model: 'fake',
    });
    expect(insAiErr).not.toBeNull();

    const { error: insDecErr } = await c1Client.from('officer_decisions').insert({
      complaint_id: complaintId,
      officer_id: complaintId,
      decision: 'VERIFIED_COMPLETE',
      reason: 'fake',
    });
    expect(insDecErr).not.toBeNull();

    const { error: insAuditErr } = await c1Client.from('audit_logs').insert({
      complaint_id: complaintId,
      sequence: 99,
      actor_id: complaintId,
      actor_role: 'CITIZEN',
      action: 'FAKE',
      payload_hash: 'fake',
      previous_hash: 'fake',
      current_hash: 'fake',
    });
    expect(insAuditErr).not.toBeNull();
  });

  it('T12 & T18: verifies stored photo SHA-256, rejects bare storage URL, and denies second citizen signed URL', async () => {
    const env = getEnv();
    const c1Client = createSupabaseAnonClient(citizen1Token);
    const c2Client = createSupabaseAnonClient(citizen2Token);

    // T18a: Second citizen cannot create a signed URL for Citizen 1's photo
    const { data: c2Signed, error: c2Err } = await c2Client.storage
      .from('evidence')
      .createSignedUrl(storagePath, 60);
    expect(c2Err !== null || !c2Signed?.signedUrl).toBe(true);

    // T18b: Bare private bucket object URL without signature is rejected
    const bareRes = await fetch(
      `${env.SUPABASE_URL}/storage/v1/object/evidence/${storagePath}`,
    );
    expect(bareRes.ok).toBe(false);

    // T12: Citizen 1 signed URL works and downloaded bytes match stored SHA-256
    const { data: c1Signed, error: c1Err } = await c1Client.storage
      .from('evidence')
      .createSignedUrl(storagePath, 60);
    expect(c1Err).toBeNull();
    expect(c1Signed?.signedUrl).toBeTruthy();

    const dlRes = await fetch(c1Signed!.signedUrl);
    expect(dlRes.ok).toBe(true);
    const downloadedBytes = Buffer.from(await dlRes.arrayBuffer());
    const recomputedHash = crypto.createHash('sha256').update(downloadedBytes).digest('hex');
    expect(recomputedHash).toBe(storedSha256);
  });
});
