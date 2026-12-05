import crypto from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { getSupabaseAdminClient } from '../src/lib/supabase/admin';
import { createSupabaseAnonClient } from '../src/lib/supabase/client';

const app = createApp();
const admin = getSupabaseAdminClient();
const password = `Kn!${crypto.randomBytes(12).toString('hex')}`;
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

describe('Kannada Regional Language & Spoken Complaint E2E', () => {
  let wardId: string;
  let citizenId: string;
  let citizenToken: string;

  beforeAll(async () => {
    const { data: ward, error: wErr } = await admin
      .from('wards')
      .insert({
        name: `Kannada Ward ${runId}`,
        center_lat: 12.8211,
        center_lng: 77.6811,
        radius_m: 3000,
        keywords: ['Jayanagar', 'KannadaZone'],
      })
      .select('id')
      .single();
    if (wErr || !ward) throw wErr ?? new Error('ward failed');
    wardId = ward.id;
    createdWardIds.push(wardId);

    const email = `kn-cit-${runId}@example.com`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'Kannada Citizen' },
    });
    if (error || !data.user) throw error ?? new Error('user failed');
    citizenId = data.user.id;
    createdUserIds.push(citizenId);

    const anon = createSupabaseAnonClient();
    const { data: sess, error: sErr } = await anon.auth.signInWithPassword({
      email,
      password,
    });
    if (sErr || !sess.session) throw sErr ?? new Error('signin failed');
    citizenToken = sess.session.access_token;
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

  it('requires auth (401) and rejects empty transcripts (400)', async () => {
    const unauth = await request(app)
      .post('/api/complaints/voice-parse')
      .send({ transcript: 'ರಸ್ತೆ ಗುಂಡಿ ಇದೆ' });
    expect(unauth.status).toBe(401);

    const invalid = await request(app)
      .post('/api/complaints/voice-parse')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ transcript: 'a' });
    expect(invalid.status).toBe(400);
  });

  it('converts spoken Kannada transcripts into structured ROAD/DRAINAGE/STREETLIGHT/FOOTPATH complaint records with Kannada speech confirmation', async () => {
    const roadRes = await request(app)
      .post('/api/complaints/voice-parse')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        transcript: 'ಇಂದಿರಾನಗರ ಬಸ್ ನಿಲ್ದಾಣದ ಹತ್ತಿರ ರಸ್ತೆಯಲ್ಲಿ ದೊಡ್ಡ ಗುಂಡಿ ಇದೆ',
        preferred_lang: 'kn',
      });
    expect(roadRes.status).toBe(200);
    expect(roadRes.body.detected_language).toBe('kn');
    expect(roadRes.body.category).toBe('ROAD');
    expect(roadRes.body.suggested_department).toBe('PWD');
    expect(roadRes.body.title_kn).toContain('ರಸ್ತೆ');
    expect(roadRes.body.spoken_confirmation_kn).toContain('ಲೋಕೋಪಯೋಗಿ ಇಲಾಖೆ');

    const drainRes = await request(app)
      .post('/api/complaints/voice-parse')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        transcript: 'ಮಲ್ಲೇಶ್ವರಂ 8ನೇ ಕ್ರಾಸ್ ಬಳಿ ಚರಂಡಿ ಉಕ್ಕಿ ಕೊಳಚೆ ನೀರು ಹರಿಯುತ್ತಿದೆ',
      });
    expect(drainRes.status).toBe(200);
    expect(drainRes.body.category).toBe('DRAINAGE');
    expect(drainRes.body.suggested_department).toBe('BWSSB');

    const lightRes = await request(app)
      .post('/api/complaints/voice-parse')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        transcript: 'ಉದ್ಯಾನವನದ ಮುಂದೆ ಬೀದಿ ದೀಪ ಉರಿಯುತ್ತಿಲ್ಲ ಮತ್ತು ವಿದ್ಯುತ್ ತಂತಿ ತುಂಡಾಗಿದೆ',
      });
    expect(lightRes.status).toBe(200);
    expect(lightRes.body.category).toBe('STREETLIGHT');
    expect(lightRes.body.suggested_department).toBe('ELECTRICAL');

    const pathRes = await request(app)
      .post('/api/complaints/voice-parse')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        transcript: 'ಶಾಲೆಯ ಹತ್ತಿರ ಪಾದಚಾರಿ ಮಾರ್ಗದ ಕಲ್ಲುಗಳು ಮುರಿದಿವೆ',
      });
    expect(pathRes.status).toBe(200);
    expect(pathRes.body.category).toBe('FOOTPATH');
    expect(pathRes.body.suggested_department).toBe('MUNICIPAL');
  });

  it('submits a structured Kannada voice-generated complaint into Supabase with correct category, department & GPS ward', async () => {
    const parsedRes = await request(app)
      .post('/api/complaints/voice-parse')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        transcript: 'ಜಯನಗರ ಬಸ್ ನಿಲ್ದಾಣದ ಹತ್ತಿರ ಮುಖ್ಯ ರಸ್ತೆಯಲ್ಲಿ ದೊಡ್ಡ ಗುಂಡಿ ಬಿದ್ದಿದೆ',
        preferred_lang: 'kn',
      });
    expect(parsedRes.status).toBe(200);

    const img = await makeRoadJpeg(55);
    const createRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizenToken}`)
      .field('title', parsedRes.body.title_kn)
      .field('description', parsedRes.body.description_kn)
      .field('category', 'AUTO')
      .field('latitude', '12.8212')
      .field('longitude', '77.6812')
      .field('gps_accuracy', '10')
      .field('consent_version', 'v1.0')
      .attach('photo', img, { filename: 'kn-road.jpg', contentType: 'image/jpeg' });

    expect(createRes.status).toBe(201);
    expect(createRes.body.category).toBe('ROAD');
    expect(createRes.body.department).toBe('PWD');
    expect(createRes.body.ward_id).toBe(wardId);
    createdComplaintIds.push(createRes.body.id);

    const getRes = await request(app)
      .get(`/api/complaints?id=${createRes.body.id}`)
      .set('Authorization', `Bearer ${citizenToken}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.complaint.title).toContain('ರಸ್ತೆ');
  }, 20_000);
});
