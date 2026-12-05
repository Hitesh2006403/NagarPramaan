# B_TASKS.md: Member B (Backend, API and data) checklist

T0 = official coding start. One commit per task. Blocked 20 minutes? Tell the team. Contract: `shared/API_CONTRACT.md`. Reference: `B_DATABASE.md`. After shipping each endpoint, message A.

## Tonight (NO project code)
- [ ] Read the shared contract, `B_CONTRACT.md`, `B_DATABASE.md`, `RULES.md`
- [ ] Supabase account ready; Google AI Studio account; Gemini key generated and stored privately
- [ ] Check the current Gemini model name in the docs
- [ ] Time the technical part of the pitch; pack bag; sleep

## Phase 0 (T0 to T0+1h)
- [ ] Supabase project; `.env.local` and `.env.example` (variables in `SETUP.md`)
- [ ] `001` migration: wards, profiles, complaints, evidence, assignments, ai_assessments, citizen_responses, officer_decisions, consent_records, audit_logs
- [ ] Base RLS on every table; users cannot change their own role or approved
- [ ] Private storage bucket + policies
- [ ] Auth; 4 seeded accounts (citizen, contractor approved, officer with ward, admin); demo ward and complaints
- [ ] `types/enums.ts` (then FROZEN) and `types/api.ts` (Zod shapes from the contract)
- [ ] `lib/supabase` helpers, `middleware.ts` route guard, `lib/audit/appendAudit.ts` stub
- [ ] Give A the env variable names and the Supabase URL and anon key privately
**Gate T0+1h:** schema applied, types pushed, A can log in with all 4 roles, both have commits.

## Endpoint schedule (announce each to A when ready)
- [ ] **T0+2h** `POST /api/complaints` (multipart, stores REPORT evidence, consent record) and `GET /api/complaints` (role-filtered, timeline, signed URLs)
- [ ] **T0+3h** `GET/POST /api/assignments`, `GET /api/contractor/jobs` (includes `reopen_reason`)
**Gate T0+3h:** citizen submits, contractor sees the job, another citizen is denied (test with 2 citizen accounts).
- [ ] **T0+5h** `POST /api/evidence`: assignment check, type and size validation, private upload, server SHA-256, server timestamp, idempotency, BEFORE -> IN_PROGRESS, AFTER -> EVIDENCE_SUBMITTED
- [ ] **T0+6h** real `append_audit_event()` (row lock, previous hash, unique sequence) and call it from every transition
- [ ] **T0+6h** `POST /api/citizen-response` (owner only; FIXED -> OFFICER_REVIEW, otherwise DISPUTE_REVIEW; no reply stays Awaiting)
- [ ] **T0+7.5h** `POST /api/ai/compare`: pick REPORT/BEFORE + latest AFTER, Gemini call, Zod validation, store model and time, error on failure, then AI_ASSESSED -> AWAITING_CITIZEN
- [ ] **T0+9h** `POST /api/officer-decision` (reason required, history preserved), `POST /api/reopen` (-> REASSIGNED), `GET /api/audit` with `chain_valid`
**Gate T0+10h:** full loop, real data, mocks off.
- [ ] **T0+11h** `GET /api/dashboard`: counts, Verified Closure Rate (numerator, denominator, period), by ward, `simulated`

## T0+10 to T0+11h
- [ ] Dinner and rest

## T0+11 to T0+17h
- [ ] RLS review with all 4 accounts (not the dashboard view)
- [ ] Tests (record results): T01 saved complaint; T02 other citizen denied; T03 contractor sees only assigned; T04 unassigned upload rejected; T05 good images; T06 unrelated photos -> UNABLE_TO_COMPARE; T07 blurry after photo; T08 poor GPS still allowed; T09 NOT_FIXED -> dispute; T10 further repair -> back to repair queue; T11 no reply -> Awaiting; T12 modified evidence -> hash check fails; T13 duplicate file warning; T14 Gemini down -> error, no fake result; T17 role change rejected; T18 unauthorised evidence URL denied; T19 tampered audit row -> chain broken
- [ ] Prompt tuning with the four staged cases (NP-001 to NP-004)
- [ ] Check Supabase is awake, Vercel env vars set, Gemini key and rate limits; confirm keys are not in Git
- [ ] Seed data labelled simulated

## T0+17 to T0+24h
- [ ] Sleep rotation (one always awake)
- [ ] T0+19 to T0+21h: final test on the deployed URL
- [ ] **T0+21h feature freeze**; no schema changes after this
- [ ] Update `TECH_STACK_AND_DECLARATIONS.md` (real vs simulated)
- [ ] Rehearse the technical part and Q&A; cross-questioning drill with A

## Phase 2 (only if the core loop has no open bug)
- [ ] Severity label in the Gemini prompt and schema (A adds the badge)
- [ ] 5 m duplicate merge and fix-first ranking query (A builds the list)
- [ ] Optional: face/plate blurring only if reliable

## Final checklist
- [ ] RLS tested with real accounts; no service-role or Gemini key in client code or Git
- [ ] No fake AI result anywhere in real mode
- [ ] Audit chain verifies for the demo complaint and fails when a row is tampered
- [ ] Commits from you throughout (no fake or backdated commits)
- [ ] You can explain every table, policy and route
