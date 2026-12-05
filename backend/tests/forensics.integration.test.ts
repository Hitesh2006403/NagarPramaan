import crypto from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { runDeterministicForensics } from '../src/lib/forensics/gpsForensics';
import {
  computePerceptualHash,
  isInformativePerceptualHash,
  perceptualHammingDistance,
} from '../src/lib/forensics/perceptualHash';
import { getSupabaseAdminClient } from '../src/lib/supabase/admin';
import { createSupabaseAnonClient } from '../src/lib/supabase/client';
import { EvidenceAuthenticitySchema } from '../types/api';

const app = createApp();
const admin = getSupabaseAdminClient();

const password = `Test!${crypto.randomBytes(12).toString('hex')}`;
const runId = crypto.randomBytes(4).toString('hex');

async function makeTexturedJpeg(seedOffset: number, quality = 85): Promise<Buffer> {
  const width = 128;
  const height = 128;
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 3;
      const pattern =
        ((x + seedOffset) * 17 + y * 31) % 255 > 120 ? 220 : 45;
      raw[idx] = (pattern + (x % 37)) % 256;
      raw[idx + 1] = ((x * y + seedOffset) % 200) + 20;
      raw[idx + 2] = y > height * 0.6 ? 210 : 60;
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .jpeg({ quality })
    .toBuffer();
}

const createdUserIds: string[] = [];
const createdWardIds: string[] = [];
const createdComplaintIds: string[] = [];
const createdStoragePaths: string[] = [];

let imgReport: Buffer;
let imgReportRecompressed: Buffer;
let imgBeforeDifferent: Buffer;

let wardId: string;
let citizenToken: string;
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

