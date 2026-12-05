import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AiAssessment,
  ComplaintItem,
  DepartmentHistoryItem,
  EvidenceAuthenticity,
  GeoVerificationSummary,
  LatestDecision,
  TimelineEntry,
} from '../../../types/api';
import {
  formatGeoLabel,
  haversineDistanceMeters,
} from '../forensics/gpsForensics';
import {
  fetchAuthenticityForComplaints,
  type StoredAuthenticityRow,
} from '../forensics/storeAuthenticity';
import {
  summarizeNearbyResponses,
  type NearbyResponseRow,
} from '../notifications/nearbyVerification';
import {
  TIMELINE_STEPS,
  type AiOutcome,
  type CitizenResponseState,
  type ComplaintCategory,
  type ComplaintPriority,
  type ComplaintStatus,
  type Department,
  type OfficerDecision,
} from '../../../types/enums';

export const PHOTO_URL_EXPIRY_SECONDS = 600; // 10 minutes

export interface ComplaintRow {
  id: string;
  title: string;
  description: string;
  category: string;
  ward_id: string;
  status: ComplaintStatus;
  created_at: string;
  department?: Department | null;
  ai_predicted_category?: ComplaintCategory | null;
  ai_category_confidence?: number | null;
  ai_classification_reason?: string | null;
  needs_manual_review?: boolean;
  priority?: ComplaintPriority;
  vote_count?: number;
  last_voted_at?: string | null;
  sla_deadline_at?: string | null;
  resolved_at?: string | null;
}

export interface EvidenceGeoRow {
  id: string;
  complaint_id: string;
  evidence_type: 'REPORT' | 'BEFORE' | 'AFTER';
  image_path: string;
  image_hash: string;
  latitude: number | null;
  longitude: number | null;
  gps_accuracy: number | null;
  captured_at: string;
  created_at: string;
}

/**
 * Shared helper building an EvidenceAuthenticity summary from an evidence row +
 * stored authenticity record, computing relative complaint distance and area geo-label.
 */
export function buildEvidenceAuthenticityItem(
  ev: EvidenceGeoRow | undefined,
  reportRef: EvidenceGeoRow | undefined,
  authByEvId: Map<string, StoredAuthenticityRow>,
): EvidenceAuthenticity | undefined {
  if (!ev) return undefined;
  const stored: StoredAuthenticityRow | undefined = authByEvId.get(ev.id);
  const hasGps = ev.latitude !== null && ev.longitude !== null;
  const dist =
    stored?.distance_from_report_m ??
    (hasGps &&
    reportRef &&
    reportRef.id !== ev.id &&
    reportRef.latitude !== null &&
    reportRef.longitude !== null
      ? haversineDistanceMeters(
          reportRef.latitude,
          reportRef.longitude,
          ev.latitude!,
          ev.longitude!,
        )
      : null);

  const derivedStatus =
    stored?.verification_status ??
    (stored?.verdict === 'AUTHENTIC'
      ? 'VERIFIED'
      : stored?.verdict === 'SUSPICIOUS' || stored?.verdict === 'FAKE'
        ? 'SUSPICIOUS'
        : dist !== null && dist > 500
          ? 'SUSPICIOUS'
          : hasGps
            ? 'VERIFIED'
            : 'PENDING_REVIEW');

  const storedAreaName =
    stored?.exif_summary &&
    typeof stored.exif_summary.area_name === 'string' &&
    stored.exif_summary.area_name.trim()
      ? stored.exif_summary.area_name.trim()
      : null;
  const coordsLabel = formatGeoLabel(ev.latitude, ev.longitude);
  const formattedGeoLabel =
    storedAreaName && coordsLabel
      ? `${storedAreaName} · ${coordsLabel}`
      : coordsLabel;

  return {
    verification_status: derivedStatus,
    verdict:
      stored?.verdict ??
      (derivedStatus === 'VERIFIED'
        ? 'AUTHENTIC'
        : derivedStatus === 'SUSPICIOUS'
          ? 'SUSPICIOUS'
          : 'UNVERIFIED'),
    confidence: stored?.confidence ?? (derivedStatus === 'VERIFIED' ? 90 : 50),
    is_fake: false,
    flags: Array.isArray(stored?.flags)
      ? stored.flags
      : dist !== null && dist > 500
        ? ['GPS_SITE_MISMATCH']
        : hasGps
          ? []
          : ['MISSING_GPS'],
    reasons: Array.isArray(stored?.reasons)
      ? stored.reasons
      : dist !== null && dist > 500
        ? [`Captured location is ${dist} m away from complaint location.`]
        : hasGps
          ? ['Live GPS coordinates and server upload timestamp recorded.']
          : ['GPS coordinates unavailable; pending human review.'],
    summary:
      stored?.summary ??
      (derivedStatus === 'VERIFIED'
        ? 'Live camera capture and GPS coordinates verified.'
        : derivedStatus === 'SUSPICIOUS'
          ? 'Location or metadata mismatch flagged for officer review.'
          : 'GPS coordinates unavailable; pending human review.'),
    has_gps: hasGps,
    area_name: storedAreaName,
    geo_label: formattedGeoLabel,
    gps_accuracy: ev.gps_accuracy,
    distance_from_report_m: dist,
    sha256_hash: stored?.sha256_hash ?? ev.image_hash,
    perceptual_hash: stored?.perceptual_hash ?? null,
    captured_at: ev.captured_at,
    server_timestamp: stored?.server_timestamp ?? ev.created_at,
    model: stored?.model ?? null,
  };
}

