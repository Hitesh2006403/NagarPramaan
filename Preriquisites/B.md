# NagarPramaan: phase-wise build prompts (Member B, backend)

These prompts are written from `B_CONTRACT.md`, `B_DATABASE.md`, `B_TASKS.md`, `B_PROMPTS.md` and the shared `API_CONTRACT.md`. Nothing has been built or run, so treat them as untested.

Every prompt has an **Ask me for** section. It tells the assistant to stop, ask you for each input, and explain how to get it before writing code.

## 1. What the documents describe

You are Member B. You own the database, row-level security (RLS), storage, auth, twelve API endpoints, the Gemini image comparison and the hash-linked audit trail. Member A builds the screens on mocks and switches each one to your endpoint when you announce it. Your deadlines run from T0+1h (schema, auth, types) to T0+11h (dashboard), then tests T01 to T19 and a feature freeze at T0+21h.

## 2. What is different from your existing `B_PROMPTS.md`

- **Each prompt asks for inputs first.** The old prompts assume the Supabase project, keys, model name and seed accounts already exist.
- **Phase 0 is split in three** (schema, types, auth and seeds), because one prompt for all of it is too much to review in an hour.
- **Two prompts are new:** a test and RLS review phase, and a pre-freeze audit.
- **The problems below are handled explicitly** instead of being left for the assistant to discover.

## 3. Problems found in the plan

| # | Problem | What the prompts do |
|---|---|---|
| 1 | The RLS plan gives nobody permission to update a complaint's status, and a status change and its audit event are separate steps. | One helper, `applyTransition`, is the only code that changes status. In phase 4 it becomes a single database function that changes status and writes the audit event together. |
| 2 | The sketched policies will recurse: complaints checks assignments, assignments checks complaints, and profiles checks profiles. Postgres rejects this at query time. | Small security-definer helper functions do the lookups. |
| 3 | `wards` has no access rule, and an officer cannot read contractor profiles to fill the dropdown. | A read rule for wards, and a function that lists approved contractors by id and name only. |
| 4 | RLS filters rows, not columns, so it cannot stop a user editing their own `role` or `approved`. | Column privileges, plus a sign-up trigger that always creates a CITIZEN and ignores sign-up metadata. |
| 5 | The audit function locks "the latest audit row", but the first event has no row to lock. Verification also needs the exact timestamp that was hashed. | It locks the complaint row, and hashes the stored `created_at`. |
| 6 | The audit function is a stub until T0+6h, so complaints created earlier have no chain. | Phase 4 backfills the seed complaints with one labelled event. |
| 7 | You are told to test with curl, but Supabase sessions live in cookies. | The auth helper also accepts a bearer token, and a script prints one for a seeded account. |
| 8 | The reopen reason has no table, and "simulated" has no column. | A `reopen_events` table and an `is_simulated` flag, if you approve them. |
| 9 | After a reopen, the old AI result and the old citizen response would still show as current. | "Current round" rules for `latest_ai` and `citizen_response`. |
| 10 | Several response details are undefined: the `?id=` envelope, what `id` means in POST responses, category values, timeline step names, and where the duplicate-photo warning goes. | Phase 0B asks you to agree each one with A and log it in the contract. |
| 11 | Vercel rejects request bodies over 4.5 MB, and a Gemini call can outlast the default function timeout. | A 4 MB upload cap and a longer timeout on the AI route. |
| 12 | The citizen's description goes into the Gemini prompt, so a citizen could write instructions into it. | The description is passed as quoted data the model is told not to follow. |
| 13 | The dashboard needs data the admin cannot read, the period is undefined, and Evidence Insufficient is not a status. | An aggregate-only database function with written definitions. |
| 14 | The gate tests need a second citizen and an officer in another ward, and T15 and T16 are missing from the test list. | Two extra seed accounts, and phase 9 asks you for T15 and T16. |

One thing to check yourself: the Gemini API terms for your tier. On the free tier Google may use submitted content to improve its products, so use only the staged photos and keep the consent copy honest.

## 4. Inputs you will be asked for

| Input | Phase | Secret? | Where it comes from |
|---|---|---|---|
| Supabase project | 0A | no | You create it at supabase.com/dashboard |
| Project URL and anon key | 0A | no, but kept in `.env.local` | Supabase project settings |
| Service-role key | 0A | yes | Supabase project settings |
| Env variable names | 0A | no | Your `SETUP.md` |
| Ward names, category values, two schema additions | 0A | no | Your decision |
| Running each SQL migration | 0A, 4, 8 | action | Supabase SQL Editor |
| Contract details to agree with A | 0B | no | A |
| Seed account emails and one seed password | 0C | password is secret | You choose |
| A's deployed URL | 0C, 10 | no | A |
| Gemini API key | 6 | yes | Google AI Studio |
| Gemini model name and rate limits | 6 | no | Gemini API docs |
| Staged photo pairs NP-001 to NP-004 | 6, 9 | no | A |
| Definitions of T15 and T16 | 9 | no | Your rules or test plan |

## 5. How to use these

