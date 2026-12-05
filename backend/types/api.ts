import { z } from 'zod';
import {
  AiOutcomeSchema,
  AuthenticityVerdictSchema,
  CitizenResponseInputSchema,
  CitizenResponseStateSchema,
  ComplaintCategorySchema,
  ComplaintPrioritySchema,
  ComplaintStatusSchema,
  DepartmentSchema,
  EvidenceTypeSchema,
  OfficerDecisionSchema,
  RoleSchema,
  VerificationStatusSchema,
} from './enums';

export * from './enums';

/**
 * Shared Zod schemas & inferred TypeScript types for NagarPramaan API.
 * Browser-safe: imports only Zod and ./enums (no server modules).
 */

const isoTimestampSchema = z.string().datetime({ offset: true }).or(z.string().min(1));

// Accepts uppercase ('ROAD') or frontend Title Case ('Road') and normalizes to uppercase DB value.
export const NormalizedComplaintCategorySchema = z
  .string()
  .trim()
  .transform((val) => val.toUpperCase())
  .pipe(ComplaintCategorySchema);

// ============================================================================
// Core shapes (Section 3 of shared/API_CONTRACT.md)
// ============================================================================

export const AiAssessmentSchema = z.object({
  id: z.string(),
  complaint_id: z.string(),
  outcome: AiOutcomeSchema,
  reason: z.string(),
  same_location_confidence: z.enum(['LOW', 'MEDIUM', 'HIGH']),
  image_quality: z.object({
    before: z.enum(['GOOD', 'POOR']),
    after: z.enum(['GOOD', 'POOR']),
  }),
  limitations: z.array(z.string()),
  severity: z.enum(['SMALL', 'MEDIUM', 'SEVERE']).nullable(),
  requires_human_review: z.literal(true),
  model: z.string(),
  created_at: isoTimestampSchema,
  before_photo_url: z.string(),
  after_photo_url: z.string(),
});
export type AiAssessment = z.infer<typeof AiAssessmentSchema>;

export const TimelineEntrySchema = z.object({
  step: z.string(),
  status: z.enum(['DONE', 'CURRENT', 'PENDING']),
  at: isoTimestampSchema.optional(),
});
export type TimelineEntry = z.infer<typeof TimelineEntrySchema>;

export const LatestDecisionSchema = z.object({
  decision: OfficerDecisionSchema,
  reason: z.string(),
  created_at: isoTimestampSchema,
});
export type LatestDecision = z.infer<typeof LatestDecisionSchema>;

export const EvidenceAuthenticitySchema = z.object({
  verification_status: VerificationStatusSchema.optional(),
  verdict: AuthenticityVerdictSchema,
  confidence: z.number(),
  is_fake: z.boolean(),
  flags: z.array(z.string()),
  reasons: z.array(z.string()),
  summary: z.string(),
  has_gps: z.boolean(),
  area_name: z.string().nullable().optional(),
  geo_label: z.string().nullable().optional(),
  gps_accuracy: z.number().nullable().optional(),
  distance_from_report_m: z.number().nullable().optional(),
  sha256_hash: z.string().nullable().optional(),
  perceptual_hash: z.string().nullable().optional(),
  captured_at: isoTimestampSchema.optional(),
  server_timestamp: isoTimestampSchema.optional(),
  model: z.string().nullable().optional(),
});
export type EvidenceAuthenticity = z.infer<typeof EvidenceAuthenticitySchema>;

export const GeoVerificationSummarySchema = z.object({
  report: EvidenceAuthenticitySchema.optional(),
  before: EvidenceAuthenticitySchema.optional(),
  after: EvidenceAuthenticitySchema.optional(),
});
export type GeoVerificationSummary = z.infer<typeof GeoVerificationSummarySchema>;

export const DepartmentHistoryItemSchema = z.object({
  id: z.string(),
  complaint_id: z.string(),
  previous_category: z.string().nullable(),
  new_category: z.string(),
  previous_department: z.string().nullable(),
  new_department: z.string().nullable(),
  previous_ward_id: z.string().nullable(),
  new_ward_id: z.string().nullable(),
  actor_role: z.string(),
  reason: z.string(),
  is_ai_auto: z.boolean(),
  created_at: isoTimestampSchema,
});
export type DepartmentHistoryItem = z.infer<typeof DepartmentHistoryItemSchema>;

export const NearbyVerificationCommentSchema = z.object({
  response: CitizenResponseInputSchema,
  comment: z.string().nullable(),
  quality_rating: z.number().nullable(),
  distance_meters: z.number().nullable(),
  created_at: isoTimestampSchema,
});
export type NearbyVerificationComment = z.infer<
  typeof NearbyVerificationCommentSchema
