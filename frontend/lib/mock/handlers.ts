import type { EndpointKey } from "@/lib/client/api-config";
import type {
  AiAssessment,
  AiCompareInput,
  AssignContractorInput,
  AssignContractorResponse,
  AuditEvent,
  CitizenResponsePayload,
  CitizenResponseResult,
  ComplaintItem,
  ComplaintStatus,
  CreateComplaintResponse,
  DashboardData,
  GetAssignmentsResponse,
  GetAuditResponse,
  GetComplaintsResponse,
  GetContractorJobsResponse,
  JobItem,
  OfficerDecisionPayload,
  OfficerDecisionResult,
  ReopenPayload,
  ReopenResult,
  Role,
  TimelineEntry,
  UploadEvidenceResponse,
} from "@/lib/client/contract";
import {
  FORCED_MOCK_ERRORS,
  getMockRole,
  MOCK_TEST_FLAGS,
  simulateMockLatency,
} from "@/lib/mock/config";
import {
  INITIAL_AUDIT_EVENTS,
  INITIAL_COMPLAINTS,
  INITIAL_JOBS,
  MOCK_CONTRACTORS,
  WARD_NAME_MAP,
} from "@/lib/mock/fixtures";

export class MockApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "MockApiError";
    this.status = status;
  }
}

interface MockStore {
  complaints: ComplaintItem[];
  jobs: JobItem[];
  auditByComplaint: Record<string, AuditEvent[]>;
  evidenceByIdempotencyKey: Map<string, UploadEvidenceResponse>;
  capturedEvidenceUrls: Record<string, { before?: string; after?: string }>;
  nextCounter: number;
}

const globalForMock = globalThis as unknown as {
  __nagarPramaanMockStore?: MockStore;
};

function getStore(): MockStore {
  if (!globalForMock.__nagarPramaanMockStore) {
    globalForMock.__nagarPramaanMockStore = {
      complaints: structuredClone(INITIAL_COMPLAINTS),
      jobs: structuredClone(INITIAL_JOBS),
      auditByComplaint: structuredClone(INITIAL_AUDIT_EVENTS),
      evidenceByIdempotencyKey: new Map<string, UploadEvidenceResponse>(),
      capturedEvidenceUrls: {
        "NP-002": {
          before: "/mock/np-002-before.svg",
          after: "/mock/np-002-after.svg",
        },
        "NP-003": {
          before: "/mock/np-003-before.svg",
          after: "/mock/np-003-after.svg",
        },
        "NP-004": {
          before: "/mock/np-004-before.svg",
          after: "/mock/np-004-after.svg",
        },
      },
      nextCounter: 5,
    };
  }
  return globalForMock.__nagarPramaanMockStore;
}

function pseudoSha256(seed: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const part = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
  return (part(h1) + part(h2)).repeat(4).slice(0, 64);
}

function appendAudit(
  store: MockStore,
  complaintId: string,
  actorRole: Role,
  action: string,
  extra: string,
): void {
  const existing = store.auditByComplaint[complaintId] ?? [];
  const prevHash =
    existing.length > 0
      ? existing[existing.length - 1].current_hash
      : "0".repeat(64);
  const now = new Date().toISOString();
  const payloadHash = pseudoSha256(`${complaintId}:${action}:${extra}:${now}`);
  const currentHash = pseudoSha256(`${prevHash}:${payloadHash}`);
  existing.push({
    complaint_id: complaintId,
    sequence: existing.length + 1,
    actor_id: `${actorRole.toLowerCase()}-mock`,
    actor_role: actorRole,
    action,
    payload_hash: payloadHash,
    previous_hash: prevHash,
    current_hash: currentHash,
    created_at: now,
  });
  store.auditByComplaint[complaintId] = existing;
}

function buildTimelineForStatus(
  existing: TimelineEntry[],
  currentStepIndex: number,
  now: string,
): TimelineEntry[] {
  const stepNames = [
    "Submitted",
    "Assigned",
    "Repair in progress",
    "Evidence submitted",
    "AI checked",
    "Citizen response",
    "Officer decision",
  ];
  return stepNames.map((step, index) => {
    const prev = existing.find((entry) => entry.step === step);
    if (index < currentStepIndex) {
      return {
        step,
        status: "DONE",
        at: prev?.at ?? now,
      };
    }
    if (index === currentStepIndex) {
      return {
        step,
        status: "CURRENT",
      };
    }
    return {
      step,
      status: "PENDING",
    };
  });
}