1. Keep `shared/API_CONTRACT.md` and `B_DATABASE.md` in the repo, or attach them with the header.
2. Paste the **Header** once at the start of every new chat, then one phase prompt at a time.
3. Answer the assistant's questions, review the diff, test, commit, then message A.
4. Secrets go in `.env.local`, never in chat.

| Phase | Window | Ships |
|---|---|---|
| 0A | T0 to T0+25m | Supabase project, schema, RLS, storage |
| 0B | T0+25m to T0+35m | `types/enums.ts`, `types/api.ts` |
| 0C | T0+35m to T0+1h | Auth helpers, route guard, shared helpers, seed accounts |
| 1 | T0+1h to T0+2h | `POST` and `GET /api/complaints` |
| 2 | T0+2h to T0+3h | `/api/assignments`, `/api/contractor/jobs` |
| 3 | T0+3h to T0+5h | `POST /api/evidence` |
| 4 | T0+5h to T0+6h | Real audit chain, `GET /api/audit` |
| 5 | by T0+6h | `POST /api/citizen-response` |
| 6 | T0+6h to T0+7.5h | `POST /api/ai/compare` |
| 7 | T0+7.5h to T0+9h | `/api/officer-decision`, `/api/reopen` |
| 8 | T0+10h to T0+11h | `GET /api/dashboard` |
| 9 | T0+11h to T0+16h | RLS review, tests T01 to T19 |
| 10 | T0+19h to T0+21h | Pre-freeze audit |

---

## Header (paste first in every new chat)

```text
I'm building the backend of NagarPramaan in a 24-hour hackathon, and I'd like your help one phase at a time.

What the product is: a civic complaint closure-verification web app. A citizen reports a road, drainage, footpath or streetlight problem with a photo. A ward officer assigns a contractor. The contractor captures live BEFORE and AFTER photos. An AI compares the two photos and gives an advisory opinion. The citizen says whether it is fixed, and the officer makes the final decision. Every step lands in a hash-linked audit log. The point is that a complaint only counts as closed when there is evidence plus a human decision, so the backend must never record something as more settled than it is.

How the team works: two people. I own the backend: database, security, API routes, the AI call and the audit trail. My teammate (A) owns every page and component and builds them against mocks that match shared/API_CONTRACT.md. Each endpoint I ship replaces one of A's mocks, so a response that differs from the contract by one field breaks A's screen at the moment we can least afford it.

Sources of truth: shared/API_CONTRACT.md for routes, request and response shapes, enums and status transitions; B_DATABASE.md for tables, the access plan, the audit function and the dashboard metric. Read both before writing code and re-read the relevant part at the start of each phase. If something you need is not defined in either, tell me and ask rather than inventing a column, field or route.

What you may create and edit: app/api/**, lib/supabase/**, lib/gemini/**, lib/audit/**, lib/permissions/**, lib/validation/**, types/api.ts, types/enums.ts, middleware.ts, supabase/**, .env.example, and the change log at the end of shared/API_CONTRACT.md.
What belongs to A and stays untouched: pages, components, styles, lib/client/**, lib/mock/**. package.json is shared: before adding a dependency, tell me which one and why, because every library must be declared to the judges and A may be editing the same file.

Stack: Next.js App Router route handlers, TypeScript, Supabase (Postgres, Auth, Storage, row-level security), the Gemini API for image comparison, Zod. Check the versions in package.json and the current docs for Next.js, the Supabase server-side auth package and the Gemini SDK before relying on memory; all three have changed recently.

How every route is built, in this order:
1. Authenticate. No user is a 401.
2. Check the role. Wrong role is a 403.
3. Validate the input with Zod. Invalid input is a 400.
4. Read through a Supabase client that carries the caller's session, so row-level security decides what they can see. A row they cannot see is a 404.
5. Write the new row.
6. Change the status and append the audit event together, through the one shared helper.
Errors are always { "error": "message" } with status 400, 401, 403, 404, 409 or 500. Use 409 when the complaint is in the wrong state for the action. Never send database error text or stack traces to the client; log them on the server.

Security rules, and the reason for each:
- Row-level security is the real protection, because the anon key is public and anyone can call the Supabase API directly without going through our routes. The service-role client bypasses it, so use it only where a phase prompt says to, only after the route has checked the caller, and never to make a failing read work.
- The service-role key and the Gemini key exist only on the server. Guard the modules that use them so they cannot be bundled into client code.
- The server computes hashes and timestamps. Time and GPS sent by the client are stored as supporting information, never trusted, and never a reason to reject evidence.
- Gemini's output is untrusted. Validate it with Zod. If the call or the validation fails, return an error and change nothing. Never return a made-up or default result.
- AI output is advice. It never closes a complaint and never counts against a contractor.
- A citizen who has not replied is AWAITING_RESPONSE, and that is never counted as acceptance.
- Never delete or overwrite evidence, AI results, responses or decisions. A new round adds rows.
- Responses never include a citizen's identity or exact coordinates.
- Call the audit log a "tamper-evident hash-linked audit trail", not a blockchain.

Things only I can do or provide. Some steps need something from me: a value from a console, a secret, a decision, or an action in Supabase or Google that you cannot perform. Each phase prompt lists these under "Ask me for". At the start of a phase, before writing code, work out which of them are still missing and ask me for all of them in one message. For each one, say what it is, why you need it, and exactly how I get it, step by step, using the guidance in the phase prompt. Then wait for my reply rather than guessing or using a placeholder.
- Secrets (service-role key, Gemini key, database password, account passwords) never go in chat. Ask me to put each one in .env.local under the variable name you give me, then confirm only that the name is present. Never print or echo a value.
- Non-secret values and decisions can be given in chat.
- For actions I must take myself, such as running SQL or changing a setting, give me the steps and then one check I can run and paste back, so you can confirm it worked before continuing.
- Console menus change. If what I see does not match your directions I will tell you; help me find it rather than repeating the same path.
- Where a phase prompt gives a default and I say "use the default", use it and list it under assumptions in your report.

How I'd like you to work: before changing code, list the files you will create or modify. Afterwards, run the TypeScript check and a production build if you can, then report what is finished, what you tested and how, what is untested, your assumptions, and anywhere the contract was unclear. End with a two-line message I can send to A saying which endpoint is ready and anything that differs from the contract.
```

