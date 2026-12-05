import { z } from 'zod';

/**
 * Frozen enums from shared/API_CONTRACT.md (Section 4).
 * Browser-safe: depends only on Zod.
 */

export const ROLES = ['CITIZEN', 'CONTRACTOR', 'OFFICER', 'ADMIN'] as const;
export const RoleSchema = z.enum(ROLES);
export type Role = z.infer<typeof RoleSchema>;

export const COMPLAINT_STATUSES = [
  'SUBMITTED',
  'ASSIGNED',
  'IN_PROGRESS',
  'EVIDENCE_SUBMITTED',
  'AI_ASSESSED',
  'AWAITING_CITIZEN',
  'CITIZEN_ACCEPTS',
  'CITIZEN_REJECTS',
  'OFFICER_REVIEW',
  'DISPUTE_REVIEW',
  'FURTHER_REPAIR_REQUIRED',
  'REASSIGNED',
  'VERIFIED_COMPLETE',
] as const;
export const ComplaintStatusSchema = z.enum(COMPLAINT_STATUSES);
export type ComplaintStatus = z.infer<typeof ComplaintStatusSchema>;

export const AI_OUTCOMES = [
  'VISIBLE_IMPROVEMENT',
  'PARTIAL_IMPROVEMENT',
  'NO_CLEAR_IMPROVEMENT',
  'UNABLE_TO_COMPARE',
] as const;
export const AiOutcomeSchema = z.enum(AI_OUTCOMES);
export type AiOutcome = z.infer<typeof AiOutcomeSchema>;

export const CITIZEN_RESPONSES = [
  'FIXED',
  'PARTIALLY_FIXED',
  'NOT_FIXED',
] as const;
export const CitizenResponseInputSchema = z.enum(CITIZEN_RESPONSES);
export type CitizenResponseInput = z.infer<typeof CitizenResponseInputSchema>;

export const CITIZEN_RESPONSE_STATES = [
  'FIXED',
  'PARTIALLY_FIXED',
  'NOT_FIXED',
  'AWAITING_RESPONSE',
] as const;
export const CitizenResponseStateSchema = z.enum(CITIZEN_RESPONSE_STATES);
export type CitizenResponseState = z.infer<typeof CitizenResponseStateSchema>;

export const OFFICER_DECISIONS = [
  'VERIFIED_COMPLETE',
  'FURTHER_REPAIR_REQUIRED',
  'EVIDENCE_INSUFFICIENT',
  'DISPUTE_UNDER_REVIEW',
] as const;
export const OfficerDecisionSchema = z.enum(OFFICER_DECISIONS);
export type OfficerDecision = z.infer<typeof OfficerDecisionSchema>;

export const EVIDENCE_TYPES = ['REPORT', 'BEFORE', 'AFTER'] as const;
export const EvidenceTypeSchema = z.enum(EVIDENCE_TYPES);
export type EvidenceType = z.infer<typeof EvidenceTypeSchema>;

export const AUTHENTICITY_VERDICTS = [
  'AUTHENTIC',
  'SUSPICIOUS',
  'FAKE',
  'UNVERIFIED',
] as const;
export const AuthenticityVerdictSchema = z.enum(AUTHENTICITY_VERDICTS);
export type AuthenticityVerdict = z.infer<typeof AuthenticityVerdictSchema>;

export const VERIFICATION_STATUSES = [
  'VERIFIED',
  'SUSPICIOUS',
  'PENDING_REVIEW',
] as const;
export const VerificationStatusSchema = z.enum(VERIFICATION_STATUSES);
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

/**
 * Agreed Phase 0A/0B complaint category enum.
 * Stored as uppercase in Postgres; frontend input may arrive in Title Case or uppercase.
 */
export const COMPLAINT_CATEGORIES = [
  'ROAD',
  'DRAINAGE',
  'FOOTPATH',
  'STREETLIGHT',
] as const;
export const ComplaintCategorySchema = z.enum(COMPLAINT_CATEGORIES);
export type ComplaintCategory = z.infer<typeof ComplaintCategorySchema>;

export const DEPARTMENTS = [
  'PWD',
  'BWSSB',
  'ELECTRICAL',
  'MUNICIPAL',
  'MANUAL_REVIEW',
] as const;
export const DepartmentSchema = z.enum(DEPARTMENTS);
export type Department = z.infer<typeof DepartmentSchema>;

export const COMPLAINT_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;
export const ComplaintPrioritySchema = z.enum(COMPLAINT_PRIORITIES);
export type ComplaintPriority = z.infer<typeof ComplaintPrioritySchema>;

export const DEPARTMENT_LABELS: Record<Department, string> = {
  PWD: 'PWD (Public Works Dept.)',
  BWSSB: 'BWSSB (Water & Sewerage)',
  ELECTRICAL: 'Electrical Department',
  MUNICIPAL: 'Local Municipal Body',
  MANUAL_REVIEW: 'Manual Officer Review',
};

/**
 * Agreed Phase 0B timeline step labels (shared/API_CONTRACT.md Section 6).
 */
export const TIMELINE_STEPS = [
  'Submitted',
  'Assigned',
  'Repair in progress',
  'Evidence submitted',
  'AI checked',
  'Citizen response',
  'Officer decision',
] as const;
export type TimelineStep = (typeof TIMELINE_STEPS)[number];
