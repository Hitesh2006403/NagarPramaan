import crypto from 'node:crypto';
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

function sortJsonKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortJsonKeys);
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const val = record[key];
      if (val !== undefined) {
        sorted[key] = sortJsonKeys(val);
      }
    }
    return sorted;
  }
  return value;
}

function hashEventDetails(details?: Record<string, unknown>): string {
  const canonical = JSON.stringify(sortJsonKeys(details ?? {}));
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * Single server-side helper allowed to change complaint status.
 * Atomically checks allowed source state, updates status, and appends
 * hash-linked audit log rows inside Postgres via `apply_transition`.
 */
export async function applyTransition(
  input: ApplyTransitionInput,
): Promise<ApplyTransitionResult> {
  const admin = getSupabaseAdminClient();
  const payloadHash = hashEventDetails(input.details);

  const stepsPayload = input.steps.map((s) => ({
    to_status: s.toStatus ?? null,
    action: s.action,
  }));

  const { data, error } = await admin.rpc('apply_transition', {
    p_complaint_id: input.complaintId,
    p_allowed_from: input.allowedFrom,
    p_steps: stepsPayload,
    p_actor_id: input.actor.id,
    p_actor_role: input.actor.role,
    p_payload_hash: payloadHash,
  });

  if (error) {
    if (error.code === 'P0002' || error.message.includes('COMPLAINT_NOT_FOUND')) {
      return { ok: false, statusCode: 404, error: 'Complaint not found' };
    }
    if (error.code === 'P0001' && error.message.includes('INVALID_STATE:')) {
      const state = error.message.split('INVALID_STATE:')[1]?.trim() ?? 'unknown';
      return {
        ok: false,
        statusCode: 409,
        error: `Action not allowed while complaint status is ${state}`,
      };
    }
    console.error('[transition] apply_transition RPC error:', error.message);
    return { ok: false, statusCode: 500, error: 'Unable to update complaint status' };
  }

  return { ok: true, status: data as ComplaintStatus };
}
