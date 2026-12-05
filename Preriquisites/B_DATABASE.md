# B_DATABASE.md: Schema, RLS, audit and metrics (Member B reference)

Plan, not a ready-to-paste migration. Write the real SQL during the event and test every policy with real accounts. UUID primary keys, UTC timestamps, foreign keys, indexes on `complaint_id`, `ward_id`, `status`.

## 1. Tables
| Table | Columns |
|---|---|
| `wards` | id, name |
| `profiles` | id (= auth.users.id), full_name, role, ward_id, approved |
| `complaints` | id, citizen_id, title, description, category, ward_id, latitude, longitude, status, created_at |
| `evidence` | id, complaint_id, uploaded_by, evidence_type (REPORT/BEFORE/AFTER), image_path, image_hash, latitude, longitude, gps_accuracy, captured_at, created_at, idempotency_key (unique) |
| `assignments` | id, complaint_id, contractor_id, officer_id, assigned_at |
| `ai_assessments` | id, complaint_id, before_evidence_id, after_evidence_id, outcome, reason, same_location_confidence, image_quality (jsonb), limitations (jsonb), severity (nullable), model, created_at |
| `citizen_responses` | id, complaint_id, citizen_id, response, comment, created_at |
| `officer_decisions` | id, complaint_id, officer_id, decision, reason, created_at |
| `consent_records` | id, user_id, purpose, version, consented_at |
| `audit_logs` | id, complaint_id, sequence, actor_id, actor_role, action, payload_hash, previous_hash, current_hash, created_at; unique (complaint_id, sequence) |

Rules: photos live in the private storage bucket (only `image_path` and `image_hash` in the DB). No phone numbers, Aadhaar or exact public coordinates. Old rows are never deleted or overwritten on reopen.

## 2. RLS plan (enable RLS on every table)
| Table | Citizen | Contractor | Officer | Admin |
|---|---|---|---|---|
| `profiles` | read/update own, except role and approved | same | read in ward | manage |
| `complaints` | insert own, read own | read if assigned | read ward | aggregate only |
| `evidence` | read evidence of own complaints; insert REPORT for own complaint | insert BEFORE/AFTER and read if assigned | read ward | none |
| `assignments` | read own complaint's | read own | insert/read ward | read |
| `ai_assessments` | read own complaint's | read if assigned | read ward | none |
| `citizen_responses` | insert/read own | none | read ward | none |
| `officer_decisions` | read own complaint's | read if assigned | insert/read ward | none |
| `consent_records` | insert/read own | insert own | insert own | none |
| `audit_logs` | read own complaint's | read if assigned | read ward | read; **no client insert/update/delete** |

Illustrative predicates (not a complete set; validate access to child tables through the parent complaint):
```sql
-- Citizen
auth.uid() = complaints.citizen_id
-- Contractor
EXISTS (SELECT 1 FROM assignments a WHERE a.complaint_id = complaints.id AND a.contractor_id = auth.uid())
-- Officer
EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'OFFICER' AND p.ward_id = complaints.ward_id)
```
Also: the profile update policy must stop users editing `role` and `approved`; contractor accounts need `approved = true`.

## 3. Storage
- Private bucket (e.g. `evidence`), path convention `complaints/<complaint_id>/<evidence_type>/<uuid>.jpg`.
- Bucket policies mirror the table rules. Serve images only via signed URLs with short expiry.
- Validate file type and size on upload.

## 4. Audit function (`append_audit_event`)
- Inputs: complaint_id, actor_id, actor_role, action, payload_hash.
- In one transaction: lock the complaint's latest audit row (`FOR UPDATE`), read the last `current_hash` (or the fixed `GENESIS`), `sequence = last + 1`, build the canonical payload with stable key order and UTC timestamp:
```json
{ "complaint_id": "...", "sequence": 4, "actor_id": "...", "actor_role": "CONTRACTOR",
  "action": "EVIDENCE_SUBMITTED", "payload_hash": "sha256", "timestamp": "UTC", "previous_hash": "..." }
```
- `current_hash = SHA256(canonical payload)`; insert the row.
- Table is insert-only for clients. The Next.js wrapper `lib/audit/appendAudit.ts` calls it with the service role on the server only.
- Verification function: walk the chain for a complaint, recompute each hash, return `chain_valid`.
- Limitation to state: someone who can rewrite the whole database and recompute the chain can forge history; production needs independently kept checkpoints or an external immutable log.

## 5. Gemini comparison
- Inputs: the REPORT or BEFORE image (prefer BEFORE if present) and the latest AFTER image, plus category and description.
- Validate image type and size. Key stays server-side.
- Core prompt: "Compare the two images only for visible changes. Do not infer that the work was completed merely because the second image looks cleaner. Do not infer identity, contractor honesty, legal compliance or engineering quality. If the location or angle is uncertain, return UNABLE_TO_COMPARE. This assessment is advisory and must never automatically penalise a contractor or close a complaint."
- Ask for the JSON in `AiAssessment` (without ids) and validate with Zod. Reject invalid output. Store model name and time.
- Optional (Should): `severity` SMALL/MEDIUM/SEVERE from the before photo; otherwise `null`.

## 6. Dashboard metric
```
Verified Closure Rate = verified_complete cases / eligible claimed-complete cases x 100
```
- Claimed complete = complaints where the contractor has submitted AFTER evidence.
- Verified complete = officer decision VERIFIED_COMPLETE.
- Return numerator, denominator, period and per-ward breakdown. `awaiting_citizen_response` and `disputes_under_review` are separate counts. No response is never acceptance.
- `simulated: true` while the data is seed data.

## 7. Seed data
- 4 accounts: citizen, contractor (approved), officer (with a ward), admin.
- 3 to 4 demo complaints in one or two fictional wards, labelled simulated.
- Staged evidence pairs NP-001 to NP-004 (from A) for AI tests: visible improvement, partial, no clear improvement, unrelated photos.
