import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  CreateComplaintInputSchema,
  KannadaVoiceParseInputSchema,
} from '../../types/api';
import type { ComplaintCategory } from '../../types/enums';
import { applyTransition } from '../lib/audit/transition';
import {
  buildComplaintItems,
  type ComplaintRow,
} from '../lib/complaints/buildComplaintItems';
import {
  analyzeEvidenceAuthenticity,
  shouldEnforceAiVerification,
} from '../lib/forensics/analyzeEvidence';
import { computePerceptualHash } from '../lib/forensics/perceptualHash';
import {
  findDuplicateImageMatches,
  saveEvidenceAuthenticity,
} from '../lib/forensics/storeAuthenticity';
import { classifyComplaintIssue } from '../lib/gemini/classifyIssue';
import { parseKannadaVoiceComplaint } from '../lib/gemini/parseKannadaVoice';
import { updateCitizenLastLocation } from '../lib/notifications/nearbyVerification';
import { resolveDepartmentFromCategory } from '../lib/routing/departmentMapper';
import { resolveWardFromLocation } from '../lib/routing/wardResolver';
import { requireAuth, requireRole } from '../lib/permissions/auth';
import { getSupabaseAdminClient } from '../lib/supabase/admin';
import { parseWithSchema, sendError } from '../lib/validation/http';
import { singleImageUpload, validateImageBuffer } from '../lib/validation/image';

export const complaintsRouter = Router();

const CONSENT_PURPOSE = 'CIVIC_COMPLAINT_VERIFICATION';
const uuidSchema = z.string().uuid();

/**
 * POST /api/complaints (multipart, CITIZEN only)
 * Creates a complaint with status SUBMITTED, uploads the REPORT photo to the
 * private evidence bucket, records evidence + consent rows, and logs the first
 * audit event. Rolls back on failure after complaint insert.
 */