async function guardMock(endpoint: EndpointKey): Promise<void> {
  await simulateMockLatency();
  const forced = FORCED_MOCK_ERRORS[endpoint];
  if (forced) {
    throw new MockApiError(forced.status, forced.message);
  }
}

export async function mockCreateComplaint(
  formData: FormData,
): Promise<CreateComplaintResponse> {
  await guardMock("complaints.create");
  const store = getStore();
  const id = `NP-${String(store.nextCounter).padStart(3, "0")}`;
  store.nextCounter += 1;

  const now = new Date().toISOString();
  const title = String(formData.get("title") ?? "Untitled issue");
  const description = String(formData.get("description") ?? "");
  const category = String(formData.get("category") ?? "Road");
  const ward_id = String(formData.get("ward_id") ?? "ward-12");
  const photo = formData.get("photo");
  let photoUrl = "/mock/np-001-report.svg";
  if (photo instanceof File && typeof URL !== "undefined") {
    photoUrl = URL.createObjectURL(photo);
  }

  const complaint: ComplaintItem = {
    id,
    title,
    description,
    category,
    ward_id,
    status: "SUBMITTED",
    created_at: now,
    photo_url: photoUrl,
    timeline: buildTimelineForStatus([], 1, now),
  };

  store.complaints.unshift(complaint);
  appendAudit(store, id, "CITIZEN", "COMPLAINT_SUBMITTED", title);

  return { id, status: "SUBMITTED" };
}

export async function mockGetComplaints(): Promise<GetComplaintsResponse> {
  await guardMock("complaints.list");
  const store = getStore();
  const role = getMockRole();

  // Filter roughly like the server based on current mock role
  let list = store.complaints;
  if (role === "OFFICER") {
    list = store.complaints.filter((c) => c.ward_id === "ward-12" || c.ward_id === "ward-07");
  }
  return { complaints: structuredClone(list) };
}

export async function mockGetComplaintById(
  id: string,
): Promise<ComplaintItem> {
  await guardMock("complaints.detail");
  const store = getStore();
  const found = store.complaints.find((c) => c.id === id);
  if (!found) {
    throw new MockApiError(404, `Complaint ${id} not found`);
  }
  return structuredClone(found);
}

export async function mockGetAssignments(): Promise<GetAssignmentsResponse> {
  await guardMock("assignments.list");
  const store = getStore();
  return {
    complaints: structuredClone(store.complaints),
    contractors: structuredClone(MOCK_CONTRACTORS),
  };
}

export async function mockAssignContractor(
  input: AssignContractorInput,
): Promise<AssignContractorResponse> {
  await guardMock("assignments.create");
  const store = getStore();
  const complaint = store.complaints.find((c) => c.id === input.complaint_id);
  if (!complaint) {
    throw new MockApiError(404, "Complaint not found");
  }
  if (complaint.status !== "SUBMITTED") {
    throw new MockApiError(
      409,
      "This complaint has already been assigned to a contractor.",
    );
  }

  const now = new Date().toISOString();
  complaint.status = "ASSIGNED";
  complaint.timeline = buildTimelineForStatus(complaint.timeline, 2, now);

  const existingJob = store.jobs.find(
    (j) => j.complaint_id === complaint.id,
  );
  if (existingJob) {
    existingJob.status = "ASSIGNED";
  } else {
    store.jobs.unshift({
      id: `job-${complaint.id.toLowerCase()}`,
      complaint_id: complaint.id,
      title: complaint.title,
      ward_id: complaint.ward_id,
      status: "ASSIGNED",
      before_photo_url: complaint.photo_url,
    });
  }

  appendAudit(
    store,
    complaint.id,
    "OFFICER",
    "CONTRACTOR_ASSIGNED",
    input.contractor_id,
  );

  return { id: complaint.id, status: "ASSIGNED" };
}

