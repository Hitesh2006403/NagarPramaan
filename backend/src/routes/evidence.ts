import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { ComplaintStatus } from '../../types/enums';
import { applyTransition } from '../lib/audit/transition';
import {
  analyzeEvidenceAuthenticity,
  shouldEnforceAiVerification,
} from '../lib/forensics/analyzeEvidence';
import { computePerceptualHash } from '../lib/forensics/perceptualHash';
import {
  findDuplicateImageMatches,
  saveEvidenceAuthenticity,
} from '../lib/forensics/storeAuthenticity';
import { compareEvidenceImages } from '../lib/gemini/compareImages';
import { recalculateRatingsForComplaint } from '../lib/ratings/calculateRatings';
import { requireAuth, requireRole } from '../lib/permissions/auth';
import { getSupabaseAdminClient } from '../lib/supabase/admin';
import { parseWithSchema, sendError } from '../lib/validation/http';
import { singleImageUpload, validateImageBuffer } from '../lib/validation/image';

export const evidenceRouter = Router();

const evidenceBodySchema = z.object({
  complaint_id: z.string().uuid('complaint_id must be a valid UUID'),
  evidence_type: z.enum(['BEFORE', 'AFTER'], {
    errorMap: () => ({ message: 'evidence_type must be BEFORE or AFTER' }),
  }),
  captured_at: z.string().datetime({ offset: true, message: 'captured_at must be an ISO UTC timestamp' }),
  idempotency_key: z.string().uuid('idempotency_key must be a valid UUID'),
});

function sanitizeCoordinate(raw: unknown, min: number, max: number): number | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  const num = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(num) || num < min || num > max) {
    return null;
  }
  return num;
}

function sanitizeAccuracy(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  const num = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(num) || num < 0) {
    return null;
  }
  return num;
}

/**
 * POST /api/evidence (multipart, approved CONTRACTOR only)
 * Uploads live BEFORE or AFTER photo to private storage, computes server SHA-256,
 * enforces idempotency and duplicate-hash warnings, and transitions complaint status.
 */