>;

export const NearbyVerificationSummarySchema = z.object({
  fixed_count: z.number(),
  partially_fixed_count: z.number(),
  not_fixed_count: z.number(),
  total_count: z.number(),
  avg_quality_rating: z.number().nullable(),
  recent_comments: z.array(NearbyVerificationCommentSchema),
});
export type NearbyVerificationSummary = z.infer<
  typeof NearbyVerificationSummarySchema
>;

export const CitizenNotificationSchema = z.object({
  id: z.string(),
  complaint_id: z.string(),
  notification_type: z.enum([
    'NEARBY_REPAIR_READY',
    'REPAIR_DISPUTED',
    'REPAIR_VERIFIED',
  ]),
  repair_round: z.number(),
  title: z.string(),
  message: z.string(),
  title_kn: z.string().nullable(),
  message_kn: z.string().nullable(),
  distance_meters: z.number().nullable(),
  is_read: z.boolean(),
  read_at: isoTimestampSchema.nullable(),
  created_at: isoTimestampSchema,
});
export type CitizenNotification = z.infer<typeof CitizenNotificationSchema>;

export const ComplaintItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  category: z.string(),
  ward_id: z.string(),
  status: ComplaintStatusSchema,
  created_at: isoTimestampSchema,
  photo_url: z.string(),
  department: DepartmentSchema.nullable().optional(),
  ai_predicted_category: ComplaintCategorySchema.nullable().optional(),
  ai_category_confidence: z.number().nullable().optional(),
  ai_classification_reason: z.string().nullable().optional(),
  needs_manual_review: z.boolean().optional(),
  priority: ComplaintPrioritySchema.optional(),
  vote_count: z.number().optional(),
  last_voted_at: isoTimestampSchema.nullable().optional(),
  sla_deadline_at: isoTimestampSchema.nullable().optional(),
  resolved_at: isoTimestampSchema.nullable().optional(),
  is_overdue: z.boolean().optional(),
  assignment_deadline_at: isoTimestampSchema.nullable().optional(),
  department_history: z.array(DepartmentHistoryItemSchema).optional(),
  latest_ai: AiAssessmentSchema.optional(),
  citizen_response: CitizenResponseStateSchema.optional(),
  nearby_verification: NearbyVerificationSummarySchema.optional(),
  latest_decision: LatestDecisionSchema.optional(),
  geo_verification: GeoVerificationSummarySchema.optional(),
  timeline: z.array(TimelineEntrySchema),
});
export type ComplaintItem = z.infer<typeof ComplaintItemSchema>;

export const JobItemSchema = z.object({
  id: z.string(),
  complaint_id: z.string(),
  title: z.string(),
  category: z.string().optional(),
  department: DepartmentSchema.nullable().optional(),
  ward_id: z.string(),
  status: ComplaintStatusSchema,
  priority: ComplaintPrioritySchema.optional(),
  vote_count: z.number().optional(),
  deadline_at: isoTimestampSchema.nullable().optional(),
  is_overdue: z.boolean().optional(),
  citizen_response: CitizenResponseStateSchema.optional(),
  before_photo_url: z.string(),
  reopen_reason: z.string().optional(),
  geo_verification: GeoVerificationSummarySchema.optional(),
});
export type JobItem = z.infer<typeof JobItemSchema>;

export const NearbyComplaintItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  category: z.string(),
  department: DepartmentSchema.nullable(),
  ward_id: z.string(),
  area_name: z.string().nullable(),
  status: ComplaintStatusSchema,
  priority: ComplaintPrioritySchema,
  vote_count: z.number(),
  last_voted_at: isoTimestampSchema.nullable(),
  citizen_can_vote: z.boolean(),
  next_vote_available_at: isoTimestampSchema.nullable(),
  distance_meters: z.number().nullable(),
  photo_url: z.string(),
  before_photo_url: z.string().optional(),
  after_photo_url: z.string().optional(),
  can_nearby_verify: z.boolean().optional(),
  my_nearby_response: CitizenResponseInputSchema.nullable().optional(),
  nearby_verification: NearbyVerificationSummarySchema.optional(),
  created_at: isoTimestampSchema,
});
export type NearbyComplaintItem = z.infer<typeof NearbyComplaintItemSchema>;

