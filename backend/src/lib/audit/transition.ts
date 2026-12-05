import type { ComplaintStatus, Role } from '../../../types/enums';
import { getSupabaseAdminClient } from '../supabase/admin';

export interface TransitionStep {
  toStatus?: ComplaintStatus;
  action: string;
}

export interface TransitionActor {
  id: string;
  role: Role;
}

export interface ApplyTransitionInput {
  complaintId: string;
  allowedFrom: ComplaintStatus[];
  steps: TransitionStep[];
  actor: TransitionActor;
  details?: Record<string, unknown>;
}

export type ApplyTransitionResult =
  | { ok: true; status: ComplaintStatus }
  | { ok: false; statusCode: 404 | 409 | 500; error: string };

/**
 * Phase 0C audit stub: logs the audit step server-side.
 * Phase 4 replaces applyTransition internally with the atomic database RPC
 * `apply_transition`, preserving this exact function signature.
 */
function appendAuditStub(
  complaintId: string,
  actor: TransitionActor,
  action: string,
  details?: Record<string, unknown>,
) {
  console.info('[audit:stub]', {
    complaintId,
    actorId: actor.id,
    actorRole: actor.role,
    action,
    details: details ?? {},
    at: new Date().toISOString(),
  });
}

/**
 * Single server-side helper allowed to change complaint status.
 * Checks allowed source status (409 on mismatch), updates status with the
 * service-role client, and records each audit step in order.
 */
export async function applyTransition(
  input: ApplyTransitionInput,
): Promise<ApplyTransitionResult> {
  const admin = getSupabaseAdminClient();

  const { data: complaint, error: readError } = await admin
    .from('complaints')
    .select('id, status')
    .eq('id', input.complaintId)
    .maybeSingle();

  if (readError) {
    console.error('[transition] Failed reading complaint:', readError.message);
    return { ok: false, statusCode: 500, error: 'Unable to update complaint status' };
  }

  if (!complaint) {
    return { ok: false, statusCode: 404, error: 'Complaint not found' };
  }

  const currentStatus = complaint.status as ComplaintStatus;
  if (!input.allowedFrom.includes(currentStatus)) {
    return {
      ok: false,
      statusCode: 409,
      error: `Action not allowed while complaint status is ${currentStatus}`,
    };
  }

  let latestStatus: ComplaintStatus = currentStatus;
  for (const step of input.steps) {
    if (step.toStatus && step.toStatus !== latestStatus) {
      const { error: updateError } = await admin
        .from('complaints')
        .update({ status: step.toStatus })
        .eq('id', input.complaintId);

      if (updateError) {
        console.error('[transition] Failed updating complaint status:', updateError.message);
        return { ok: false, statusCode: 500, error: 'Unable to update complaint status' };
      }

      latestStatus = step.toStatus;
    }

    appendAuditStub(input.complaintId, input.actor, step.action, input.details);
  }

  return { ok: true, status: latestStatus };
}
