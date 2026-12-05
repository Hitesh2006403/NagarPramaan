import { z } from "zod";
import { shouldUseMock } from "@/lib/client/api-config";
import { getAccessToken } from "@/lib/supabase/client";
import {
  type AiAssessment,
  AiAssessmentSchema,
  type AiCompareInput,
  ApiErrorBodySchema,
  type AssignContractorInput,
  type AssignContractorResponse,
  AssignContractorResponseSchema,
  type CitizenNotification,
  CitizenNotificationSchema,
  type CitizenResponsePayload,
  type CitizenResponseResult,
  CitizenResponseResultSchema,
  type ComplaintItem,
  ComplaintItemSchema,
  ComplaintStatusSchema,
  type CreateComplaintResponse,
  CreateComplaintResponseSchema,
  type DashboardData,
  DashboardDataSchema,
  type EvidenceAuthenticity,
  EvidenceAuthenticitySchema,
  type GeoVerificationSummary,
  GeoVerificationSummarySchema,
  type GetAssignmentsResponse,
  GetAssignmentsResponseSchema,
  type GetAuditResponse,
  GetAuditResponseSchema,
  type GetComplaintsResponse,
  GetComplaintsResponseSchema,
  type GetContractorJobsResponse,
  GetContractorJobsResponseSchema,
  type GetNearbyComplaintsResponse,
  GetNearbyComplaintsResponseSchema,
  type GetRatingsResponse,
  GetRatingsResponseSchema,
  type KannadaVoiceParseResponse,
  KannadaVoiceParseResponseSchema,
  type NearbyComplaintDetail,
  NearbyComplaintDetailSchema,
  type NearbyVerificationSummary,
  NearbyVerificationSummarySchema,
  type NearbyVerifyPayload,
  type OfficerClassificationCorrectionInput,
  type OfficerDecisionPayload,
  type OfficerDecisionResult,
  OfficerDecisionResultSchema,
  type ReopenPayload,
  type ReopenResult,
  ReopenResultSchema,
  type UploadEvidenceResponse,
  UploadEvidenceResponseSchema,
  type VoteResponse,
  VoteResponseSchema,
} from "@/lib/client/contract";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/**
 * Parses a Zod schema and surfaces the exact failing field path if the server response
 * drifts from `shared/API_CONTRACT.md`.
 */
function parseWithContract<T>(schema: z.ZodType<T>, data: unknown, label: string): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue?.path?.length ? issue.path.join(".") : "(root)";
    throw new ApiError(
      500,
      `Contract mismatch in ${label} at "${path}": ${issue?.message ?? "invalid shape"}`,
    );
  }
  return result.data;
}

async function fetchJson<T>(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  schema: z.ZodType<T>,
  label: string,
): Promise<T> {
  const headers = new Headers(init?.headers);
  if (!headers.has("Authorization")) {
    const token = await getAccessToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }

  const response = await fetch(input, { ...init, headers });
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    if (!response.ok) {
      throw new ApiError(response.status, response.statusText || "Request failed");
    }
    throw new ApiError(500, `Expected JSON response from ${label}`);
  }

  if (!response.ok) {
    const parsedErr = ApiErrorBodySchema.safeParse(body);
    const message = parsedErr.success
      ? parsedErr.data.error
      : `Request failed with status ${response.status}`;
    throw new ApiError(response.status, message);
  }

  return parseWithContract(schema, body, label);
}

/**
 * Gap 6: `GET /api/complaints?id=` says "one complaint with timeline" without specifying
 * whether it is wrapped as `{ complaint: ComplaintItem }` or returned as a bare `ComplaintItem`.
 * Handled in this single place.
 */
const ComplaintDetailEnvelopeSchema = z.union([
  ComplaintItemSchema,
  z.object({ complaint: ComplaintItemSchema }),
]);

function unwrapComplaintDetail(
  raw: z.infer<typeof ComplaintDetailEnvelopeSchema>,
): ComplaintItem {
  return "complaint" in raw ? raw.complaint : raw;
}

async function loadMocks() {
  return import("@/lib/mock/handlers");
}

function handleMockError(err: unknown): never {
  if (
    err &&
    typeof err === "object" &&
    "status" in err &&
    typeof (err as { status: unknown }).status === "number" &&
    err instanceof Error
  ) {
    throw new ApiError((err as { status: number }).status, err.message);
  }
  throw err;
}