export const NearbyVerifyInputSchema = z.object({
  response: CitizenResponseInputSchema,
  comment: z.string().trim().max(1000).optional(),
  quality_rating: z.coerce.number().int().min(1).max(5).optional(),
  latitude: z.coerce.number().finite().min(-90).max(90).optional(),
  longitude: z.coerce.number().finite().min(-180).max(180).optional(),
});
export type NearbyVerifyInput = z.infer<typeof NearbyVerifyInputSchema>;

export const WardRatingSchema = z.object({
  ward_id: z.string(),
  ward_name: z.string().optional(),
  star_rating: z.number().nullable(),
  has_sufficient_data: z.boolean(),
  min_sample_threshold: z.number(),
  total_complaints: z.number(),
  completed_complaints: z.number(),
  verified_repairs: z.number(),
  disputed_complaints: z.number(),
  overdue_complaints: z.number(),
  unanswered_complaints: z.number(),
  ratings_count: z.number(),
  satisfaction_pct: z.number().nullable(),
  verification_pct: z.number().nullable(),
  avg_completion_hours: z.number().nullable(),
  consistency_pct: z.number().nullable(),
  updated_at: isoTimestampSchema.optional(),
});
export type WardRating = z.infer<typeof WardRatingSchema>;

export const ContractorRatingSchema = z.object({
  contractor_id: z.string(),
  contractor_name: z.string().optional(),
  star_rating: z.number().nullable(),
  has_sufficient_data: z.boolean(),
  min_sample_threshold: z.number(),
  total_assignments: z.number(),
  completed_complaints: z.number(),
  verified_repairs: z.number(),
  disputed_complaints: z.number(),
  overdue_complaints: z.number(),
  unanswered_complaints: z.number(),
  ratings_count: z.number(),
  satisfaction_pct: z.number().nullable(),
  verification_pct: z.number().nullable(),
  on_time_pct: z.number().nullable(),
  avg_completion_hours: z.number().nullable(),
  consistency_pct: z.number().nullable(),
  updated_at: isoTimestampSchema.optional(),
});
export type ContractorRating = z.infer<typeof ContractorRatingSchema>;

export const AuditEventSchema = z.object({
  complaint_id: z.string(),
  sequence: z.number(),
  actor_id: z.string(),
  actor_role: RoleSchema,
  action: z.string(),
  payload_hash: z.string(),
  previous_hash: z.string(),
  current_hash: z.string(),
  created_at: isoTimestampSchema,
});
export type AuditEvent = z.infer<typeof AuditEventSchema>;

export const DashboardDataSchema = z.object({
  period: z.object({
    from: z.string(),
    to: z.string(),
  }),
  counts: z.object({
    total: z.number(),
    claimed_complete: z.number(),
    verified_complete: z.number(),
    further_repair_required: z.number(),
    evidence_insufficient: z.number(),
    awaiting_citizen_response: z.number(),
    disputes_under_review: z.number(),
  }),
  verified_closure_rate: z.object({
    numerator: z.number(),
    denominator: z.number(),
    percent: z.number().finite().nullable(),
  }),
  by_ward: z.array(
    z.object({
      ward_id: z.string(),
      ward_name: z.string(),
      numerator: z.number(),
      denominator: z.number(),
    }),
  ),
  simulated: z.boolean(),
});
export type DashboardData = z.infer<typeof DashboardDataSchema>;

// ============================================================================
// Endpoint responses (Section 2 of shared/API_CONTRACT.md)
// ============================================================================

export const CreateComplaintResponseSchema = z.object({
  id: z.string(),
  status: z.literal('SUBMITTED'),
  category: z.string().optional(),
  department: DepartmentSchema.nullable().optional(),
  ward_id: z.string().optional(),
  needs_manual_review: z.boolean().optional(),
  priority: ComplaintPrioritySchema.optional(),
  vote_count: z.number().optional(),
  authenticity: EvidenceAuthenticitySchema.optional(),
});
export type CreateComplaintResponse = z.infer<typeof CreateComplaintResponseSchema>;

export const VoteResponseSchema = z.object({
  vote_id: z.string(),
  complaint_id: z.string(),
  vote_count: z.number(),
  priority: ComplaintPrioritySchema,
  voted_at: isoTimestampSchema,
  next_vote_available_at: isoTimestampSchema,
});
export type VoteResponse = z.infer<typeof VoteResponseSchema>;

export const GetNearbyComplaintsResponseSchema = z.object({
  complaints: z.array(NearbyComplaintItemSchema),
});
export type GetNearbyComplaintsResponse = z.infer<typeof GetNearbyComplaintsResponseSchema>;

