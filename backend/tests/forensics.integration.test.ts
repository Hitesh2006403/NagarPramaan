import crypto from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import * as detectFakeMod from '../src/lib/gemini/detectFakeEvidence';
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

    // 3. Contractor uploads BEFORE photo using recompressed copy of Citizen's REPORT photo
    //    on the SAME complaint -> caught via perceptual hash (never auto-labeled fake)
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
    expect(beforeAuth.verification_status).toBe('SUSPICIOUS');
    expect(beforeAuth.flags).toContain('DUPLICATE_PERCEPTUAL_HASH');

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

    // 6. Verify contractor jobs list ALSO includes persistent geo_verification
    const ctrJobsRes = await request(app)
      .get('/api/contractor/jobs')
      .set('Authorization', `Bearer ${contractorToken}`);
    expect(ctrJobsRes.status).toBe(200);
    const matchedJob = (ctrJobsRes.body.jobs as Array<{ complaint_id: string; geo_verification?: { after?: { verification_status: string } } }>)
      .find((j) => j.complaint_id === complaintId);
    expect(matchedJob?.geo_verification?.after?.verification_status).toBe('SUSPICIOUS');
  }, 30_000);

  it('allows authenticated geo reverse lookup, profile updates, and keeps optional AI module separate', async () => {
    const geoRes = await request(app)
      .get('/api/geo/reverse?lat=12.9716&lng=77.5946')
      .set('Authorization', `Bearer ${citizenToken}`);
    expect(geoRes.status).toBe(200);
    expect(geoRes.body.geo_label).toContain('12.97160');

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

  it('rejects spoofed screen/GPS fake images and mismatched AFTER locations via live Gemini', async () => {
    const stampOverlaySvg = `<svg width='800' height='600' xmlns='http://www.w3.org/2000/svg'>
      <rect x='24' y='450' width='752' height='126' rx='18' fill='rgba(15,23,42,0.88)' stroke='#14b8a6' stroke-width='2'/>
      <text x='48' y='482' fill='#5eead4' font-size='15' font-family='monospace'>NAGARPRAMAAN · LIVE GEO-TAGGED EVIDENCE</text>
      <text x='48' y='512' fill='#ffffff' font-size='20' font-family='sans-serif'>Area: D'Souza Layout, Bengaluru</text>
      <text x='48' y='542' fill='#cbd5e1' font-size='14' font-family='monospace'>GPS: 12.971620, 77.594620 (±10 m)</text>
    </svg>`;
    const renderCamPhoto = async (sceneSvg: string) => {
      const blurredScene = await sharp(Buffer.from(sceneSvg))
        .blur(1.2)
        .png()
        .toBuffer();
      return sharp(blurredScene)
        .composite([{ input: Buffer.from(stampOverlaySvg), top: 0, left: 0 }])
        .jpeg({ quality: 84 })
        .toBuffer();
    };

    // 1. Spoofed screenshot / WhatsApp + third-party GPS Map Camera overlay -> rejected 422
    const fakeSvg = `<svg width='800' height='600' xmlns='http://www.w3.org/2000/svg'>
      <rect width='800' height='600' fill='#111'/>
      <rect x='40' y='30' width='720' height='540' rx='24' fill='#222' stroke='#555' stroke-width='10'/>
      <rect x='65' y='70' width='670' height='460' fill='#64748b'/>
      <text x='85' y='110' fill='#fff' font-size='20' font-family='sans-serif'>10:42 AM   WiFi   84%   WhatsApp Photo Viewer</text>
      <ellipse cx='400' cy='310' rx='130' ry='70' fill='#2b2b2b'/>
      <rect x='80' y='410' width='640' height='100' rx='8' fill='rgba(0,0,0,0.85)'/>
      <text x='100' y='445' fill='#facc15' font-size='22' font-family='sans-serif'>GPS Map Camera</text>
      <text x='100' y='480' fill='#ffffff' font-size='18' font-family='monospace'>Lat 28.6139, Long 77.2090 New Delhi</text>
    </svg>`;
    const fakeBuf = await sharp(Buffer.from(fakeSvg)).jpeg().toBuffer();

    const fakeReportRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizenToken}`)
      .set('x-enforce-ai-verification', 'true')
      .field('title', 'Fake pothole test')
      .field('description', 'Attempt uploading screen capture with third-party GPS stamp')
      .field('category', 'ROAD')
      .field('ward_id', wardId)
      .field('latitude', '12.9716')
      .field('longitude', '77.5946')
      .field('gps_accuracy', '12')
      .field('captured_at', new Date().toISOString())
      .field('consent_version', 'v1.0')
      .attach('photo', fakeBuf, { filename: 'fake.jpg', contentType: 'image/jpeg' });

    expect(fakeReportRes.status).toBe(422);
    expect(fakeReportRes.body.error).toMatch(/Fake-Image Detector/i);

    // 1b. Random / indoor webcam photo (bedroom curtain + person silhouette, non-civic) -> rejected 422
    const indoorRoomSvg = `<svg width='800' height='600' xmlns='http://www.w3.org/2000/svg'>
      <rect width='800' height='600' fill='#e2e8f0'/>
      <rect x='0' y='0' width='220' height='600' fill='#1e3a8a'/>
      <rect x='260' y='110' width='380' height='260' fill='#cbd5e1' stroke='#94a3b8' stroke-width='6'/>
      <circle cx='430' cy='340' r='85' fill='#1f2937'/>
      <ellipse cx='430' cy='500' rx='150' ry='110' fill='#334155'/>
    </svg>`;
    const indoorBuf = await renderCamPhoto(indoorRoomSvg);

    const indoorReportRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizenToken}`)
      .set('x-enforce-ai-verification', 'true')
      .field('title', 'Drainage blockage check')
      .field('description', 'Testing uploading an indoor room photo under drainage')
      .field('category', 'DRAINAGE')
      .field('ward_id', wardId)
      .field('latitude', '12.9716')
      .field('longitude', '77.5946')
      .field('gps_accuracy', '12')
      .field('captured_at', new Date().toISOString())
      .field('consent_version', 'v1.0')
      .attach('photo', indoorBuf, { filename: 'indoor.jpg', contentType: 'image/jpeg' });

    expect(indoorReportRes.status).toBe(422);
    expect(indoorReportRes.body.error).toMatch(/valid civic issue photo/i);

    // Stub single-image fake detector only for the synthetic pixel fixtures below
    // so live Gemini BEFORE/AFTER scene comparison runs deterministically through POST /api/evidence.
    const spy = vi
      .spyOn(detectFakeMod, 'detectFakeEvidenceWithGemini')
      .mockResolvedValue({
        model: 'gemini-3.5-flash-lite',
        result: {
          verdict: 'AUTHENTIC',
          fake_detected: false,
          is_civic_issue: true,
          confidence: 95,
          summary: 'Authentic road site fixture for comparison test.',
          flags: [],
          detected_overlay_text: null,
        },
      });

    try {
      // 2. Authentic textured civic road pothole + NagarPramaan card REPORT -> accepted 201
      const makeTexturedRoad = async (opts: { withPothole: boolean; shiftX: number; brownBrickDrain?: boolean }) => {
        const w = 640, h = 480;
        const raw = Buffer.alloc(w * h * 3);
        for (let y = 0; y < h; y += 1) {
          for (let x = 0; x < w; x += 1) {
            const idx = (y * w + x) * 3;
            const hash = ((x + opts.shiftX) * 374761393 + y * 668265263) ^ (x * y);
            const grain = (Math.abs(hash) % 36) - 18;
            let r = 82 + grain, g = 86 + grain, b = 92 + grain;
            if (opts.brownBrickDrain) {
              r = 128 + grain; g = 88 + grain; b = 64 + grain;
              if (y < 90) { r = 210 + (grain >> 2); g = 230 + (grain >> 2); b = 245 + (grain >> 2); }
              else if (y > 220 && y < 310) { r = 52 + grain; g = 68 + grain; b = 60 + grain; }
            } else {
              if (y < 75) { r = 165 + (grain >> 2); g = 200 + (grain >> 2); b = 235 + (grain >> 2); }
              else if (y < 95) { r = 175 + grain; g = 172 + grain; b = 165 + grain; }
              else {
                if (Math.abs(x - 110) < 12 && y > 130 && y < 350) {
                  r = 225 + (grain >> 1); g = 225 + (grain >> 1); b = 220 + (grain >> 1);
                }
                const dx = (x - (340 + opts.shiftX)) / 95;
                const dy = (y - 255) / 52;
                const dist = dx * dx + dy * dy + (Math.sin(x * 0.09) * Math.cos(y * 0.11)) * 0.18;
                if (dist < 1.0) {
                  if (opts.withPothole) {
                    const depth = (1 - dist) * 45;
                    r = Math.max(15, 42 - depth + grain);
                    g = Math.max(15, 38 - depth + grain);
                    b = Math.max(15, 34 - depth + grain);
                  } else {
                    r = 56 + grain; g = 60 + grain; b = 65 + grain;
                  }
                }
              }
            }
            raw[idx] = Math.min(255, Math.max(0, r));
            raw[idx + 1] = Math.min(255, Math.max(0, g));
            raw[idx + 2] = Math.min(255, Math.max(0, b));
          }
        }
        const roadStamp = `<svg width='640' height='480' xmlns='http://www.w3.org/2000/svg'>
          <rect x='16' y='370' width='608' height='94' rx='14' fill='rgba(11,18,34,0.88)' stroke='#14b8a6' stroke-width='2'/>
          <text x='36' y='398' fill='#5eead4' font-size='13' font-family='monospace'>NAGARPRAMAAN · LIVE GEO-TAGGED EVIDENCE</text>
          <text x='36' y='422' fill='#ffffff' font-size='16' font-family='sans-serif'>Area: D'Souza Layout, Bengaluru</text>
          <text x='36' y='446' fill='#cbd5e1' font-size='12' font-family='monospace'>GPS: 12.971610, 77.594610 (±11 m)</text>
        </svg>`;
        return sharp(raw, { raw: { width: w, height: h, channels: 3 } })
          .composite([{ input: Buffer.from(roadStamp), top: 0, left: 0 }])
          .jpeg({ quality: 86 })
          .toBuffer();
      };

      const validReportBuf = await makeTexturedRoad({ withPothole: true, shiftX: 0 });

      const validReportRes = await request(app)
        .post('/api/complaints')
        .set('Authorization', `Bearer ${citizenToken}`)
        .set('x-enforce-ai-verification', 'true')
        .field('title', 'Road pothole outside Ward Store 14')
        .field('description', 'Deep pothole outside orange shop 14 on main road')
        .field('category', 'ROAD')
        .field('ward_id', wardId)
        .field('latitude', '12.9716')
        .field('longitude', '77.5946')
        .field('gps_accuracy', '12')
        .field('captured_at', new Date().toISOString())
        .field('consent_version', 'v1.0')
        .attach('photo', validReportBuf, { filename: 'report-real.jpg', contentType: 'image/jpeg' });

      expect(validReportRes.status).toBe(201);
      const aiCompId = validReportRes.body.id as string;
      createdComplaintIds.push(aiCompId);

      const assignRes = await request(app)
        .post('/api/assignments')
        .set('Authorization', `Bearer ${officerToken}`)
        .send({ complaint_id: aiCompId, contractor_id: contractorId });
      expect(assignRes.status).toBe(201);

      // 3. Contractor uploads authentic BEFORE photo at site -> 201
      const beforeBuf = await makeTexturedRoad({ withPothole: true, shiftX: 16 });
      const bRes = await request(app)
        .post('/api/evidence')
        .set('Authorization', `Bearer ${contractorToken}`)
        .set('x-enforce-ai-verification', 'true')
        .field('complaint_id', aiCompId)
        .field('evidence_type', 'BEFORE')
        .field('captured_at', new Date().toISOString())
        .field('idempotency_key', crypto.randomUUID())
        .field('latitude', '12.97161')
        .field('longitude', '77.59461')
        .field('gps_accuracy', '11')
        .attach('image', beforeBuf, { filename: 'before-site.jpg', contentType: 'image/jpeg' });
      expect(bRes.status).toBe(201);

      // 4. Contractor tries to upload unrelated DIFFERENT location in AFTER -> rejected 422!
      const wrongAfterBuf = await makeTexturedRoad({ withPothole: false, shiftX: 0, brownBrickDrain: true });

      const wrongAfterRes = await request(app)
        .post('/api/evidence')
        .set('Authorization', `Bearer ${contractorToken}`)
        .set('x-enforce-ai-verification', 'true')
        .field('complaint_id', aiCompId)
        .field('evidence_type', 'AFTER')
        .field('captured_at', new Date().toISOString())
        .field('idempotency_key', crypto.randomUUID())
        .field('latitude', '12.97162')
        .field('longitude', '77.59462')
        .field('gps_accuracy', '10')
        .attach('image', wrongAfterBuf, { filename: 'wrong-after.jpg', contentType: 'image/jpeg' });

      expect(wrongAfterRes.status).toBe(422);
      expect(wrongAfterRes.body.error).toMatch(/does not match the BEFORE repair location/i);

      // 5. Contractor uploads SAME physical site repaired in AFTER -> accepted 201!
      const repairedAfterBuf = await makeTexturedRoad({ withPothole: false, shiftX: 12 });

      const sameAfterRes = await request(app)
        .post('/api/evidence')
        .set('Authorization', `Bearer ${contractorToken}`)
        .set('x-enforce-ai-verification', 'true')
        .field('complaint_id', aiCompId)
        .field('evidence_type', 'AFTER')
        .field('captured_at', new Date().toISOString())
        .field('idempotency_key', crypto.randomUUID())
        .field('latitude', '12.97162')
        .field('longitude', '77.59462')
        .field('gps_accuracy', '10')
        .attach('image', repairedAfterBuf, { filename: 'same-after.jpg', contentType: 'image/jpeg' });

      expect(sameAfterRes.status).toBe(201);
    } finally {
      spy.mockRestore();
    }
  }, 60_000);
});