type EvidenceRow = EvidenceGeoRow;

interface AssignmentRow {
  id: string;
  complaint_id: string;
  assigned_at: string;
  deadline_at?: string | null;
}

interface DepartmentHistoryRow {
  id: string;
  complaint_id: string;
  previous_category: string | null;
  new_category: string;
  previous_department: string | null;
  new_department: string | null;
  previous_ward_id: string | null;
  new_ward_id: string | null;
  actor_role: string;
  reason: string;
  is_ai_auto: boolean;
  created_at: string;
}

interface AiAssessmentRow {
  id: string;
  complaint_id: string;
  before_evidence_id: string;
  after_evidence_id: string;
  outcome: AiOutcome;
  reason: string;
  same_location_confidence: 'LOW' | 'MEDIUM' | 'HIGH';
  image_quality: { before: 'GOOD' | 'POOR'; after: 'GOOD' | 'POOR' };
  limitations: string[];
  severity: 'SMALL' | 'MEDIUM' | 'SEVERE' | null;
  model: string;
  created_at: string;
}

interface CitizenResponseRow {
  id: string;
  complaint_id: string;
  citizen_id: string;
  response: 'FIXED' | 'PARTIALLY_FIXED' | 'NOT_FIXED';
  comment: string | null;
  quality_rating: number | null;
  verification_source: string | null;
  distance_meters: number | null;
  created_at: string;
}

interface OfficerDecisionRow {
  id: string;
  complaint_id: string;
  decision: OfficerDecision;
  reason: string;
  created_at: string;
}

interface ReopenEventRow {
  id: string;
  complaint_id: string;
  created_at: string;
}

/**
 * Explicit status-to-steps mapping table for the 7 timeline steps:
 * [0] Submitted
 * [1] Assigned
 * [2] Repair in progress
 * [3] Evidence submitted
 * [4] AI checked
 * [5] Citizen response
 * [6] Officer decision
 */
export const STATUS_TIMELINE_MAP: Record<
  ComplaintStatus,
  { doneThrough: number; current: number | null }
