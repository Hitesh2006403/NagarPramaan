import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { applyTransition } from '../src/lib/audit/transition';
import { getSupabaseAdminClient } from '../src/lib/supabase/admin';
import { createSupabaseAnonClient } from '../src/lib/supabase/client';
import { GetAuditResponseSchema } from '../types/api';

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
let officerToken: string;
let contractorId: string;
let contractorToken: string;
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

describe('Phase 4: Hash-Linked Audit Chain & GET /api/audit', () => {
  beforeAll(async () => {
    const { data: w } = await admin
      .from('wards')
      .insert({ name: `Audit Ward ${runId}` })
      .select('id')
      .single();
    wardId = w!.id;
    createdWardIds.push(wardId);

    const c1 = await makeUser(`auc1-${runId}@example.com`, 'CITIZEN');
    citizen1Id = c1.id;
    citizen1Token = c1.token;
    citizen2Token = (await makeUser(`auc2-${runId}@example.com`, 'CITIZEN')).token;
    officerToken = (
      await makeUser(`auoff-${runId}@example.com`, 'OFFICER', { wardId, approved: true })
    ).token;

    const ctr = await makeUser(`auctr-${runId}@example.com`, 'CONTRACTOR', { approved: true });
    contractorId = ctr.id;
    contractorToken = ctr.token;

    // 1. Citizen submits complaint -> sequence 1
    const subRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizen1Token}`)
      .field('title', 'Audit trail test complaint')
      .field('description', 'Testing multi-step hash-linked audit trail verification')
      .field('category', 'ROAD')
      .field('ward_id', wardId)
      .field('consent_version', 'v1.0-2026-12')
      .attach('photo', VALID_PNG_1, { filename: 'r.png', contentType: 'image/png' });
    expect(subRes.status).toBe(201);
    complaintId = subRes.body.id;
    createdComplaintIds.push(complaintId);

    // 2. Officer assigns -> sequence 2
    const assignRes = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ complaint_id: complaintId, contractor_id: contractorId });
    expect(assignRes.status).toBe(201);

    // 3. Contractor uploads BEFORE -> sequence 3
    const beforeRes = await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractorToken}`)
      .field('complaint_id', complaintId)
      .field('evidence_type', 'BEFORE')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', crypto.randomUUID())
      .attach('image', VALID_JPEG_2, { filename: 'b.jpg', contentType: 'image/jpeg' });
    expect(beforeRes.status).toBe(201);
  });

  afterAll(async () => {
    const { data: ev } = await admin
      .from('evidence')
      .select('image_path')
      .eq('complaint_id', complaintId);
    if (ev) createdStoragePaths.push(...ev.map((r) => r.image_path));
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

  it('produces linked sequences across steps and concurrent transitions without race failures', async () => {
    // Two concurrent transitions on the same complaint must serialize via FOR UPDATE
    const [t1, t2] = await Promise.all([
      applyTransition({
        complaintId,
        allowedFrom: ['IN_PROGRESS'],
        steps: [{ action: 'CONCURRENT_EVENT_A' }],
        actor: { id: citizen1Id, role: 'CITIZEN' },
        details: { n: 1 },
      }),
      applyTransition({
        complaintId,
        allowedFrom: ['IN_PROGRESS'],
        steps: [{ action: 'CONCURRENT_EVENT_B' }],
        actor: { id: citizen1Id, role: 'CITIZEN' },
        details: { n: 2 },
      }),
    ]);

    expect(t1.ok).toBe(true);
    expect(t2.ok).toBe(true);

    const auditRes = await request(app)
      .get(`/api/audit?complaint_id=${complaintId}`)
      .set('Authorization', `Bearer ${citizen1Token}`);

    expect(auditRes.status).toBe(200);
    const parsed = GetAuditResponseSchema.parse(auditRes.body);
    expect(parsed.chain_valid).toBe(true);
    expect(parsed.events.length).toBe(5);
    expect(parsed.events.map((e) => e.sequence)).toEqual([1, 2, 3, 4, 5]);
    expect(parsed.events[0]!.previous_hash).toBe('GENESIS');
    for (let i = 1; i < parsed.events.length; i += 1) {
      expect(parsed.events[i]!.previous_hash).toBe(parsed.events[i - 1]!.current_hash);
    }
  });

  it('detects tampering when an audit row is altered and restores valid when repaired', async () => {
    // Alter sequence 2 action directly via service role
    const { data: seq2 } = await admin
      .from('audit_logs')
      .select('id, action')
      .eq('complaint_id', complaintId)
      .eq('sequence', 2)
      .single();

    await admin
      .from('audit_logs')
      .update({ action: 'TAMPERED_ACTION' })
      .eq('id', seq2!.id);

    const tamperedRes = await request(app)
      .get(`/api/audit?complaint_id=${complaintId}`)
      .set('Authorization', `Bearer ${officerToken}`);
    expect(tamperedRes.status).toBe(200);
    expect(tamperedRes.body.chain_valid).toBe(false);

    // Restore original action
    await admin
      .from('audit_logs')
      .update({ action: seq2!.action })
      .eq('id', seq2!.id);

    const restoredRes = await request(app)
      .get(`/api/audit?complaint_id=${complaintId}`)
      .set('Authorization', `Bearer ${officerToken}`);
    expect(restoredRes.status).toBe(200);
    expect(restoredRes.body.chain_valid).toBe(true);
  });

  it('blocks unauthorized users with 404 and denies direct client execution of apply_transition', async () => {
    const c2Res = await request(app)
      .get(`/api/audit?complaint_id=${complaintId}`)
      .set('Authorization', `Bearer ${citizen2Token}`);
    expect(c2Res.status).toBe(404);

    const citizenClient = createSupabaseAnonClient(citizen1Token);
    const { error: rpcErr } = await citizenClient.rpc('apply_transition', {
      p_complaint_id: complaintId,
      p_allowed_from: ['IN_PROGRESS'],
      p_steps: [{ to_status: 'VERIFIED_COMPLETE', action: 'BYPASS' }],
      p_actor_id: citizen1Id,
      p_actor_role: 'CITIZEN',
      p_payload_hash: 'fake',
    });
    expect(rpcErr).not.toBeNull();
  });
});
