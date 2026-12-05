import crypto from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { notifyNearbyCitizensOfRepair } from '../src/lib/notifications/nearbyVerification';
import { getSupabaseAdminClient } from '../src/lib/supabase/admin';
import { createSupabaseAnonClient } from '../src/lib/supabase/client';

const app = createApp();
const admin = getSupabaseAdminClient();
const password = `NbV!${crypto.randomBytes(12).toString('hex')}`;
const runId = crypto.randomBytes(4).toString('hex');

const createdUserIds: string[] = [];
const createdWardIds: string[] = [];
const createdComplaintIds: string[] = [];
const createdStoragePaths: string[] = [];

async function makeRoadJpeg(seed: number): Promise<Buffer> {
  const w = 160;
  const h = 120;
  const raw = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 3;
      const hash = ((x + seed) * 374761393 + y * 668265263) ^ (x * y);
      const grain = (Math.abs(hash) % 40) - 20;
      raw[idx] = Math.min(255, Math.max(0, 80 + grain));
      raw[idx + 1] = Math.min(255, Math.max(0, 85 + grain));
      raw[idx + 2] = Math.min(255, Math.max(0, 95 + grain));
    }
  }
  return sharp(raw, { raw: { width: w, height: h, channels: 3 } })
    .jpeg({ quality: 85 })
    .toBuffer();
}

async function createTestUser(
  email: string,
  role: 'CITIZEN' | 'CONTRACTOR' | 'OFFICER',
  wardId?: string,
) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: email.split('@')[0] },
  });
  if (error || !data.user) throw error ?? new Error('createUser failed');
  createdUserIds.push(data.user.id);

  if (role !== 'CITIZEN') {
    const { error: uErr } = await admin
      .from('profiles')
      .update({ role, ward_id: wardId ?? null, approved: true })
      .eq('id', data.user.id);
    if (uErr) throw uErr;
  }

  const anon = createSupabaseAnonClient();
  const { data: sess, error: sErr } = await anon.auth.signInWithPassword({
    email,
    password,
  });
  if (sErr || !sess.session) throw sErr ?? new Error('signIn failed');
  return { id: data.user.id, token: sess.session.access_token };
}