export const GetRatingsResponseSchema = z.object({
  ward_ratings: z.array(WardRatingSchema),
  contractor_ratings: z.array(ContractorRatingSchema),
});
export type GetRatingsResponse = z.infer<typeof GetRatingsResponseSchema>;

export const GetComplaintsResponseSchema = z.object({
  complaints: z.array(ComplaintItemSchema),
});
export type GetComplaintsResponse = z.infer<typeof GetComplaintsResponseSchema>;

// Matches frontend/lib/client/api.ts ComplaintDetailEnvelopeSchema
export const GetComplaintDetailResponseSchema = z.object({
  complaint: ComplaintItemSchema,
});
export type GetComplaintDetailResponse = z.infer<
  typeof GetComplaintDetailResponseSchema
>;

export const ContractorOptionSchema = z.object({
  id: z.string(),
  name: z.string(),
});
export type ContractorOption = z.infer<typeof ContractorOptionSchema>;

export const GetAssignmentsResponseSchema = z.object({
  complaints: z.array(ComplaintItemSchema),
  contractors: z.array(ContractorOptionSchema),
});
export type GetAssignmentsResponse = z.infer<typeof GetAssignmentsResponseSchema>;

export const AssignContractorResponseSchema = z.object({
  id: z.string(),
  status: z.literal('ASSIGNED'),
});
export type AssignContractorResponse = z.infer<
  typeof AssignContractorResponseSchema
>;

export const GetContractorJobsResponseSchema = z.object({
  jobs: z.array(JobItemSchema),
});
export type GetContractorJobsResponse = z.infer<
  typeof GetContractorJobsResponseSchema
>;

export const UploadEvidenceResponseSchema = z.object({
  id: z.string(),
  image_hash: z.string(),
  status: ComplaintStatusSchema,
  warning: z.string().optional(),
  authenticity: EvidenceAuthenticitySchema.optional(),
});
export type UploadEvidenceResponse = z.infer<typeof UploadEvidenceResponseSchema>;

export const CitizenResponseResultSchema = z.object({
  id: z.string(),
  status: ComplaintStatusSchema,
});
export type CitizenResponseResult = z.infer<typeof CitizenResponseResultSchema>;

export const OfficerDecisionResultSchema = z.object({
  id: z.string(),
  status: ComplaintStatusSchema,
});
export type OfficerDecisionResult = z.infer<typeof OfficerDecisionResultSchema>;

export const ReopenResultSchema = z.object({
  status: z.literal('REASSIGNED'),
});
export type ReopenResult = z.infer<typeof ReopenResultSchema>;

export const GetAuditResponseSchema = z.object({
  events: z.array(AuditEventSchema),
  chain_valid: z.boolean(),
});
export type GetAuditResponse = z.infer<typeof GetAuditResponseSchema>;

export const ApiErrorBodySchema = z.object({
  error: z.string(),
});
export type ApiErrorBody = z.infer<typeof ApiErrorBodySchema>;

// ============================================================================
// Request schemas (Section 2 of shared/API_CONTRACT.md)
// ============================================================================

export const CreateComplaintInputSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(200),
  description: z
    .string()
    .trim()
    .min(10, 'Description must be at least 10 characters')
    .max(2000),
  category: z.union([NormalizedComplaintCategorySchema, z.literal('AUTO')]).optional(),
  ward_id: z.string().uuid('ward_id must be a valid UUID').optional(),
  latitude: z.coerce.number().finite().min(-90).max(90).optional(),
  longitude: z.coerce.number().finite().min(-180).max(180).optional(),
  gps_accuracy: z.coerce.number().finite().min(0).optional(),
  captured_at: z.string().datetime({ offset: true }).optional(),
  capture_source: z.string().trim().max(40).optional(),
  consent_version: z.string().trim().min(1, 'consent_version is required').max(64),
});
export type CreateComplaintInput = z.infer<typeof CreateComplaintInputSchema>;

export const OfficerClassificationCorrectionInputSchema = z.object({
  complaint_id: z.string().uuid('complaint_id must be a valid UUID'),
  category: NormalizedComplaintCategorySchema,
  department: DepartmentSchema,
  ward_id: z.string().uuid('ward_id must be a valid UUID').optional(),
  reason: z.string().trim().min(3, 'Correction reason is required').max(1000),
});
export type OfficerClassificationCorrectionInput = z.infer<
  typeof OfficerClassificationCorrectionInputSchema
>;

export const AssignContractorInputSchema = z.object({
  complaint_id: z.string().min(1),
  contractor_id: z.string().min(1),
  deadline_hours: z.coerce.number().int().min(4).max(720).optional(),
});
export type AssignContractorInput = z.infer<typeof AssignContractorInputSchema>;