---

## Phase 0A: Supabase project, schema, RLS and storage

```text
Phase 0A: the database. Goal: every table in B_DATABASE.md exists with row-level security on, a private storage bucket exists, and I can explain each rule.

Ask me for:
1. A Supabase project. If I do not have one: go to supabase.com/dashboard, choose New project, give it a name, generate a database password and save it in a password manager (do not send it to you), pick the region closest to our venue, and wait for it to finish setting up.
2. The project URL, the anon key and the service-role key. They are in the project's Connect panel at the top of the project page, or under Project Settings in the API section. Newer projects may label the anon key "publishable" and the service-role key "secret". I put them in .env.local. Ask me first whether SETUP.md names the variables; if it does, I will paste the names. Otherwise use NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY.
3. How I will run SQL. The default is the SQL Editor: in the project's left sidebar open SQL Editor, start a new query, paste the file, press Run. The alternative is the Supabase CLI, which needs installing and linking; only suggest it if I ask.
4. Decisions, each with a default I can accept:
   - Ward names. Default: two fictional wards.
   - Category values stored in the database. Default: ROAD, DRAINAGE, FOOTPATH, STREETLIGHT.
   - A reopen_events table (id, complaint_id, officer_id, reason, created_at). B_DATABASE.md has nowhere to store the reason sent to /api/reopen, and the contractor's reopen_reason has to come from somewhere. Default: add it.
   - An is_simulated boolean on complaints, so seed data can be labelled and the dashboard can report simulated honestly. Default: add it.

Build supabase/migrations/001_base.sql:
- The ten tables from B_DATABASE.md plus the additions I approve. UUID primary keys, foreign keys, UTC timestamps, indexes on complaint_id, ward_id and status, unique evidence.idempotency_key, unique (complaint_id, sequence) on audit_logs. Use check constraints for the enum values from section 4 of the contract.
- Row-level security enabled on every table, with policies for each role as in the plan in B_DATABASE.md.
- The plan's example predicates will recurse if written as plain subqueries: the complaints policy reads assignments, the assignments policy reads complaints, and the officer rule on profiles reads profiles. Put those lookups in small security-definer helper functions with a fixed search_path (the caller's role, the caller's ward, whether the caller owns a complaint, whether the caller is the complaint's assigned contractor, whether the caller is an officer of the complaint's ward) and call the helpers from the policies.
- Child tables (evidence, assignments, ai_assessments, citizen_responses, officer_decisions, reopen_events, audit_logs) decide access through the parent complaint.
- No update or delete policy for any client on complaints or on any child table. Status changes will go through one server helper, built later.
- reopen_events, if approved: insert and read for officers of the complaint's ward, read for the complaint's owner and its assigned contractor.
- audit_logs: read policies only.
- wards: readable by any signed-in user. The plan omits this table, and the report form needs the list.
- profiles: row-level security cannot protect individual columns, so stop a user changing their own role or approved with column privileges: revoke update on the table from the authenticated role and grant update only on full_name.
- A trigger on new auth users that creates a profile with role CITIZEN and approved false, ignoring anything in the sign-up metadata, since that is user-controlled.
- Contractor policies require approved = true.
- A function that returns the id and full name of approved contractors, callable by officers only. Officers cannot read contractor profiles under the plan, and the assignment dropdown needs them.
- A private storage bucket named evidence, created in the SQL, with policies on storage objects that mirror the evidence table rules. The path convention is complaints/<complaint_id>/<evidence_type>/<uuid>.<ext>, so the policies can take the complaint id from the path.

Also give me:
- A plain-language explanation of every policy, one line each, because I have to explain them to the judges.
- A per-role checklist of what each role should and should not be able to do.
- After I run the migration, one query I can paste into the SQL Editor that lists each table with whether row-level security is on and how many policies it has. I will paste the result back.

Done when: I have run the migration without errors, the check query shows row-level security on for every table, and the bucket exists and is private.
```

## Phase 0B: enums and API types

