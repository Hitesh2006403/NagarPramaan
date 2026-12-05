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

export const ComplaintItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  category: z.string(),
  ward_id: z.string(),
  status: ComplaintStatusSchema,
  created_at: z.string(),
  photo_url: z.string(),
  latest_ai: AiAssessmentSchema.optional(),
  citizen_response: CitizenResponseStateSchema.optional(),
  latest_decision: LatestDecisionSchema.optional(),
  geo_verification: GeoVerificationSummarySchema.optional(),
  timeline: z.array(TimelineEntrySchema),
});
export type ComplaintItem = z.infer<typeof ComplaintItemSchema>;

export const JobItemSchema = z.object({
  id: z.string(),
  complaint_id: z.string(),
  title: z.string(),
  ward_id: z.string(),
  status: ComplaintStatusSchema,
  before_photo_url: z.string(),
  reopen_reason: z.string().optional(),
});
export type JobItem = z.infer<typeof JobItemSchema>;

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
  authenticity: EvidenceAuthenticitySchema.optional(),
});
export type CreateComplaintResponse = z.infer<
  typeof CreateComplaintResponseSchema
>;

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
});
export type AssignContractorInput = z.infer<typeof AssignContractorInputSchema>;

export const AiCompareInputSchema = z.object({
  complaint_id: z.string().min(1),
});
export type AiCompareInput = z.infer<typeof AiCompareInputSchema>;

export const CitizenResponsePayloadSchema = z.object({
  complaint_id: z.string().min(1),
  response: CitizenResponseInputSchema,
  comment: z.string().optional(),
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
