/**
 * Controls mock vs. real API routing.
 *
 * Master switch: NEXT_PUBLIC_USE_MOCKS === "true".
 * When the master switch is false or unset, EVERY endpoint hits the real backend
 * and REAL_ENDPOINTS is ignored.
 *
 * While NEXT_PUBLIC_USE_MOCKS is "true", add endpoint keys here as Member B ships
 * them so individual screens can switch to the real API without waiting for all 12.
 */

export type EndpointKey =
  | "complaints.create"
  | "complaints.list"
  | "complaints.detail"
  | "assignments.list"
  | "assignments.create"
  | "contractor.jobs"
  | "evidence.upload"
  | "ai.compare"
  | "citizen.response"
  | "officer.decision"
  | "officer.reopen"
  | "audit.list"
  | "dashboard.get";

export const REAL_ENDPOINTS: ReadonlySet<EndpointKey> = new Set<EndpointKey>([
  // Add endpoint keys here as Member B announces them, e.g.:
  // "complaints.list",
  // "complaints.create",
]);

export const USE_MOCKS_MASTER =
  process.env.NEXT_PUBLIC_USE_MOCKS === "true";

export function shouldUseMock(endpoint: EndpointKey): boolean {
  if (!USE_MOCKS_MASTER) {
    return false;
  }
  return !REAL_ENDPOINTS.has(endpoint);
}
