import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { getSupabaseAdminClient } from '../src/lib/supabase/admin';
import { createSupabaseAnonClient } from '../src/lib/supabase/client';
import { GetComplaintsResponseSchema } from '../types/api';

const app = createApp();
const admin = getSupabaseAdminClient();

const password = `Test!${crypto.randomBytes(12).toString('hex')}`;
const runId = crypto.randomBytes(4).toString('hex');

// Minimal valid 1x1 PNG bytes (magic header + IHDR + IDAT + IEND)
const VALID_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

const createdUserIds: string[] = [];
const createdWardIds: string[] = [];
const createdComplaintIds: string[] = [];
const createdStoragePaths: string[] = [];

let ward1Id: string;
let ward2Id: string;

let citizen1Token: string;
let citizen2Token: string;
let officer1Token: string;
let officer2Token: string;
let contractorToken: string;

let createdComplaintId: string;

async function makeUser(email: string, role: 'CITIZEN' | 'CONTRACTOR' | 'OFFICER', wardId?: string) {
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
      .update({ role, ward_id: wardId ?? null, approved: true })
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
  return sessionData.session.access_token;
}

describe('Phase 1: POST & GET /api/complaints (RLS, magic-byte validation, privacy)', () => {
  beforeAll(async () => {
    const { data: w1, error: w1Err } = await admin
      .from('wards')
      .insert({ name: `Test Ward A ${runId}` })
      .select('id')
      .single();
    if (w1Err || !w1) throw new Error(`Ward 1 create failed: ${w1Err?.message}`);
    ward1Id = w1.id;
    createdWardIds.push(ward1Id);

    const { data: w2, error: w2Err } = await admin
      .from('wards')
      .insert({ name: `Test Ward B ${runId}` })
      .select('id')
      .single();
    if (w2Err || !w2) throw new Error(`Ward 2 create failed: ${w2Err?.message}`);
    ward2Id = w2.id;
    createdWardIds.push(ward2Id);

    citizen1Token = await makeUser(`c1-${runId}@example.com`, 'CITIZEN');
    citizen2Token = await makeUser(`c2-${runId}@example.com`, 'CITIZEN');
    officer1Token = await makeUser(`o1-${runId}@example.com`, 'OFFICER', ward1Id);
    officer2Token = await makeUser(`o2-${runId}@example.com`, 'OFFICER', ward2Id);
    contractorToken = await makeUser(`ctr-${runId}@example.com`, 'CONTRACTOR');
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

  it('rejects non-citizens from POST /api/complaints with 403', async () => {
    const res = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${officer1Token}`)
      .field('title', 'Officer should not submit')
      .field('description', 'Attempt to create complaint as officer')
      .field('category', 'Road')
      .field('ward_id', ward1Id)
      .field('consent_version', 'v1.0')
      .attach('photo', VALID_PNG_BYTES, { filename: 'test.png', contentType: 'image/png' });

    expect(res.status).toBe(403);
  });

  it('rejects spoofed non-image bytes even when extension/mimetype claims image/jpeg', async () => {
    const spoofedBytes = Buffer.from('NOT_A_REAL_IMAGE_PAYLOAD');
    const res = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizen1Token}`)
      .field('title', 'Spoofed file upload test')
      .field('description', 'Uploading plain text disguised as JPEG')
      .field('category', 'Road')
      .field('ward_id', ward1Id)
      .field('consent_version', 'v1.0')
      .attach('photo', spoofedBytes, { filename: 'fake.jpg', contentType: 'image/jpeg' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/JPEG, PNG, or WebP/i);
  });

  it('allows citizen to create complaint, stores REPORT evidence, and returns id + SUBMITTED', async () => {
    const res = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizen1Token}`)
      .field('title', 'Pothole outside school gate')
      .field('description', 'Deep waterlogged pothole obstructing two-wheelers on main lane.')
      .field('category', 'Road') // Title Case from frontend normalized to ROAD
      .field('ward_id', ward1Id)
      .field('latitude', '12.9716')
      .field('longitude', '77.5946')
      .field('consent_version', 'v1.0-2026-12')
      .attach('photo', VALID_PNG_BYTES, { filename: 'pothole.png', contentType: 'image/png' });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('SUBMITTED');
    expect(typeof res.body.id).toBe('string');

    createdComplaintId = res.body.id;
    createdComplaintIds.push(createdComplaintId);

    const { data: evRows } = await admin
      .from('evidence')
      .select('evidence_type, image_path, image_hash')
      .eq('complaint_id', createdComplaintId);

    expect(evRows).toHaveLength(1);
    expect(evRows![0]!.evidence_type).toBe('REPORT');
    createdStoragePaths.push(evRows![0]!.image_path);

    const expectedSha = crypto.createHash('sha256').update(VALID_PNG_BYTES).digest('hex');
    expect(evRows![0]!.image_hash).toBe(expectedSha);
  });

  it('enforces RLS & privacy on GET /api/complaints across citizens, ward officers, and contractor', async () => {
    // Citizen 1 sees their complaint with signed URL, 7 timeline steps, and NO private fields
    const c1List = await request(app)
      .get('/api/complaints')
      .set('Authorization', `Bearer ${citizen1Token}`);

    expect(c1List.status).toBe(200);
    const parsedList = GetComplaintsResponseSchema.parse(c1List.body);
    expect(parsedList.complaints).toHaveLength(1);
    const item = parsedList.complaints[0]!;
    expect(item.id).toBe(createdComplaintId);
    expect(item.category).toBe('ROAD');
    expect(item.photo_url).toContain('http');
    expect(item.timeline).toHaveLength(7);
    expect(item.timeline[0]!.status).toBe('DONE');
    expect(item.timeline[1]!.status).toBe('CURRENT');
    expect('citizen_id' in item).toBe(false);
    expect('latitude' in item).toBe(false);
    expect('longitude' in item).toBe(false);

    // Citizen 1 detail query returns { complaint: item }
    const c1Detail = await request(app)
      .get(`/api/complaints?id=${createdComplaintId}`)
      .set('Authorization', `Bearer ${citizen1Token}`);
    expect(c1Detail.status).toBe(200);
    expect(c1Detail.body.complaint.id).toBe(createdComplaintId);

    // Citizen 2 gets empty list and 404 on Citizen 1's complaint
    const c2List = await request(app)
      .get('/api/complaints')
      .set('Authorization', `Bearer ${citizen2Token}`);
    expect(c2List.status).toBe(200);
    expect(c2List.body.complaints).toEqual([]);

    const c2Detail = await request(app)
      .get(`/api/complaints?id=${createdComplaintId}`)
      .set('Authorization', `Bearer ${citizen2Token}`);
    expect(c2Detail.status).toBe(404);

    // Ward 1 officer sees it; Ward 2 officer gets empty list and 404
    const o1List = await request(app)
      .get('/api/complaints')
      .set('Authorization', `Bearer ${officer1Token}`);
    expect(o1List.status).toBe(200);
    expect(o1List.body.complaints).toHaveLength(1);

    const o2List = await request(app)
      .get('/api/complaints')
      .set('Authorization', `Bearer ${officer2Token}`);
    expect(o2List.status).toBe(200);
    expect(o2List.body.complaints).toEqual([]);

    const o2Detail = await request(app)
      .get(`/api/complaints?id=${createdComplaintId}`)
      .set('Authorization', `Bearer ${officer2Token}`);
    expect(o2Detail.status).toBe(404);

    // Unassigned contractor gets empty list and 404
    const ctrList = await request(app)
      .get('/api/complaints')
      .set('Authorization', `Bearer ${contractorToken}`);
    expect(ctrList.status).toBe(200);
    expect(ctrList.body.complaints).toEqual([]);

    const ctrDetail = await request(app)
      .get(`/api/complaints?id=${createdComplaintId}`)
      .set('Authorization', `Bearer ${contractorToken}`);
    expect(ctrDetail.status).toBe(404);
  });
});