```text
Phase 0B: the shared types. Goal: types/enums.ts and types/api.ts match shared/API_CONTRACT.md exactly, because A imports them in the browser and builds mocks from them.

Ask me for: my decision on five details the contract leaves open. Each needs A's agreement, so give me one message I can forward to A listing them with the defaults.
1. The response of GET /api/complaints with an id. Default: the same envelope as the list, { complaints: [one item] }, and a 404 when the caller cannot see it.
2. What id means in the POST responses. Default: the id of the row the call created (complaint, assignment, evidence, response or decision), with status being the complaint's status afterwards.
3. Category values. Default: the ones chosen in phase 0A.
4. The step names in the timeline array. Default: the seven labels in section 6 of the contract, exactly as written.
5. Where the duplicate-photo warning goes. B_TASKS asks for a warning when the same image hash is uploaded twice, but the evidence response has no field for it. Default: an optional warning string on that response.
When I confirm, add one line per decision to the change log in section 10 of shared/API_CONTRACT.md.

Build:
- types/enums.ts with the six enums from section 4 of the contract, exact values, in the contract's order. This file is frozen after this phase.
- types/api.ts with a Zod schema and an inferred type for every shape in section 3 and every request body and response in section 2. Match optional and nullable exactly as written: severity is nullable, latest_ai is optional, requires_human_review is the literal true. Timestamps are ISO strings.
- This file is imported by browser code, so it may import only Zod and the enums. No server modules.
- No fields beyond the contract and the decisions above.

Done when: both files compile, and you have listed every place where the contract's wording forced you to make a choice.
```

## Phase 0C: auth, route guard, shared helpers and seed accounts

```text
Phase 0C: auth and the shared plumbing. Goal: all four roles can sign in, pages are guarded by role, and every later route has the helpers it needs.

Ask me for:
1. Emails for the seed accounts. Default: citizen, contractor, officer and admin at a placeholder domain, plus two test-only accounts: a second citizen and an officer in the other ward. The gate tests need both: "another citizen is denied" and "an officer outside the ward is denied".
2. One password for all seed accounts. I choose it and put it in .env.local as SEED_PASSWORD. It never goes in chat or in Git.
3. A's deployed URL, when A has it. It is not needed to build. When I have it, I add it in Supabase under Authentication, URL Configuration, as the Site URL and a redirect URL.
4. The Next.js version. Check package.json yourself. If this version uses a different file name or convention for request interception than middleware.ts, tell me before creating the file, since our ownership documents name middleware.ts.

Build:
- lib/supabase/client.ts for the browser (anon key), lib/supabase/server.ts for route handlers and server code (the caller's session from cookies), and lib/supabase/admin.ts for the service-role client, guarded so it cannot be imported into client code.
- In the browser helper, export two functions for A: one that returns the signed-in user's id, role, full name and ward, and one that lists wards. The contract has no endpoint for either, A's login must redirect by role, and A's report form needs the ward list. Both read through row-level security.
- lib/permissions: a requireRole helper that returns the user, their profile and a session-carrying Supabase client, or a ready 401 or 403 response. It validates the user with the auth server rather than trusting the cookie contents. A contractor who is not approved gets a 403. It accepts the session from cookies or from an Authorization bearer header, because I have to test every endpoint with curl and cookie-only auth makes that impractical. Row-level security still applies either way.
- lib/validation: a helper for the { error } responses and a helper that parses a body or form data with a Zod schema.
- lib/audit/transition.ts: applyTransition, taking the complaint id, the statuses the complaint is allowed to be in now, an ordered list of steps (each a new status and an audit action name), the actor, and the event details. It returns a 409-style failure when the current status is not in the allowed list. It also accepts an event with no status change, for cases such as the first event of a new complaint. For now it updates the status with the service-role client and calls a stub appendAudit that only logs. Phase 4 replaces the inside with one database function; the signature must not change. Every route uses this helper, and nothing else changes a status.
- middleware.ts: signed-out visitors to /citizen, /contractor, /officer or /dashboard go to /login; a signed-in user on another role's pages goes to their own home; /dashboard allows officers and admins. It does not redirect /api requests, since routes answer 401 as JSON, and it keeps the session cookies refreshed.
- supabase/seed: a script that uses the service-role client to create the accounts as already confirmed, set each profile's role, ward and approved flag, and insert the wards and three or four demo complaints marked simulated. It reads SEED_PASSWORD from the environment and is safe to run twice. Tell me the exact command to run it and what output to expect.
- A small script that signs in as a seeded account and prints an access token, for my curl tests.
- .env.example with variable names only.

Done when: I have run the seed, each role can sign in, a signed-in citizen who tries to update their own role directly through the Supabase client is refused, and you have given me the list of variable names to send to A.
```

## Phase 1: complaints

