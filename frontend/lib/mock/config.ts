import type { EndpointKey } from "@/lib/client/api-config";
import type { Role } from "@/lib/client/contract";

export const MOCK_LATENCY_MS = {
  min: 300,
  max: 800,
} as const;

/**
 * Set any endpoint key to an error { status, message } to force it to fail in mock mode.
 * Example: "evidence.upload": { status: 500, message: "Simulated upload failure" }
 */
export const FORCED_MOCK_ERRORS: Partial<
  Record<EndpointKey, { status: number; message: string }>
> = {};

/**
 * Toggle to test broken audit chain or zero-denominator dashboard states in mock mode.
 */
export const MOCK_TEST_FLAGS = {
  forceBrokenAuditChain: false,
  forceZeroDenominatorDashboard: false,
} as const;

export const MOCK_ROLE_STORAGE_KEY = "nagarpramaan_mock_role";

export function getMockRole(): Role {
  if (typeof window === "undefined") {
    return "CITIZEN";
  }
  const stored = window.sessionStorage.getItem(MOCK_ROLE_STORAGE_KEY);
  if (
    stored === "CITIZEN" ||
    stored === "CONTRACTOR" ||
    stored === "OFFICER" ||
    stored === "ADMIN"
  ) {
    return stored;
  }
  return "CITIZEN";
}

export function setMockRole(role: Role): void {
  if (typeof window !== "undefined") {
    window.sessionStorage.setItem(MOCK_ROLE_STORAGE_KEY, role);
  }
}

export function clearMockRole(): void {
  if (typeof window !== "undefined") {
    window.sessionStorage.removeItem(MOCK_ROLE_STORAGE_KEY);
  }
}

export async function simulateMockLatency(): Promise<void> {
  const { min, max } = MOCK_LATENCY_MS;
  const delay = Math.floor(Math.random() * (max - min + 1)) + min;
  await new Promise((resolve) => setTimeout(resolve, delay));
}
