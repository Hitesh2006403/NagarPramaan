# B_CONTRACT.md: Member B (Backend, API and Data)

Name: ________  | Project: NagarPramaan | HackBites 4.0

You build everything behind the screens: database, security, API, AI, audit. Member A builds the UI against mocks that match `shared/API_CONTRACT.md`, so your job is to ship each endpoint on schedule and announce it the moment it is ready. You never wait for A: test every endpoint with curl or a REST client.

Read first (10 min): `shared/API_CONTRACT.md`, `RULES.md`, `AGENTS.md`, this file, `B_DATABASE.md`, then `B_TASKS.md`.

## 1. You own (edit freely)
- `app/api/**` (all routes)
- `lib/supabase/**`, `lib/gemini/**`, `lib/audit/**`, `lib/permissions/**`, `lib/validation/**`
- `types/api.ts` (Zod request/response shapes), `types/enums.ts` (frozen after Phase 0)
- `middleware.ts` (route guard)
- `supabase/**`: migrations, RLS, storage policies, seed data, `append_audit_event()`
- Supabase project, Gemini API key, `.env.local`, `.env.example`
- API, RLS, AI and audit tests (T01 to T19)

## 2. You never touch (ask A)
Pages, components, styling, `lib/client/**`, `lib/mock/**`, Vercel project settings (A deploys; you give A the env variable names and values privately).

## 3. What you give A, and when
| By | You ship and announce |
|---|---|
| T0+1h | Schema applied, auth, 4 seeded accounts, `types/api.ts`, `types/enums.ts`, Supabase client helpers, `middleware.ts` |
| T0+2h | `POST/GET /api/complaints` |
| T0+3h | `GET/POST /api/assignments`, `GET /api/contractor/jobs` |
| T0+5h | `POST /api/evidence` |
| T0+6h | real `append_audit_event()` wired into every route; `POST /api/citizen-response` |
| T0+7.5h | `POST /api/ai/compare` |
| T0+9h | `POST /api/officer-decision`, `POST /api/reopen`, `GET /api/audit` |
| T0+11h | `GET /api/dashboard` |

When an endpoint is ready: push, then message A "endpoint X ready, shape matches the contract". If a shape must change, tell A first and update `shared/API_CONTRACT.md`.

## 4. What you need from A
1. Multipart requests follow the contract (`image`, `complaint_id`, `evidence_type`, `captured_at`, optional GPS fields, `idempotency_key`).
2. A calls `POST /api/ai/compare` after the AFTER photo uploads.
3. A reports contract mismatches quickly.
4. A gives you the Vercel URL so you can add it to Supabase Auth redirect settings.

## 5. Non-negotiable behaviours
- **RLS is the real security layer.** Test with real logged-in accounts, never only the dashboard view.
- Service-role key and Gemini key are server-only. Never in client code, Git, prompts or screenshots.
- Every API route: authenticate, check role, validate with Zod, then act.
- Users cannot change their own `role` or `approved`. Public registration creates citizens only.
- Private storage bucket; signed, expiring URLs.
- Server computes SHA-256 and server timestamps. Treat client GPS and time as supporting, untrusted data. Poor GPS accuracy never blocks evidence.
- Audit events created server-side, atomically (row lock), with the previous hash. Browsers never create trusted hashes. Call it a "tamper-evident hash-linked audit trail", never blockchain.
- Gemini output is untrusted JSON: validate with Zod. On error return an error, never a fake result. AI never closes a complaint or penalises a contractor.
- No citizen reply = `AWAITING_RESPONSE`. Dashboard never counts it as acceptance.
- Never delete or overwrite old evidence, AI results or decisions.
- Public/aggregate views: ward level only, no exact GPS, no citizen identities.

## 6. Definition of done
| Deliverable | Due | Done when |
|---|---|---|
| Supabase, schema, RLS base, auth, seeds, types | T0+1h | A can log in with all 4 roles |
| `/api/complaints` | T0+2h | Role-filtered; REPORT evidence stored; signed URLs |
| Assignments and contractor jobs | T0+3h | Contractor sees only assigned jobs; officer sees only own ward |
| `/api/evidence` + storage | T0+5h | Private bucket, server hash, idempotent, assignment verified |
| Audit function + `appendAuditEvent()` | T0+6h | Atomic, row lock, previous hash, unique `(complaint_id, sequence)` |
| `/api/citizen-response` | T0+6h | Owner only; no reply stays Awaiting |
| `/api/ai/compare` | T0+7.5h | One of 4 outcomes, Zod-validated, error on failure |
| Officer decision, reopen, audit read + verify | T0+9h | Reopen returns to repair queue; tamper detected |
| `/api/dashboard` | T0+11h | Real aggregates; no GPS or identities |
| RLS review, tests T01 to T19 | T0+16h | Results recorded |

## 7. Gates
- **T0+1h:** base ready, both have commits.
- **T0+3h:** first real slice works with A's screens, and a citizen cannot read another's complaint.
- **T0+10h:** full loop with real data and mocks off.
- **T0+21h:** feature freeze.

## 8. Overflow you can hand to A (you approve and review)
Dashboard SQL view, seed scripts, API test scripts. Review anything touching RLS, auth or keys yourself.

## 9. What you must be able to explain to the judges
RLS per role, why UI-only security is not enough, the state machine, the hash chain and its limits (a privileged attacker could rewrite the whole chain without external checkpoints), what Gemini does and does not prove, why GPS and timestamps are supporting evidence only, what is simulated.

## 10. Pitch duties
You lead: AI, RLS, audit and limitations in the technical part and Q&A. A backs you up on UX questions.