```text
Phase 1: POST and GET /api/complaints. These are the first endpoints A switches to, and GET is reused by almost every screen.

Ask me for:
1. The path of any JPEG under 4 MB on my machine, for the curl examples.
2. Confirmation of the upload limit. Default: 4 MB, because Vercel rejects request bodies over 4.5 MB before our code runs.

POST (multipart, citizens only):
- Validate title, description, category, ward_id, optional latitude and longitude, consent_version and photo. The photo is required, at most 4 MB, and must be a JPEG, PNG or WebP judged by its leading bytes, not by the type the client claims.
- Insert the complaint with status SUBMITTED and the caller as owner, through the caller's session so the insert policy applies.
- Upload the photo to complaints/<complaint_id>/REPORT/<uuid>.<ext> through the caller's session, so the storage policy applies.
- Insert the REPORT evidence row with a SHA-256 the server computes from the uploaded bytes, and a consent_records row with the version sent and a fixed purpose.
- Record the first audit event through the shared helper.
- If the upload or a later insert fails, remove the half-made complaint and its file with the service-role client, since no client role may delete, and return a 500. This is undoing a failed create, not deleting history.
- Return { id, status }.

GET (all roles):
- Row-level security does the filtering: a citizen sees their own, a contractor those assigned to them, an officer their ward. Do not add a second filter that could disagree with it.
- Return { complaints: ComplaintItem[] }. With an id, return the agreed envelope, or a 404 when the caller cannot see it.
- photo_url is a signed URL for the REPORT photo, created with the caller's session so storage rules apply, with a short expiry kept in one constant. Default: 10 minutes.
- latest_ai is the newest assessment made from the newest AFTER photo. If the newest AFTER photo has no assessment yet, omit it, so a result from an earlier repair round never shows as current.
- citizen_response is the newest response created after the newest AFTER photo; if there is none and an AFTER photo exists, it is AWAITING_RESPONSE; before any AFTER photo, omit it.
- latest_decision is the newest officer decision.
- timeline always has the seven steps. DONE means that milestone has been reached in the current round, CURRENT is the one being waited for, and the rest are PENDING. After a reopen, the steps from "Repair in progress" onward start again. Each DONE step carries the time it was reached. Write the status-to-steps mapping as one table in code and include it in your report so I can share it with A.
- Never return citizen_id, latitude or longitude.
- Fetch the child rows for all listed complaints in batched queries rather than one query per complaint.
- Put the code that builds a ComplaintItem in a private folder under app/api so later routes reuse it.

Done when: you give me curl examples for both routes, and I have confirmed with two citizen accounts that the second one gets an empty list and a 404 for the first one's complaint.
```

## Phase 2: assignments and contractor jobs

```text
Phase 2: GET and POST /api/assignments, and GET /api/contractor/jobs.

Ask me for: nothing new if the seed from phase 0C includes the officer in the other ward. If it does not, ask me to re-run the seed with that account.

GET /api/assignments (officers only): the complaints in the officer's ward as ComplaintItem[], plus contractors as { id, name }[] from the approved-contractors function.

POST /api/assignments (officers only):
- The body is { complaint_id, contractor_id }.
- The complaint must be visible to the officer, otherwise 404.
- Its status must be SUBMITTED or REASSIGNED, otherwise 409.
- The contractor must be an approved contractor, otherwise 400.
- Insert the assignment row with the officer's id, then move the complaint to ASSIGNED through the shared helper.
- Return { id, status }.
A complaint can have several assignment rows over time. The current contractor is the one on the newest row; use that definition everywhere.

GET /api/contractor/jobs (approved contractors only): one JobItem for each complaint where the caller is the current contractor.
- id is the assignment id and complaint_id is the complaint.
- before_photo_url is a signed URL for the newest BEFORE photo, or the REPORT photo when there is none.
- reopen_reason comes from the newest reopen event and is included from the reopen until a newer AFTER photo is submitted, so the contractor still sees the reason while doing the repair. Until phase 7 creates reopen events, omit it.

Done when: an officer from the other ward gets a 404 when assigning, a contractor with no assignments gets an empty list, and the T0+3h gate passes: a citizen submits, the officer assigns, the contractor sees the job, and the second citizen is denied.
```

## Phase 3: evidence

```text
Phase 3: POST /api/evidence. This is the evidence the whole product rests on, so the server trusts nothing the client says about it except the bytes.

Ask me for: the path of a second test image, so I can test both the duplicate case and the normal case.

Build (multipart, approved contractors only):
- The caller must be the current contractor for complaint_id. If they cannot see the complaint, 404; if they can see it but are not the current contractor, 403.
- Validate evidence_type as BEFORE or AFTER, captured_at as an ISO time, and idempotency_key as a UUID. latitude, longitude and gps_accuracy are optional. A missing, poor or malformed location never rejects the upload: store what is usable and null for the rest.
- Validate the image as in phase 1 and share that helper.
- Allowed states: BEFORE when the status is ASSIGNED, REASSIGNED or IN_PROGRESS; AFTER when the status is IN_PROGRESS. Anything else is a 409 whose message says what is needed first.
- Idempotency: look the key up first. If a row with that key exists for the same uploader, complaint and type, return its stored result and do nothing else. If the key exists for anything else, return 409. If two requests with the same key race and the unique constraint fires, fetch and return the existing row.
- Compute the SHA-256 from the uploaded bytes on the server and use the server's time for created_at. Store captured_at and the location as sent, as supporting data.
- Upload through the caller's session to complaints/<complaint_id>/<type>/<uuid>.<ext>, then insert the evidence row.
- If the same hash already exists for this complaint, still store the upload and include the agreed warning in the response.
- Transitions through the shared helper: BEFORE moves ASSIGNED or REASSIGNED to IN_PROGRESS; a BEFORE while already IN_PROGRESS records an event without changing status; AFTER moves IN_PROGRESS to EVIDENCE_SUBMITTED. The event details include the evidence id and the image hash.
- Return { id, image_hash, status }, where id is the evidence row and status is the complaint's status afterwards.
- Run this route on the Node.js runtime, since it hashes file bytes.

Done when: curl tests pass for an assigned contractor, an unassigned contractor (rejected), a retry with the same key (same result, one row), the same image twice with different keys (stored with a warning), and an upload with no location (accepted).
```

