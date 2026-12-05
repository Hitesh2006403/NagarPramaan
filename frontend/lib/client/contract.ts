/**
 * TEMPORARY CONTRACT MIRROR (Member A)
 *
 * Member B owns `types/api.ts` and `types/enums.ts` and delivers them at T0+1h.
 * Until those files exist, this module mirrors sections 2, 3, and 4 of `shared/API_CONTRACT.md`.
 * Replace this file's contents with re-exports from `@/types/api` and `@/types/enums` once B pushes them.
 * Nothing else in the frontend may import from `@/types/*` directly.
 */
import { z } from "zod";

export const ROLES = ["CITIZEN", "CONTRACTOR", "OFFICER", "ADMIN"] as const;
export const RoleSchema = z.enum(ROLES);
export type Role = z.infer<typeof RoleSchema>;

export const COMPLAINT_STATUSES = [
  "SUBMITTED",
  "ASSIGNED",
  "IN_PROGRESS",
  "EVIDENCE_SUBMITTED",
  "AI_ASSESSED",
  "AWAITING_CITIZEN",
  "CITIZEN_ACCEPTS",
  "CITIZEN_REJECTS",
  "OFFICER_REVIEW",
  "DISPUTE_REVIEW",
  "FURTHER_REPAIR_REQUIRED",
  "REASSIGNED",
  "VERIFIED_COMPLETE",
] as const;
export const ComplaintStatusSchema = z.enum(COMPLAINT_STATUSES);
export type ComplaintStatus = z.infer<typeof ComplaintStatusSchema>;

export const AI_OUTCOMES = [
  "VISIBLE_IMPROVEMENT",
  "PARTIAL_IMPROVEMENT",
  "NO_CLEAR_IMPROVEMENT",
  "UNABLE_TO_COMPARE",
] as const;
export const AiOutcomeSchema = z.enum(AI_OUTCOMES);
export type AiOutcome = z.infer<typeof AiOutcomeSchema>;

export const CITIZEN_RESPONSES = [
  "FIXED",
  "PARTIALLY_FIXED",
  "NOT_FIXED",
] as const;
export const CitizenResponseInputSchema = z.enum(CITIZEN_RESPONSES);
export type CitizenResponseInput = z.infer<typeof CitizenResponseInputSchema>;

export const CITIZEN_RESPONSE_STATES = [
  "FIXED",
  "PARTIALLY_FIXED",
  "NOT_FIXED",
  "AWAITING_RESPONSE",
] as const;
export const CitizenResponseStateSchema = z.enum(CITIZEN_RESPONSE_STATES);
export type CitizenResponseState = z.infer<typeof CitizenResponseStateSchema>;

export const OFFICER_DECISIONS = [
  "VERIFIED_COMPLETE",
  "FURTHER_REPAIR_REQUIRED",
  "EVIDENCE_INSUFFICIENT",
  "DISPUTE_UNDER_REVIEW",
] as const;
export const OfficerDecisionSchema = z.enum(OFFICER_DECISIONS);
export type OfficerDecision = z.infer<typeof OfficerDecisionSchema>;

export const EVIDENCE_TYPES = ["REPORT", "BEFORE", "AFTER"] as const;
export const EvidenceTypeSchema = z.enum(EVIDENCE_TYPES);
export type EvidenceType = z.infer<typeof EvidenceTypeSchema>;

export const AUTHENTICITY_VERDICTS = [
  "AUTHENTIC",
  "SUSPICIOUS",
  "FAKE",
  "UNVERIFIED",
] as const;
export const AuthenticityVerdictSchema = z.enum(AUTHENTICITY_VERDICTS);
export type AuthenticityVerdict = z.infer<typeof AuthenticityVerdictSchema>;

export const VERIFICATION_STATUSES = [
  "VERIFIED",
  "SUSPICIOUS",
  "PENDING_REVIEW",
] as const;
export const VerificationStatusSchema = z.enum(VERIFICATION_STATUSES);
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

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
  captured_at: z.string().optional(),
  server_timestamp: z.string().optional(),
  model: z.string().nullable().optional(),
});
export type EvidenceAuthenticity = z.infer<typeof EvidenceAuthenticitySchema>;

export const GeoVerificationSummarySchema = z.object({
  report: EvidenceAuthenticitySchema.optional(),
  before: EvidenceAuthenticitySchema.optional(),
  after: EvidenceAuthenticitySchema.optional(),
});
export type GeoVerificationSummary = z.infer<typeof GeoVerificationSummarySchema>;

export const AiAssessmentSchema = z.object({
  id: z.string(),
  complaint_id: z.string(),
  outcome: AiOutcomeSchema,
  reason: z.string(),
  same_location_confidence: z.enum(["LOW", "MEDIUM", "HIGH"]),
  image_quality: z.object({
    before: z.enum(["GOOD", "POOR"]),
    after: z.enum(["GOOD", "POOR"]),
  }),
  limitations: z.array(z.string()),
  severity: z.enum(["SMALL", "MEDIUM", "SEVERE"]).nullable(),
  requires_human_review: z.literal(true),
  model: z.string(),
  created_at: z.string(),
  before_photo_url: z.string(),
  after_photo_url: z.string(),
});
export type AiAssessment = z.infer<typeof AiAssessmentSchema>;