> = {
  SUBMITTED: { doneThrough: 0, current: 1 },
  ASSIGNED: { doneThrough: 1, current: 2 },
  REASSIGNED: { doneThrough: 1, current: 2 }, // Steps from "Repair in progress" onward restart
  IN_PROGRESS: { doneThrough: 2, current: 3 },
  EVIDENCE_SUBMITTED: { doneThrough: 3, current: 4 },
  AI_ASSESSED: { doneThrough: 4, current: 5 },
  AWAITING_CITIZEN: { doneThrough: 4, current: 5 },
  CITIZEN_ACCEPTS: { doneThrough: 5, current: 6 },
  CITIZEN_REJECTS: { doneThrough: 5, current: 6 },
  OFFICER_REVIEW: { doneThrough: 5, current: 6 },
  DISPUTE_REVIEW: { doneThrough: 5, current: 6 },
  FURTHER_REPAIR_REQUIRED: { doneThrough: 6, current: null },
  VERIFIED_COMPLETE: { doneThrough: 6, current: null },
};

function buildTimeline(
  complaint: ComplaintRow,
  roundStartMs: number,
  latestAssignmentAt: string | undefined,
  roundBeforeAt: string | undefined,
  roundAfterAt: string | undefined,
  roundAiAt: string | undefined,
  roundCitizenAt: string | undefined,
  roundDecisionAt: string | undefined,
): TimelineEntry[] {
  const mapping = STATUS_TIMELINE_MAP[complaint.status];

  const stepTimestamps: Array<string | undefined> = [
    complaint.created_at,
    latestAssignmentAt,
    roundBeforeAt,
    roundAfterAt,
    roundAiAt,
    roundCitizenAt,
    roundDecisionAt,
  ];

  // Fallback for reopened round when latestAssignmentAt predates reopen
  if (complaint.status === 'REASSIGNED' && !stepTimestamps[1] && roundStartMs > 0) {
    stepTimestamps[1] = new Date(roundStartMs).toISOString();
  }

  return TIMELINE_STEPS.map((step, index) => {
    if (index <= mapping.doneThrough) {
      const at = stepTimestamps[index];
      return at ? { step, status: 'DONE', at } : { step, status: 'DONE' };
    }
    if (mapping.current === index) {
      return { step, status: 'CURRENT' };
    }
    return { step, status: 'PENDING' };
  });
}

/**
 * Creates signed URLs for unique storage paths through the caller's session
 * so storage RLS applies. Uses batch `createSignedUrls` when available.
 */
export async function signEvidencePaths(
  supabase: SupabaseClient,
  paths: string[],
): Promise<Map<string, string>> {
  const uniquePaths = Array.from(new Set(paths.filter(Boolean)));
  const urlMap = new Map<string, string>();
  if (uniquePaths.length === 0) {
    return urlMap;
  }

  const { data, error } = await supabase.storage
    .from('evidence')
    .createSignedUrls(uniquePaths, PHOTO_URL_EXPIRY_SECONDS);

  if (error || !data) {
    console.error('[storage] Failed signing evidence URLs:', error?.message);
    return urlMap;
  }

  for (const item of data) {
    if (item.path && item.signedUrl) {
      urlMap.set(item.path, item.signedUrl);
    }
  }

  return urlMap;
}

/**
 * Hydrates ComplaintRow[] into contract ComplaintItem[] using batched queries.
 * Never returns citizen_id, latitude, or longitude.
 */