## Phase 4: audit chain

```text
Phase 4: the real audit trail. Until now the shared helper only logged. This phase makes the status change and the audit event one atomic database operation, and adds verification.

Ask me for:
1. To run supabase/migrations/003_audit.sql in the SQL Editor when it is ready, and paste back the result of a check query you give me.
2. Whether to backfill the seed complaints. They were inserted directly, so they have no audit events. Default: add one event per seed complaint with an action name that marks it as seeded, at the time of the backfill, rather than inventing history.
3. For the tamper test later: the exact SQL statement that alters one audit row for one complaint and the statement that restores it. I run those myself in the SQL Editor, because clients are not allowed to change this table.

Build supabase/migrations/003_audit.sql:
- append_audit_event(complaint_id, actor_id, actor_role, action, payload_hash). In one transaction it locks the complaint row, not the latest audit row, because the first event has no audit row to lock. It reads the previous event's current_hash, or the fixed value GENESIS for the first event, and sets sequence to the last sequence plus one. The unique (complaint_id, sequence) constraint stays as the backstop.
- The hash covers the canonical payload from B_DATABASE.md with a fixed key order. The timestamp inside it must be the row's stored created_at, formatted by one SQL function that both append and verify call, otherwise verification cannot reproduce the hash. Use Postgres's built-in SHA-256.
- apply_transition: one function that locks the complaint row, checks its status is among the allowed ones, updates the status, and appends one audit event for each step in order, all in one transaction. Two-step transitions such as AI_ASSESSED then AWAITING_CITIZEN land together or not at all. It also accepts an event with no status change.
- Only the service role may execute append_audit_event and apply_transition. Revoke execute from everyone else.
- verify_audit_chain(complaint_id): walks the events in order and returns false if any recomputed hash differs, if any previous_hash does not equal the prior row's current_hash, or if the sequence does not run from 1 without gaps. It runs with the caller's rights so row-level security still applies.

Then:
- Replace the inside of applyTransition in lib/audit/transition.ts with a call to apply_transition, keeping its signature so no route changes. payload_hash is a SHA-256, computed on the server, of the event details as JSON with sorted keys.
- GET /api/audit?complaint_id=: if the caller cannot see the complaint, 404; otherwise { events, chain_valid } with events in sequence order.
- Write down, in a comment at the top of the migration, the two limits I must state to the judges: someone who can rewrite the whole table can recompute the chain, and removing the newest rows is not detectable without checkpoints kept elsewhere.

Done when: two concurrent transitions on one complaint produce two distinct sequence numbers and a valid chain, a new complaint taken through several steps verifies as valid, and after I alter one row by hand the route reports chain_valid false.
```

## Phase 5: citizen response

```text
Phase 5: POST /api/citizen-response.

Ask me for: nothing new. If the complaint I am testing with is not yet in AWAITING_CITIZEN because the AI route does not exist, give me a SQL statement I can run to move one test complaint there, and tell me to delete that test complaint afterwards.

Build (citizens only):
- The body is { complaint_id, response, comment? }, where response is FIXED, PARTIALLY_FIXED or NOT_FIXED and comment has a length limit.
- The caller must own the complaint. If they cannot see it, 404.
- The status must be AWAITING_CITIZEN, otherwise 409.
- Insert the response row through the caller's session. Earlier responses stay.
- Transitions through the shared helper, as two steps in one call: FIXED goes to CITIZEN_ACCEPTS then OFFICER_REVIEW; PARTIALLY_FIXED and NOT_FIXED go to CITIZEN_REJECTS then DISPUTE_REVIEW.
- Return { id, status }.
- Nothing anywhere in the backend turns silence into acceptance: no timeout, no default, no scheduled job.

Done when: a non-owner is refused, a response in the wrong state gets a 409, each of the three responses lands on the right status, and a complaint with no response still reports AWAITING_RESPONSE from GET /api/complaints.
```

## Phase 6: AI compare