export async function mockGetContractorJobs(): Promise<GetContractorJobsResponse> {
  await guardMock("contractor.jobs");
  const store = getStore();
  return { jobs: structuredClone(store.jobs) };
}

export async function mockUploadEvidence(
  formData: FormData,
): Promise<UploadEvidenceResponse> {
  await guardMock("evidence.upload");
  const store = getStore();
  const idempotencyKey = String(formData.get("idempotency_key") ?? "");
  if (idempotencyKey) {
    console.info("[NagarPramaan mock] /api/evidence idempotency_key:", idempotencyKey);
    const cached = store.evidenceByIdempotencyKey.get(idempotencyKey);
    if (cached) {
      return cached;
    }
  }

  const complaintId = String(formData.get("complaint_id") ?? "");
  const evidenceType = String(formData.get("evidence_type") ?? "BEFORE");
  const complaint = store.complaints.find((c) => c.id === complaintId);
  if (!complaint) {
    throw new MockApiError(404, "Complaint not found");
  }

  const image = formData.get("image");
  let uploadedUrl =
    evidenceType === "BEFORE"
      ? "/mock/np-002-before.svg"
      : "/mock/np-002-after.svg";
  if (image instanceof File && typeof URL !== "undefined") {
    uploadedUrl = URL.createObjectURL(image);
  }

  const urls = store.capturedEvidenceUrls[complaintId] ?? {};
  if (evidenceType === "BEFORE") {
    urls.before = uploadedUrl;
  } else if (evidenceType === "AFTER") {
    urls.after = uploadedUrl;
  }
  store.capturedEvidenceUrls[complaintId] = urls;

  const now = new Date().toISOString();
  const nextStatus: ComplaintStatus =
    evidenceType === "BEFORE" ? "IN_PROGRESS" : "EVIDENCE_SUBMITTED";
  complaint.status = nextStatus;
  complaint.timeline = buildTimelineForStatus(
    complaint.timeline,
    evidenceType === "BEFORE" ? 2 : 4,
    now,
  );

  const job = store.jobs.find((j) => j.complaint_id === complaintId);
  if (job) {
    job.status = nextStatus;
    if (evidenceType === "BEFORE") {
      job.before_photo_url = uploadedUrl;
    }
  }

  appendAudit(
    store,
    complaintId,
    "CONTRACTOR",
    `${evidenceType}_EVIDENCE_UPLOADED`,
    idempotencyKey || now,
  );

  const result: UploadEvidenceResponse = {
    id: `ev-${Date.now()}`,
    image_hash: pseudoSha256(`${complaintId}:${evidenceType}:${idempotencyKey}`),
    status: nextStatus,
  };

  if (idempotencyKey) {
    store.evidenceByIdempotencyKey.set(idempotencyKey, result);
  }

  return result;
}

export async function mockRunAiCompare(
  input: AiCompareInput,
): Promise<AiAssessment> {
  await guardMock("ai.compare");
  const store = getStore();
  const complaint = store.complaints.find((c) => c.id === input.complaint_id);
  if (!complaint) {
    throw new MockApiError(404, "Complaint not found");
  }

  const now = new Date().toISOString();
  const urls = store.capturedEvidenceUrls[complaint.id] ?? {};
  const assessment: AiAssessment = {
    id: `ai-${Date.now()}`,
    complaint_id: complaint.id,
    outcome: "VISIBLE_IMPROVEMENT",
    reason:
      "Mock visual comparison indicates surface repair completed relative to the captured BEFORE frame.",
    same_location_confidence: "HIGH",
    image_quality: { before: "GOOD", after: "GOOD" },
    limitations: [
      "Mock advisory output for local development only.",
      "Subsurface or structural integrity cannot be verified from photos.",
    ],
    severity: "MEDIUM",
    requires_human_review: true,
    model: "gemini-2.5-flash (MOCK)",
    created_at: now,
    before_photo_url: urls.before ?? complaint.photo_url,
    after_photo_url: urls.after ?? "/mock/np-002-after.svg",
  };

  complaint.latest_ai = assessment;
  complaint.status = "AWAITING_CITIZEN";
  complaint.citizen_response = "AWAITING_RESPONSE";
  complaint.timeline = buildTimelineForStatus(complaint.timeline, 5, now);

  const job = store.jobs.find((j) => j.complaint_id === complaint.id);
  if (job) {
    job.status = "AWAITING_CITIZEN";
  }

  appendAudit(
    store,
    complaint.id,
    "OFFICER",
    "AI_ADVISORY_GENERATED",
    assessment.outcome,
  );

  return structuredClone(assessment);
}

