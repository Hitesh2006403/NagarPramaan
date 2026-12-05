# B_PROMPTS.md: Antigravity prompts for Member B (Backend)

How to use: open `AGENTS.md` once. Paste the **Header** first in every new chat, then ONE module prompt at a time. Review the diff before committing. Never paste API keys. Auto-approve stays off. Test each result with curl or a REST client and with real logged-in accounts.

## Header (paste before every prompt)
```
Project: NagarPramaan, a civic complaint closure-verification app.
Stack: Next.js App Router (server routes), TypeScript, Supabase (Postgres, Auth, Storage, Row-Level Security), Gemini Vision API, Zod.
I am the BACKEND developer. Only edit: app/api/**, lib/supabase, lib/gemini, lib/audit, lib/permissions, lib/validation, types/api.ts, types/enums.ts, middleware.ts, supabase/**.
Never edit pages, components, styles, lib/client or lib/mock.
Follow shared/API_CONTRACT.md exactly: routes, request bodies, response shapes, enums and status transitions. Never invent columns, routes or fields; ask me if something is missing.
Every API route: authenticate, check role, validate input with Zod, then act. RLS is the real security layer; never bypass it for convenience.
Service-role key and Gemini key are server-only, never in client code. Use UTC timestamps.
Gemini output is untrusted JSON: validate with Zod; on failure return an error, never a fake result. AI is advisory and never closes a complaint or penalises a contractor.
No citizen reply = AWAITING_RESPONSE, never acceptance.
Never delete or overwrite old evidence, AI results or decisions.
Before changing code: list the files you will create or modify. After: run the TypeScript check and npm run build, then report what is done, what is untested, and assumptions.
```

## 1. Database and RLS (Phase 0)
```
Create supabase/migrations/001_base.sql from the tables in B_DATABASE.md: wards, profiles, complaints, evidence, assignments, ai_assessments, citizen_responses, officer_decisions, consent_records, audit_logs.
Requirements: UUID primary keys, foreign keys, indexes on complaint_id, ward_id, status; unique evidence.idempotency_key; unique (complaint_id, sequence) on audit_logs; explicit status values from shared/API_CONTRACT.md.
Enable RLS on every table with policies for citizen, contractor, officer and admin as in the RLS plan. Users cannot change their own role or approved. audit_logs has no client insert/update/delete. Child tables (evidence, assignments, results, decisions) check access through the parent complaint.
Create a private storage bucket policy that mirrors the table rules.
Expected output: SQL migration, seed file with 4 accounts and demo data labelled simulated, explanation of each policy, and a test checklist per role. Do not use the service-role key in browser code.
```

## 2. Types and enums
```
Create types/enums.ts with the exact enums from shared/API_CONTRACT.md (roles, complaint status, AI outcome, citizen response, officer decision, evidence type) and types/api.ts with Zod schemas and inferred TypeScript types for every request and response shape in the contract (ComplaintItem, JobItem, AiAssessment, AuditEvent, DashboardData and each request body).
Expected output: both files, no extra fields, exported for the frontend to import.
```

## 3. Auth, roles and route guard
```
Set up Supabase Auth helpers (lib/supabase/server.ts, client.ts) and middleware.ts.
- Profiles linked to auth.users; public registration creates CITIZEN only; users cannot pick or change role.
- Contractors need approved = true; officers and admins are seeded.
- middleware.ts protects /citizen, /contractor, /officer and /dashboard by role and redirects unauthenticated users to /login.
- lib/permissions: helper requireRole(request, roles) that returns the user and profile or a 401/403 response.
Expected output: working role checks, tests for each role, and a note that RLS remains the final layer.
```

## 4. Complaints API
```
Implement POST and GET /api/complaints per shared/API_CONTRACT.md.
POST (multipart): validate fields and image type/size with Zod; require consent_version and write a consent_records row; store the photo in the private bucket and an evidence row of type REPORT with a server SHA-256; create the complaint with status SUBMITTED; call appendAuditEvent; return { id, status }.
GET: role-filtered through RLS. Citizen sees only own; contractor only assigned; officer own ward. With ?id return one complaint with the timeline array, latest_ai, citizen_response (AWAITING_RESPONSE when none), latest_decision and signed, expiring photo URLs.
Expected output: working routes, Zod validation, error handling, curl examples, and a test that a second citizen cannot read the first one's complaint.
```

## 5. Assignments and contractor jobs
```
Implement GET/POST /api/assignments and GET /api/contractor/jobs per the contract.
GET assignments (officer): complaints in the officer's ward plus a list of approved contractors (id, name). POST: officer assigns a contractor, creates an assignments row, sets status ASSIGNED, calls appendAuditEvent. Also allow reassignment after REASSIGNED.
GET contractor jobs: only the caller's assigned complaints with before_photo_url and reopen_reason (from the latest officer decision when status is REASSIGNED).
Expected output: working routes, role checks, tests that an officer outside the ward and an unassigned contractor are denied.
```