export async function createComplaint(
  formData: FormData,
): Promise<CreateComplaintResponse> {
  if (process.env.NEXT_PUBLIC_USE_MOCKS === "true" && shouldUseMock("complaints.create")) {
    try {
      const mocks = await loadMocks();
      const raw = await mocks.mockCreateComplaint(formData);
      return parseWithContract(CreateComplaintResponseSchema, raw, "POST /api/complaints (mock)");
    } catch (err) {
      handleMockError(err);
    }
  }
  return fetchJson(
    "/api/complaints",
    { method: "POST", body: formData },
    CreateComplaintResponseSchema,
    "POST /api/complaints",
  );
}

export async function getComplaints(): Promise<GetComplaintsResponse> {
  if (process.env.NEXT_PUBLIC_USE_MOCKS === "true" && shouldUseMock("complaints.list")) {
    try {
      const mocks = await loadMocks();
      const raw = await mocks.mockGetComplaints();
      return parseWithContract(GetComplaintsResponseSchema, raw, "GET /api/complaints (mock)");
    } catch (err) {
      handleMockError(err);
    }
  }
  return fetchJson(
    "/api/complaints",
    { method: "GET" },
    GetComplaintsResponseSchema,
    "GET /api/complaints",
  );
}

export async function getComplaintById(id: string): Promise<ComplaintItem> {
  if (process.env.NEXT_PUBLIC_USE_MOCKS === "true" && shouldUseMock("complaints.detail")) {
    try {
      const mocks = await loadMocks();
      const raw = await mocks.mockGetComplaintById(id);
      return parseWithContract(ComplaintItemSchema, raw, "GET /api/complaints?id= (mock)");
    } catch (err) {
      handleMockError(err);
    }
  }
  const raw = await fetchJson(
    `/api/complaints?id=${encodeURIComponent(id)}`,
    { method: "GET" },
    ComplaintDetailEnvelopeSchema,
    "GET /api/complaints?id=",
  );
  return unwrapComplaintDetail(raw);
}

export async function getAssignments(): Promise<GetAssignmentsResponse> {
  if (process.env.NEXT_PUBLIC_USE_MOCKS === "true" && shouldUseMock("assignments.list")) {
    try {
      const mocks = await loadMocks();
      const raw = await mocks.mockGetAssignments();
      return parseWithContract(GetAssignmentsResponseSchema, raw, "GET /api/assignments (mock)");
    } catch (err) {
      handleMockError(err);
    }
  }
  return fetchJson(
    "/api/assignments",
    { method: "GET" },
    GetAssignmentsResponseSchema,
    "GET /api/assignments",
  );
}

export async function assignContractor(
  input: AssignContractorInput,
): Promise<AssignContractorResponse> {
  if (process.env.NEXT_PUBLIC_USE_MOCKS === "true" && shouldUseMock("assignments.create")) {
    try {
      const mocks = await loadMocks();
      const raw = await mocks.mockAssignContractor(input);
      return parseWithContract(AssignContractorResponseSchema, raw, "POST /api/assignments (mock)");
    } catch (err) {
      handleMockError(err);
    }
  }
  return fetchJson(
    "/api/assignments",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    AssignContractorResponseSchema,
    "POST /api/assignments",
  );
}

export async function getContractorJobs(): Promise<GetContractorJobsResponse> {
  if (process.env.NEXT_PUBLIC_USE_MOCKS === "true" && shouldUseMock("contractor.jobs")) {
    try {
      const mocks = await loadMocks();
      const raw = await mocks.mockGetContractorJobs();
      return parseWithContract(GetContractorJobsResponseSchema, raw, "GET /api/contractor/jobs (mock)");
    } catch (err) {
      handleMockError(err);
    }
  }
  return fetchJson(
    "/api/contractor/jobs",
    { method: "GET" },
    GetContractorJobsResponseSchema,
    "GET /api/contractor/jobs",
  );
}