evidenceRouter.post(
  '/evidence',
  requireAuth,
  requireRole(['CONTRACTOR']),
  singleImageUpload('image'),
  async (req: Request, res: Response) => {
    const parsedBody = parseWithSchema(evidenceBodySchema, req.body);
    if (!parsedBody.ok) {
      return sendError(res, 400, parsedBody.message);
    }

    const imageCheck = validateImageBuffer(req.file?.buffer);
    if (!imageCheck.ok) {
      return sendError(res, 400, imageCheck.message);
    }

    const { complaint_id, evidence_type, captured_at, idempotency_key } = parsedBody.data;
    const image = imageCheck.image;
    const { supabase, user, profile } = req.auth!;
    const admin = getSupabaseAdminClient();

    const latitude = sanitizeCoordinate(req.body?.latitude, -90, 90);
    const longitude = sanitizeCoordinate(req.body?.longitude, -180, 180);
    const gps_accuracy = sanitizeAccuracy(req.body?.gps_accuracy);

    try {
      // 1. Check complaint visibility via caller's RLS session (404 if not visible)
      const { data: complaint, error: compErr } = await supabase
        .from('complaints')
        .select('id, status, category, description, latitude, longitude')
        .eq('id', complaint_id)
        .maybeSingle();

      if (compErr) {
        console.error('[evidence/post] Complaint lookup error:', compErr.message);
        return sendError(res, 500, 'Failed to verify complaint');
      }

      if (!complaint) {
        return sendError(res, 404, 'Complaint not found');
      }

      // 2. Confirm caller is the newest assigned contractor (403 if not)
      const { data: newestAssign, error: assignErr } = await supabase
        .from('assignments')
        .select('contractor_id')
        .eq('complaint_id', complaint_id)
        .order('assigned_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (assignErr) {
        console.error('[evidence/post] Assignment lookup error:', assignErr.message);
        return sendError(res, 500, 'Failed to verify assignment');
      }

      if (!newestAssign || newestAssign.contractor_id !== user.id) {
        return sendError(res, 403, 'You are not the assigned contractor for this complaint');
      }

      // 3. Idempotency check BEFORE state check so safe retries always succeed cleanly
      const { data: existingIdem, error: idemErr } = await admin
        .from('evidence')
        .select('id, complaint_id, uploaded_by, evidence_type, image_hash')
        .eq('idempotency_key', idempotency_key)
        .maybeSingle();

      if (idemErr) {
        console.error('[evidence/post] Idempotency lookup error:', idemErr.message);
        return sendError(res, 500, 'Failed to verify idempotency key');
      }

      if (existingIdem) {
        if (
          existingIdem.uploaded_by === user.id &&
          existingIdem.complaint_id === complaint_id &&
          existingIdem.evidence_type === evidence_type
        ) {
          return res.status(200).json({
            id: existingIdem.id,
            image_hash: existingIdem.image_hash,
            status: complaint.status as ComplaintStatus,
          });
        }
        return sendError(
          res,
          409,
          'Idempotency key was already used for a different upload',
        );
      }

      // 4. Enforce allowed complaint states
      const currentStatus = complaint.status as ComplaintStatus;
      if (evidence_type === 'BEFORE') {
        if (
          currentStatus !== 'ASSIGNED' &&
          currentStatus !== 'REASSIGNED' &&
          currentStatus !== 'IN_PROGRESS'
        ) {
          return sendError(
            res,
            409,
            `BEFORE evidence cannot be uploaded while status is ${currentStatus}`,
          );
        }
      } else if (currentStatus !== 'IN_PROGRESS') {
        const msg =
          currentStatus === 'ASSIGNED' || currentStatus === 'REASSIGNED'
            ? 'Upload BEFORE evidence before uploading AFTER evidence'
            : `AFTER evidence cannot be uploaded while status is ${currentStatus}`;
        return sendError(res, 409, msg);
      }

      // 5. Check duplicate SHA-256 & perceptual hashes and prior BEFORE reference
      const serverTimestampIso = new Date().toISOString();
      const perceptualHash = await computePerceptualHash(image.buffer);

      const [sameCompDupRes, dupMatches, priorBeforeRes] = await Promise.all([
        supabase
          .from('evidence')
          .select('id')
          .eq('complaint_id', complaint_id)
          .eq('image_hash', image.sha256)
          .limit(1),
        // Check BOTH prior complaints and prior evidence on the same complaint
        // (prevents contractors from reusing citizen REPORT or their own BEFORE photo)
        findDuplicateImageMatches({
          sha256Hash: image.sha256,
          perceptualHash,
        }),
        evidence_type === 'AFTER'
          ? supabase
              .from('evidence')
              .select('latitude, longitude, image_path')
              .eq('complaint_id', complaint_id)
              .eq('evidence_type', 'BEFORE')
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);

      if (sameCompDupRes.error) {
        console.error('[evidence/post] Duplicate hash check error:', sameCompDupRes.error.message);
        return sendError(res, 500, 'Failed to verify image hash');
      }

      const duplicateSameComplaint = Boolean(
        sameCompDupRes.data && sameCompDupRes.data.length > 0,
      );

      const enforceAi = shouldEnforceAiVerification(req.header('x-enforce-ai-verification'));
      const forensicsResult = await analyzeEvidenceAuthenticity({
        buffer: image.buffer,
        mimeType: image.mimeType,
        evidenceType: evidence_type,
        category: complaint.category,
        sha256Hash: image.sha256,
        perceptualHash,
        submittedLat: latitude,
        submittedLng: longitude,
        submittedAccuracy: gps_accuracy,
        capturedAtIso: captured_at,
        serverTimestampIso,
        referenceReportLat:
          typeof complaint.latitude === 'number' ? complaint.latitude : null,
        referenceReportLng:
          typeof complaint.longitude === 'number' ? complaint.longitude : null,
        referenceBeforeLat:
          typeof priorBeforeRes.data?.latitude === 'number'
            ? priorBeforeRes.data.latitude
            : null,
        referenceBeforeLng:
          typeof priorBeforeRes.data?.longitude === 'number'
            ? priorBeforeRes.data.longitude
            : null,
        duplicateSha256Match: duplicateSameComplaint || dupMatches.sha256Match,
        duplicatePerceptualMatchDistance: dupMatches.perceptualMatchDistance,
        runAiAnalyzer: enforceAi,
      });

      if (enforceAi && forensicsResult.authenticity.is_fake) {
        return res.status(422).json({
          error: `${evidence_type} photo rejected by AI Fake-Image Detector: ${forensicsResult.authenticity.summary}`,
          authenticity: forensicsResult.authenticity,
        });
      }

      if (enforceAi && !forensicsResult.isCivicIssue) {
        return res.status(422).json({
          error:
            'Please capture a valid civic issue photo (road, drainage, footpath, streetlight, or public infrastructure). Random, indoor, or unrelated photos are not accepted.',
          authenticity: forensicsResult.authenticity,
        });
      }

      if (enforceAi && evidence_type === 'AFTER') {
        let refPath = priorBeforeRes.data?.image_path ?? null;
        if (!refPath) {
          const { data: reportRef } = await supabase
            .from('evidence')
            .select('image_path')
            .eq('complaint_id', complaint_id)
            .eq('evidence_type', 'REPORT')
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();
          refPath = reportRef?.image_path ?? null;
        }

        if (refPath) {
          const { data: refBlob, error: refDownloadErr } = await admin.storage
            .from('evidence')
            .download(refPath);

          if (refDownloadErr || !refBlob) {
            return sendError(
              res,
              500,
              'Could not load BEFORE reference image to verify AFTER completion site.',
            );
          }

          const refBuffer = Buffer.from(await refBlob.arrayBuffer());
          const refMime = refPath.toLowerCase().endsWith('.png')
            ? 'image/png'
            : refPath.toLowerCase().endsWith('.webp')
              ? 'image/webp'
              : refBlob.type && refBlob.type.startsWith('image/')
                ? refBlob.type
                : 'image/jpeg';

          let siteCheck;
          try {
            siteCheck = await compareEvidenceImages({
              beforeBytes: refBuffer,
              beforeMimeType: refMime,
              afterBytes: image.buffer,
              afterMimeType: image.mimeType,
              category: complaint.category,
              description: complaint.description ?? '',
            });
          } catch (cmpErr) {
            const msg = cmpErr instanceof Error ? cmpErr.message : String(cmpErr);
            if (/503|429|UNAVAILABLE|fetch failed/i.test(msg)) {
              await new Promise((r) => setTimeout(r, 800));
              siteCheck = await compareEvidenceImages({
                beforeBytes: refBuffer,
                beforeMimeType: refMime,
                afterBytes: image.buffer,
                afterMimeType: image.mimeType,
                category: complaint.category,
                description: complaint.description ?? '',
              });
            } else {
              throw cmpErr;
            }
          }

          if (siteCheck.result.same_location_confidence === 'LOW') {
            return res.status(422).json({
              error: `AFTER photo rejected: uploaded image does not match the BEFORE repair location or scene (${siteCheck.result.reason}). Please upload a photo from the same spot.`,
              authenticity: {
                ...forensicsResult.authenticity,
                verification_status: 'SUSPICIOUS',
                verdict: 'SUSPICIOUS',
                flags: Array.from(
                  new Set([
                    ...forensicsResult.authenticity.flags,
                    'SCENE_MISMATCH_BEFORE_AFTER',
                  ]),
                ),
              },
            });
          }
        }
      }

      const warnings: string[] = [];
      if (duplicateSameComplaint) {
        warnings.push('This image matches a photo already uploaded for this complaint.');
      }
      if (forensicsResult.authenticity.verification_status === 'SUSPICIOUS') {
        warnings.push(
          `Verification Alert (Suspicious): ${forensicsResult.authenticity.summary}`,
        );
      }
      const combinedWarning = warnings.length > 0 ? warnings.join(' ') : undefined;

      // 6. Upload photo through caller's session so Storage RLS applies
      const storagePath = `complaints/${complaint_id}/${evidence_type}/${crypto.randomUUID()}.${image.ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('evidence')
        .upload(storagePath, image.buffer, {
          contentType: image.mimeType,
          upsert: false,
        });

      if (uploadErr) {
        console.error('[evidence/post] Storage upload error:', uploadErr.message);
        return sendError(res, 500, 'Failed to store evidence photo');
      }

      // 7. Insert evidence row through caller's session
      const { data: insertedEv, error: insertErr } = await supabase
        .from('evidence')
        .insert({
          complaint_id,
          uploaded_by: user.id,
          evidence_type,
          image_path: storagePath,
          image_hash: image.sha256,
          latitude,
          longitude,
          gps_accuracy,
          captured_at,
          idempotency_key,
        })
        .select('id, image_hash')
        .single();

      if (insertErr) {
        // Clean up uploaded file if DB insert failed
        await admin.storage.from('evidence').remove([storagePath]);

        // Handle concurrent race on unique idempotency_key (23505)
        if (insertErr.code === '23505') {
          const { data: raceRow } = await admin
            .from('evidence')
            .select('id, complaint_id, uploaded_by, evidence_type, image_hash')
            .eq('idempotency_key', idempotency_key)
            .maybeSingle();

          if (
            raceRow &&
            raceRow.uploaded_by === user.id &&
            raceRow.complaint_id === complaint_id &&
            raceRow.evidence_type === evidence_type
          ) {
            const { data: latestComp } = await admin
              .from('complaints')
              .select('status')
              .eq('id', complaint_id)
              .single();

            return res.status(200).json({
              id: raceRow.id,
              image_hash: raceRow.image_hash,
              status: (latestComp?.status ?? currentStatus) as ComplaintStatus,
            });
          }
          return sendError(
            res,
            409,
            'Idempotency key was already used for a different upload',
          );
        }

        console.error('[evidence/post] Evidence insert error:', insertErr.message);
        return sendError(res, 500, 'Failed to record evidence');
      }

      await saveEvidenceAuthenticity({
        complaintId: complaint_id,
        evidenceId: insertedEv.id,
        evidenceType: evidence_type,
        authenticity: forensicsResult.authenticity,
        exifSummary: forensicsResult.exifSummary,
      });

      // 8. Transition status + record audit event via shared helper
      const transition =
        evidence_type === 'BEFORE'
          ? await applyTransition({
              complaintId: complaint_id,
              allowedFrom: ['ASSIGNED', 'REASSIGNED', 'IN_PROGRESS'],
              steps: [
                currentStatus === 'IN_PROGRESS'
                  ? { action: 'EVIDENCE_BEFORE_SUBMITTED' }
                  : { toStatus: 'IN_PROGRESS', action: 'EVIDENCE_BEFORE_SUBMITTED' },
              ],
              actor: { id: user.id, role: profile.role },
              details: {
                evidence_id: insertedEv.id,
                evidence_type,
                image_hash: insertedEv.image_hash,
                perceptual_hash: perceptualHash,
                server_timestamp: serverTimestampIso,
                verification_status: forensicsResult.authenticity.verification_status,
                authenticity_flags: forensicsResult.authenticity.flags,
                distance_from_report_m: forensicsResult.distanceFromReportMeters,
              },
            })
          : await applyTransition({
              complaintId: complaint_id,
              allowedFrom: ['IN_PROGRESS'],
              steps: [
                { toStatus: 'EVIDENCE_SUBMITTED', action: 'EVIDENCE_AFTER_SUBMITTED' },
              ],
              actor: { id: user.id, role: profile.role },
              details: {
                evidence_id: insertedEv.id,
                evidence_type,
                image_hash: insertedEv.image_hash,
                perceptual_hash: perceptualHash,
                server_timestamp: serverTimestampIso,
                verification_status: forensicsResult.authenticity.verification_status,
                authenticity_flags: forensicsResult.authenticity.flags,
                distance_from_report_m: forensicsResult.distanceFromReportMeters,
              },
            });

      if (!transition.ok) {
        await admin.from('evidence').delete().eq('id', insertedEv.id);
        await admin.storage.from('evidence').remove([storagePath]);
        return sendError(
          res,
          transition.statusCode === 404 ? 404 : transition.statusCode === 409 ? 409 : 500,
          transition.error,
        );
      }

      if (evidence_type === 'AFTER') {
        await recalculateRatingsForComplaint(complaint_id).catch((err) => {
          console.warn('[evidence/post] Rating refresh failed:', err);
        });
      }

      return res.status(201).json({
        id: insertedEv.id,
        image_hash: insertedEv.image_hash,
        status: transition.status,
        ...(combinedWarning ? { warning: combinedWarning } : {}),
        authenticity: forensicsResult.authenticity,
      });
    } catch (err) {
      console.error('[evidence/post] Unexpected error:', err);
      return sendError(res, 500, 'Failed to upload evidence');
    }
  },
);