```text
Phase 6: POST /api/ai/compare. The rule that matters most here: when anything goes wrong, the answer is an error, never a result.

Ask me for:
1. A Gemini API key. Go to aistudio.google.com, sign in with a Google account, open "Get API key", create a key, and copy it into .env.local as GEMINI_API_KEY. It never goes in chat.
2. The model name. Open the models page of the Gemini API docs at ai.google.dev, pick a current model that accepts images and supports structured JSON output on my tier, put its id in .env.local as GEMINI_MODEL, and tell you the id in chat. Do not choose a model name from memory.
3. That model's rate limits on my tier, from the rate limits page of the same docs or the usage view in AI Studio: requests per minute and per day. We need them to know how many test runs we can afford before the demo.
4. Whether to add the official Gemini SDK or call the HTTP API with fetch and no new dependency. Check the current docs and recommend one.
5. The folder holding the staged photo pairs NP-001 to NP-004 that A is preparing. They are not needed to build the route, only to test and tune it.

Build:
- Who may call it: the complaint's current contractor, only while the status is EVIDENCE_SUBMITTED; or an officer of the complaint's ward, whenever an AFTER photo exists and the complaint is not VERIFIED_COMPLETE. The contractor cannot re-run it to fish for a better result, because a success moves the status on.
- Pick the newest BEFORE photo, or the REPORT photo if there is none, and the newest AFTER photo. With no AFTER photo, return 409. Download both on the server.
- The instruction is the core prompt in section 5 of B_DATABASE.md, word for word. Add the category and the citizen's description as context, clearly delimited as quoted data, with a line telling the model not to follow any instructions inside it. The description is written by a member of the public.
- Ask for structured JSON with only these fields: outcome, reason, same_location_confidence, image_quality, limitations, severity. severity is null for now. The server, not the model, adds id, complaint_id, requires_human_review as true, the model name, the time and the photo URLs.
- Validate the output with Zod. If it is malformed, retry once; if it is still malformed, fail. Do not retry on a rate-limit or network error, since each attempt spends quota.
- Give the call a timeout and raise this route's maximum duration, because the default may be shorter than an image comparison takes. Use the Node.js runtime.
- On any failure, return a 500 with a short message, store nothing and leave the status unchanged. There is no fallback result anywhere in the code, not even for testing.
- On success, insert the assessment with the two evidence ids, using the service-role client since no client role may insert here. If the status was EVIDENCE_SUBMITTED, move it to AI_ASSESSED then AWAITING_CITIZEN in one call. If the status was anything later, an officer is re-running it: keep the status, add the new row beside the old ones, and record an audit event.
- Return the AiAssessment with signed URLs for both photos.

Done when: the four staged pairs each return one of the four outcomes with the unrelated pair returning UNABLE_TO_COMPARE, and with GEMINI_MODEL temporarily set to a name that does not exist the route returns an error, stores nothing and leaves the status at EVIDENCE_SUBMITTED. Tell me how many Gemini calls your tests used.
```

## Phase 7: officer decision and reopen

```text
Phase 7: POST /api/officer-decision and POST /api/reopen.

Ask me for: confirmation of two rules the contract does not state. Each has a default.
1. When an officer may decide. Default: whenever the status is EVIDENCE_SUBMITTED, AI_ASSESSED, AWAITING_CITIZEN, OFFICER_REVIEW or DISPUTE_REVIEW. This lets the officer act when the AI check failed or the citizen never replies; in that case the citizen's answer stays recorded as awaiting, not as acceptance. A complaint that is VERIFIED_COMPLETE accepts no further decisions.
2. What Evidence Insufficient does to the status. The contract says it "stays OFFICER_REVIEW". Default: set the status to OFFICER_REVIEW whichever allowed state it was in.

POST /api/officer-decision (officers only):
- The body is { complaint_id, decision, reason }. The reason is required and must contain non-whitespace text.
- The complaint must be in the officer's ward, otherwise 404. The status must be one of the allowed ones, otherwise 409.
- Insert the decision row through the caller's session. Earlier decisions stay.
- Transitions through the shared helper, following section 5 of the contract: VERIFIED_COMPLETE, FURTHER_REPAIR_REQUIRED, DISPUTE_UNDER_REVIEW to DISPUTE_REVIEW, and EVIDENCE_INSUFFICIENT as decided above.
- Return { id, status }.

POST /api/reopen (officers only):
- The body is { complaint_id, reason }, with the reason required.
- Allowed when the status is FURTHER_REPAIR_REQUIRED, or when the status is OFFICER_REVIEW and the newest decision is EVIDENCE_INSUFFICIENT. Evidence Insufficient is a decision, not a status, so check the decision row. Otherwise 409.
- Insert a reopen event, move the complaint to REASSIGNED, and return { status: "REASSIGNED" }.
- Nothing is deleted or altered: the old evidence, AI results, responses and decisions all remain.

Then add reopen_reason to GET /api/contractor/jobs as described in phase 2.

Done when: a contractor and a citizen are refused, an officer from the other ward gets a 404, a missing reason gets a 400, and the full cycle works: further repair, reopen, the contractor sees the job with the reason, new BEFORE and AFTER photos, a new AI result, a new citizen response, Verified Complete. Afterwards the rows from the first round are all still present.
```

## Phase 8: dashboard

