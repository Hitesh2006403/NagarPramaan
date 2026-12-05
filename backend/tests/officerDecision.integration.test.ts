import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { getSupabaseAdminClient } from '../src/lib/supabase/admin';
import { createSupabaseAnonClient } from '../src/lib/supabase/client';
import {
  OfficerDecisionResultSchema,
  ReopenResultSchema,
} from '../types/api';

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
let officer1Token: string;
let officer2Token: string;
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

describe('Phase 7: Officer Decision, Reopen & Multi-Round History', () => {
  beforeAll(async () => {
    const { data: w1 } = await admin
      .from('wards')
      .insert({ name: `OffDec Ward 1 ${runId}` })
      .select('id')
      .single();
    ward1Id = w1!.id;
    createdWardIds.push(ward1Id);

    const { data: w2 } = await admin
      .from('wards')
      .insert({ name: `OffDec Ward 2 ${runId}` })
      .select('id')
      .single();
    ward2Id = w2!.id;
    createdWardIds.push(ward2Id);

    citizenToken = (await makeUser(`odc-${runId}@example.com`, 'CITIZEN')).token;
    officer1Token = (
      await makeUser(`odo1-${runId}@example.com`, 'OFFICER', { wardId: ward1Id, approved: true })
    ).token;
    officer2Token = (
      await makeUser(`odo2-${runId}@example.com`, 'OFFICER', { wardId: ward2Id, approved: true })
    ).token;

    const ctr = await makeUser(`odctr-${runId}@example.com`, 'CONTRACTOR', { approved: true });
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

  it('completes full multi-round reopen cycle preserving history, plus role/ward/validation checks', async () => {
    // 1. Submit, assign, upload BEFORE & AFTER -> EVIDENCE_SUBMITTED
    const subRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizenToken}`)
      .field('title', 'Footpath slab replacement')
      .field('description', 'Broken pedestrian slabs near main crossing')
      .field('category', 'FOOTPATH')
      .field('ward_id', ward1Id)
      .field('consent_version', 'v1.0-2026-12')
      .attach('photo', VALID_PNG_1, { filename: 'r.png', contentType: 'image/png' });
    expect(subRes.status).toBe(201);
    const cid = subRes.body.id as string;
    createdComplaintIds.push(cid);

    await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${officer1Token}`)
      .send({ complaint_id: cid, contractor_id: contractorId });

    // Decision before evidence is 409
    const earlyDec = await request(app)
      .post('/api/officer-decision')
      .set('Authorization', `Bearer ${officer1Token}`)
      .send({ complaint_id: cid, decision: 'VERIFIED_COMPLETE', reason: 'Too early' });
    expect(earlyDec.status).toBe(409);

    await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractorToken}`)
      .field('complaint_id', cid)
      .field('evidence_type', 'BEFORE')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', crypto.randomUUID())
      .attach('image', VALID_JPEG_2, { filename: 'b1.jpg', contentType: 'image/jpeg' });

    await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractorToken}`)
      .field('complaint_id', cid)
      .field('evidence_type', 'AFTER')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', crypto.randomUUID())
      .attach('image', VALID_PNG_1, { filename: 'a1.png', contentType: 'image/png' });

    // Citizen, contractor, other-ward officer, and empty reason checks
    const citDec = await request(app)
      .post('/api/officer-decision')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ complaint_id: cid, decision: 'VERIFIED_COMPLETE', reason: 'Nope' });
    expect(citDec.status).toBe(403);

    const ctrDec = await request(app)
      .post('/api/officer-decision')
      .set('Authorization', `Bearer ${contractorToken}`)
      .send({ complaint_id: cid, decision: 'VERIFIED_COMPLETE', reason: 'Nope' });
    expect(ctrDec.status).toBe(403);

    const otherWardDec = await request(app)
      .post('/api/officer-decision')
      .set('Authorization', `Bearer ${officer2Token}`)
      .send({ complaint_id: cid, decision: 'VERIFIED_COMPLETE', reason: 'Wrong ward' });
    expect(otherWardDec.status).toBe(404);

    const blankReasonDec = await request(app)
      .post('/api/officer-decision')
      .set('Authorization', `Bearer ${officer1Token}`)
      .send({ complaint_id: cid, decision: 'VERIFIED_COMPLETE', reason: '   ' });
    expect(blankReasonDec.status).toBe(400);

    // Round 1 Decision: EVIDENCE_INSUFFICIENT -> OFFICER_REVIEW, then reopen -> REASSIGNED
    const insuffRes = await request(app)
      .post('/api/officer-decision')
      .set('Authorization', `Bearer ${officer1Token}`)
      .send({
        complaint_id: cid,
        decision: 'EVIDENCE_INSUFFICIENT',
        reason: 'After photo angle is unclear',
      });
    expect(insuffRes.status).toBe(201);
    expect(insuffRes.body.status).toBe('OFFICER_REVIEW');

    const reopenRes1 = await request(app)
      .post('/api/reopen')
      .set('Authorization', `Bearer ${officer1Token}`)
      .send({ complaint_id: cid, reason: 'Retake clear AFTER photo showing full slab' });
    expect(reopenRes1.status).toBe(200);
    expect(ReopenResultSchema.parse(reopenRes1.body).status).toBe('REASSIGNED');

    // Contractor sees job with reopen_reason!
    const jobsRes1 = await request(app)
      .get('/api/contractor/jobs')
      .set('Authorization', `Bearer ${contractorToken}`);
    expect(jobsRes1.status).toBe(200);
    const job1 = (jobsRes1.body.jobs as Array<{ complaint_id: string; reopen_reason?: string }>).find(
      (j) => j.complaint_id === cid,
    );
    expect(job1?.reopen_reason).toBe('Retake clear AFTER photo showing full slab');

    // Round 2: Contractor uploads new BEFORE & AFTER -> reopen_reason clears once AFTER is uploaded
    await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractorToken}`)
      .field('complaint_id', cid)
      .field('evidence_type', 'BEFORE')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', crypto.randomUUID())
      .attach('image', VALID_JPEG_2, { filename: 'b2.jpg', contentType: 'image/jpeg' });

    await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractorToken}`)
      .field('complaint_id', cid)
      .field('evidence_type', 'AFTER')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', crypto.randomUUID())
      .attach('image', VALID_PNG_1, { filename: 'a2.png', contentType: 'image/png' });

    const jobsRes2 = await request(app)
      .get('/api/contractor/jobs')
      .set('Authorization', `Bearer ${contractorToken}`);
    const job2 = (jobsRes2.body.jobs as Array<{ complaint_id: string; reopen_reason?: string }>).find(
      (j) => j.complaint_id === cid,
    );
    expect(job2?.reopen_reason).toBeUndefined();

    // Officer marks FURTHER_REPAIR_REQUIRED, reopens again, then round 3 -> VERIFIED_COMPLETE
    const furtherRes = await request(app)
      .post('/api/officer-decision')
      .set('Authorization', `Bearer ${officer1Token}`)
      .send({ complaint_id: cid, decision: 'FURTHER_REPAIR_REQUIRED', reason: 'Corner still cracked' });
    expect(furtherRes.status).toBe(201);
    expect(furtherRes.body.status).toBe('FURTHER_REPAIR_REQUIRED');

    const reopenRes2 = await request(app)
      .post('/api/reopen')
      .set('Authorization', `Bearer ${officer1Token}`)
      .send({ complaint_id: cid, reason: 'Fix corner slab' });
    expect(reopenRes2.status).toBe(200);

    await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractorToken}`)
      .field('complaint_id', cid)
      .field('evidence_type', 'BEFORE')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', crypto.randomUUID())
      .attach('image', VALID_JPEG_2, { filename: 'b3.jpg', contentType: 'image/jpeg' });

    await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractorToken}`)
      .field('complaint_id', cid)
      .field('evidence_type', 'AFTER')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', crypto.randomUUID())
      .attach('image', VALID_PNG_1, { filename: 'a3.png', contentType: 'image/png' });

    const verifiedRes = await request(app)
      .post('/api/officer-decision')
      .set('Authorization', `Bearer ${officer1Token}`)
      .send({ complaint_id: cid, decision: 'VERIFIED_COMPLETE', reason: 'All slabs leveled and verified' });
    expect(verifiedRes.status).toBe(201);
    expect(OfficerDecisionResultSchema.parse(verifiedRes.body).status).toBe('VERIFIED_COMPLETE');

    // No further decisions or reopens allowed once VERIFIED_COMPLETE
    const afterVerifiedDec = await request(app)
      .post('/api/officer-decision')
      .set('Authorization', `Bearer ${officer1Token}`)
      .send({ complaint_id: cid, decision: 'DISPUTE_UNDER_REVIEW', reason: 'Too late' });
    expect(afterVerifiedDec.status).toBe(409);

    const afterVerifiedReopen = await request(app)
      .post('/api/reopen')
      .set('Authorization', `Bearer ${officer1Token}`)
      .send({ complaint_id: cid, reason: 'Too late' });
    expect(afterVerifiedReopen.status).toBe(409);

    // Confirm all prior evidence (7 rows: 1 REPORT + 3 BEFORE + 3 AFTER), decisions (3), and reopen events (2) remain
    const { data: allEv } = await admin.from('evidence').select('id').eq('complaint_id', cid);
    const { data: allDec } = await admin.from('officer_decisions').select('id').eq('complaint_id', cid);
    const { data: allReopen } = await admin.from('reopen_events').select('id').eq('complaint_id', cid);
    expect(allEv).toHaveLength(7);
    expect(allDec).toHaveLength(3);
    expect(allReopen).toHaveLength(2);

    const auditRes = await request(app)
      .get(`/api/audit?complaint_id=${cid}`)
      .set('Authorization', `Bearer ${officer1Token}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.chain_valid).toBe(true);
  }, 45000);
});