export async function uploadEvidence(
  formData: FormData,
): Promise<UploadEvidenceResponse> {
  if (process.env.NEXT_PUBLIC_USE_MOCKS === "true" && shouldUseMock("evidence.upload")) {
    try {
      const mocks = await loadMocks();
      const raw = await mocks.mockUploadEvidence(formData);
      return parseWithContract(UploadEvidenceResponseSchema, raw, "POST /api/evidence (mock)");
    } catch (err) {
      handleMockError(err);
    }
  }
  return fetchJson(
    "/api/evidence",
    { method: "POST", body: formData },
    UploadEvidenceResponseSchema,
    "POST /api/evidence",
  );
}

export async function runAiCompare(
  input: AiCompareInput,
): Promise<AiAssessment> {
  if (process.env.NEXT_PUBLIC_USE_MOCKS === "true" && shouldUseMock("ai.compare")) {
    try {
      const mocks = await loadMocks();
      const raw = await mocks.mockRunAiCompare(input);
      return parseWithContract(AiAssessmentSchema, raw, "POST /api/ai/compare (mock)");
    } catch (err) {
      handleMockError(err);
    }
  }
  return fetchJson(
    "/api/ai/compare",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    AiAssessmentSchema,
    "POST /api/ai/compare",
  );
}

export async function submitCitizenResponse(
  payload: CitizenResponsePayload,
): Promise<CitizenResponseResult> {
  if (process.env.NEXT_PUBLIC_USE_MOCKS === "true" && shouldUseMock("citizen.response")) {
    try {
      const mocks = await loadMocks();
      const raw = await mocks.mockSubmitCitizenResponse(payload);
      return parseWithContract(CitizenResponseResultSchema, raw, "POST /api/citizen-response (mock)");
    } catch (err) {
      handleMockError(err);
    }
  }
  return fetchJson(
    "/api/citizen-response",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    CitizenResponseResultSchema,
    "POST /api/citizen-response",
  );
}

export async function submitOfficerDecision(
  payload: OfficerDecisionPayload,
): Promise<OfficerDecisionResult> {
  if (process.env.NEXT_PUBLIC_USE_MOCKS === "true" && shouldUseMock("officer.decision")) {
    try {
      const mocks = await loadMocks();
      const raw = await mocks.mockSubmitOfficerDecision(payload);
      return parseWithContract(OfficerDecisionResultSchema, raw, "POST /api/officer-decision (mock)");
    } catch (err) {
      handleMockError(err);
    }
  }
  return fetchJson(
    "/api/officer-decision",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    OfficerDecisionResultSchema,
    "POST /api/officer-decision",
  );
}

export async function reopenComplaint(
  payload: ReopenPayload,
): Promise<ReopenResult> {
  if (process.env.NEXT_PUBLIC_USE_MOCKS === "true" && shouldUseMock("officer.reopen")) {
    try {
      const mocks = await loadMocks();
      const raw = await mocks.mockReopenComplaint(payload);
      return parseWithContract(ReopenResultSchema, raw, "POST /api/reopen (mock)");
    } catch (err) {
      handleMockError(err);
    }
  }
  return fetchJson(
    "/api/reopen",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    ReopenResultSchema,
    "POST /api/reopen",
  );
}

export async function getAuditTrail(
  complaintId: string,
): Promise<GetAuditResponse> {
  if (process.env.NEXT_PUBLIC_USE_MOCKS === "true" && shouldUseMock("audit.list")) {
    try {
      const mocks = await loadMocks();
      const raw = await mocks.mockGetAuditTrail(complaintId);
      return parseWithContract(GetAuditResponseSchema, raw, "GET /api/audit (mock)");
    } catch (err) {
      handleMockError(err);
    }
  }
  return fetchJson(
    `/api/audit?complaint_id=${encodeURIComponent(complaintId)}`,
    { method: "GET" },
    GetAuditResponseSchema,
    "GET /api/audit",
  );
}

export async function getDashboard(wardId?: string): Promise<DashboardData> {
  if (process.env.NEXT_PUBLIC_USE_MOCKS === "true" && shouldUseMock("dashboard.get")) {
    try {
      const mocks = await loadMocks();
      const raw = await mocks.mockGetDashboard(wardId);
      return parseWithContract(DashboardDataSchema, raw, "GET /api/dashboard (mock)");
    } catch (err) {
      handleMockError(err);
    }
  }
  const query = wardId ? `?ward_id=${encodeURIComponent(wardId)}` : "";
  return fetchJson(
    `/api/dashboard${query}`,
    { method: "GET" },
    DashboardDataSchema,
    "GET /api/dashboard",
  );
}