## 6. Evidence API
```
Implement POST /api/evidence (multipart) per the contract.
- Verify the caller is the assigned contractor for complaint_id on the server.
- Validate image type and size; evidence_type must be BEFORE or AFTER.
- Compute SHA-256 on the server from the uploaded bytes; use the server timestamp. Store client captured_at, latitude, longitude and gps_accuracy as supporting, untrusted data. Poor GPS accuracy must not reject the upload.
- Upload to the private bucket under complaints/<complaint_id>/<type>/<uuid>.jpg.
- Idempotency: if idempotency_key already exists, return the existing row without creating a duplicate.
- Warn (not block) if the same image hash already exists for this complaint.
- BEFORE sets IN_PROGRESS; AFTER sets EVIDENCE_SUBMITTED; call appendAuditEvent with the image hash.
Expected output: working route, curl tests for assigned vs unassigned contractor, duplicate and retry cases.
```

## 7. Audit chain
```
Implement supabase/migrations/003_audit.sql with append_audit_event(complaint_id, actor_id, actor_role, action, payload_hash) and a verify_audit_chain(complaint_id) function, plus lib/audit/appendAudit.ts (server only) and GET /api/audit.
- In one transaction lock the latest audit row for the complaint (FOR UPDATE), get the previous hash (or the fixed value GENESIS), sequence = last + 1, build a canonical payload with stable key order and UTC timestamp, current_hash = SHA256(payload), insert.
- Clients cannot insert, update or delete audit_logs.
- verify_audit_chain recomputes every hash in order and returns whether it is valid.
- GET /api/audit?complaint_id returns events and chain_valid, respecting RLS.
Do NOT call this blockchain; describe it as a tamper-evident hash-linked audit trail and note the limitation that a privileged attacker who rewrites the whole database could recompute the chain.
Expected output: migration, wrapper, route, tests including two concurrent inserts and a tampered row that breaks verification.
```

## 8. Citizen response
```
Implement POST /api/citizen-response per the contract.
Only the complaint owner can respond; response is FIXED, PARTIALLY_FIXED or NOT_FIXED; only allowed when status is AWAITING_CITIZEN. FIXED -> CITIZEN_ACCEPTS then OFFICER_REVIEW. PARTIALLY_FIXED or NOT_FIXED -> CITIZEN_REJECTS then DISPUTE_REVIEW. No response must remain AWAITING_RESPONSE and is never treated as acceptance. Call appendAuditEvent for each transition. Keep previous responses.
Expected output: working route and tests for non-owner denial, wrong state, and each response.
```

## 9. AI compare
```
Implement POST /api/ai/compare { complaint_id }.
- Server picks the BEFORE image if present, otherwise the REPORT image, and the latest AFTER image; fetch them from private storage server-side.
- Call the Gemini Vision API with the key from the environment (server only). Use the model name from GEMINI_MODEL; check the current docs for the correct API usage.
- Use this instruction: "Compare the two images only for visible changes. Do not infer that the work was completed merely because the second image looks cleaner. Do not infer identity, contractor honesty, legal compliance or engineering quality. If the location or angle is uncertain, return UNABLE_TO_COMPARE. This assessment is advisory and must never automatically penalise a contractor or close a complaint."
- Request JSON matching the AiAssessment fields and validate with Zod; reject invalid output. Never invent percentages.
- Save to ai_assessments with model and timestamp; on success set AI_ASSESSED then AWAITING_CITIZEN and call appendAuditEvent. On Gemini error or rate limit return an error status and leave the state unchanged. Never return a fake or hardcoded result.
- Allow an officer to re-run (new assessment row, keep old ones).
Expected output: working route, error handling, tests with the four staged photo sets and with a Gemini failure.
```

## 10. Officer decision and reopen
```
Implement POST /api/officer-decision and POST /api/reopen per the contract.
Decision: only an OFFICER in the complaint's ward; decision in VERIFIED_COMPLETE, FURTHER_REPAIR_REQUIRED, EVIDENCE_INSUFFICIENT, DISPUTE_UNDER_REVIEW; reason is required; status per the transition table in shared/API_CONTRACT.md; call appendAuditEvent; keep all previous decisions.
Reopen: allowed from FURTHER_REPAIR_REQUIRED or EVIDENCE_INSUFFICIENT; sets REASSIGNED so the contractor sees the job with reopen_reason; preserves all old evidence, AI results and decisions; audit event.
Expected output: working routes and tests for wrong role, other ward, missing reason, and the full dispute-to-repair cycle.
```

## 11. Dashboard
```
Implement GET /api/dashboard per the contract.
Return counts (total, claimed_complete, verified_complete, further_repair_required, evidence_insufficient, awaiting_citizen_response, disputes_under_review), verified_closure_rate { numerator, denominator, percent } where numerator = VERIFIED_COMPLETE cases and denominator = claimed-complete cases (AFTER evidence submitted), a by_ward breakdown, period and a simulated flag.
Never count awaiting responses as acceptance. No exact GPS, no citizen identities. Officer and Admin only.
Expected output: real SQL or view with tests on seed data, and a written explanation of the metric.
```

## Rules for yourself
- One module per prompt; read the diff; test; commit; announce to A; then the next.
- If the assistant suggests skipping RLS or exposing a key, reject it.
- Update `TECH_STACK_AND_DECLARATIONS.md` when you add a library or API.