complaintsRouter.post(
  '/complaints',
  requireAuth,
  requireRole(['CITIZEN']),
  singleImageUpload('photo'),
  async (req: Request, res: Response) => {
    const parsedBody = parseWithSchema(CreateComplaintInputSchema, req.body);
    if (!parsedBody.ok) {
      return sendError(res, 400, parsedBody.message);
    }

    const imageCheck = validateImageBuffer(req.file?.buffer);
    if (!imageCheck.ok) {
      return sendError(res, 400, imageCheck.message);
    }

    const { supabase, user, profile } = req.auth!;
    const input = parsedBody.data;
    const image = imageCheck.image;

    let createdComplaintId: string | null = null;
    let uploadedStoragePath: string | null = null;

    try {
      const serverTimestampIso = new Date().toISOString();
      const capturedAtIso = input.captured_at ?? serverTimestampIso;
      const submittedLat = input.latitude ?? null;
      const submittedLng = input.longitude ?? null;
      const submittedAccuracy = input.gps_accuracy ?? null;

      const perceptualHash = await computePerceptualHash(image.buffer);
      const dupMatches = await findDuplicateImageMatches({
        sha256Hash: image.sha256,
        perceptualHash,
      });

      const enforceAi = shouldEnforceAiVerification(req.header('x-enforce-ai-verification'));
      const wantsAiClassify = enforceAi || req.body?.ai_classify === 'true';
      const rawCat = (
        input.category && input.category !== 'AUTO' ? input.category : undefined
      ) as ComplaintCategory | undefined;

      const [forensicsResult, classificationResult] = await Promise.all([
        analyzeEvidenceAuthenticity({
          buffer: image.buffer,
          mimeType: image.mimeType,
          evidenceType: 'REPORT',
          category: rawCat,
          sha256Hash: image.sha256,
          perceptualHash,
          submittedLat,
          submittedLng,
          submittedAccuracy,
          capturedAtIso,
          serverTimestampIso,
          captureSource: input.capture_source ?? null,
          duplicateSha256Match: dupMatches.sha256Match,
          duplicatePerceptualMatchDistance: dupMatches.perceptualMatchDistance,
          runAiAnalyzer: enforceAi,
        }),
        classifyComplaintIssue({
          imageBytes: image.buffer,
          mimeType: image.mimeType,
          title: input.title,
          description: input.description,
          fallbackCategory: rawCat,
          useAi: wantsAiClassify,
        }),
      ]);

      if (enforceAi && forensicsResult.aiUnavailable) {
        return sendError(
          res,
          500,
          'Photo verification service is temporarily unavailable. Please try submitting again.',
        );
      }

      if (enforceAi && forensicsResult.authenticity.is_fake) {
        return res.status(422).json({
          error: `Photo rejected by AI Fake-Image Detector: ${forensicsResult.authenticity.summary}`,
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

      // Resolve ward via boundary polygon / centroid radius / keyword / fallback
      const wardResolution = await resolveWardFromLocation({
        latitude: submittedLat,
        longitude: submittedLng,
        areaName: forensicsResult.authenticity.area_name ?? null,
        providedWardId: input.ward_id ?? null,
      });

      const deptResolution = resolveDepartmentFromCategory({
        category: classificationResult.category,
        confidence: classificationResult.confidence,
        wardUncertain: wardResolution.uncertain,
      });

      const effectiveCategory =
        classificationResult.category !== 'UNCERTAIN' &&
        classificationResult.confidence >= 60
          ? classificationResult.category
          : rawCat ?? 'FOOTPATH';

      const aiPredictedCategory =
        classificationResult.category !== 'UNCERTAIN'
          ? classificationResult.category
          : null;

      const slaDeadlineIso = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();

      // 1. Insert complaint through caller's RLS session
      const { data: complaint, error: insertErr } = await supabase
        .from('complaints')
        .insert({
          citizen_id: user.id,
          title: input.title,
          description: input.description,
          category: effectiveCategory,
          ward_id: wardResolution.wardId,
          latitude: submittedLat,
          longitude: submittedLng,
          status: 'SUBMITTED',
          department: deptResolution.department,
          ai_predicted_category: aiPredictedCategory,
          ai_category_confidence: Math.round(classificationResult.confidence),
          ai_classification_reason: `${classificationResult.reason} ${wardResolution.reason}`.trim(),
          needs_manual_review: deptResolution.needsManualReview,
          priority: 'LOW',
          vote_count: 0,
          sla_deadline_at: slaDeadlineIso,
        })
        .select('id, status, category, department, ward_id, needs_manual_review, priority, vote_count')
        .single();

      if (insertErr || !complaint) {
        console.error('[complaints/post] Insert failed:', insertErr?.message);
        return sendError(res, 400, 'Could not create complaint (verify ward_id)');
      }

      createdComplaintId = complaint.id;
      const storagePath = `complaints/${complaint.id}/REPORT/${crypto.randomUUID()}.${image.ext}`;

      // 2. Upload photo through caller's session so storage RLS applies
      const { error: uploadErr } = await supabase.storage
        .from('evidence')
        .upload(storagePath, image.buffer, {
          contentType: image.mimeType,
          upsert: false,
        });

      if (uploadErr) {
        throw new Error(`Storage upload failed: ${uploadErr.message}`);
      }
      uploadedStoragePath = storagePath;

      // 3. Insert REPORT evidence row & consent record
      const { data: insertedEv, error: evErr } = await supabase
        .from('evidence')
        .insert({
          complaint_id: complaint.id,
          uploaded_by: user.id,
          evidence_type: 'REPORT',
          image_path: storagePath,
          image_hash: image.sha256,
          latitude: submittedLat,
          longitude: submittedLng,
          gps_accuracy: submittedAccuracy,
          captured_at: capturedAtIso,
          idempotency_key: crypto.randomUUID(),
        })
        .select('id')
        .single();

      if (evErr || !insertedEv) {
        throw new Error(`Evidence insert failed: ${evErr?.message}`);
      }

      await saveEvidenceAuthenticity({
        complaintId: complaint.id,
        evidenceId: insertedEv.id,
        evidenceType: 'REPORT',
        authenticity: forensicsResult.authenticity,
        exifSummary: forensicsResult.exifSummary,
      });

      const { error: consentErr } = await supabase.from('consent_records').insert({
        user_id: user.id,
        purpose: CONSENT_PURPOSE,
        version: input.consent_version,
      });

      if (consentErr) {
        throw new Error(`Consent record insert failed: ${consentErr.message}`);
      }

      const admin = getSupabaseAdminClient();
      await admin.from('complaint_department_history').insert({
        complaint_id: complaint.id,
        previous_category: null,
        new_category: effectiveCategory,
        previous_department: null,
        new_department: deptResolution.department,
        previous_ward_id: null,
        new_ward_id: wardResolution.wardId,
        changed_by: user.id,
        actor_role: 'SYSTEM',
        reason: `${deptResolution.reason} (${wardResolution.reason})`,
        is_ai_auto: wantsAiClassify,
      });

      // 4. Record initial audit event without changing status
      const transition = await applyTransition({
        complaintId: complaint.id,
        allowedFrom: ['SUBMITTED'],
        steps: [{ action: 'COMPLAINT_SUBMITTED' }],
        actor: { id: user.id, role: profile.role },
        details: {
          category: effectiveCategory,
          department: deptResolution.department,
          ward_id: wardResolution.wardId,
          ward_match_source: wardResolution.matchSource,
          needs_manual_review: deptResolution.needsManualReview,
          ai_confidence: classificationResult.confidence,
          image_hash: image.sha256,
          perceptual_hash: perceptualHash,
          server_timestamp: serverTimestampIso,
          verification_status: forensicsResult.authenticity.verification_status,
          authenticity_flags: forensicsResult.authenticity.flags,
          has_gps: forensicsResult.authenticity.has_gps,
          consent_version: input.consent_version,
        },
      });

      if (!transition.ok) {
        throw new Error(`Audit transition failed: ${transition.error}`);
      }

      await updateCitizenLastLocation(user.id, submittedLat, submittedLng).catch(() => {});

      return res.status(201).json({
        id: complaint.id,
        status: 'SUBMITTED' as const,
        category: complaint.category,
        department: complaint.department,
        ward_id: complaint.ward_id,
        needs_manual_review: complaint.needs_manual_review,
        priority: complaint.priority,
        vote_count: complaint.vote_count,
        authenticity: forensicsResult.authenticity,
      });
    } catch (err) {
      console.error('[complaints/post] Rolling back half-created complaint:', err);

      if (createdComplaintId) {
        const admin = getSupabaseAdminClient();
        if (uploadedStoragePath) {
          await admin.storage.from('evidence').remove([uploadedStoragePath]);
        }
        await admin.from('complaints').delete().eq('id', createdComplaintId);
      }

      return sendError(res, 500, 'Failed to submit complaint');
    }
  },
);

/**
 * GET /api/complaints (?id= optional)
 * Relies strictly on Postgres RLS via the caller's Supabase session.
 * - Without id: returns { complaints: ComplaintItem[] }
 * - With id: returns { complaint: ComplaintItem } or 404 if missing/hidden.
 */
complaintsRouter.get(
  '/complaints',
  requireAuth,
  async (req: Request, res: Response) => {
    const rawId = typeof req.query.id === 'string' ? req.query.id.trim() : '';

    try {
      const { supabase } = req.auth!;

      if (rawId) {
        const validId = uuidSchema.safeParse(rawId);
        if (!validId.success) {
          return sendError(res, 404, 'Complaint not found');
        }

        const { data, error } = await supabase
          .from('complaints')
          .select(
            'id, title, description, category, ward_id, status, created_at, department, ai_predicted_category, ai_category_confidence, ai_classification_reason, needs_manual_review, priority, vote_count, last_voted_at, sla_deadline_at, resolved_at',
          )
          .eq('id', validId.data)
          .maybeSingle();

        if (error) {
          console.error('[complaints/get] Detail query failed:', error.message);
          return sendError(res, 500, 'Failed to load complaint');
        }

        if (!data) {
          return sendError(res, 404, 'Complaint not found');
        }

        const [item] = await buildComplaintItems(supabase, [data as ComplaintRow]);
        return res.status(200).json({ complaint: item });
      }

      const { data, error } = await supabase
        .from('complaints')
        .select(
          'id, title, description, category, ward_id, status, created_at, department, ai_predicted_category, ai_category_confidence, ai_classification_reason, needs_manual_review, priority, vote_count, last_voted_at, sla_deadline_at, resolved_at',
        )
        .order('created_at', { ascending: false });

      if (error) {
        console.error('[complaints/get] List query failed:', error.message);
        return sendError(res, 500, 'Failed to load complaints');
      }

      const items = await buildComplaintItems(supabase, (data ?? []) as ComplaintRow[]);
      return res.status(200).json({ complaints: items });
    } catch (err) {
      console.error('[complaints/get] Unexpected error:', err);
      return sendError(res, 500, 'Failed to load complaints');
    }
  },
);

/**
 * POST /api/complaints/voice-parse (authenticated)
 * Converts spoken Kannada/mixed civic complaints (transcript or recorded audio)
 * into a structured bilingual complaint record & Kannada voice confirmation.
 */
complaintsRouter.post(
  '/complaints/voice-parse',
  requireAuth,
  async (req: Request, res: Response) => {
    const parsed = parseWithSchema(KannadaVoiceParseInputSchema, req.body);
    if (!parsed.ok) {
      return sendError(res, 400, parsed.message);
    }

    try {
      const useAi = process.env.NODE_ENV !== 'test';
      const result = await parseKannadaVoiceComplaint({
        transcript: parsed.data.transcript,
        audioBase64: parsed.data.audio_base64,
        mimeType: parsed.data.mime_type,
        useAi,
      });

      return res.status(200).json(result);
    } catch (err) {
      console.error('[complaints/voice-parse] Unexpected error:', err);
      return sendError(res, 500, 'Unable to process Kannada voice complaint right now.');
    }
  },
);