export const TimelineEntrySchema = z.object({
  step: z.string(),
  status: z.enum(["DONE", "CURRENT", "PENDING"]),
  at: z.string().optional(),
});
export type TimelineEntry = z.infer<typeof TimelineEntrySchema>;

export const LatestDecisionSchema = z.object({
  decision: OfficerDecisionSchema,
  reason: z.string(),
  created_at: z.string(),
});
export type LatestDecision = z.infer<typeof LatestDecisionSchema>;

export const COMPLAINT_CATEGORIES = [
  "ROAD",
  "DRAINAGE",
  "FOOTPATH",
  "STREETLIGHT",
] as const;
export const ComplaintCategorySchema = z.enum(COMPLAINT_CATEGORIES);
export type ComplaintCategory = z.infer<typeof ComplaintCategorySchema>;

export const DEPARTMENTS = [
  "PWD",
  "BWSSB",
  "ELECTRICAL",
  "MUNICIPAL",
  "MANUAL_REVIEW",
] as const;
export const DepartmentSchema = z.enum(DEPARTMENTS);
export type Department = z.infer<typeof DepartmentSchema>;

export const DEPARTMENT_LABELS: Record<Department, string> = {
  PWD: "PWD (Public Works Dept.)",
  BWSSB: "BWSSB (Water & Sewerage)",
  ELECTRICAL: "Electrical Department",
  MUNICIPAL: "Local Municipal Body",
  MANUAL_REVIEW: "Manual Officer Review",
};

export const COMPLAINT_PRIORITIES = ["LOW", "MEDIUM", "HIGH"] as const;
export const ComplaintPrioritySchema = z.enum(COMPLAINT_PRIORITIES);
export type ComplaintPriority = z.infer<typeof ComplaintPrioritySchema>;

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
  created_at: z.string(),
});
export type DepartmentHistoryItem = z.infer<typeof DepartmentHistoryItemSchema>;

export const NearbyVerificationCommentSchema = z.object({
  response: CitizenResponseInputSchema,
  comment: z.string().nullable(),
  quality_rating: z.number().nullable(),
  distance_meters: z.number().nullable(),
  created_at: z.string(),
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
    "NEARBY_REPAIR_READY",
    "REPAIR_DISPUTED",
    "REPAIR_VERIFIED",
  ]),
  repair_round: z.number(),
  title: z.string(),
  message: z.string(),
  title_kn: z.string().nullable(),
  message_kn: z.string().nullable(),
  distance_meters: z.number().nullable(),
  is_read: z.boolean(),
  read_at: z.string().nullable(),
  created_at: z.string(),
});
export type CitizenNotification = z.infer<typeof CitizenNotificationSchema>;

export const ComplaintItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  category: z.string(),
  ward_id: z.string(),
  status: ComplaintStatusSchema,
  created_at: z.string(),
  photo_url: z.string(),
  department: DepartmentSchema.nullable().optional(),
  ai_predicted_category: ComplaintCategorySchema.nullable().optional(),
  ai_category_confidence: z.number().nullable().optional(),
  ai_classification_reason: z.string().nullable().optional(),
  needs_manual_review: z.boolean().optional(),
  priority: ComplaintPrioritySchema.optional(),
  vote_count: z.number().optional(),
  last_voted_at: z.string().nullable().optional(),
  sla_deadline_at: z.string().nullable().optional(),
  resolved_at: z.string().nullable().optional(),
  is_overdue: z.boolean().optional(),
  assignment_deadline_at: z.string().nullable().optional(),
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
  deadline_at: z.string().nullable().optional(),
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
  last_voted_at: z.string().nullable(),
  citizen_can_vote: z.boolean(),
  next_vote_available_at: z.string().nullable(),
  distance_meters: z.number().nullable(),
  photo_url: z.string(),
  before_photo_url: z.string().optional(),
  after_photo_url: z.string().optional(),
  can_nearby_verify: z.boolean().optional(),
  my_nearby_response: CitizenResponseInputSchema.nullable().optional(),
  nearby_verification: NearbyVerificationSummarySchema.optional(),
  created_at: z.string(),
});
export type NearbyComplaintItem = z.infer<typeof NearbyComplaintItemSchema>;

export const NearbyComplaintDetailSchema = NearbyComplaintItemSchema.extend({
  latest_ai: AiAssessmentSchema.optional(),
  is_owner: z.boolean(),
  eligible_to_verify: z.boolean(),
  already_verified_this_round: z.boolean(),
});
export type NearbyComplaintDetail = z.infer<typeof NearbyComplaintDetailSchema>;