```text
Phase 8: GET /api/dashboard. The number on this screen is what we show the judges, so each count needs a definition I can defend.

Ask me for:
1. The period. The contract returns a period but takes no dates. Default: the last 30 days, counted by when the complaint was created.
2. Whether an officer sees all wards or only their own. Default: all wards, since the data is aggregate only.
3. To run the migration in the SQL Editor and paste back the result of a check query you give me.

Build:
- A database function that returns aggregates only. It checks inside the function that the caller is an officer or an admin, so a citizen calling it directly is refused. It is needed because the admin role has no row access to complaints under the access plan.
- Definitions, counting complaints, not rows:
  - total: complaints in the period.
  - claimed_complete: complaints with at least one AFTER photo.
  - verified_complete: complaints whose status is VERIFIED_COMPLETE.
  - further_repair_required: complaints whose newest decision is FURTHER_REPAIR_REQUIRED.
  - evidence_insufficient: complaints whose newest decision is EVIDENCE_INSUFFICIENT.
  - awaiting_citizen_response: complaints whose status is AWAITING_CITIZEN.
  - disputes_under_review: complaints whose status is DISPUTE_REVIEW.
- verified_closure_rate: numerator is verified_complete, denominator is claimed_complete, percent is rounded to one decimal place and is 0 when the denominator is 0. Awaiting responses are never part of the numerator.
- by_ward: ward id, ward name, numerator and denominator for each ward.
- simulated is true when any counted complaint is marked simulated.
- The optional ward_id filter narrows every figure.
- The response contains no complaint ids, no names and no coordinates.
- The route allows officers and admins and validates the result against the DashboardData schema.

Also give me a five-line explanation of the metric in plain language, for the pitch.

Done when: you have counted the expected figures by hand from the seed data, the route returns the same figures, and a citizen and a contractor are refused.
```

## Phase 9: RLS review and tests

```text
Phase 9: prove the security and behaviour claims with real accounts. The results go in front of the judges, so a failing test reported honestly is worth more than a passing test that checks nothing.

Ask me for:
1. The definitions of T15 and T16. B_TASKS.md lists T01 to T14 and T17 to T19 only. They are probably in RULES.md or our test plan; I will paste them.
2. The folder with the staged photo pairs, if I have not given it yet.
3. Permission to create test rows in the real project. Default: yes, each with a title that marks it as a test, and you list them at the end so I can decide what to remove from the demo.
4. For T12, I replace one stored photo by hand: in Supabase open Storage, the evidence bucket, the complaint's folder, and upload a different file under the same name. Tell me which file, and remind me to restore it.
5. For T19, I run the tamper statement from phase 4 in the SQL Editor, then the restore statement.

Build, under supabase/tests:
- A script for each test in B_TASKS.md that signs in as a real seeded account with the anon key and password from the environment. Never use the service-role client to check what a user can see; it bypasses the rules being tested.
- A direct access review: for every table and every role, attempt a select, insert, update and delete straight through the Supabase client as that user, skipping our API, and compare the outcome with the access plan in B_DATABASE.md. This matters because the anon key is public and our routes are not the only way in.
- T12: download a stored photo, recompute its SHA-256 and compare it with the stored hash. It should pass before I swap the file and fail after.
- T18: a signed URL stops working after it expires, the bare storage path without a signature is refused, and a second citizen cannot create a signed URL for the first citizen's photo.
- A results file listing each test, pass or fail, the date and a one-line note.

If a test fails, show me the failure and the proposed fix before changing any policy. I review every change that touches row-level security, auth or keys myself.

Done when: every test has a recorded result, and the failures are listed in order of how much each would hurt in the demo.
```

## Phase 10: pre-freeze audit

```text
Pre-freeze audit. Start read-only: inspect, report, and wait for me before fixing anything. We are close to feature freeze, and no schema change is allowed after it.

Ask me for:
1. The deployed URL from A.
2. Confirmation that A has set every variable in Vercel. Give me the list of names to send A, and remind A that they are set in the Vercel project under Settings, Environment Variables, that the service-role key and the Gemini key must not have the NEXT_PUBLIC_ prefix, and that a redeploy is needed after changing them.
3. Confirmation that the deployed URL is set in Supabase under Authentication, URL Configuration.
4. Confirmation that I have opened the Supabase dashboard and the project is active, since free projects pause after a period of inactivity.

Check and report on each:
1. Keys. Is the service-role key or the Gemini key referenced anywhere outside the server-only modules? Does any secret use the NEXT_PUBLIC_ prefix? Are the env files ignored by Git, and does the Git history contain anything that looks like a key?
2. AI honesty. Is there any hardcoded, default or fallback AI result anywhere, including in tests and seed data?
3. Status changes. Does any code change a complaint's status other than through applyTransition?
4. Route order. Does every route authenticate, check the role and validate before acting?
5. Privacy. Does any response include citizen_id, a name or coordinates? Does any error response include database text?
6. Contract. For each route, does the response match its schema in types/api.ts, and is every agreed deviation in the change log?
7. Audit. Does the chain verify for the complaint we will use in the demo?
8. Seed data. Is every seeded complaint marked simulated?
9. Dependencies. List every package I added, for TECH_STACK_AND_DECLARATIONS.md, and say which parts of the system are real and which are simulated.
10. The results of the type check and the production build.

Give me the findings ordered by how badly each would hurt in a live demo, with the file and line, and for each a suggested fix and how risky that fix is.
```
