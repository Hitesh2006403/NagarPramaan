import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { getSupabaseAdminClient } from '../src/lib/supabase/admin';
import { createSupabaseAnonClient } from '../src/lib/supabase/client';
import {
  AssignContractorResponseSchema,
  GetAssignmentsResponseSchema,
  GetContractorJobsResponseSchema,
} from '../types/api';

const app = createApp();
const admin = getSupabaseAdminClient();

const password = `Test!${crypto.randomBytes(12).toString('hex')}`;
const runId = crypto.randomBytes(4).toString('hex');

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

let contractor1Id: string;
let contractor1Token: string;
let contractor2Token: string;
let unapprovedContractorId: string;
let unapprovedContractorToken: string;

let complaintId: string;

async function makeUser(
  email: string,
  role: 'CITIZEN' | 'CONTRACTOR' | 'OFFICER',
  options?: { wardId?: string; approved?: boolean; fullName?: string },
) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: options?.fullName ?? email.split('@')[0] },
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

describe('Phase 2: Assignments & Contractor Jobs (T0+3h Gate)', () => {
  beforeAll(async () => {
    const { data: w1 } = await admin
      .from('wards')
      .insert({ name: `Assign Ward 1 ${runId}` })
      .select('id')
      .single();
    ward1Id = w1!.id;
    createdWardIds.push(ward1Id);

    const { data: w2 } = await admin
      .from('wards')
      .insert({ name: `Assign Ward 2 ${runId}` })
      .select('id')
      .single();
    ward2Id = w2!.id;
    createdWardIds.push(ward2Id);

    citizen1Token = (await makeUser(`ac1-${runId}@example.com`, 'CITIZEN')).token;
    citizen2Token = (await makeUser(`ac2-${runId}@example.com`, 'CITIZEN')).token;
    officer1Token = (
      await makeUser(`ao1-${runId}@example.com`, 'OFFICER', { wardId: ward1Id, approved: true })
    ).token;
    officer2Token = (
      await makeUser(`ao2-${runId}@example.com`, 'OFFICER', { wardId: ward2Id, approved: true })
    ).token;

    const c1 = await makeUser(`actr1-${runId}@example.com`, 'CONTRACTOR', {
      approved: true,
      fullName: `Approved Contractor 1 ${runId}`,
    });
    contractor1Id = c1.id;
    contractor1Token = c1.token;

    contractor2Token = (
      await makeUser(`actr2-${runId}@example.com`, 'CONTRACTOR', {
        approved: true,
        fullName: `Approved Contractor 2 ${runId}`,
      })
    ).token;

    const unapp = await makeUser(`actr-unapp-${runId}@example.com`, 'CONTRACTOR', {
      approved: false,
      fullName: `Unapproved Contractor ${runId}`,
    });
    unapprovedContractorId = unapp.id;
    unapprovedContractorToken = unapp.token;

    // Citizen 1 submits a complaint in Ward 1
    const subRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizen1Token}`)
      .field('title', 'Broken drain cover in Ward 1')
      .field('description', 'Exposed drainage opening near market street')
      .field('category', 'DRAINAGE')
      .field('ward_id', ward1Id)
      .field('consent_version', 'v1.0-2026-12')
      .attach('photo', VALID_PNG_BYTES, { filename: 'drain.png', contentType: 'image/png' });

    expect(subRes.status).toBe(201);
    complaintId = subRes.body.id;
    createdComplaintIds.push(complaintId);

    const { data: ev } = await admin
      .from('evidence')
      .select('image_path')
      .eq('complaint_id', complaintId);
    if (ev) createdStoragePaths.push(...ev.map((r) => r.image_path));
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

  it('enforces role checks on assignment and contractor job endpoints (403)', async () => {
    const citizenGetAssign = await request(app)
      .get('/api/assignments')
      .set('Authorization', `Bearer ${citizen1Token}`);
    expect(citizenGetAssign.status).toBe(403);

    const citizenPostAssign = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${citizen1Token}`)
      .send({ complaint_id: complaintId, contractor_id: contractor1Id });
    expect(citizenPostAssign.status).toBe(403);

    const unapprovedJobs = await request(app)
      .get('/api/contractor/jobs')
      .set('Authorization', `Bearer ${unapprovedContractorToken}`);
    expect(unapprovedJobs.status).toBe(403);

    const officerJobs = await request(app)
      .get('/api/contractor/jobs')
      .set('Authorization', `Bearer ${officer1Token}`);
    expect(officerJobs.status).toBe(403);
  });

  it('denies officer from another ward with 404 and rejects unapproved contractor with 400', async () => {
    const otherWardList = await request(app)
      .get('/api/assignments')
      .set('Authorization', `Bearer ${officer2Token}`);
    expect(otherWardList.status).toBe(200);
    expect(otherWardList.body.complaints).toEqual([]);

    const otherWardAssign = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${officer2Token}`)
      .send({ complaint_id: complaintId, contractor_id: contractor1Id });
    expect(otherWardAssign.status).toBe(404);

    const unapprovedAssign = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${officer1Token}`)
      .send({ complaint_id: complaintId, contractor_id: unapprovedContractorId });
    expect(unapprovedAssign.status).toBe(400);
  });

  it('completes T0+3h gate: officer assigns, contractor sees job, unassigned contractor gets [], citizen2 gets 404', async () => {
    const listRes = await request(app)
      .get('/api/assignments')
      .set('Authorization', `Bearer ${officer1Token}`);
    expect(listRes.status).toBe(200);
    const parsedList = GetAssignmentsResponseSchema.parse(listRes.body);
    expect(parsedList.complaints.some((c) => c.id === complaintId)).toBe(true);
    expect(parsedList.contractors.some((c) => c.id === contractor1Id)).toBe(true);
    expect(parsedList.contractors.some((c) => c.id === unapprovedContractorId)).toBe(false);

    const assignRes = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${officer1Token}`)
      .send({ complaint_id: complaintId, contractor_id: contractor1Id });
    expect(assignRes.status).toBe(201);
    const parsedAssign = AssignContractorResponseSchema.parse(assignRes.body);
    expect(parsedAssign.status).toBe('ASSIGNED');

    // Re-assigning an already ASSIGNED complaint returns 409
    const dupAssignRes = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${officer1Token}`)
      .send({ complaint_id: complaintId, contractor_id: contractor1Id });
    expect(dupAssignRes.status).toBe(409);

    // Assigned contractor sees the job with signed reference photo URL
    const jobsRes = await request(app)
      .get('/api/contractor/jobs')
      .set('Authorization', `Bearer ${contractor1Token}`);
    expect(jobsRes.status).toBe(200);
    const parsedJobs = GetContractorJobsResponseSchema.parse(jobsRes.body);
    expect(parsedJobs.jobs).toHaveLength(1);
    expect(parsedJobs.jobs[0]!.id).toBe(parsedAssign.id);
    expect(parsedJobs.jobs[0]!.complaint_id).toBe(complaintId);
    expect(parsedJobs.jobs[0]!.status).toBe('ASSIGNED');
    expect(parsedJobs.jobs[0]!.before_photo_url).toContain('http');

    // Unassigned approved contractor sees empty list
    const emptyJobsRes = await request(app)
      .get('/api/contractor/jobs')
      .set('Authorization', `Bearer ${contractor2Token}`);
    expect(emptyJobsRes.status).toBe(200);
    expect(emptyJobsRes.body.jobs).toEqual([]);

    // Second citizen still denied
    const c2Denied = await request(app)
      .get(`/api/complaints?id=${complaintId}`)
      .set('Authorization', `Bearer ${citizen2Token}`);
    expect(c2Denied.status).toBe(404);
  });
});