describe('Nearby Citizen Verification: Notifications, Independent Confirm/Dispute & RLS', () => {
  let targetWardId: string;
  let farWardId: string;
  let owner: { id: string; token: string };
  let nearbyCit1: { id: string; token: string };
  let nearbyCit2: { id: string; token: string };
  let distantCit: { id: string; token: string };
  let contractor: { id: string; token: string };
  let officer: { id: string; token: string };
  let complaintId: string;

  beforeAll(async () => {
    const [w1, w2] = await Promise.all([
      admin
        .from('wards')
        .insert({
          name: `Nearby Target Ward ${runId}`,
          center_lat: 12.8355,
          center_lng: 77.6511,
          radius_m: 3000,
          keywords: [`TargetArea-${runId}`],
        })
        .select('id')
        .single(),
      admin
        .from('wards')
        .insert({
          name: `Nearby Far Ward ${runId}`,
          center_lat: 13.1500,
          center_lng: 77.9500,
          radius_m: 3000,
          keywords: [`FarArea-${runId}`],
        })
        .select('id')
        .single(),
    ]);
    if (w1.error || !w1.data || w2.error || !w2.data) {
      throw new Error('Failed creating test wards');
    }
    targetWardId = w1.data.id;
    farWardId = w2.data.id;
    createdWardIds.push(targetWardId, farWardId);

    [owner, nearbyCit1, nearbyCit2, distantCit, contractor, officer] = await Promise.all([
      createTestUser(`nv-owner-${runId}@example.com`, 'CITIZEN'),
      createTestUser(`nv-near1-${runId}@example.com`, 'CITIZEN'),
      createTestUser(`nv-near2-${runId}@example.com`, 'CITIZEN'),
      createTestUser(`nv-far-${runId}@example.com`, 'CITIZEN'),
      createTestUser(`nv-ctr-${runId}@example.com`, 'CONTRACTOR', targetWardId),
      createTestUser(`nv-off-${runId}@gov.in`, 'OFFICER', targetWardId),
    ]);

    // Record distantCit strictly in farWard only (~45km away)
    await admin
      .from('profiles')
      .update({ last_lat: 13.15, last_lng: 77.95, ward_id: farWardId })
      .eq('id', distantCit.id);

    // Owner submits complaint in targetWard (12.8355, 77.6511)
    const imgReport = await makeRoadJpeg(10);
    const compRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${owner.token}`)
      .field('title', 'Severe road crater near community hall')
      .field('description', 'Deep pothole near community hall road needs repair')
      .field('category', 'ROAD')
      .field('latitude', '12.8356')
      .field('longitude', '77.6512')
      .field('gps_accuracy', '10')
      .field('consent_version', 'v1.0')
      .attach('photo', imgReport, { filename: 'report.jpg', contentType: 'image/jpeg' });
    expect(compRes.status).toBe(201);
    complaintId = compRes.body.id;
    createdComplaintIds.push(complaintId);

    // nearbyCit1 shares GPS proximity (~250m away) when loading nearby issues
    const nearQuery = await request(app)
      .get('/api/complaints/nearby?lat=12.8375&lng=77.6515')
      .set('Authorization', `Bearer ${nearbyCit1.token}`);
    expect(nearQuery.status).toBe(200);

    // nearbyCit2 supports the issue by voting
    const voteRes = await request(app)
      .post(`/api/complaints/${complaintId}/vote`)
      .set('Authorization', `Bearer ${nearbyCit2.token}`);
    expect(voteRes.status).toBe(201);

    // Assign & upload BEFORE and AFTER repair photos
    const aRes = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${officer.token}`)
      .send({ complaint_id: complaintId, contractor_id: contractor.id });
    expect(aRes.status).toBe(201);

    const [imgB, imgA] = await Promise.all([makeRoadJpeg(30), makeRoadJpeg(60)]);
    const bRes = await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractor.token}`)
      .field('complaint_id', complaintId)
      .field('evidence_type', 'BEFORE')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', crypto.randomUUID())
      .field('latitude', '12.8356')
      .field('longitude', '77.6512')
      .field('gps_accuracy', '10')
      .attach('image', imgB, { filename: 'before.jpg', contentType: 'image/jpeg' });
    expect(bRes.status).toBe(201);

    const afRes = await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractor.token}`)
      .field('complaint_id', complaintId)
      .field('evidence_type', 'AFTER')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', crypto.randomUUID())
      .field('latitude', '12.8356')
      .field('longitude', '77.6512')
      .field('gps_accuracy', '10')
      .attach('image', imgA, { filename: 'after.jpg', contentType: 'image/jpeg' });
    expect(afRes.status).toBe(201);

    // Move complaint into AWAITING_CITIZEN and trigger nearby citizen notifications
    await admin
      .from('complaints')
      .update({ status: 'AWAITING_CITIZEN' })
      .eq('id', complaintId);

    const notifiedCount = await notifyNearbyCitizensOfRepair(complaintId);
    expect(notifiedCount).toBeGreaterThanOrEqual(2);
  }, 30_000);

  afterAll(async () => {
    const allCompIds = new Set(createdComplaintIds);
    if (createdWardIds.length > 0) {
      const { data: wComps } = await admin
        .from('complaints')
        .select('id')
        .in('ward_id', createdWardIds);
      for (const c of wComps ?? []) allCompIds.add(c.id);
    }
    const compIds = [...allCompIds];

    if (compIds.length > 0) {
      const { data: evs } = await admin
        .from('evidence')
        .select('image_path')
        .in('complaint_id', compIds);
      for (const e of evs ?? []) createdStoragePaths.push(e.image_path);
    }
    if (createdStoragePaths.length > 0) {
      await admin.storage.from('evidence').remove(createdStoragePaths);
    }
    if (compIds.length > 0) {
      for (const tbl of [
        'citizen_notifications',
        'complaint_votes',
        'complaint_department_history',
        'evidence_authenticity',
        'audit_logs',
        'officer_decisions',
        'citizen_responses',
        'evidence',
        'assignments',
        'complaints',
      ]) {
        await admin
          .from(tbl)
          .delete()
          .in(tbl === 'complaints' ? 'id' : 'complaint_id', compIds);
      }
    }
    if (createdUserIds.length > 0) {
      await admin.from('citizen_notifications').delete().in('user_id', createdUserIds);
      await admin.from('contractor_ratings').delete().in('contractor_id', createdUserIds);
      await admin.from('audit_logs').delete().in('actor_id', createdUserIds);
      await admin.from('consent_records').delete().in('user_id', createdUserIds);
      await admin.from('profiles').update({ ward_id: null }).in('id', createdUserIds);
    }
    if (createdWardIds.length > 0) {
      await admin.from('ward_ratings').delete().in('ward_id', createdWardIds);
      await admin.from('wards').delete().in('id', createdWardIds);
    }
    if (createdUserIds.length > 0) {
      await admin.from('profiles').delete().in('id', createdUserIds);
      for (const uid of createdUserIds) {
        await admin.auth.admin.deleteUser(uid).catch(() => {});
      }
    }
  });

  it('notifies nearby citizens (excluding owner and distant citizen) and marks read cleanly', async () => {
    const [n1Res, n2Res, ownerRes, farRes] = await Promise.all([
      request(app).get('/api/notifications').set('Authorization', `Bearer ${nearbyCit1.token}`),
      request(app).get('/api/notifications').set('Authorization', `Bearer ${nearbyCit2.token}`),
      request(app).get('/api/notifications').set('Authorization', `Bearer ${owner.token}`),
      request(app).get('/api/notifications').set('Authorization', `Bearer ${distantCit.token}`),
    ]);

    expect(n1Res.status).toBe(200);
    const n1Match = (n1Res.body.notifications as Array<{ id: string; complaint_id: string; is_read: boolean }>).find(
      (n) => n.complaint_id === complaintId,
    );
    expect(n1Match).toBeDefined();
    expect(n1Match?.is_read).toBe(false);

    expect(n2Res.status).toBe(200);
    expect(
      (n2Res.body.notifications as Array<{ complaint_id: string }>).some(
        (n) => n.complaint_id === complaintId,
      ),
    ).toBe(true);

    // Owner and distant citizen (~45km away in different ward) must NOT receive this notification
    expect(
      (ownerRes.body.notifications as Array<{ complaint_id: string }>).some(
        (n) => n.complaint_id === complaintId,
      ),
    ).toBe(false);
    expect(
      (farRes.body.notifications as Array<{ complaint_id: string }>).some(
        (n) => n.complaint_id === complaintId,
      ),
    ).toBe(false);

    // Nearby citizen marks notification read
    const readRes = await request(app)
      .patch(`/api/notifications/${n1Match!.id}/read`)
      .set('Authorization', `Bearer ${nearbyCit1.token}`);
    expect(readRes.status).toBe(200);
    expect(readRes.body.notification.is_read).toBe(true);
  });

  it('allows nearby citizen confirmation, blocks owner/distant/duplicate, and escalates OFFICER_REVIEW -> DISPUTE_REVIEW on independent dispute', async () => {
    // 1. Original owner blocked from nearby-verify -> 403
    const ownerTry = await request(app)
      .post(`/api/complaints/${complaintId}/nearby-verify`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ response: 'FIXED', quality_rating: 5 });
    expect(ownerTry.status).toBe(403);

    // 2. Distant unrelated citizen blocked -> 403
    const farTry = await request(app)
      .post(`/api/complaints/${complaintId}/nearby-verify`)
      .set('Authorization', `Bearer ${distantCit.token}`)
      .send({ response: 'FIXED', quality_rating: 4 });
    expect(farTry.status).toBe(403);

    // 3. Eligible nearby citizen inspects repair detail (no citizen_id PII) & confirms FIXED
    const detail = await request(app)
      .get(`/api/complaints/nearby/${complaintId}`)
      .set('Authorization', `Bearer ${nearbyCit1.token}`);
    expect(detail.status).toBe(200);
    expect(detail.body.eligible_to_verify).toBe(true);
    expect(detail.body.can_nearby_verify).toBe(true);
    expect(detail.body.after_photo_url).toBeTruthy();
    expect('citizen_id' in detail.body).toBe(false);

    const confirmRes = await request(app)
      .post(`/api/complaints/${complaintId}/nearby-verify`)
      .set('Authorization', `Bearer ${nearbyCit1.token}`)
      .send({
        response: 'FIXED',
        quality_rating: 5,
        comment: 'Road surface is cleanly patched when walking past.',
      });
    expect(confirmRes.status).toBe(201);
    expect(confirmRes.body.nearby_verification.fixed_count).toBe(1);

    // 4. Duplicate verification in same repair round blocked -> 409
    const dupTry = await request(app)
      .post(`/api/complaints/${complaintId}/nearby-verify`)
      .set('Authorization', `Bearer ${nearbyCit1.token}`)
      .send({ response: 'FIXED', quality_rating: 5 });
    expect(dupTry.status).toBe(409);

    // 5. Original owner accepts -> OFFICER_REVIEW, then independent nearbyCit2 disputes NOT_FIXED -> escalates to DISPUTE_REVIEW!
    const ownerAccept = await request(app)
      .post('/api/citizen-response')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ complaint_id: complaintId, response: 'FIXED', quality_rating: 5 });
    expect(ownerAccept.status).toBe(201);
    expect(ownerAccept.body.status).toBe('OFFICER_REVIEW');

    const disputeRes = await request(app)
      .post(`/api/complaints/${complaintId}/nearby-verify`)
      .set('Authorization', `Bearer ${nearbyCit2.token}`)
      .send({
        response: 'NOT_FIXED',
        quality_rating: 1,
        comment: 'Asphalt edge is crumbling again on the north side.',
      });
    expect(disputeRes.status).toBe(201);
    expect(disputeRes.body.status).toBe('DISPUTE_REVIEW');
    expect(disputeRes.body.nearby_verification.fixed_count).toBe(1);
    expect(disputeRes.body.nearby_verification.not_fixed_count).toBe(1);
    expect(disputeRes.body.nearby_verification.total_count).toBe(2);

    // Officer sees both owner response AND independent nearby citizen breakdown
    const offDetail = await request(app)
      .get(`/api/complaints?id=${complaintId}`)
      .set('Authorization', `Bearer ${officer.token}`);
    expect(offDetail.status).toBe(200);
    expect(offDetail.body.complaint.citizen_response).toBe('FIXED');
    expect(offDetail.body.complaint.nearby_verification.total_count).toBe(2);
    expect(offDetail.body.complaint.nearby_verification.not_fixed_count).toBe(1);
  });

  it('blocks direct Supabase client tampering on citizen_notifications and NEARBY_CITIZEN citizen_responses via RLS', async () => {
    const anon = createSupabaseAnonClient();
    await anon.auth.signInWithPassword({
      email: `nv-far-${runId}@example.com`,
      password,
    });

    const { error: notifInsertErr } = await anon.from('citizen_notifications').insert({
      user_id: nearbyCit1.id,
      complaint_id: complaintId,
      notification_type: 'NEARBY_REPAIR_READY',
      title: 'Fake',
      message: 'Fake',
    });
    expect(notifInsertErr).toBeTruthy();

    const { error: respInsertErr } = await anon.from('citizen_responses').insert({
      complaint_id: complaintId,
      citizen_id: distantCit.id,
      response: 'FIXED',
      verification_source: 'NEARBY_CITIZEN',
    });
    expect(respInsertErr).toBeTruthy();
  });
});