export async function buildComplaintItems(
  supabase: SupabaseClient,
  complaints: ComplaintRow[],
): Promise<ComplaintItem[]> {
  if (complaints.length === 0) {
    return [];
  }

  const ids = complaints.map((c) => c.id);

  const [evRes, assignRes, aiRes, citRes, decRes, reopenRes, authByEvId, histRes] = await Promise.all([
    supabase
      .from('evidence')
      .select(
        'id, complaint_id, evidence_type, image_path, image_hash, latitude, longitude, gps_accuracy, captured_at, created_at',
      )
      .in('complaint_id', ids)
      .order('created_at', { ascending: false }),
    supabase
      .from('assignments')
      .select('id, complaint_id, assigned_at, deadline_at')
      .in('complaint_id', ids)
      .order('assigned_at', { ascending: false })
      .order('id', { ascending: false }),
    supabase
      .from('ai_assessments')
      .select(
        'id, complaint_id, before_evidence_id, after_evidence_id, outcome, reason, same_location_confidence, image_quality, limitations, severity, model, created_at',
      )
      .in('complaint_id', ids)
      .order('created_at', { ascending: false }),
    supabase
      .from('citizen_responses')
      .select(
        'id, complaint_id, citizen_id, response, comment, quality_rating, verification_source, distance_meters, created_at',
      )
      .in('complaint_id', ids)
      .order('created_at', { ascending: false }),
    supabase
      .from('officer_decisions')
      .select('id, complaint_id, decision, reason, created_at')
      .in('complaint_id', ids)
      .order('created_at', { ascending: false }),
    supabase
      .from('reopen_events')
      .select('id, complaint_id, created_at')
      .in('complaint_id', ids)
      .order('created_at', { ascending: false }),
    fetchAuthenticityForComplaints(supabase, ids),
    supabase
      .from('complaint_department_history')
      .select(
        'id, complaint_id, previous_category, new_category, previous_department, new_department, previous_ward_id, new_ward_id, actor_role, reason, is_ai_auto, created_at',
      )
      .in('complaint_id', ids)
      .order('created_at', { ascending: false }),
  ]);

  if (evRes.error) throw new Error(`evidence query failed: ${evRes.error.message}`);
  if (assignRes.error) throw new Error(`assignments query failed: ${assignRes.error.message}`);
  if (aiRes.error) throw new Error(`ai_assessments query failed: ${aiRes.error.message}`);
  if (citRes.error) throw new Error(`citizen_responses query failed: ${citRes.error.message}`);
  if (decRes.error) throw new Error(`officer_decisions query failed: ${decRes.error.message}`);
  if (reopenRes.error) throw new Error(`reopen_events query failed: ${reopenRes.error.message}`);

  const evidenceRows = (evRes.data ?? []) as EvidenceRow[];
  const assignmentRows = (assignRes.data ?? []) as AssignmentRow[];
  const aiRows = (aiRes.data ?? []) as AiAssessmentRow[];
  const citizenRows = (citRes.data ?? []) as CitizenResponseRow[];
  const decisionRows = (decRes.data ?? []) as OfficerDecisionRow[];
  const reopenRows = (reopenRes.data ?? []) as ReopenEventRow[];

  const evidenceById = new Map<string, EvidenceRow>();
  const evidenceByComplaint = new Map<string, EvidenceRow[]>();
  for (const row of evidenceRows) {
    evidenceById.set(row.id, row);
    const list = evidenceByComplaint.get(row.complaint_id) ?? [];
    list.push(row);
    evidenceByComplaint.set(row.complaint_id, list);
  }

  const latestAssignmentByComplaint = new Map<string, AssignmentRow>();
  for (const row of assignmentRows) {
    if (!latestAssignmentByComplaint.has(row.complaint_id)) {
      latestAssignmentByComplaint.set(row.complaint_id, row);
    }
  }

  const aiByComplaint = new Map<string, AiAssessmentRow[]>();
  for (const row of aiRows) {
    const list = aiByComplaint.get(row.complaint_id) ?? [];
    list.push(row);
    aiByComplaint.set(row.complaint_id, list);
  }

  const citizenByComplaint = new Map<string, CitizenResponseRow[]>();
  for (const row of citizenRows) {
    const list = citizenByComplaint.get(row.complaint_id) ?? [];
    list.push(row);
    citizenByComplaint.set(row.complaint_id, list);
  }

  const latestDecisionByComplaint = new Map<string, OfficerDecisionRow>();
  for (const row of decisionRows) {
    if (!latestDecisionByComplaint.has(row.complaint_id)) {
      latestDecisionByComplaint.set(row.complaint_id, row);
    }
  }

  const latestReopenByComplaint = new Map<string, ReopenEventRow>();
  for (const row of reopenRows) {
    if (!latestReopenByComplaint.has(row.complaint_id)) {
      latestReopenByComplaint.set(row.complaint_id, row);
    }
  }

  const historyByComplaint = new Map<string, DepartmentHistoryItem[]>();
  for (const row of (histRes.data ?? []) as DepartmentHistoryRow[]) {
    const list = historyByComplaint.get(row.complaint_id) ?? [];
    list.push({
      id: row.id,
      complaint_id: row.complaint_id,
      previous_category: row.previous_category,
      new_category: row.new_category,
      previous_department: row.previous_department,
      new_department: row.new_department,
      previous_ward_id: row.previous_ward_id,
      new_ward_id: row.new_ward_id,
      actor_role: row.actor_role,
      reason: row.reason,
      is_ai_auto: row.is_ai_auto,
      created_at: row.created_at,
    });
    historyByComplaint.set(row.complaint_id, list);
  }

  // Collect all evidence paths needed for signing in a single batch call
  const pathsToSign: string[] = [];
  for (const c of complaints) {
    const evs = evidenceByComplaint.get(c.id) ?? [];
    const report = evs.find((e) => e.evidence_type === 'REPORT');
    if (report) pathsToSign.push(report.image_path);

    const newestAfter = evs.find((e) => e.evidence_type === 'AFTER');
    const cAi = aiByComplaint.get(c.id) ?? [];
    const currentAi = newestAfter
      ? cAi.find((a) => a.after_evidence_id === newestAfter.id)
      : undefined;

    if (currentAi) {
      const beforeEv = evidenceById.get(currentAi.before_evidence_id);
      const afterEv = evidenceById.get(currentAi.after_evidence_id);
      if (beforeEv) pathsToSign.push(beforeEv.image_path);
      if (afterEv) pathsToSign.push(afterEv.image_path);
    }
  }

  const signedUrls = await signEvidencePaths(supabase, pathsToSign);

  return complaints.map((c) => {
    const evs = evidenceByComplaint.get(c.id) ?? [];
    const report = evs.find((e) => e.evidence_type === 'REPORT');
    const newestAfter = evs.find((e) => e.evidence_type === 'AFTER');
    const newestBefore = evs.find((e) => e.evidence_type === 'BEFORE');

    const latestReopen = latestReopenByComplaint.get(c.id);
    const roundStartMs = latestReopen ? Date.parse(latestReopen.created_at) : 0;

    // latest_ai: newest assessment made from the newest AFTER photo
    const cAi = aiByComplaint.get(c.id) ?? [];
    const currentAiRow = newestAfter
      ? cAi.find((a) => a.after_evidence_id === newestAfter.id)
      : undefined;

    let latest_ai: AiAssessment | undefined;
    if (currentAiRow) {
      const beforeEv = evidenceById.get(currentAiRow.before_evidence_id);
      const afterEv = evidenceById.get(currentAiRow.after_evidence_id);
      latest_ai = {
        id: currentAiRow.id,
        complaint_id: currentAiRow.complaint_id,
        outcome: currentAiRow.outcome,
        reason: currentAiRow.reason,
        same_location_confidence: currentAiRow.same_location_confidence,
        image_quality: currentAiRow.image_quality,
        limitations: Array.isArray(currentAiRow.limitations) ? currentAiRow.limitations : [],
        severity: currentAiRow.severity ?? null,
        requires_human_review: true,
        model: currentAiRow.model,
        created_at: currentAiRow.created_at,
        before_photo_url: beforeEv ? (signedUrls.get(beforeEv.image_path) ?? '') : '',
        after_photo_url: afterEv ? (signedUrls.get(afterEv.image_path) ?? '') : '',
      };
    }

    // citizen_response: newest OWNER response created after newest AFTER photo
    // nearby_verification: aggregated NEARBY_CITIZEN responses created after newest AFTER photo
    let citizen_response: CitizenResponseState | undefined;
    let currentRoundCitizenAt: string | undefined;
    let nearby_verification;
    if (newestAfter) {
      const afterMs = Date.parse(newestAfter.created_at);
      const cResponses = citizenByComplaint.get(c.id) ?? [];
      const currentOwnerResp = cResponses.find(
        (r) =>
          (!r.verification_source || r.verification_source === 'OWNER') &&
          Date.parse(r.created_at) >= afterMs,
      );
      if (currentOwnerResp) {
        citizen_response = currentOwnerResp.response;
        currentRoundCitizenAt = currentOwnerResp.created_at;
      } else {
        citizen_response = 'AWAITING_RESPONSE';
      }

      nearby_verification = summarizeNearbyResponses(
        cResponses as NearbyResponseRow[],
        afterMs,
      );
    }

    const latestDecRow = latestDecisionByComplaint.get(c.id);
    const latest_decision: LatestDecision | undefined = latestDecRow
      ? {
          decision: latestDecRow.decision,
          reason: latestDecRow.reason,
          created_at: latestDecRow.created_at,
        }
      : undefined;

    const roundBefore =
      newestBefore && Date.parse(newestBefore.created_at) >= roundStartMs
        ? newestBefore.created_at
        : undefined;
    const roundAfter =
      newestAfter && Date.parse(newestAfter.created_at) >= roundStartMs
        ? newestAfter.created_at
        : undefined;
    const roundAi =
      currentAiRow && Date.parse(currentAiRow.created_at) >= roundStartMs
        ? currentAiRow.created_at
        : undefined;
    const roundDecision =
      latestDecRow && Date.parse(latestDecRow.created_at) >= roundStartMs
        ? latestDecRow.created_at
        : undefined;

    const timeline = buildTimeline(
      c,
      roundStartMs,
      latestAssignmentByComplaint.get(c.id)?.assigned_at,
      roundBefore,
      roundAfter,
      roundAi,
      currentRoundCitizenAt,
      roundDecision,
    );

    const reportGeo = buildEvidenceAuthenticityItem(report, report, authByEvId);
    const beforeGeo = buildEvidenceAuthenticityItem(newestBefore, report, authByEvId);
    const afterGeo = buildEvidenceAuthenticityItem(newestAfter, report, authByEvId);
    const geo_verification: GeoVerificationSummary | undefined =
      reportGeo || beforeGeo || afterGeo
        ? {
            ...(reportGeo ? { report: reportGeo } : {}),
            ...(beforeGeo ? { before: beforeGeo } : {}),
            ...(afterGeo ? { after: afterGeo } : {}),
          }
        : undefined;

    const latestAssign = latestAssignmentByComplaint.get(c.id);
    const assignmentDeadline = latestAssign?.deadline_at ?? null;
    const activeDeadline = assignmentDeadline ?? c.sla_deadline_at ?? null;
    const isOverdue =
      c.status !== 'VERIFIED_COMPLETE' &&
      Boolean(activeDeadline && Date.parse(activeDeadline) < Date.now());
    const deptHistory = historyByComplaint.get(c.id);

    return {
      id: c.id,
      title: c.title,
      description: c.description,
      category: c.category,
      ward_id: c.ward_id,
      status: c.status,
      created_at: c.created_at,
      photo_url: report ? (signedUrls.get(report.image_path) ?? '') : '',
      department: c.department ?? null,
      ai_predicted_category: c.ai_predicted_category ?? null,
      ai_category_confidence: c.ai_category_confidence ?? null,
      ai_classification_reason: c.ai_classification_reason ?? null,
      needs_manual_review: Boolean(c.needs_manual_review),
      priority: c.priority ?? 'LOW',
      vote_count: typeof c.vote_count === 'number' ? c.vote_count : 0,
      last_voted_at: c.last_voted_at ?? null,
      sla_deadline_at: c.sla_deadline_at ?? null,
      resolved_at: c.resolved_at ?? null,
      is_overdue: isOverdue,
      assignment_deadline_at: assignmentDeadline,
      ...(deptHistory ? { department_history: deptHistory } : {}),
      ...(latest_ai ? { latest_ai } : {}),
      ...(citizen_response ? { citizen_response } : {}),
      ...(nearby_verification ? { nearby_verification } : {}),
      ...(latest_decision ? { latest_decision } : {}),
      ...(geo_verification ? { geo_verification } : {}),
      timeline,
    };
  });
}