export const NearbyVerifyPayloadSchema = z.object({
  complaint_id: z.string(),
  response: CitizenResponseInputSchema,
  comment: z.string().optional(),
  quality_rating: z.coerce.number().int().min(1).max(5).optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
});
export type NearbyVerifyPayload = z.infer<typeof NearbyVerifyPayloadSchema>;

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
  updated_at: z.string().optional(),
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
  updated_at: z.string().optional(),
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
  created_at: z.string(),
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

// Endpoint response schemas (section 2 of shared/API_CONTRACT.md)
export const CreateComplaintResponseSchema = z.object({
  id: z.string(),
  status: z.literal("SUBMITTED"),
  category: z.string().optional(),
  department: DepartmentSchema.nullable().optional(),
  ward_id: z.string().optional(),
  needs_manual_review: z.boolean().optional(),
  priority: ComplaintPrioritySchema.optional(),
  vote_count: z.number().optional(),
  authenticity: EvidenceAuthenticitySchema.optional(),
});
export type CreateComplaintResponse = z.infer<
  typeof CreateComplaintResponseSchema
>;

export const VoteResponseSchema = z.object({
  vote_id: z.string(),
  complaint_id: z.string(),
  vote_count: z.number(),
  priority: ComplaintPrioritySchema,
  voted_at: z.string(),
  next_vote_available_at: z.string(),
});
export type VoteResponse = z.infer<typeof VoteResponseSchema>;

export const GetNearbyComplaintsResponseSchema = z.object({
  complaints: z.array(NearbyComplaintItemSchema),
});
export type GetNearbyComplaintsResponse = z.infer<
  typeof GetNearbyComplaintsResponseSchema
>;

export const GetRatingsResponseSchema = z.object({
  ward_ratings: z.array(WardRatingSchema),
  contractor_ratings: z.array(ContractorRatingSchema),
});
export type GetRatingsResponse = z.infer<typeof GetRatingsResponseSchema>;

export const GetComplaintsResponseSchema = z.object({
  complaints: z.array(ComplaintItemSchema),
});
export type GetComplaintsResponse = z.infer<typeof GetComplaintsResponseSchema>;

export const ContractorOptionSchema = z.object({
  id: z.string(),
  name: z.string(),
});
export type ContractorOption = z.infer<typeof ContractorOptionSchema>;

export const GetAssignmentsResponseSchema = z.object({
  complaints: z.array(ComplaintItemSchema),
  contractors: z.array(ContractorOptionSchema),
});
export type GetAssignmentsResponse = z.infer<
  typeof GetAssignmentsResponseSchema
>;

export const AssignContractorResponseSchema = z.object({
  id: z.string(),
  status: z.literal("ASSIGNED"),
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
export type UploadEvidenceResponse = z.infer<
  typeof UploadEvidenceResponseSchema
>;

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
  status: z.literal("REASSIGNED"),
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

// Request input schemas for JSON endpoints
export const AssignContractorInputSchema = z.object({
  complaint_id: z.string().min(1),
  contractor_id: z.string().min(1),
  deadline_hours: z.coerce.number().int().min(4).max(720).optional(),
});
export type AssignContractorInput = z.infer<typeof AssignContractorInputSchema>;

export const OfficerClassificationCorrectionInputSchema = z.object({
  complaint_id: z.string().uuid(),
  category: ComplaintCategorySchema,
  department: DepartmentSchema,
  ward_id: z.string().uuid().optional(),
  reason: z.string().trim().min(3),
});
export type OfficerClassificationCorrectionInput = z.infer<
  typeof OfficerClassificationCorrectionInputSchema
>;

export const AiCompareInputSchema = z.object({
  complaint_id: z.string().min(1),
});
export type AiCompareInput = z.infer<typeof AiCompareInputSchema>;

export const CitizenResponsePayloadSchema = z.object({
  complaint_id: z.string().min(1),
  response: CitizenResponseInputSchema,
  comment: z.string().optional(),
  quality_rating: z.coerce.number().int().min(1).max(5).optional(),
});
export type CitizenResponsePayload = z.infer<
  typeof CitizenResponsePayloadSchema
>;

export const OfficerDecisionPayloadSchema = z.object({
  complaint_id: z.string().min(1),
  decision: OfficerDecisionSchema,
  reason: z.string().trim().min(1, "Reason is required"),
});
export type OfficerDecisionPayload = z.infer<
  typeof OfficerDecisionPayloadSchema
>;

export const ReopenPayloadSchema = z.object({
  complaint_id: z.string().min(1),
  reason: z.string().trim().min(1, "Reason is required"),
});
export type ReopenPayload = z.infer<typeof ReopenPayloadSchema>;

export const KannadaVoiceParseResponseSchema = z.object({
  original_transcript: z.string(),
  detected_language: z.enum(["kn", "en", "mixed"]),
  title_kn: z.string(),
  title_en: z.string(),
  description_kn: z.string(),
  description_en: z.string(),
  category: z.union([ComplaintCategorySchema, z.literal("UNCERTAIN")]),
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
