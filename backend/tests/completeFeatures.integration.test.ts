import crypto from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import {
  recalculateContractorRating,
  recalculateWardRating,
} from '../src/lib/ratings/calculateRatings';
import { getSupabaseAdminClient } from '../src/lib/supabase/admin';
import { createSupabaseAnonClient } from '../src/lib/supabase/client';

const app = createApp();
const admin = getSupabaseAdminClient();
const password = `Feat!${crypto.randomBytes(12).toString('hex')}`;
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
  role: 'CITIZEN' | 'CONTRACTOR' | 'OFFICER' | 'ADMIN',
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
      .update({
        role,
        ward_id: wardId ?? null,
        approved: true,
      })
      .eq('id', data.user.id);
    if (uErr) throw uErr;
  }

  const anon = createSupabaseAnonClient();
  const { data: sData, error: sErr } = await anon.auth.signInWithPassword({
    email,
    password,
  });
  if (sErr || !sData.session) throw sErr ?? new Error('signIn failed');
  return { id: data.user.id, token: sData.session.access_token };
}

describe('Complete Feature Integration: AI Routing, Nearby Voting, Priority & Separate Ratings', () => {
  let wardId: string;
  let citizen1: { id: string; token: string };
  let citizen2: { id: string; token: string };
  let citizen3: { id: string; token: string };
  let contractor: { id: string; token: string };
  let officer: { id: string; token: string };

  beforeAll(async () => {
    // Ward centered at isolated test coordinates (12.8456, 77.6632) with 3km radius
    const { data: ward, error: wErr } = await admin
      .from('wards')
      .insert({
        name: `Feature Ward ${runId}`,
        center_lat: 12.8456,
        center_lng: 77.6632,
        radius_m: 3000,
        keywords: [`TestArea-${runId}`, 'IsolatedZone'],
      })
      .select('id')
      .single();
    if (wErr || !ward) throw wErr ?? new Error('ward create failed');
    wardId = ward.id;
    createdWardIds.push(wardId);

    [citizen1, citizen2, citizen3, contractor, officer] = await Promise.all([
      createTestUser(`cf-cit1-${runId}@example.com`, 'CITIZEN'),
      createTestUser(`cf-cit2-${runId}@example.com`, 'CITIZEN'),
      createTestUser(`cf-cit3-${runId}@example.com`, 'CITIZEN'),
      createTestUser(`cf-ctr-${runId}@example.com`, 'CONTRACTOR', wardId),
      createTestUser(`cf-off-${runId}@gov.in`, 'OFFICER', wardId),
    ]);
  }, 30_000);

  afterAll(async () => {
    const allCompIds = new Set(createdComplaintIds);
    if (createdWardIds.length > 0) {
      const { data: wardComps } = await admin
        .from('complaints')
        .select('id')
        .in('ward_id', createdWardIds);
      for (const c of wardComps ?? []) allCompIds.add(c.id);
    }
    const compIdList = [...allCompIds];

    if (compIdList.length > 0) {
      const { data: evs } = await admin
        .from('evidence')
        .select('image_path')
        .in('complaint_id', compIdList);
      for (const e of evs ?? []) createdStoragePaths.push(e.image_path);
    }
    if (createdStoragePaths.length > 0) {
      await admin.storage.from('evidence').remove(createdStoragePaths);
    }
    if (compIdList.length > 0) {
      await admin.from('complaint_votes').delete().in('complaint_id', compIdList);
      await admin.from('complaint_department_history').delete().in('complaint_id', compIdList);
      await admin.from('evidence_authenticity').delete().in('complaint_id', compIdList);
      await admin.from('audit_logs').delete().in('complaint_id', compIdList);
      await admin.from('officer_decisions').delete().in('complaint_id', compIdList);
      await admin.from('citizen_responses').delete().in('complaint_id', compIdList);
      await admin.from('evidence').delete().in('complaint_id', compIdList);
      await admin.from('assignments').delete().in('complaint_id', compIdList);
      await admin.from('complaints').delete().in('id', compIdList);
    }
    if (createdUserIds.length > 0) {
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

  it('auto-routes pothole->PWD, drainage->BWSSB, streetlight->ELECTRICAL, resolves ward from GPS, and allows officer correction', async () => {
    const img1 = await makeRoadJpeg(1);
    const img2 = await makeRoadJpeg(22);
    const img3 = await makeRoadJpeg(44);
    const img4 = await makeRoadJpeg(66);

    // 1. Pothole (no explicit category or ward_id passed!) -> ROAD -> PWD + GPS ward matched
    const roadRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizen1.token}`)
      .field('title', 'Deep pothole near bus bay')
      .field('description', 'Large road pothole damaging asphalt outside bus bay')
      .field('category', 'AUTO')
      .field('latitude', '12.8458')
      .field('longitude', '77.6634')
      .field('gps_accuracy', '10')
      .field('consent_version', 'v1.0')
      .attach('photo', img1, { filename: 'road.jpg', contentType: 'image/jpeg' });

    expect(roadRes.status).toBe(201);
    expect(roadRes.body.category).toBe('ROAD');
    expect(roadRes.body.department).toBe('PWD');
    expect(roadRes.body.ward_id).toBe(wardId);
    expect(roadRes.body.needs_manual_review).toBe(false);
    createdComplaintIds.push(roadRes.body.id);

    // 2. Drainage -> BWSSB
    const drainRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizen1.token}`)
      .field('title', 'Blocked storm drain overflow')
      .field('description', 'Sewage drainage overflow along side road')
      .field('category', 'AUTO')
      .field('latitude', '12.8457')
      .field('longitude', '77.6633')
      .field('gps_accuracy', '12')
      .field('consent_version', 'v1.0')
      .attach('photo', img2, { filename: 'drain.jpg', contentType: 'image/jpeg' });

    expect(drainRes.status).toBe(201);
    expect(drainRes.body.category).toBe('DRAINAGE');
    expect(drainRes.body.department).toBe('BWSSB');
    createdComplaintIds.push(drainRes.body.id);

    // 3. Streetlight -> ELECTRICAL
    const lightRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizen1.token}`)
      .field('title', 'Broken streetlight electrical pole')
      .field('description', 'Streetlight lamp is dark with hanging pole wires')
      .field('category', 'AUTO')
      .field('latitude', '12.8459')
      .field('longitude', '77.6635')
      .field('gps_accuracy', '10')
      .field('consent_version', 'v1.0')
      .attach('photo', img3, { filename: 'light.jpg', contentType: 'image/jpeg' });

    expect(lightRes.status).toBe(201);
    expect(lightRes.body.category).toBe('STREETLIGHT');
    expect(lightRes.body.department).toBe('ELECTRICAL');
    createdComplaintIds.push(lightRes.body.id);

    // 4. Uncertain description + out-of-bounds GPS -> MANUAL_REVIEW
    const uncRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizen1.token}`)
      .field('title', 'Civic issue needs inspection')
      .field('description', 'Something broken at public spot needs checking')
      .field('category', 'AUTO')
      .field('ward_id', wardId)
      .field('latitude', '13.5000')
      .field('longitude', '78.1000')
      .field('gps_accuracy', '15')
      .field('consent_version', 'v1.0')
      .attach('photo', img4, { filename: 'unc.jpg', contentType: 'image/jpeg' });

    expect(uncRes.status).toBe(201);
    expect(uncRes.body.department).toBe('MANUAL_REVIEW');
    expect(uncRes.body.needs_manual_review).toBe(true);
    createdComplaintIds.push(uncRes.body.id);

    // Officer corrects uncertain classification -> FOOTPATH / MUNICIPAL & history logged
    const corrRes = await request(app)
      .patch(`/api/complaints/${uncRes.body.id}/classification`)
      .set('Authorization', `Bearer ${officer.token}`)
      .send({
        category: 'FOOTPATH',
        department: 'MUNICIPAL',
        ward_id: wardId,
        reason: 'Verified broken pedestrian pavement slabs on inspection',
      });
    expect(corrRes.status).toBe(200);
    expect(corrRes.body.complaint.department).toBe('MUNICIPAL');
    expect(corrRes.body.complaint.needs_manual_review).toBe(false);

    const detailRes = await request(app)
      .get(`/api/complaints?id=${uncRes.body.id}`)
      .set('Authorization', `Bearer ${officer.token}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.complaint.department_history?.length).toBeGreaterThanOrEqual(2);
  });

  it('escalates priority Low->Medium->High with votes, blocks duplicates/concurrent within 7d, and allows re-vote after 7d', async () => {
    const compId = createdComplaintIds[0]!;

    // Vote 1 (citizen1) -> 1 vote = LOW
    const v1 = await request(app)
      .post(`/api/complaints/${compId}/vote`)
      .set('Authorization', `Bearer ${citizen1.token}`);
    expect(v1.status).toBe(201);
    expect(v1.body.vote_count).toBe(1);
    expect(v1.body.priority).toBe('LOW');

    // Duplicate + concurrent attempts by citizen1 within 7 days -> 409
    const [dupA, dupB] = await Promise.all([
      request(app)
        .post(`/api/complaints/${compId}/vote`)
        .set('Authorization', `Bearer ${citizen1.token}`),
      request(app)
        .post(`/api/complaints/${compId}/vote`)
        .set('Authorization', `Bearer ${citizen1.token}`),
    ]);
    expect(dupA.status).toBe(409);
    expect(dupB.status).toBe(409);

    // Concurrent votes by citizen2 and citizen3 -> 2 = MEDIUM, 3 = HIGH (never double-counted)
    const v2 = await request(app)
      .post(`/api/complaints/${compId}/vote`)
      .set('Authorization', `Bearer ${citizen2.token}`);
    expect(v2.status).toBe(201);
    expect(v2.body.vote_count).toBe(2);
    expect(v2.body.priority).toBe('MEDIUM');

    const v3 = await request(app)
      .post(`/api/complaints/${compId}/vote`)
      .set('Authorization', `Bearer ${citizen3.token}`);
    expect(v3.status).toBe(201);
    expect(v3.body.vote_count).toBe(3);
    expect(v3.body.priority).toBe('HIGH');

    // Simulate > 7 days passing for citizen1's earlier vote -> same citizen can vote again!
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    await admin
      .from('complaint_votes')
      .update({ created_at: eightDaysAgo })
      .eq('complaint_id', compId)
      .eq('user_id', citizen1.id);

    const revote = await request(app)
      .post(`/api/complaints/${compId}/vote`)
      .set('Authorization', `Bearer ${citizen1.token}`);
    expect(revote.status).toBe(201);
    expect(revote.body.vote_count).toBe(4);
    expect(revote.body.priority).toBe('HIGH');

    // Nearby feed lists issue without citizen_id PII
    const nearby = await request(app)
      .get(`/api/complaints/nearby?ward_id=${wardId}`)
      .set('Authorization', `Bearer ${citizen2.token}`);
    expect(nearby.status).toBe(200);
    const match = (nearby.body.complaints as Array<Record<string, unknown>>).find(
      (c) => c.id === compId,
    );
    expect(match).toBeDefined();
    expect('citizen_id' in (match ?? {})).toBe(false);
    expect(match?.citizen_can_vote).toBe(false);
  });

  it('updates separate ward & contractor ratings across verified repairs, citizen disputes, overdue SLA, and enforces RLS', async () => {
    // Helper to push a complaint through ASSIGNED -> BEFORE -> AFTER
    async function advanceToAwaiting(cId: string, seedOffset: number) {
      const aRes = await request(app)
        .post('/api/assignments')
        .set('Authorization', `Bearer ${officer.token}`)
        .send({ complaint_id: cId, contractor_id: contractor.id });
      expect(aRes.status).toBe(201);

      const bImg = await makeRoadJpeg(100 + seedOffset);
      const aImg = await makeRoadJpeg(150 + seedOffset);

      const bRes = await request(app)
        .post('/api/evidence')
        .set('Authorization', `Bearer ${contractor.token}`)
        .field('complaint_id', cId)
        .field('evidence_type', 'BEFORE')
        .field('captured_at', new Date().toISOString())
        .field('idempotency_key', crypto.randomUUID())
        .field('latitude', '12.84561')
        .field('longitude', '77.66321')
        .field('gps_accuracy', '10')
        .attach('image', bImg, { filename: 'b.jpg', contentType: 'image/jpeg' });
      expect(bRes.status).toBe(201);

      const afRes = await request(app)
        .post('/api/evidence')
        .set('Authorization', `Bearer ${contractor.token}`)
        .field('complaint_id', cId)
        .field('evidence_type', 'AFTER')
        .field('captured_at', new Date().toISOString())
        .field('idempotency_key', crypto.randomUUID())
        .field('latitude', '12.84562')
        .field('longitude', '77.66322')
        .field('gps_accuracy', '10')
        .attach('image', aImg, { filename: 'a.jpg', contentType: 'image/jpeg' });
      expect(afRes.status).toBe(201);

      // Move to AWAITING_CITIZEN via officer/system transition
      await admin
        .from('complaints')
        .update({ status: 'AWAITING_CITIZEN' })
        .eq('id', cId);
    }

    const cRoad = createdComplaintIds[0]!;
    const cDrain = createdComplaintIds[1]!;
    const cLight = createdComplaintIds[2]!;
    const cUnc = createdComplaintIds[3]!;

    // Scenario 9: Citizen disputes cUnc -> moves to DISPUTE_REVIEW, NOT verified complete
    await advanceToAwaiting(cUnc, 1);
    const disputeResp = await request(app)
      .post('/api/citizen-response')
      .set('Authorization', `Bearer ${citizen1.token}`)
      .send({
        complaint_id: cUnc,
        response: 'NOT_FIXED',
        comment: 'Tiles are still uneven',
        quality_rating: 1,
      });
    expect(disputeResp.status).toBe(201);
    expect(disputeResp.body.status).toBe('DISPUTE_REVIEW');

    // Scenario 7 & 8: Complete 3 verified complaints so threshold (3) is reached
    for (const [idx, cid] of [cRoad, cDrain, cLight].entries()) {
      await advanceToAwaiting(cid, 20 + idx * 10);
      const citResp = await request(app)
        .post('/api/citizen-response')
        .set('Authorization', `Bearer ${citizen1.token}`)
        .send({
          complaint_id: cid,
          response: 'FIXED',
          quality_rating: 5,
        });
      expect(citResp.status).toBe(201);

      // Duplicate feedback rejected with 409
      const dupFeedback = await request(app)
        .post('/api/citizen-response')
        .set('Authorization', `Bearer ${citizen1.token}`)
        .send({ complaint_id: cid, response: 'FIXED' });
      expect(dupFeedback.status).toBe(409);

      const decRes = await request(app)
        .post('/api/officer-decision')
        .set('Authorization', `Bearer ${officer.token}`)
        .send({
          complaint_id: cid,
          decision: 'VERIFIED_COMPLETE',
          reason: 'Site verified complete',
        });
      expect(decRes.status).toBe(201);
    }

    // Cannot vote on resolved complaint -> 409
    const voteResolved = await request(app)
      .post(`/api/complaints/${cRoad}/vote`)
      .set('Authorization', `Bearer ${citizen2.token}`);
    expect(voteResolved.status).toBe(409);

    // Scenario 10: Simulate overdue SLA on unresolved disputed complaint cUnc
    const pastIso = new Date(Date.now() - 48 * 3_600_000).toISOString();
    await admin.from('complaints').update({ sla_deadline_at: pastIso }).eq('id', cUnc);

    const [wr, cr] = await Promise.all([
      recalculateWardRating(wardId),
      recalculateContractorRating(contractor.id),
    ]);

    expect(wr.has_sufficient_data).toBe(true);
    expect(wr.completed_complaints).toBe(3);
    expect(wr.disputed_complaints).toBe(1);
    expect(wr.overdue_complaints).toBe(1);
    expect(wr.ratings_count).toBe(4);
    expect(wr.star_rating).toBeGreaterThanOrEqual(1);
    expect(wr.star_rating).toBeLessThanOrEqual(5);

    expect(cr.has_sufficient_data).toBe(true);
    expect(cr.completed_complaints).toBe(3);
    expect(cr.disputed_complaints).toBe(1);
    expect(cr.star_rating).toBeGreaterThanOrEqual(1);
    expect(cr.star_rating).toBeLessThanOrEqual(5);

    // Security / RLS: contractor & citizen cannot mutate ratings or votes directly
    const anonClient = createSupabaseAnonClient();
    await anonClient.auth.signInWithPassword({
      email: `cf-ctr-${runId}@example.com`,
      password,
    });
    const { error: rlsRatingErr } = await anonClient
      .from('contractor_ratings')
      .update({ star_rating: 5.0 })
      .eq('contractor_id', contractor.id);
    expect(rlsRatingErr).toBeTruthy();

    const { error: rlsVoteErr } = await anonClient
      .from('complaint_votes')
      .insert({ complaint_id: cUnc, user_id: citizen1.id });
    expect(rlsVoteErr).toBeTruthy();
  }, 45_000);
});
