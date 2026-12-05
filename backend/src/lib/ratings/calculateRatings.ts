import { getSupabaseAdminClient } from '../supabase/admin';
import type { ContractorRating, WardRating } from '../../../types/api';

/**
 * Minimum number of completed/evaluated complaints before publishing a numeric
 * 1.0–5.0 star rating. Below this threshold, star_rating remains `null` so the UI
 * displays "Insufficient data" instead of an inflated score from tiny samples.
 */
export const MIN_RATING_SAMPLE_THRESHOLD = 3;

const WARD_WEIGHTS = {
  verifiedOutcome: 0.3,
  citizenSatisfaction: 0.25,
  timelinessSla: 0.25,
  consistencyLowDispute: 0.2,
} as const;

const CONTRACTOR_WEIGHTS = {
  verifiedCompletion: 0.3,
  citizenQuality: 0.25,
  deadlineAdherence: 0.25,
  consistencyLowDispute: 0.2,
} as const;

const DEFAULT_WARD_SLA_HOURS = 72;

function clamp01(val: number): number {
  return Math.min(1, Math.max(0, val));
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function scoreToStars(composite01: number): number {
  return round2(1 + 4 * clamp01(composite01));
}

function scoreCitizenResponse(
  response: string,
  qualityRating: number | null,
): number {
  const outcomeScore =
    response === 'FIXED' ? 1.0 : response === 'PARTIALLY_FIXED' ? 0.5 : 0.0;
  if (typeof qualityRating === 'number' && qualityRating >= 1 && qualityRating <= 5) {
    const starNorm = (qualityRating - 1) / 4;
    return 0.6 * outcomeScore + 0.4 * starNorm;
  }
  return outcomeScore;
}

/**
 * Computes and persists the Ward Performance Rating (`public.ward_ratings`) using:
 * - 30% Verified Repair Outcome Rate (VERIFIED_COMPLETE weighted 1.0x vs unverified AFTER claims 0.35x)
 * - 25% Citizen Satisfaction (computed ONLY from valid citizen responses; unanswered cases are tracked separately and not penalized)
 * - 25% Resolution Timeliness vs 72h SLA + active overdue complaint ratio penalty
 * - 20% Low Dispute Rate & First-Pass Consistency (penalizing reopens & disputed repairs)
 */
export async function recalculateWardRating(wardId: string): Promise<WardRating> {
  const admin = getSupabaseAdminClient();
  const nowMs = Date.now();

  const { data: wardRow } = await admin
    .from('wards')
    .select('id, name')
    .eq('id', wardId)
    .maybeSingle();

  const { data: complaints, error: compErr } = await admin
    .from('complaints')
    .select('id, status, created_at, sla_deadline_at, resolved_at')
    .eq('ward_id', wardId);

  if (compErr) {
    throw new Error(`Failed loading ward complaints for rating: ${compErr.message}`);
  }

  const rows = complaints ?? [];
  const cIds = rows.map((c) => c.id);

  const [evRes, respRes, decRes, reopenRes] =
    cIds.length > 0
      ? await Promise.all([
          admin
            .from('evidence')
            .select('complaint_id, evidence_type, created_at')
            .in('complaint_id', cIds)
            .eq('evidence_type', 'AFTER')
            .order('created_at', { ascending: false }),
          admin
            .from('citizen_responses')
            .select('complaint_id, citizen_id, response, quality_rating, verification_source, created_at')
            .in('complaint_id', cIds)
            .order('created_at', { ascending: false }),
          admin
            .from('officer_decisions')
            .select('complaint_id, decision, created_at')
            .in('complaint_id', cIds)
            .order('created_at', { ascending: false }),
          admin
            .from('reopen_events')
            .select('complaint_id')
            .in('complaint_id', cIds),
        ])
      : [
          { data: [], error: null },
          { data: [], error: null },
          { data: [], error: null },
          { data: [], error: null },
        ];

  const afterByComplaint = new Map<string, string>();
  for (const e of evRes.data ?? []) {
    if (!afterByComplaint.has(e.complaint_id)) {
      afterByComplaint.set(e.complaint_id, e.created_at);
    }
  }

  const respsByComplaint = new Map<
    string,
    Array<{ citizen_id: string; response: string; quality_rating: number | null; created_at: string }>
  >();
  const seenCitizenPerComp = new Set<string>();
  for (const r of respRes.data ?? []) {
    const key = `${r.complaint_id}:${r.citizen_id}`;
    if (!seenCitizenPerComp.has(key)) {
      seenCitizenPerComp.add(key);
      const arr = respsByComplaint.get(r.complaint_id) ?? [];
      arr.push(r);
      respsByComplaint.set(r.complaint_id, arr);
    }
  }

  const latestDecByComplaint = new Map<string, { decision: string; created_at: string }>();
  for (const d of decRes.data ?? []) {
    if (!latestDecByComplaint.has(d.complaint_id)) {
      latestDecByComplaint.set(d.complaint_id, d);
    }
  }

  const reopenedSet = new Set((reopenRes.data ?? []).map((r) => r.complaint_id));

  let verifiedRepairs = 0;
  let unverifiedAfterOnly = 0;
  let disputedComplaints = 0;
  let overdueComplaints = 0;
  let unansweredComplaints = 0;
  let ratingsCount = 0;
  let satisfactionSum = 0;
  const completionHoursList: number[] = [];
  let firstPassVerified = 0;

  for (const c of rows) {
    const isVerified = c.status === 'VERIFIED_COMPLETE';
    const hasAfter = afterByComplaint.has(c.id);
    const latestDec = latestDecByComplaint.get(c.id);
    const isDisputed =
      c.status === 'DISPUTE_REVIEW' ||
      c.status === 'CITIZEN_REJECTS' ||
      c.status === 'FURTHER_REPAIR_REQUIRED' ||
      latestDec?.decision === 'FURTHER_REPAIR_REQUIRED' ||
      latestDec?.decision === 'DISPUTE_UNDER_REVIEW';

    if (isVerified) {
      verifiedRepairs += 1;
      if (!reopenedSet.has(c.id)) {
        firstPassVerified += 1;
      }
      const endIso = c.resolved_at ?? latestDec?.created_at ?? afterByComplaint.get(c.id);
      if (endIso) {
        const hrs = Math.max(0.1, (Date.parse(endIso) - Date.parse(c.created_at)) / 3_600_000);
        completionHoursList.push(hrs);
      }
    } else if (hasAfter) {
      unverifiedAfterOnly += 1;
    }

    if (isDisputed) {
      disputedComplaints += 1;
    }

    if (!isVerified && c.sla_deadline_at && Date.parse(c.sla_deadline_at) < nowMs) {
      overdueComplaints += 1;
    }

    const cResps = respsByComplaint.get(c.id) ?? [];
    if (cResps.length > 0) {
      for (const resp of cResps) {
        ratingsCount += 1;
        satisfactionSum += scoreCitizenResponse(resp.response, resp.quality_rating ?? null);
      }
    } else if (c.status === 'AWAITING_CITIZEN' || (hasAfter && !isVerified)) {
      // Track unanswered cases separately without penalizing satisfaction
      unansweredComplaints += 1;
    }
  }

  const totalComplaints = rows.length;
  const completedComplaints = verifiedRepairs;
  const claimedOrResolved = verifiedRepairs + unverifiedAfterOnly;
  const verificationPct =
    claimedOrResolved > 0 ? round2((verifiedRepairs / claimedOrResolved) * 100) : null;
  const satisfactionPct =
    ratingsCount > 0 ? round2((satisfactionSum / ratingsCount) * 100) : null;
  const avgCompletionHours =
    completionHoursList.length > 0
      ? round2(
          completionHoursList.reduce((sum, h) => sum + h, 0) / completionHoursList.length,
        )
      : null;
  const consistencyPct =
    verifiedRepairs > 0
      ? round2((firstPassVerified / verifiedRepairs) * 100)
      : totalComplaints > 0
        ? round2((1 - Math.min(1, disputedComplaints / totalComplaints)) * 100)
        : null;

  const hasSufficientData = completedComplaints >= MIN_RATING_SAMPLE_THRESHOLD;
  let starRating: number | null = null;

  if (hasSufficientData) {
    const weightedVerified = verifiedRepairs + 0.35 * unverifiedAfterOnly;
    const outcomeDenom = Math.max(1, verifiedRepairs + unverifiedAfterOnly + disputedComplaints + overdueComplaints);
    const verifiedFactor = clamp01(weightedVerified / outcomeDenom);

    const satisfactionFactor =
      ratingsCount > 0 ? clamp01(satisfactionSum / ratingsCount) : 0.65;

    const avgHrs = avgCompletionHours ?? DEFAULT_WARD_SLA_HOURS;
    const speedNorm = clamp01(1 - Math.max(0, avgHrs - DEFAULT_WARD_SLA_HOURS) / 168);
    const overduePenalty = totalComplaints > 0 ? overdueComplaints / totalComplaints : 0;
    const timelinessFactor = clamp01(speedNorm * (1 - 0.5 * overduePenalty));

    const disputeRatio = clamp01(
      disputedComplaints / Math.max(1, completedComplaints + disputedComplaints),
    );
    const firstPassFactor = verifiedRepairs > 0 ? firstPassVerified / verifiedRepairs : 0.7;
    const consistencyFactor = clamp01(0.55 * (1 - disputeRatio) + 0.45 * firstPassFactor);

    const composite =
      WARD_WEIGHTS.verifiedOutcome * verifiedFactor +
      WARD_WEIGHTS.citizenSatisfaction * satisfactionFactor +
      WARD_WEIGHTS.timelinessSla * timelinessFactor +
      WARD_WEIGHTS.consistencyLowDispute * consistencyFactor;

    starRating = scoreToStars(composite);
  }

  const record: WardRating = {
    ward_id: wardId,
    ward_name: wardRow?.name ?? undefined,
    star_rating: starRating,
    has_sufficient_data: hasSufficientData,
    min_sample_threshold: MIN_RATING_SAMPLE_THRESHOLD,
    total_complaints: totalComplaints,
    completed_complaints: completedComplaints,
    verified_repairs: verifiedRepairs,
    disputed_complaints: disputedComplaints,
    overdue_complaints: overdueComplaints,
    unanswered_complaints: unansweredComplaints,
    ratings_count: ratingsCount,
    satisfaction_pct: satisfactionPct,
    verification_pct: verificationPct,
    avg_completion_hours: avgCompletionHours,
    consistency_pct: consistencyPct,
    updated_at: new Date().toISOString(),
  };

  const { error: upsertErr } = await admin.from('ward_ratings').upsert(
    {
      ward_id: wardId,
      star_rating: record.star_rating,
      has_sufficient_data: record.has_sufficient_data,
      min_sample_threshold: record.min_sample_threshold,
      total_complaints: record.total_complaints,
      completed_complaints: record.completed_complaints,
      verified_repairs: record.verified_repairs,
      disputed_complaints: record.disputed_complaints,
      overdue_complaints: record.overdue_complaints,
      unanswered_complaints: record.unanswered_complaints,
      ratings_count: record.ratings_count,
      satisfaction_pct: record.satisfaction_pct,
      verification_pct: record.verification_pct,
      avg_completion_hours: record.avg_completion_hours,
      consistency_pct: record.consistency_pct,
      updated_at: record.updated_at,
    },
    { onConflict: 'ward_id' },
  );

  if (upsertErr) {
    console.warn('[ratings/ward] Could not persist ward_ratings:', upsertErr.message);
  }

  return record;
}

/**
 * Computes and persists the Contractor Performance Rating (`public.contractor_ratings`) using:
 * - 30% Verified Completion Rate (VERIFIED_COMPLETE weighted 1.0x vs AFTER-only claims 0.35x)
 * - 25% Citizen Confirmation Quality (valid responses only; unanswered complaints kept separate)
 * - 25% Deadline Adherence (actual assignment completion vs assigned deadline_at + open overdue penalty)
 * - 20% Low Incomplete / Dispute Ratio & First-Pass Consistency
 */
export async function recalculateContractorRating(
  contractorId: string,
): Promise<ContractorRating> {
  const admin = getSupabaseAdminClient();
  const nowMs = Date.now();

  const { data: profileRow } = await admin
    .from('profiles')
    .select('id, full_name')
    .eq('id', contractorId)
    .maybeSingle();

  const { data: allAssignments, error: assignErr } = await admin
    .from('assignments')
    .select('id, complaint_id, contractor_id, assigned_at, deadline_at')
    .order('assigned_at', { ascending: false })
    .order('id', { ascending: false });

  if (assignErr) {
    throw new Error(`Failed loading contractor assignments: ${assignErr.message}`);
  }

  // Only evaluate complaints where this contractor is currently the newest assignee
  const activeComplaintAssignment = new Map<
    string,
    { id: string; assigned_at: string; deadline_at: string | null }
  >();
  const seenComplaints = new Set<string>();
  for (const a of allAssignments ?? []) {
    if (!seenComplaints.has(a.complaint_id)) {
      seenComplaints.add(a.complaint_id);
      if (a.contractor_id === contractorId) {
        activeComplaintAssignment.set(a.complaint_id, {
          id: a.id,
          assigned_at: a.assigned_at,
          deadline_at: a.deadline_at ?? null,
        });
      }
    }
  }

  const cIds = Array.from(activeComplaintAssignment.keys());

  const [compRes, evRes, respRes, decRes, reopenRes] =
    cIds.length > 0
      ? await Promise.all([
          admin
            .from('complaints')
            .select('id, status, resolved_at')
            .in('id', cIds),
          admin
            .from('evidence')
            .select('complaint_id, evidence_type, created_at')
            .in('complaint_id', cIds)
            .eq('evidence_type', 'AFTER')
            .order('created_at', { ascending: false }),
          admin
            .from('citizen_responses')
            .select('complaint_id, citizen_id, response, quality_rating, verification_source, created_at')
            .in('complaint_id', cIds)
            .order('created_at', { ascending: false }),
          admin
            .from('officer_decisions')
            .select('complaint_id, decision, created_at')
            .in('complaint_id', cIds)
            .order('created_at', { ascending: false }),
          admin
            .from('reopen_events')
            .select('complaint_id')
            .in('complaint_id', cIds),
        ])
      : [
          { data: [], error: null },
          { data: [], error: null },
          { data: [], error: null },
          { data: [], error: null },
          { data: [], error: null },
        ];

  const afterByComplaint = new Map<string, string>();
  for (const e of evRes.data ?? []) {
    if (!afterByComplaint.has(e.complaint_id)) {
      afterByComplaint.set(e.complaint_id, e.created_at);
    }
  }

  const respsByComplaint = new Map<
    string,
    Array<{ citizen_id: string; response: string; quality_rating: number | null; created_at: string }>
  >();
  const seenCitizenPerComp = new Set<string>();
  for (const r of respRes.data ?? []) {
    const key = `${r.complaint_id}:${r.citizen_id}`;
    if (!seenCitizenPerComp.has(key)) {
      seenCitizenPerComp.add(key);
      const arr = respsByComplaint.get(r.complaint_id) ?? [];
      arr.push(r);
      respsByComplaint.set(r.complaint_id, arr);
    }
  }

  const latestDecByComplaint = new Map<string, { decision: string; created_at: string }>();
  for (const d of decRes.data ?? []) {
    if (!latestDecByComplaint.has(d.complaint_id)) {
      latestDecByComplaint.set(d.complaint_id, d);
    }
  }

  const reopenedSet = new Set((reopenRes.data ?? []).map((r) => r.complaint_id));

  let verifiedRepairs = 0;
  let unverifiedAfterOnly = 0;
  let disputedOrIncomplete = 0;
  let overdueComplaints = 0;
  let unansweredComplaints = 0;
  let ratingsCount = 0;
  let satisfactionSum = 0;
  let measuredDeadlines = 0;
  let onTimeCount = 0;
  let firstPassVerified = 0;
  const completionHoursList: number[] = [];

  for (const c of compRes.data ?? []) {
    const assign = activeComplaintAssignment.get(c.id)!;
    const isVerified = c.status === 'VERIFIED_COMPLETE';
    const afterAt = afterByComplaint.get(c.id);
    const hasAfter = Boolean(afterAt);
    const latestDec = latestDecByComplaint.get(c.id);
    const isDisputed =
      c.status === 'DISPUTE_REVIEW' ||
      c.status === 'CITIZEN_REJECTS' ||
      c.status === 'FURTHER_REPAIR_REQUIRED' ||
      latestDec?.decision === 'FURTHER_REPAIR_REQUIRED' ||
      latestDec?.decision === 'DISPUTE_UNDER_REVIEW';

    if (isVerified) {
      verifiedRepairs += 1;
      if (!reopenedSet.has(c.id)) {
        firstPassVerified += 1;
      }
    } else if (hasAfter) {
      unverifiedAfterOnly += 1;
    }

    if (isDisputed) {
      disputedOrIncomplete += 1;
    }

    const workDoneAt = afterAt ?? c.resolved_at ?? latestDec?.created_at ?? null;
    if (workDoneAt) {
      const durHrs = Math.max(0.1, (Date.parse(workDoneAt) - Date.parse(assign.assigned_at)) / 3_600_000);
      completionHoursList.push(durHrs);
      if (assign.deadline_at) {
        measuredDeadlines += 1;
        if (Date.parse(workDoneAt) <= Date.parse(assign.deadline_at)) {
          onTimeCount += 1;
        }
      }
    } else if (assign.deadline_at && Date.parse(assign.deadline_at) < nowMs) {
      overdueComplaints += 1;
    }

    const cResps = respsByComplaint.get(c.id) ?? [];
    if (cResps.length > 0) {
      for (const resp of cResps) {
        ratingsCount += 1;
        satisfactionSum += scoreCitizenResponse(resp.response, resp.quality_rating ?? null);
      }
    } else if (c.status === 'AWAITING_CITIZEN' || (hasAfter && !isVerified)) {
      unansweredComplaints += 1;
    }
  }

  const totalAssignments = activeComplaintAssignment.size;
  const completedComplaints = verifiedRepairs;
  const denomVerify = verifiedRepairs + unverifiedAfterOnly + disputedOrIncomplete;
  const verificationPct =
    denomVerify > 0 ? round2((verifiedRepairs / denomVerify) * 100) : null;
  const satisfactionPct =
    ratingsCount > 0 ? round2((satisfactionSum / ratingsCount) * 100) : null;
  const onTimePct =
    measuredDeadlines > 0 ? round2((onTimeCount / measuredDeadlines) * 100) : null;
  const avgCompletionHours =
    completionHoursList.length > 0
      ? round2(
          completionHoursList.reduce((sum, h) => sum + h, 0) / completionHoursList.length,
        )
      : null;
  const consistencyPct =
    verifiedRepairs > 0
      ? round2((firstPassVerified / verifiedRepairs) * 100)
      : totalAssignments > 0
        ? round2((1 - Math.min(1, disputedOrIncomplete / totalAssignments)) * 100)
        : null;

  const hasSufficientData = completedComplaints >= MIN_RATING_SAMPLE_THRESHOLD;
  let starRating: number | null = null;

  if (hasSufficientData) {
    const weightedCompleted = verifiedRepairs + 0.35 * unverifiedAfterOnly;
    const completionFactor = clamp01(
      weightedCompleted / Math.max(1, verifiedRepairs + unverifiedAfterOnly + disputedOrIncomplete + overdueComplaints),
    );
    const qualityFactor =
      ratingsCount > 0 ? clamp01(satisfactionSum / ratingsCount) : 0.65;
    const baseOnTime = measuredDeadlines > 0 ? onTimeCount / measuredDeadlines : 0.7;
    const overduePenalty = totalAssignments > 0 ? overdueComplaints / totalAssignments : 0;
    const deadlineFactor = clamp01(baseOnTime * (1 - 0.5 * overduePenalty));
    const disputeRatio = clamp01(
      disputedOrIncomplete / Math.max(1, completedComplaints + disputedOrIncomplete),
    );
    const firstPassFactor = verifiedRepairs > 0 ? firstPassVerified / verifiedRepairs : 0.7;
    const consistencyFactor = clamp01(0.55 * (1 - disputeRatio) + 0.45 * firstPassFactor);

    const composite =
      CONTRACTOR_WEIGHTS.verifiedCompletion * completionFactor +
      CONTRACTOR_WEIGHTS.citizenQuality * qualityFactor +
      CONTRACTOR_WEIGHTS.deadlineAdherence * deadlineFactor +
      CONTRACTOR_WEIGHTS.consistencyLowDispute * consistencyFactor;

    starRating = scoreToStars(composite);
  }

  const record: ContractorRating = {
    contractor_id: contractorId,
    contractor_name: profileRow?.full_name ?? undefined,
    star_rating: starRating,
    has_sufficient_data: hasSufficientData,
    min_sample_threshold: MIN_RATING_SAMPLE_THRESHOLD,
    total_assignments: totalAssignments,
    completed_complaints: completedComplaints,
    verified_repairs: verifiedRepairs,
    disputed_complaints: disputedOrIncomplete,
    overdue_complaints: overdueComplaints,
    unanswered_complaints: unansweredComplaints,
    ratings_count: ratingsCount,
    satisfaction_pct: satisfactionPct,
    verification_pct: verificationPct,
    on_time_pct: onTimePct,
    avg_completion_hours: avgCompletionHours,
    consistency_pct: consistencyPct,
    updated_at: new Date().toISOString(),
  };

  const { error: upsertErr } = await admin.from('contractor_ratings').upsert(
    {
      contractor_id: contractorId,
      star_rating: record.star_rating,
      has_sufficient_data: record.has_sufficient_data,
      min_sample_threshold: record.min_sample_threshold,
      total_assignments: record.total_assignments,
      completed_complaints: record.completed_complaints,
      verified_repairs: record.verified_repairs,
      disputed_complaints: record.disputed_complaints,
      overdue_complaints: record.overdue_complaints,
      unanswered_complaints: record.unanswered_complaints,
      ratings_count: record.ratings_count,
      satisfaction_pct: record.satisfaction_pct,
      verification_pct: record.verification_pct,
      on_time_pct: record.on_time_pct,
      avg_completion_hours: record.avg_completion_hours,
      consistency_pct: record.consistency_pct,
      updated_at: record.updated_at,
    },
    { onConflict: 'contractor_id' },
  );

  if (upsertErr) {
    console.warn('[ratings/contractor] Could not persist contractor_ratings:', upsertErr.message);
  }

  return record;
}

/**
 * Recalculates both Ward and newest Contractor ratings for a complaint.
 */
export async function recalculateRatingsForComplaint(complaintId: string): Promise<void> {
  const admin = getSupabaseAdminClient();
  const [{ data: comp }, { data: assign }] = await Promise.all([
    admin.from('complaints').select('ward_id').eq('id', complaintId).maybeSingle(),
    admin
      .from('assignments')
      .select('contractor_id')
      .eq('complaint_id', complaintId)
      .order('assigned_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const tasks: Promise<unknown>[] = [];
  if (comp?.ward_id) {
    tasks.push(recalculateWardRating(comp.ward_id));
  }
  if (assign?.contractor_id) {
    tasks.push(recalculateContractorRating(assign.contractor_id));
  }
  await Promise.all(tasks);
}