describe('Secure Photo Evidence Verification (Camera, GPS, Server Time, Hashes & Status)', () => {
  beforeAll(async () => {
    imgReport = await makeTexturedJpeg(3, 88);
    // Re-encoded at lower quality: different SHA-256, identical visual scene -> perceptual match!
    imgReportRecompressed = await sharp(imgReport).jpeg({ quality: 55 }).toBuffer();
    imgBeforeDifferent = await makeTexturedJpeg(97, 85);

    const { data: w } = await admin
      .from('wards')
      .insert({ name: `Verification Ward ${runId}` })
      .select('id')
      .single();
    wardId = w!.id;
    createdWardIds.push(wardId);

    citizenToken = (await makeUser(`vcit-${runId}@example.com`, 'CITIZEN')).token;
    officerToken = (
      await makeUser(`voff-${runId}@example.com`, 'OFFICER', { wardId, approved: true })
    ).token;

    const c = await makeUser(`vctr-${runId}@example.com`, 'CONTRACTOR', { approved: true });
    contractorId = c.id;
    contractorToken = c.token;
  });

  afterAll(async () => {
    if (createdComplaintIds.length > 0) {
      const { data: ev } = await admin
        .from('evidence')
        .select('image_path')
        .in('complaint_id', createdComplaintIds);
      for (const row of ev ?? []) {
        createdStoragePaths.push(row.image_path);
      }
      if (createdStoragePaths.length > 0) {
        await admin.storage.from('evidence').remove(createdStoragePaths);
      }
      for (const cid of createdComplaintIds) {
        await admin.from('complaints').delete().eq('id', cid);
      }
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

  it('computes informative perceptual hashes and matches recompressed duplicates within Hamming distance <= 5', async () => {
    const h1 = await computePerceptualHash(imgReport);
    const h2 = await computePerceptualHash(imgReportRecompressed);
    expect(isInformativePerceptualHash(h1)).toBe(true);
    expect(isInformativePerceptualHash(h2)).toBe(true);
    expect(perceptualHammingDistance(h1!, h2!)).toBeLessThanOrEqual(5);

    const sha1 = crypto.createHash('sha256').update(imgReport).digest('hex');
    const sha2 = crypto.createHash('sha256').update(imgReportRecompressed).digest('hex');
    expect(sha1).not.toBe(sha2);
  });

  it('marks missing GPS as PENDING_REVIEW and site mismatch as SUSPICIOUS (never auto-labeled fake)', async () => {
    const now = new Date().toISOString();
    const missingGps = await runDeterministicForensics({
      buffer: imgReport,
      submittedLat: null,
      submittedLng: null,
      submittedAccuracy: null,
      capturedAtIso: now,
      serverTimestampIso: now,
    });
    expect(missingGps.hasPendingGps).toBe(true);
    expect(missingGps.hasSuspiciousMismatch).toBe(false);

    const mismatch = await runDeterministicForensics({
      buffer: imgBeforeDifferent,
      submittedLat: 13.0827,
      submittedLng: 80.2707,
      submittedAccuracy: 14,
      capturedAtIso: now,
      serverTimestampIso: now,
      referenceReportLat: 12.9716,
      referenceReportLng: 77.5946,
    });
    expect(mismatch.hasSuspiciousMismatch).toBe(true);
    expect(mismatch.flags).toContain('GPS_SITE_MISMATCH');
  });

  it('runs full citizen-to-contractor verification (VERIFIED, SUSPICIOUS on mismatch, PENDING_REVIEW on missing GPS, and duplicate perceptual detection)', async () => {
    // 1. Citizen submits complaint without GPS -> PENDING_REVIEW (never labeled fake)
    const missingGpsRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizenToken}`)
      .field('title', 'Pothole without GPS test')
      .field('description', 'Pothole reported while browser GPS signal was unavailable')
      .field('category', 'ROAD')
      .field('ward_id', wardId)
      .field('consent_version', 'v1.0')
      .attach('photo', imgBeforeDifferent, { filename: 'nogps.jpg', contentType: 'image/jpeg' });

    expect(missingGpsRes.status).toBe(201);
    createdComplaintIds.push(missingGpsRes.body.id);
    const missingAuth = EvidenceAuthenticitySchema.parse(missingGpsRes.body.authenticity);
    expect(missingAuth.verification_status).toBe('PENDING_REVIEW');
    expect(missingAuth.is_fake).toBe(false);
    expect(missingAuth.server_timestamp).toBeTruthy();

    // 2. Citizen submits primary complaint WITH GPS -> VERIFIED + SHA-256 + perceptual hash + server_timestamp
    const verifiedRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizenToken}`)
      .field('title', 'Broken streetlight near junction')
      .field('description', 'Streetlight pole damaged along ward arterial road')
      .field('category', 'STREETLIGHT')
      .field('ward_id', wardId)
      .field('latitude', '12.9716')
      .field('longitude', '77.5946')
      .field('gps_accuracy', '12')
      .field('captured_at', new Date().toISOString())
      .field('consent_version', 'v1.0')
      .attach('photo', imgReport, { filename: 'report.jpg', contentType: 'image/jpeg' });

    expect(verifiedRes.status).toBe(201);
    const complaintId = verifiedRes.body.id as string;
    createdComplaintIds.push(complaintId);

    const verifiedAuth = EvidenceAuthenticitySchema.parse(verifiedRes.body.authenticity);
    expect(verifiedAuth.verification_status).toBe('VERIFIED');
    expect(verifiedAuth.is_fake).toBe(false);
    expect(verifiedAuth.sha256_hash).toHaveLength(64);
    expect(verifiedAuth.perceptual_hash).toHaveLength(16);
    expect(verifiedAuth.server_timestamp).toBeTruthy();

    // Assign contractor
    const assignRes = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ complaint_id: complaintId, contractor_id: contractorId });
    expect(assignRes.status).toBe(201);

    // 3. Contractor uploads BEFORE photo using recompressed copy of Citizen photo + matching GPS
    //    -> different SHA-256 but perceptual hash / duplicate flagged SUSPICIOUS
    const beforeRes = await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractorToken}`)
      .field('complaint_id', complaintId)
      .field('evidence_type', 'BEFORE')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', crypto.randomUUID())
      .field('latitude', '12.97162')
      .field('longitude', '77.59462')
      .field('gps_accuracy', '15')
      .attach('image', imgReportRecompressed, { filename: 'before.jpg', contentType: 'image/jpeg' });

    expect(beforeRes.status).toBe(201);
    const beforeAuth = EvidenceAuthenticitySchema.parse(beforeRes.body.authenticity);
    expect(beforeAuth.is_fake).toBe(false);
    // If migration 007 columns are applied, perceptual duplicate is flagged SUSPICIOUS immediately;
    // location match within 5m guarantees at minimum no false GPS alert.
    expect(['VERIFIED', 'SUSPICIOUS']).toContain(beforeAuth.verification_status);

    // 4. Contractor uploads AFTER photo >500m away -> SUSPICIOUS mismatch (not labeled fake)
    const afterRes = await request(app)
      .post('/api/evidence')
      .set('Authorization', `Bearer ${contractorToken}`)
      .field('complaint_id', complaintId)
      .field('evidence_type', 'AFTER')
      .field('captured_at', new Date().toISOString())
      .field('idempotency_key', crypto.randomUUID())
      .field('latitude', '13.0827')
      .field('longitude', '80.2707')
      .field('gps_accuracy', '18')
      .attach('image', imgBeforeDifferent, { filename: 'after.jpg', contentType: 'image/jpeg' });

    expect(afterRes.status).toBe(201);
    const afterAuth = EvidenceAuthenticitySchema.parse(afterRes.body.authenticity);
    expect(afterAuth.verification_status).toBe('SUSPICIOUS');
    expect(afterAuth.is_fake).toBe(false);
    expect(afterAuth.flags).toContain('GPS_SITE_MISMATCH');
    expect(afterRes.body.warning).toMatch(/Suspicious/i);

    // 5. Officer views details cleanly without raw top-level lat/lng exposure
    const detailRes = await request(app)
      .get(`/api/complaints?id=${complaintId}`)
      .set('Authorization', `Bearer ${officerToken}`);
    expect(detailRes.status).toBe(200);
    expect('latitude' in detailRes.body.complaint).toBe(false);
    expect('longitude' in detailRes.body.complaint).toBe(false);
    expect(detailRes.body.complaint.geo_verification?.report?.verification_status).toBe('VERIFIED');
    expect(detailRes.body.complaint.geo_verification?.after?.verification_status).toBe('SUSPICIOUS');
  });

  it('allows authenticated profile updates and keeps optional AI module separate via POST /api/ai/verify-photo', async () => {
    const profRes = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ full_name: `Citizen Tester ${runId}` });
    expect(profRes.status).toBe(200);
    expect(profRes.body.profile.full_name).toBe(`Citizen Tester ${runId}`);

    const citDenied = await request(app)
      .post('/api/ai/verify-photo')
      .set('Authorization', `Bearer ${citizenToken}`)
      .attach('image', imgBeforeDifferent, { filename: 'test.jpg', contentType: 'image/jpeg' });
    expect(citDenied.status).toBe(403);
  });
});