export const UploadEvidenceInputSchema = z.object({
  complaint_id: z.string().uuid('complaint_id must be a valid UUID'),
  evidence_type: EvidenceTypeSchema.refine(
    (val) => val === 'BEFORE' || val === 'AFTER',
    { message: 'evidence_type must be BEFORE or AFTER' },
  ),
  captured_at: z.string().datetime({ offset: true }),
  idempotency_key: z.string().uuid('idempotency_key must be a valid UUID'),
  latitude: z.coerce.number().finite().min(-90).max(90).optional(),
  longitude: z.coerce.number().finite().min(-180).max(180).optional(),
  gps_accuracy: z.coerce.number().finite().min(0).optional(),
});
export type UploadEvidenceInput = z.infer<typeof UploadEvidenceInputSchema>;

export const AiCompareInputSchema = z.object({
  complaint_id: z.string().min(1),
});
export type AiCompareInput = z.infer<typeof AiCompareInputSchema>;

export const CitizenResponsePayloadSchema = z.object({
  complaint_id: z.string().min(1),
  response: CitizenResponseInputSchema,
  comment: z.string().trim().max(1000).optional(),
  quality_rating: z.coerce.number().int().min(1).max(5).optional(),
});
export type CitizenResponsePayload = z.infer<typeof CitizenResponsePayloadSchema>;

export const OfficerDecisionPayloadSchema = z.object({
  complaint_id: z.string().min(1),
  decision: OfficerDecisionSchema,
  reason: z.string().trim().min(1, 'Reason is required').max(2000),
});
export type OfficerDecisionPayload = z.infer<typeof OfficerDecisionPayloadSchema>;

export const ReopenPayloadSchema = z.object({
  complaint_id: z.string().min(1),
  reason: z.string().trim().min(1, 'Reason is required').max(2000),
});
export type ReopenPayload = z.infer<typeof ReopenPayloadSchema>;

// ============================================================================
// Auth & Profile schemas (Google OAuth + Role Authorization)
// ============================================================================

export const UserProfileSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email().nullable(),
  full_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
  role: RoleSchema,
  ward_id: z.string().uuid().nullable(),
  department: DepartmentSchema.nullable().optional(),
  approved: z.boolean(),
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
});
export type UserProfile = z.infer<typeof UserProfileSchema>;

export const AuthMeResponseSchema = z.object({
  user: z.object({
    id: z.string().uuid(),
    email: z.string().email().nullable(),
    provider: z.string().nullable(),
  }),
  profile: UserProfileSchema,
});
export type AuthMeResponse = z.infer<typeof AuthMeResponseSchema>;

export const AdminAssignRoleInputSchema = z.object({
  user_id: z.string().uuid('user_id must be a valid UUID'),
  role: RoleSchema,
  ward_id: z.string().uuid().nullable().optional(),
  approved: z.boolean().optional(),
});
export type AdminAssignRoleInput = z.infer<typeof AdminAssignRoleInputSchema>;

// ============================================================================
// Kannada Voice Input & Structured Complaint Conversion
// ============================================================================

export const KannadaVoiceParseInputSchema = z
  .object({
    transcript: z.string().trim().max(2000).optional(),
    audio_base64: z.string().max(4_000_000).optional(),
    mime_type: z.string().trim().max(80).optional(),
    preferred_lang: z.enum(['kn', 'en']).optional(),
  })
  .refine(
    (v) =>
      Boolean(v.transcript && v.transcript.trim().length >= 3) ||
      Boolean(v.audio_base64 && v.audio_base64.trim().length >= 16),
    { message: 'Provide spoken Kannada audio or a voice transcript (min 3 characters).' },
  );
export type KannadaVoiceParseInput = z.infer<typeof KannadaVoiceParseInputSchema>;

export const KannadaVoiceParseResponseSchema = z.object({
  original_transcript: z.string(),
  detected_language: z.enum(['kn', 'en', 'mixed']),
  title_kn: z.string(),
  title_en: z.string(),
  description_kn: z.string(),
  description_en: z.string(),
  category: z.union([ComplaintCategorySchema, z.literal('UNCERTAIN')]),
  suggested_department: DepartmentSchema,
  confidence: z.number().min(0).max(100),
  extracted_landmark: z.string().nullable(),
  spoken_confirmation_kn: z.string(),
  spoken_confirmation_en: z.string(),
  reasoning: z.string(),
});
export type KannadaVoiceParseResponse = z.infer<
  typeof KannadaVoiceParseResponseSchema
>;