export async function mockSubmitCitizenResponse(
  payload: CitizenResponsePayload,
): Promise<CitizenResponseResult> {
  await guardMock("citizen.response");
  const store = getStore();
  const complaint = store.complaints.find((c) => c.id === payload.complaint_id);
  if (!complaint) {
    throw new MockApiError(404, "Complaint not found");
  }

  const now = new Date().toISOString();
  const nextStatus: ComplaintStatus =
    payload.response === "FIXED" ? "OFFICER_REVIEW" : "DISPUTE_REVIEW";
  complaint.citizen_response = payload.response;
  complaint.status = nextStatus;
  complaint.timeline = buildTimelineForStatus(complaint.timeline, 6, now);

  const job = store.jobs.find((j) => j.complaint_id === complaint.id);
  if (job) {
    job.status = nextStatus;
  }

  appendAudit(
    store,
    complaint.id,
    "CITIZEN",
    `CITIZEN_RESPONDED_${payload.response}`,
    payload.comment ?? "",
  );

  return { id: complaint.id, status: nextStatus };
}

export async function mockSubmitOfficerDecision(
  payload: OfficerDecisionPayload,
): Promise<OfficerDecisionResult> {
  await guardMock("officer.decision");
  const store = getStore();
  const complaint = store.complaints.find((c) => c.id === payload.complaint_id);
  if (!complaint) {
    throw new MockApiError(404, "Complaint not found");
  }

  const now = new Date().toISOString();
  let nextStatus: ComplaintStatus = complaint.status;
  if (payload.decision === "VERIFIED_COMPLETE") {
    nextStatus = "VERIFIED_COMPLETE";
  } else if (payload.decision === "FURTHER_REPAIR_REQUIRED") {
    nextStatus = "FURTHER_REPAIR_REQUIRED";
  } else if (payload.decision === "EVIDENCE_INSUFFICIENT") {
    nextStatus = "OFFICER_REVIEW";
  } else if (payload.decision === "DISPUTE_UNDER_REVIEW") {
    nextStatus = "DISPUTE_REVIEW";
  }

  complaint.status = nextStatus;
  complaint.latest_decision = {
    decision: payload.decision,
    reason: payload.reason,
    created_at: now,
  };
  complaint.timeline = buildTimelineForStatus(
    complaint.timeline,
    payload.decision === "VERIFIED_COMPLETE" ? 7 : 6,
    now,
  );

  const job = store.jobs.find((j) => j.complaint_id === complaint.id);
  if (job) {
    job.status = nextStatus;
  }

  appendAudit(
    store,
    complaint.id,
    "OFFICER",
    `DECISION_${payload.decision}`,
    payload.reason,
  );

  return { id: complaint.id, status: nextStatus };
}

export async function mockReopenComplaint(
  payload: ReopenPayload,
): Promise<ReopenResult> {
  await guardMock("officer.reopen");
  const store = getStore();
  const complaint = store.complaints.find((c) => c.id === payload.complaint_id);
  if (!complaint) {
    throw new MockApiError(404, "Complaint not found");
  }

  const now = new Date().toISOString();
  complaint.status = "REASSIGNED";
  complaint.timeline = buildTimelineForStatus(complaint.timeline, 2, now);

  const job = store.jobs.find((j) => j.complaint_id === complaint.id);
  if (job) {
    job.status = "REASSIGNED";
    job.reopen_reason = payload.reason;
  } else {
    store.jobs.unshift({
      id: `job-${complaint.id.toLowerCase()}`,
      complaint_id: complaint.id,
      title: complaint.title,
      ward_id: complaint.ward_id,
      status: "REASSIGNED",
      before_photo_url: complaint.photo_url,
      reopen_reason: payload.reason,
    });
  }

  appendAudit(
    store,
    complaint.id,
    "OFFICER",
    "COMPLAINT_REOPENED",
    payload.reason,
  );

  return { status: "REASSIGNED" };
}

