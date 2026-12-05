# API_CONTRACT.md: SHARED (both members must read this)

This is the single contract between Frontend (Member A) and Backend (Member B). A builds against these shapes with dev-only mocks; B builds the real endpoints. If anything here changes: tell the other person, B updates `types/api.ts`, A updates mocks, and this file is edited by both.

## 1. Rules for every endpoint
- Authenticated user required; role checked on the server. Errors: `{ "error": "message" }` with the right status code (400, 401, 403, 404, 409, 500).
- Request bodies validated with Zod. Timestamps are UTC ISO strings.
- Image URLs in responses are **signed, expiring** URLs.
- AI is advisory only. No citizen reply = `AWAITING_RESPONSE`, never acceptance.
- If Gemini fails the API returns an error. The UI shows "AI check pending, try again". Never a fake result.
- Every state change writes an audit event on the server (B's job; A never calls audit).

## 2. Endpoints
| Route | Method | Body / Query | Success response | Roles |
|---|---|---|---|---|
| `/api/complaints` | POST (multipart) | `title, description, category, ward_id, latitude?, longitude?, consent_version, photo` | `{ id, status: "SUBMITTED" }` (also stores the REPORT evidence row) | Citizen |
| `/api/complaints` | GET | `?id?` | `{ complaints: ComplaintItem[] }`; with `id`, one complaint with timeline | All, filtered |
| `/api/assignments` | GET | none | `{ complaints: ComplaintItem[], contractors: {id, name}[] }` in the officer's ward | Officer |
| `/api/assignments` | POST | `{ complaint_id, contractor_id }` | `{ id, status: "ASSIGNED" }` | Officer |
| `/api/contractor/jobs` | GET | none | `{ jobs: JobItem[] }` | Contractor |
| `/api/evidence` | POST (multipart) | `image, complaint_id, evidence_type (BEFORE or AFTER), latitude?, longitude?, gps_accuracy?, captured_at, idempotency_key` | `{ id, image_hash, status }` | Contractor (assigned) |
| `/api/ai/compare` | POST | `{ complaint_id }` | `AiAssessment` | Called by A's page after AFTER upload; officer can re-run |
| `/api/citizen-response` | POST | `{ complaint_id, response, comment? }` (`FIXED / PARTIALLY_FIXED / NOT_FIXED`) | `{ id, status }` | Citizen (owner) |
| `/api/officer-decision` | POST | `{ complaint_id, decision, reason }` (reason required) | `{ id, status }` | Officer |
| `/api/reopen` | POST | `{ complaint_id, reason }` | `{ status: "REASSIGNED" }` | Officer |
| `/api/audit` | GET | `?complaint_id=` | `{ events: AuditEvent[], chain_valid: boolean }` | By RLS |
| `/api/dashboard` | GET | `?ward_id?` | `DashboardData` | Officer, Admin |

## 3. Shapes (B puts these in `types/api.ts` as Zod schemas; A imports them)
```ts
ComplaintItem {
  id, title, description, category, ward_id, status, created_at,
  photo_url,                              // signed URL of the REPORT photo
  latest_ai?: AiAssessment,
  citizen_response?: 'FIXED'|'PARTIALLY_FIXED'|'NOT_FIXED'|'AWAITING_RESPONSE',
  latest_decision?: { decision, reason, created_at },
  timeline: { step, status: 'DONE'|'CURRENT'|'PENDING', at? }[]
}
JobItem {
  id, complaint_id, title, ward_id, status,
  before_photo_url, reopen_reason?: string
}
AiAssessment {
  id, complaint_id,
  outcome: 'VISIBLE_IMPROVEMENT'|'PARTIAL_IMPROVEMENT'|'NO_CLEAR_IMPROVEMENT'|'UNABLE_TO_COMPARE',
  reason, same_location_confidence: 'LOW'|'MEDIUM'|'HIGH',
  image_quality: { before: 'GOOD'|'POOR', after: 'GOOD'|'POOR' },
  limitations: string[], severity: 'SMALL'|'MEDIUM'|'SEVERE'|null,
  requires_human_review: true, model, created_at,
  before_photo_url, after_photo_url
}
AuditEvent {
  complaint_id, sequence, actor_id, actor_role, action,
  payload_hash, previous_hash, current_hash, created_at
}
DashboardData {
  period: { from, to },
  counts: { total, claimed_complete, verified_complete, further_repair_required,
            evidence_insufficient, awaiting_citizen_response, disputes_under_review },
  verified_closure_rate: { numerator, denominator, percent },
  by_ward: { ward_id, ward_name, numerator, denominator }[],
  simulated: boolean
}
```

## 4. Enums (B writes `types/enums.ts` in Phase 0, then FROZEN)
- Roles: `CITIZEN, CONTRACTOR, OFFICER, ADMIN`
- Complaint status: `SUBMITTED, ASSIGNED, IN_PROGRESS, EVIDENCE_SUBMITTED, AI_ASSESSED, AWAITING_CITIZEN, CITIZEN_ACCEPTS, CITIZEN_REJECTS, OFFICER_REVIEW, DISPUTE_REVIEW, FURTHER_REPAIR_REQUIRED, REASSIGNED, VERIFIED_COMPLETE`
- AI outcome: `VISIBLE_IMPROVEMENT, PARTIAL_IMPROVEMENT, NO_CLEAR_IMPROVEMENT, UNABLE_TO_COMPARE`
- Citizen response: `FIXED, PARTIALLY_FIXED, NOT_FIXED` (no reply = `AWAITING_RESPONSE`)
- Officer decision: `VERIFIED_COMPLETE, FURTHER_REPAIR_REQUIRED, EVIDENCE_INSUFFICIENT, DISPUTE_UNDER_REVIEW`
- Evidence type: `REPORT, BEFORE, AFTER`

## 5. Which call sets which status (B implements, A uses for display)
| Action | New status |
|---|---|
| Citizen files complaint | `SUBMITTED` |
| Officer assigns contractor | `ASSIGNED` |
| Contractor uploads BEFORE evidence | `IN_PROGRESS` |
| Contractor uploads AFTER evidence | `EVIDENCE_SUBMITTED` |
| AI compare succeeds | `AI_ASSESSED` then `AWAITING_CITIZEN` |
| Citizen: FIXED | `CITIZEN_ACCEPTS` then `OFFICER_REVIEW` |
| Citizen: PARTIALLY_FIXED or NOT_FIXED | `CITIZEN_REJECTS` then `DISPUTE_REVIEW` |
| Officer: VERIFIED_COMPLETE | `VERIFIED_COMPLETE` |
| Officer: FURTHER_REPAIR_REQUIRED | `FURTHER_REPAIR_REQUIRED` |
| Officer: EVIDENCE_INSUFFICIENT (assumption) | stays `OFFICER_REVIEW`, decision recorded |
| Officer: DISPUTE_UNDER_REVIEW | `DISPUTE_REVIEW` |
| Officer reopen (from FURTHER_REPAIR_REQUIRED or EVIDENCE_INSUFFICIENT) | `REASSIGNED` (contractor sees the job again with `reopen_reason`) |

Old evidence, AI results and decisions are never deleted or overwritten.

## 6. Timeline steps shown in the UI (A)
Submitted -> Assigned -> Repair in progress -> Evidence submitted -> AI checked -> Citizen response -> Officer decision.

## 7. Page routes (A owns the pages; both use these paths)
`/login`, `/citizen/dashboard`, `/citizen/report`, `/citizen/complaints/[id]`, `/officer/dashboard`, `/officer/review/[id]`, `/contractor/dashboard`, `/contractor/jobs/[id]`, `/dashboard` (accountability).

## 8. Endpoint delivery schedule (B ships, A swaps mock for real the same hour)
| By | Endpoint ready |
|---|---|
| T0+1h | Auth, 4 seeded accounts, `types/api.ts`, `types/enums.ts` |
| T0+2h | `POST/GET /api/complaints` |
| T0+3h | `GET/POST /api/assignments`, `GET /api/contractor/jobs` |
| T0+5h | `POST /api/evidence` |
| T0+6h | `POST /api/citizen-response` |
| T0+7.5h | `POST /api/ai/compare` |
| T0+9h | `POST /api/officer-decision`, `POST /api/reopen`, `GET /api/audit` |
| T0+11h | `GET /api/dashboard` |

Gates: T0+1h base ready. T0+3h first real slice (citizen submits, contractor sees the job, another citizen is blocked). T0+10h full loop with mocks OFF. T0+21h feature freeze.

## 9. Mock policy
Mocks live only in `lib/mock/**`, match these shapes exactly, and are switched by `NEXT_PUBLIC_USE_MOCKS`. The flag must be false or removed in Vercel before T0+10h. A mock AI result must never appear in the demo.

## 10. Change log
- 2026-12-05 (Phase 0B): `GET /api/complaints?id=` returns `{ complaint: ComplaintItem }` (matches `frontend/lib/client/api.ts` `ComplaintDetailEnvelopeSchema`), or 404 when not visible to the caller.
- 2026-12-05 (Phase 0B): `id` in POST responses (`/api/complaints`, `/api/assignments`, `/api/evidence`, `/api/citizen-response`, `/api/officer-decision`) is the newly created row ID, and `status` is the complaint's resulting status.
- 2026-12-05 (Phase 0B): Complaint categories are stored uppercase (`ROAD`, `DRAINAGE`, `FOOTPATH`, `STREETLIGHT`); backend input schema accepts Title Case or uppercase and normalizes to uppercase.
- 2026-12-05 (Phase 0B): Timeline `step` names are frozen to the 7 labels in Section 6 (`Submitted`, `Assigned`, `Repair in progress`, `Evidence submitted`, `AI checked`, `Citizen response`, `Officer decision`).
- 2026-12-05 (Phase 0B): `POST /api/evidence` response includes optional `warning?: string` for duplicate image hash detection.
- 2026-12-05 (Phase 0B): Added auth inspection & admin role assignment endpoints (`GET /api/auth/me`, `POST /api/auth/logout`, `PATCH /api/admin/users/:id/role`) for Supabase Google OAuth & RBAC integration.