const WardOptionSchema = z.object({
  id: z.string(),
  name: z.string(),
  center_lat: z.number().nullable().optional(),
  center_lng: z.number().nullable().optional(),
  radius_m: z.number().nullable().optional(),
  keywords: z.array(z.string()).optional(),
});

const AdminUserSchema = z.object({
  id: z.string(),
  email: z.string().nullable(),
  full_name: z.string().nullable(),
  avatar_url: z.string().nullable().optional(),
  role: z.enum(["CITIZEN", "CONTRACTOR", "OFFICER", "ADMIN"]),
  ward_id: z.string().nullable(),
  approved: z.boolean(),
  created_at: z.string(),
  updated_at: z.string().optional(),
});

export type AdminUser = z.infer<typeof AdminUserSchema>;
export type WardRecord = z.infer<typeof WardOptionSchema>;

export async function getWards(): Promise<WardRecord[]> {
  const res = await fetchJson(
    "/api/wards",
    { method: "GET" },
    z.object({ wards: z.array(WardOptionSchema) }),
    "GET /api/wards",
  );
  return res.wards;
}

export async function getAdminUsers(): Promise<AdminUser[]> {
  const res = await fetchJson(
    "/api/admin/users",
    { method: "GET" },
    z.object({ users: z.array(AdminUserSchema) }),
    "GET /api/admin/users",
  );
  return res.users;
}

export async function updateAdminUserRole(
  userId: string,
  payload: {
    role: "CITIZEN" | "CONTRACTOR" | "OFFICER" | "ADMIN";
    ward_id?: string | null;
    approved?: boolean;
  },
): Promise<AdminUser> {
  const res = await fetchJson(
    `/api/admin/users/${encodeURIComponent(userId)}/role`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    z.object({ profile: AdminUserSchema }),
    "PATCH /api/admin/users/:id/role",
  );
  return res.profile;
}

export async function createAdminWard(
  input:
    | string
    | {
        name: string;
        center_lat?: number | null;
        center_lng?: number | null;
        radius_m?: number | null;
        keywords?: string[];
      },
): Promise<WardRecord> {
  const payload = typeof input === "string" ? { name: input } : input;
  const res = await fetchJson(
    "/api/admin/wards",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    z.object({ ward: WardOptionSchema }),
    "POST /api/admin/wards",
  );
  return res.ward;
}