export async function mockGetAuditTrail(
  complaintId: string,
): Promise<GetAuditResponse> {
  await guardMock("audit.list");
  const store = getStore();
  const events = store.auditByComplaint[complaintId] ?? [];
  return {
    events: structuredClone(events),
    chain_valid: !MOCK_TEST_FLAGS.forceBrokenAuditChain,
  };
}

export async function mockGetDashboard(
  wardId?: string,
): Promise<DashboardData> {
  await guardMock("dashboard.get");
  const store = getStore();
  const filtered = wardId
    ? store.complaints.filter((c) => c.ward_id === wardId)
    : store.complaints;

  if (MOCK_TEST_FLAGS.forceZeroDenominatorDashboard) {
    return {
      period: { from: "2026-12-01", to: "2026-12-05" },
      counts: {
        total: filtered.length,
        claimed_complete: 0,
        verified_complete: 0,
        further_repair_required: 0,
        evidence_insufficient: 0,
        awaiting_citizen_response: 0,
        disputes_under_review: 0,
      },
      verified_closure_rate: { numerator: 0, denominator: 0, percent: 0 },
      by_ward: Object.entries(WARD_NAME_MAP).map(([id, name]) => ({
        ward_id: id,
        ward_name: name,
        numerator: 0,
        denominator: 0,
      })),
      simulated: true,
    };
  }

  // Base ward metrics plus live mock store adjustments
  const verified =
    filtered.filter((c) => c.status === "VERIFIED_COMPLETE").length + 11;
  const awaiting = filtered.filter(
    (c) => c.status === "AWAITING_CITIZEN",
  ).length;
  const disputes = filtered.filter(
    (c) => c.status === "DISPUTE_REVIEW" || c.status === "CITIZEN_REJECTS",
  ).length;
  const furtherRepair = filtered.filter(
    (c) =>
      c.status === "FURTHER_REPAIR_REQUIRED" || c.status === "REASSIGNED",
  ).length;
  const evidenceInsufficient = filtered.filter(
    (c) => c.latest_decision?.decision === "EVIDENCE_INSUFFICIENT",
  ).length;
  const claimedComplete =
    verified +
    filtered.filter(
      (c) =>
        c.status === "EVIDENCE_SUBMITTED" ||
        c.status === "AI_ASSESSED" ||
        c.status === "AWAITING_CITIZEN" ||
        c.status === "CITIZEN_ACCEPTS" ||
        c.status === "OFFICER_REVIEW" ||
        c.status === "DISPUTE_REVIEW" ||
        c.status === "FURTHER_REPAIR_REQUIRED",
    ).length +
    6;

  const denominator = claimedComplete;
  const numerator = verified;
  const percent =
    denominator > 0 ? Math.round((numerator / denominator) * 100) : 0;

  return {
    period: { from: "2026-12-01", to: "2026-12-05" },
    counts: {
      total: filtered.length + 18,
      claimed_complete: claimedComplete,
      verified_complete: verified,
      further_repair_required: furtherRepair + 2,
      evidence_insufficient: evidenceInsufficient + 1,
      awaiting_citizen_response: awaiting + 3,
      disputes_under_review: disputes + 2,
    },
    verified_closure_rate: {
      numerator,
      denominator,
      percent,
    },
    by_ward: [
      {
        ward_id: "ward-12",
        ward_name: WARD_NAME_MAP["ward-12"],
        numerator: 5,
        denominator: 8,
      },
      {
        ward_id: "ward-07",
        ward_name: WARD_NAME_MAP["ward-07"],
        numerator: 4,
        denominator: 6,
      },
      {
        ward_id: "ward-19",
        ward_name: WARD_NAME_MAP["ward-19"],
        numerator: 3,
        denominator: 5,
      },
      {
        ward_id: "ward-24",
        ward_name: WARD_NAME_MAP["ward-24"],
        numerator: 0,
        denominator: 0,
      },
    ],
    simulated: true,
  };
}