export async function updateAdminWard(
  wardId: string,
  payload: {
    name?: string;
    center_lat?: number | null;
    center_lng?: number | null;
    radius_m?: number | null;
    keywords?: string[];
  },
): Promise<WardRecord> {
  const res = await fetchJson(
    `/api/admin/wards/${encodeURIComponent(wardId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    z.object({ ward: WardOptionSchema }),
    "PATCH /api/admin/wards/:id",
  );
  return res.ward;
}

export async function updateMyProfile(fullName: string): Promise<AdminUser> {
  const res = await fetchJson(
    "/api/auth/profile",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ full_name: fullName }),
    },
    z.object({ profile: AdminUserSchema }),
    "PATCH /api/auth/profile",
  );
  return res.profile;
}

export async function verifyComplaintPhotos(
  complaintId: string,
  evidenceType?: "REPORT" | "BEFORE" | "AFTER",
): Promise<GeoVerificationSummary> {
  const res = await fetchJson(
    "/api/ai/verify-photo",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        complaint_id: complaintId,
        ...(evidenceType ? { evidence_type: evidenceType } : {}),
      }),
    },
    z.object({ geo_verification: GeoVerificationSummarySchema }),
    "POST /api/ai/verify-photo",
  );
  return res.geo_verification;
}

export async function scanImageAuthenticity(
  formData: FormData,
): Promise<EvidenceAuthenticity> {
  const res = await fetchJson(
    "/api/ai/verify-photo",
    { method: "POST", body: formData },
    z.object({ authenticity: EvidenceAuthenticitySchema }),
    "POST /api/ai/verify-photo (scan)",
  );
  return res.authenticity;
}

export async function getNearbyComplaints(opts?: {
  wardId?: string;
  lat?: number;
  lng?: number;
}): Promise<GetNearbyComplaintsResponse> {
  const params = new URLSearchParams();
  if (opts?.wardId) params.set("ward_id", opts.wardId);
  if (typeof opts?.lat === "number" && typeof opts?.lng === "number") {
    params.set("lat", String(opts.lat));
    params.set("lng", String(opts.lng));
  }
  const qs = params.toString();
  return fetchJson(
    `/api/complaints/nearby${qs ? `?${qs}` : ""}`,
    { method: "GET" },
    GetNearbyComplaintsResponseSchema,
    "GET /api/complaints/nearby",
  );
}

export async function voteOnComplaint(complaintId: string): Promise<VoteResponse> {
  return fetchJson(
    `/api/complaints/${encodeURIComponent(complaintId)}/vote`,
    { method: "POST" },
    VoteResponseSchema,
    "POST /api/complaints/:id/vote",
  );
}

export async function getRatings(opts?: {
  wardId?: string;
  contractorId?: string;
}): Promise<GetRatingsResponse> {
  const params = new URLSearchParams();
  if (opts?.wardId) params.set("ward_id", opts.wardId);
  if (opts?.contractorId) params.set("contractor_id", opts.contractorId);
  const qs = params.toString();
  return fetchJson(
    `/api/ratings${qs ? `?${qs}` : ""}`,
    { method: "GET" },
    GetRatingsResponseSchema,
    "GET /api/ratings",
  );
}

export async function correctComplaintClassification(
  input: OfficerClassificationCorrectionInput,
): Promise<{
  id: string;
  category: string;
  department: string;
  ward_id: string;
  needs_manual_review: boolean;
}> {
  const res = await fetchJson(
    `/api/complaints/${encodeURIComponent(input.complaint_id)}/classification`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        category: input.category,
        department: input.department,
        ...(input.ward_id ? { ward_id: input.ward_id } : {}),
        reason: input.reason,
      }),
    },
    z.object({
      complaint: z.object({
        id: z.string(),
        category: z.string(),
        department: z.string(),
        ward_id: z.string(),
        needs_manual_review: z.boolean(),
      }),
    }),
    "PATCH /api/complaints/:id/classification",
  );
  return res.complaint;
}

export async function parseKannadaVoiceComplaint(input: {
  transcript?: string;
  audio_base64?: string;
  mime_type?: string;
  preferred_lang?: "kn" | "en";
}): Promise<KannadaVoiceParseResponse> {
  return fetchJson(
    "/api/complaints/voice-parse",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    KannadaVoiceParseResponseSchema,
    "POST /api/complaints/voice-parse",
  );
}

export async function getCitizenNotifications(): Promise<{
  notifications: CitizenNotification[];
  unread_count: number;
}> {
  return fetchJson(
    "/api/notifications",
    { method: "GET" },
    z.object({
      notifications: z.array(CitizenNotificationSchema),
      unread_count: z.number(),
    }),
    "GET /api/notifications",
  );
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  await fetchJson(
    `/api/notifications/${encodeURIComponent(notificationId)}/read`,
    { method: "PATCH" },
    z.object({
      notification: z.object({
        id: z.string(),
        is_read: z.boolean(),
      }),
    }),
    "PATCH /api/notifications/:id/read",
  );
}

export async function markAllNotificationsRead(): Promise<void> {
  await fetchJson(
    "/api/notifications/read-all",
    { method: "POST" },
    z.object({ ok: z.boolean() }),
    "POST /api/notifications/read-all",
  );
}

export async function getNearbyComplaintDetail(
  complaintId: string,
): Promise<NearbyComplaintDetail> {
  return fetchJson(
    `/api/complaints/nearby/${encodeURIComponent(complaintId)}`,
    { method: "GET" },
    NearbyComplaintDetailSchema,
    "GET /api/complaints/nearby/:id",
  );
}

export async function submitNearbyVerification(
  payload: NearbyVerifyPayload,
): Promise<{
  id: string;
  status: string;
  nearby_verification?: NearbyVerificationSummary;
}> {
  const { complaint_id, ...body } = payload;
  return fetchJson(
    `/api/complaints/${encodeURIComponent(complaint_id)}/nearby-verify`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    z.object({
      id: z.string(),
      status: ComplaintStatusSchema,
      nearby_verification: NearbyVerificationSummarySchema.optional(),
    }),
    "POST /api/complaints/:id/nearby-verify",
  );
}
