# NagarPramaan: phase-wise build prompts (Member A, frontend)

These prompts are written from your four documents: `API_CONTRACT.md`, `A_CONTRACT.md`, `A_TASKS.md` and `A_PROMPTS.md`. Nothing has been built or run yet, so treat them as untested.

## 1. What the documents describe

NagarPramaan is a civic complaint closure-verification app with four roles (Citizen, Contractor, Officer, Admin) and nine routes. The loop is:

1. Citizen files a complaint with a photo.
2. Officer assigns a contractor.
3. Contractor captures live BEFORE and AFTER photos.
4. AI compares the photos and gives an advisory result.
5. Citizen responds: Fixed, Partially Fixed or Not Fixed.
6. Officer makes the final decision, and can send the job back.
7. Every step is written to a hash-linked audit log, and a dashboard reports the Verified Closure Rate.

You are Member A and own the frontend only. Member B ships twelve endpoints between T0+1h and T0+11h. You build each screen on dev-only mocks and switch it to the real endpoint when B announces it.

## 2. What is different from your existing `A_PROMPTS.md`

- **The order follows `A_TASKS.md`.** Your old prompt 4 builds the citizen status page before the officer and contractor screens, but the task list and B's schedule put it at T0+6h, after the camera.
- **Three prompts are new:** a session layer (phase 1), a reusable "switch this endpoint to real" prompt, and a pre-freeze audit.
- **Each prompt names the hard part.** The old prompts list features; these also say what to do when the camera is denied, when the reopen call fails after the decision succeeded, when the denominator is zero, and so on.
- **The contract gaps below are handled explicitly** instead of being left for the assistant to guess.

## 3. Gaps in the contract to settle with B

The prompts work without these answers, because each assumption is isolated in one file. Each answer you get removes one assumption.

| # | Gap | What the prompts assume until B answers |
|---|---|---|
| 1 | `NEXT_PUBLIC_USE_MOCKS` is one global switch, but endpoints arrive one at a time over eleven hours. | The flag stays the master switch, and a list in `lib/client/api-config.ts` names endpoints that are already real. |
| 2 | `types/api.ts` and `types/enums.ts` arrive at T0+1h, you need them at T0, and you may not edit them. | The frontend imports only from `lib/client/contract.ts`, a temporary mirror that later becomes a re-export. |
| 3 | Nothing says where the signed-in user's role comes from (no `/api/me`, no stated metadata field). | One lookup function in `lib/client/session.ts`, left failing loudly rather than guessing. |
| 4 | There is no wards endpoint, and `ComplaintItem` carries only `ward_id`. | A ward list in one file for the report form; dashboard filter options come from `by_ward`. |
| 5 | Category values are not in the enums section. | Road, Drainage, Footpath, Streetlight in one file. |
| 6 | `GET /api/complaints?id=` returns "one complaint with timeline" with no envelope shown. | Handled in the API client in one place, and reported back to you. |
| 7 | There is no single-job endpoint, `JobItem` does not say which evidence exists, and it is unclear what `before_photo_url` holds before the contractor's own BEFORE capture. | Find the job in the list; choose the capture from the status; label the image "Reference photo". |
| 8 | Before and after photo URLs exist only inside `AiAssessment`. If the AI check fails, the officer cannot see the evidence. | Show the report photo and a "Run AI check" button. Worth asking B to add the URLs to `ComplaintItem`. |
| 9 | Only `latest_decision` is returned, but the review page asks for decision history. | The audit timeline is used as the history. |
| 10 | Further Repair Required is two calls (decision, then reopen) and they are not atomic. | The reopen is retried alone, and a "Send back to contractor" button recovers a half-finished case. |
| 11 | The contract allows reopen after Evidence Insufficient, but no screen exposes it. | The same "Send back to contractor" button covers it. |
| 12 | `consent_version` has no stated value, and the ID format behind "NP-xxx" is not defined. | One constant and one display helper. |
| 13 | The `step` strings in `timeline` are not defined. | The UI renders whatever the server sends; mocks use the seven labels in section 6. |

Two things to know before you start:

- **Mixed mode has a limit.** Once one endpoint is real and the next is mocked, their data no longer matches: a complaint filed through the real API will not exist in the mock assignments list. Mixed mode is good for checking one screen; the cross-role loop only works fully mocked or fully real.
- **Two additions to declare.** The prompts use SWR for data fetching, which is not in your declared stack, so add it to `TECH_STACK_AND_DECLARATIONS.md` or tell the assistant to use plain hooks. Motion is CSS only, because your old prompt 9 allowed Framer Motion and also said "no extra dependencies".

## 4. How to use these

1. Put `API_CONTRACT.md` in the repo at `shared/API_CONTRACT.md`, or attach it to the chat with the header.
2. Paste the **Header** once at the start of every new chat, then one phase prompt at a time.
3. Review the diff, test, commit, then move to the next phase.
4. When B announces an endpoint, use the **Switch to real** prompt.
5. Camera and location need HTTPS and can be blocked inside an embedded preview pane. Test phase 4 on the deployed URL on a real phone.

| Phase | Window | Screens | Endpoint to switch when B announces |
|---|---|---|---|
| 0 | T0 to T0+1h | Scaffold, theme, shell, client, mocks | none |
| 1 | T0+1h to T0+1.5h | Login, session, role guard | Auth (T0+1h) |
| 2 | T0+1.5h to T0+3h | Consent, report form, citizen dashboard | `/api/complaints` (T0+2h) |
| 3 | T0+3h to T0+4h | Officer dashboard, contractor dashboard | `/api/assignments`, `/api/contractor/jobs` (T0+3h) |
| 4 | T0+4h to T0+6h | Job page, live camera | `/api/evidence` (T0+5h) |
| 5 | T0+6h to T0+8h | Citizen status page, AI card, response | `/api/citizen-response` (T0+6h), `/api/ai/compare` (T0+7.5h) |
| 6 | T0+8h to T0+9h | Officer review | `/api/officer-decision`, `/api/reopen` (T0+9h) |
| 7 | T0+11h to T0+13h | Audit timeline, accountability dashboard | `/api/audit` (T0+9h), `/api/dashboard` (T0+11h) |
| 8 | T0+13h to T0+14h | Motion, states, phone layout | none |
| 9 | T0+19h to T0+21h | Pre-freeze audit | all mocks off |

---

## Header (paste first in every new chat)

```text
I'm building the frontend of NagarPramaan in a 24-hour hackathon, and I'd like your help one phase at a time.

What the product is: a civic complaint closure-verification web app. A citizen reports a road, drainage, footpath or streetlight problem with a photo. A ward officer assigns a contractor. The contractor captures live BEFORE and AFTER photos on a phone. An AI compares the two photos and gives an advisory opinion. The citizen says whether it is fixed, and the officer makes the final decision. Every step lands in a hash-linked audit log. The whole point is that a complaint only counts as closed when there is evidence plus a human decision, so the interface must never make something look more settled than it is.

How the team works: two people. I own the frontend; my teammate (B) owns the backend and ships endpoints through the day. So that I never wait on B, each screen is built against dev-only mocks first and switched to the real endpoint when B announces it.

Source of truth: shared/API_CONTRACT.md. Read it before writing any code and re-read the relevant section at the start of each phase. Use only the routes, fields and enum values it defines. If a screen needs something it does not provide, stop and tell me instead of inventing a field: an invented field works against mocks and then breaks when we switch to the real API, which is the most expensive mistake we can make today.

What you may create and edit: app/** except app/api/**, components/**, global styles, public/**, lib/client/**, lib/mock/**.
What belongs to B and stays untouched: app/api/**, lib/supabase/**, lib/gemini/**, lib/audit/**, lib/permissions/**, lib/validation/**, types/api.ts, types/enums.ts, middleware.ts, supabase/**. If a task seems to need a change there, say so and stop.

Stack: Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, lucide-react, Recharts, Zod, SWR. Every library has to be declared to the judges, so ask before adding anything else. Animations are CSS only.

Rules that come from what the product promises:
- AI output is advice. Every place an AI result appears carries an "Advisory" badge, and nothing in the UI treats an AI outcome as a decision.
- A citizen who has not replied is "Awaiting response". That state is never shown, coloured or counted as acceptance.
- If the AI check fails, show "AI check pending, try again" with a retry. Never a placeholder result.
- Mock data is labelled: a "MOCK" tag on mock AI results, and a "Simulated" badge wherever the API marks data as simulated.
- The browser only ever uses the Supabase anon key.
- Collect no personal data beyond the fields in the contract.
- Image URLs from the API are signed and expire, so render them with a plain img element, never store them, and refetch the data if an image fails to load.

Design: simple and trustworthy, for a government-facing tool. Background #F8FAFC, white cards, 16px radius, soft shadows, generous white space. Indigo #3730A3 is the primary colour and teal #0D9488 the secondary. Green #16A34A means verified by an officer and nothing else. Amber #F59E0B means waiting on someone. Red #DC2626 means a dispute or more repair needed. Violet #7C3AED is reserved for AI. Headings in Plus Jakarta Sans, body in Inter, hashes in a monospace font. Phone-first for citizen and contractor screens, desktop-first for officer and dashboard screens. Every async action has loading, success and error states, and every list has an empty state.

How I'd like you to work: before changing code, list the files you will create or modify. Afterwards, run the TypeScript check and a production build if you can, then tell me what is finished, what is not, what you could not verify, and any contract problem you hit, quoted exactly so I can forward it to B.
```

---

## Phase 0: foundation

```text
Phase 0: foundation. Goal: an app that runs, has a placeholder page for every route in section 7 of the contract, and has a working mock data layer, so every later phase only has to build a screen.

If a Next.js project already exists, build on it rather than regenerating it.

1. Theme. Put the palette from the header into global theme tokens (light theme only) and load the two fonts. Add a semantic token for each status colour so components never use raw hex values.

2. Contract types. B owns types/api.ts and types/enums.ts, and they may not exist yet. Create lib/client/contract.ts as the single place the frontend imports types and Zod schemas from. If B's files exist, re-export from them. If not, write a temporary mirror of sections 3 and 4 of the contract there, with a comment at the top saying it is to be replaced by a re-export. Nothing else in the frontend imports from types/ directly, so the later swap touches one file.

3. API client. lib/client/api.ts with one typed function per row in section 2 of the contract. Multipart endpoints send FormData and let the browser set the content type. A non-2xx response is parsed as { error } and thrown as an ApiError carrying the status and message. Parse successful responses with the Zod schemas, so that a contract mismatch surfaces as an error that names the field; that is how I find out B's response differs from the contract.

4. Mock switch. NEXT_PUBLIC_USE_MOCKS=true is the master switch. B ships endpoints one at a time over eleven hours, so also add lib/client/api-config.ts with a list of endpoints that already go to the real API even when the master switch is on. When the master switch is false or missing, everything is real and the list is ignored. Load the mock module with a dynamic import behind the switch so it stays out of the production bundle. When mocks are on, show a thin "Mock mode" ribbon on every page so it can never be mistaken for the real thing during the demo.

5. Mock layer. lib/mock/** with fixtures for ComplaintItem, JobItem, AiAssessment, AuditEvent and DashboardData that match the contract exactly, plus a small in-memory store that applies the status transitions in section 5 of the contract when a mock POST is called. It needs to be stateful because I will test the full loop on mocks: file, assign, capture, AI check, citizen response, officer decision, reopen. Seed four complaints, NP-001 to NP-004, in different states: newly submitted, awaiting citizen response with an AI result, in officer review, and sent back to the contractor with a reopen reason. Add 300 to 800 ms of latency and a way to force any endpoint to fail (a constant in lib/mock/config.ts is enough) so I can see error states. Mock AI results carry a visible "MOCK" label. Mock list endpoints filter by the current mock role roughly the way the server will.

6. Shell. A header with the app name and a pill showing the current role, and navigation driven by role: a bottom tab bar on phones, a side nav on desktop. Each role sees only its own routes.

7. Shared components: StatusChip, PageHeader, EmptyState, Skeleton, a toast, AdvisoryBadge, SimulatedBadge. StatusChip maps all thirteen complaint statuses to a label and colour:
- SUBMITTED: neutral grey, "Submitted"
- ASSIGNED: indigo, "Assigned"
- IN_PROGRESS: teal, "Repair in progress"
- EVIDENCE_SUBMITTED: teal, "Evidence submitted"
- AI_ASSESSED: violet, "AI checked"
- AWAITING_CITIZEN: amber, "Awaiting citizen"
- CITIZEN_ACCEPTS: teal, "Citizen says fixed"
- CITIZEN_REJECTS: red, "Citizen disputes"
- OFFICER_REVIEW: indigo, "Officer review"
- DISPUTE_REVIEW: red, "Dispute under review"
- FURTHER_REPAIR_REQUIRED: red, "Further repair required"
- REASSIGNED: amber, "Sent back for repair"
- VERIFIED_COMPLETE: green, "Verified complete"
CITIZEN_ACCEPTS is deliberately not green, because the officer has not decided yet. An unknown status renders as a neutral chip showing the raw value rather than crashing.

Done when: the app runs, I can switch role in mock mode and reach every route, changing the env flag changes where data comes from, and the type check and build pass.
```

## Phase 1: login and session

```text
Phase 1: login and session. Goal: sign in, land on the right home for the role, and give every later screen one way to ask who is signed in and what their role is.

1. lib/client/session.ts exposing a useSession hook that returns the role, a display name if available, and loading and signed-out states, plus a signOut function. In mock mode the session is a role chosen on the login page and kept in sessionStorage. In real mode it uses the Supabase browser client B provides in lib/supabase/client. I do not yet know where B stores the role (user metadata or a profile table), so put that lookup in one clearly named function. If B's helper is missing or does not expose the role, make that function throw a clear "role source not confirmed with backend" error rather than guessing a table name, and tell me in your report so I can ask B.

2. /login. A split layout on desktop, stacked on phones: a brand panel with the app name, the tagline "Say it. Fix it. Prove it." and a simple road-and-checkmark mark; beside it the form, with labelled email and password fields, inline errors, and a loading state on the button. In mock mode, add four buttons below the form to sign in as each role, grouped under a "Mock mode" label.

3. Redirects after sign-in: CITIZEN to /citizen/dashboard, CONTRACTOR to /contractor/dashboard, OFFICER to /officer/dashboard, ADMIN to /dashboard. A signed-in user who opens /login goes straight to their home.

4. Role guard. Each role's layout checks the session, sends the wrong role back to its own home, and sends a signed-out user to /login. This is for a clean experience only: the server enforces access, and middleware.ts is B's. A 401 from any API call sends the user to /login. A 403 shows a "You don't have access to this" state rather than a blank page, because one of our demo gates is showing that a second citizen is denied.

5. A sign-out control in the header.

Done when: all four roles can sign in on mocks and land on the right page, wrong-role and signed-out visits are redirected, and bad credentials show a readable error.
```

## Phase 2: citizen report and dashboard

```text
Phase 2: a citizen reports a problem and sees their complaints. Routes: /citizen/report and /citizen/dashboard. Endpoints: POST and GET /api/complaints.

/citizen/report is two steps on one route.

Step 1, consent. Plain-language copy covering four things: why a photo is needed, that sharing location is optional, who can see the evidence (the ward officer, the assigned contractor and the AI check), and how to ask for deletion. A checkbox and a Continue button that stays disabled until the box is ticked. Do not claim compliance with any law. Keep the consent version in one exported constant; it is sent as consent_version.

Step 2, the form: title, description, category as selectable chips (Road, Drainage, Footpath, Streetlight), a ward dropdown, a photo picker with a preview, and a "Share my location" toggle that is off by default. Only ask the browser for location when the user turns the toggle on. If they deny it, turn the toggle back off, say so, and let them submit without it.

The contract does not define two things this form needs: the list of wards (there is no wards endpoint) and the exact category values sent to the server. Put each in its own small file so I can correct it after talking to B, and list both in your report.

Validate with Zod before submitting: title and description required with sensible length limits, a category and a ward chosen, a photo present, image types only, at most 8 MB. Downscale the photo in the browser so its long edge is at most 1600 px before upload, since people will be on mobile data. Submit as multipart with the field names from the contract; the photo field is named photo. Disable the submit button while the request is in flight so a double tap cannot file two complaints.

On success, show the complaint ID and a link to /citizen/complaints/[id]. Format the ID for display through one helper: if it already looks like NP-123, show it as is; otherwise show "NP-" plus the first six characters in upper case. On failure, keep everything the user typed and show the server's error message.

/citizen/dashboard: a greeting; three stat cards computed from the fetched list (Open is every status except VERIFIED_COMPLETE, Awaiting my response is AWAITING_CITIZEN, Verified fixed is VERIFIED_COMPLETE); a list of complaint cards with thumbnail, ID, category, ward and StatusChip, each linking to its status page; a floating "Report issue" button; skeletons while loading; and an empty state that points to the report button. Fetch with SWR so the list refreshes after a new complaint is filed.

Done when: on mocks I can accept consent, file a complaint, see its ID and find it on the dashboard, and no complaint data is hardcoded in any component.
```

## Phase 3: officer assignment and contractor job list

```text
Phase 3: the officer assigns and the contractor sees the job. Routes: /officer/dashboard and /contractor/dashboard. Endpoints: GET and POST /api/assignments, GET /api/contractor/jobs.

/officer/dashboard is desktop-first but must still work on a phone. It lists the complaints in the officer's ward from GET /api/assignments, with a status filter. Each row shows thumbnail, ID, title, category and StatusChip.
- A row with status SUBMITTED has a contractor dropdown, filled from the contractors array in the same response, and an Assign button that stays disabled until a contractor is picked. Assigning shows a loading state on that row only, then a toast, then the refreshed list.
- A row at EVIDENCE_SUBMITTED or any later status has a button linking to /officer/review/[id]. Label it "Review" when the status is OFFICER_REVIEW or DISPUTE_REVIEW, since it is the officer's turn, and "View" otherwise.
- Other rows are read-only.
The contractors are demo accounts, so label the dropdown "Simulated contractors". A 409 from the server, meaning someone already assigned it, shows the server's message and refreshes the list.

/contractor/dashboard is phone-first. It lists jobs from GET /api/contractor/jobs as cards with title, ward and StatusChip, each linking to /contractor/jobs/[id]. When a job has a reopen_reason, show a highlighted banner on its card reading "Sent back for further repair" with the officer's reason quoted underneath, and sort those jobs to the top. Include loading and empty states.

Done when: on mocks, a complaint filed as a citizen can be assigned as an officer and then appears on the contractor dashboard, and the seeded reopened job shows its banner.
```

## Phase 4: contractor job page and live camera

```text
Phase 4: the contractor captures live evidence. Route: /contractor/jobs/[id]. Endpoints: GET /api/contractor/jobs, POST /api/evidence, POST /api/ai/compare. This is the riskiest screen in the app and it is used outdoors on a phone, so favour robustness over polish.

Job page. There is no single-job endpoint, so load the jobs list and find the job whose id matches the route; show a not-found state if it is missing. Show the title, ward, StatusChip, the reopen banner if reopen_reason is set, and the image from before_photo_url labelled "Reference photo". Uploads use the job's complaint_id, not its id. Decide which capture to offer from the status, following section 5 of the contract: ASSIGNED or REASSIGNED offers "Capture BEFORE"; IN_PROGRESS offers "Capture AFTER"; anything later shows "Evidence submitted" with no capture button.

Camera. Put the browser logic in lib/client/camera.ts and the UI in components/field/CameraCapture.tsx.
- Open the rear camera with getUserMedia, video only, with facingMode environment as a preference rather than a requirement. The video element needs playsInline and muted, or iOS Safari will not show the preview. Stop every track when the component unmounts and after a capture is accepted, otherwise the camera light stays on.
- Start a high-accuracy geolocation request as soon as the camera opens, so a fix is usually ready by the time the shutter is pressed. Show a chip "GPS accuracy: X m" and a chip with the recorded time. Poor accuracy, a timeout or a denied permission never blocks capture: show "Location unavailable" and send the upload without the optional GPS fields.
- When capturing AFTER, lay the reference photo over the live preview at 30% opacity, with a short hint to match the angle and a toggle to hide it. The overlay is a separate element on top of the video. Do not draw it into the canvas: it is a cross-origin signed URL, and it would taint the canvas and break the export.
- The shutter draws the current frame to a canvas, scales the long edge to at most 1600 px, and exports a JPEG blob at about 0.85 quality. Record captured_at as a UTC ISO string at that moment, not at upload time. Create the idempotency_key with crypto.randomUUID() at that moment too, and keep it together with the blob.
- After capture, show the still with Retake and Upload. Retake discards the blob and its key. Upload sends multipart with exactly the contract's field names: image, complaint_id, evidence_type, captured_at, idempotency_key, plus latitude, longitude and gps_accuracy when available. If the upload fails, keep the blob and offer Retry, which resends the same blob with the same key so the server can de-duplicate. Disable the button while uploading.
- No gallery or file picker in this flow. The evidence is only worth something because it is live.
- Separate, readable states for: camera permission denied (with how to re-enable it in the browser), no camera found, camera in use by another app, and a page that is not on HTTPS.

After a successful AFTER upload, call POST /api/ai/compare with the complaint_id and show a "Running AI check" state. On success, say the evidence has gone to the citizen and the officer; the contractor does not need the full AI card. On failure, show "AI check pending, try again" with a retry button. The upload has already succeeded, so it is not rolled back or repeated; only the compare call is retried.

Done when: on mocks the job moves from ASSIGNED to IN_PROGRESS to EVIDENCE_SUBMITTED through two captures; a forced upload failure can be retried with the same key (log the key in mock mode so I can see it); a forced AI failure shows the pending message; and a denied camera and a denied location both leave the page usable. Tell me which of these you could only reason about rather than run, since a real camera may not be available where you are testing.
```

## Phase 5: citizen status page and AI result card

```text
Phase 5: the citizen status page. Route: /citizen/complaints/[id]. Endpoints: GET /api/complaints with an id, POST /api/citizen-response.

The contract says the id query returns "one complaint with timeline" but does not show the envelope. Handle that in the API client, in one place, and tell me which shape you assumed so I can confirm it with B.

The page is phone-first. From top to bottom:

1. Header with the display ID, title and StatusChip.

2. Timeline. Render the timeline array from the response as a vertical list: done steps with a filled marker and their time, the current step highlighted, pending steps muted. Use the server's array as it comes; do not work the steps out from the status inside the component. The mock uses the seven steps in section 6 of the contract.

3. Photos. The report photo from photo_url. When latest_ai exists, a before and after comparison from its before_photo_url and after_photo_url, side by side on desktop and stacked on a phone, each labelled.

4. AiResultCard, in components/ai/, which the officer page reuses later. It shows the outcome in plain words, the reason, the limitations as a list, the same-location confidence, the image quality for before and after, the severity only when it is not null, the model name and time in small print, and the Advisory badge. Use the violet accent. Include one line saying a human officer makes the final decision. UNABLE_TO_COMPARE is a normal result to show neutrally, not an error. When the status is EVIDENCE_SUBMITTED and there is no latest_ai, show "AI check pending" in the card's place.

5. Response. When the status is AWAITING_CITIZEN, show "Awaiting your response" and three buttons: Fixed (green), Partially fixed (amber), Not fixed (red), with an optional comment box. Ask for a one-tap confirmation before sending, since a response cannot be undone from this screen. After sending, show a thank-you state that explains what happens next: the officer reviews and makes the final decision. Choosing Fixed does not close the complaint, and the copy must not suggest it does. If the citizen has already responded, show their response read-only. In any other state, show no buttons.

6. If latest_decision exists, show the officer's decision, reason and date.

7. A short note at the bottom saying that if they disagree with the outcome they can use the official municipal grievance or appeal route. It is guidance text, not a link to an integration.

Refetch after a response so the chip and timeline update. A 403 or 404 shows a clear "This complaint isn't available to you" state.

Done when: on mocks NP-002 shows the AI card with the Advisory and MOCK labels, each of the three responses moves the complaint to the status in section 5 of the contract, and a complaint with no AI result shows the pending state.
```

## Phase 6: officer review and decision

```text
Phase 6: officer review and decision. Route: /officer/review/[id]. Endpoints: GET /api/complaints with an id, GET /api/audit, POST /api/officer-decision, POST /api/reopen, POST /api/ai/compare.

Layout: desktop-first, two columns that stack on a phone.
Left: the complaint details (ID, title, description, category, ward, StatusChip) and the before and after photos side by side, large enough to compare, each opening full size on click.
Right: the AiResultCard from phase 5, the citizen's response, and the decision form.

The parts that need care:

- Citizen response. Show FIXED, PARTIALLY_FIXED or NOT_FIXED in the matching colour. When there is no response, or it is AWAITING_RESPONSE, show an amber "Awaiting citizen response" and nothing that reads as agreement. The officer may still decide, so the form is not blocked.

- Missing AI result. If there is no latest_ai and evidence has been submitted, show "AI check pending" with a "Run AI check" button that calls POST /api/ai/compare; the contract lets the officer re-run it. The before and after URLs only arrive inside the AI result, so until one exists show the report photo and say the comparison photos will appear after the AI check. Put this in your report as a contract gap.

- Decision form. Four options: Verified Complete, Further Repair Required, Evidence Insufficient, Dispute Under Review. A reason textarea is required: the submit button stays disabled until it contains non-whitespace text, and the label says the reason is recorded in the audit log. Ask for confirmation before submitting Verified Complete, since it is the decision that closes the complaint.

- Further Repair Required is two calls: POST /api/officer-decision, then POST /api/reopen with the same reason. They are not atomic. If the decision succeeds and the reopen fails, do not send the decision again. Say "Decision saved. Sending the job back to the contractor failed." and offer a retry that calls only reopen.

- Send back to contractor. Whenever the page loads with a latest decision of FURTHER_REPAIR_REQUIRED or EVIDENCE_INSUFFICIENT and the status is not yet REASSIGNED, show a "Send back to contractor" button that calls reopen, with the reason prefilled from the decision and editable. This recovers the half-finished case above and covers the Evidence Insufficient path the contract allows.

- History. The complaint carries only the latest decision. Show it, and below it place the audit timeline for this complaint as the full history. If the AuditTimeline component from phase 7 does not exist yet, leave a clearly marked slot for it.

After any successful action, show a toast and refetch so the chip, the latest decision and the available actions update.

Done when: on mocks, each of the four decisions produces the status in section 5 of the contract, submitting without a reason is impossible, a forced reopen failure can be retried without duplicating the decision, and the reopened job appears on the contractor dashboard with the reason.
```

## Phase 7: audit timeline and accountability dashboard

```text
Phase 7: the audit timeline and the accountability dashboard. Endpoints: GET /api/audit, GET /api/dashboard.

components/audit/AuditTimeline.tsx takes a complaint id and renders the events in sequence order as linked blocks. Each block shows the actor role, the action, the time, and then the previous hash and current hash in monospace, shortened to the first and last eight characters with a control to show or copy the full value. A link icon sits between consecutive blocks, to show that each block's previous hash equals the current hash of the block before it. At the top, show a green "Chain verified" badge when chain_valid is true and a red "Chain broken" badge when it is false. The broken state must be as visible as the verified one, since exposing tampering is the purpose of the log. Caption: "Tamper-evident hash-linked log". Show the actor's role, not their id. Mount the component on the officer review page and, collapsed by default, on the citizen status page.

/dashboard is for officers and admins, desktop-first.
- Ward filter. There is no wards endpoint, so build the options from by_ward in the unfiltered response and pass the selection as ward_id.
- Hero card: "Verified Closure Rate" with the percent large and, under it, the numerator, the denominator and the period in words, for example "12 of 20 claimed-complete complaints verified, 1 to 30 June". When the denominator is 0, show a dash and "No claimed-complete complaints in this period" instead of 0% or NaN.
- Stat cards from counts: Total, Claimed complete, Verified complete, Awaiting citizen response, Disputes under review, Further repair required, Evidence insufficient.
- A Recharts bar chart of closure rate by ward, with the numerator and denominator in the tooltip. A ward with a zero denominator is shown as "no data" rather than 0%.
- A Recharts donut of the outcome mix: verified, awaiting citizen response, disputes under review, further repair required, evidence insufficient. Awaiting is its own amber segment and is never merged into verified.
- Give each chart a text alternative: a short summary and a visually hidden table of the same numbers.
- A "Simulated data" badge beside the title when simulated is true.
- No names, no exact locations, nothing per person. Ward-level numbers only.
- A count-up animation on the numbers, skipped under prefers-reduced-motion.
- Loading skeletons, an empty state for a period with no complaints, and an error state with retry.

Done when: both screens render from mocks, a mock with chain_valid false shows the broken state, a mock with a zero denominator shows the dash, and the type check and build pass.
```

## Phase 8: motion, states and phone layout

```text
Phase 8: motion, states and phone layout. No new features and no new dependencies in this phase.

Motion, CSS only, all of it switched off under prefers-reduced-motion:
- cards fade up on load with a 60 ms stagger
- buttons scale to 0.97 on press
- timeline steps reveal in sequence
- the AI result card slides up with a soft violet glow that settles
- the StatusChip colour transitions when the status changes
Animate only opacity and transform so nothing shifts the layout.

States. Go through every route in section 7 of the contract and check that each has a loading skeleton matching the final layout, an empty state, and an error state with retry. Add an offline banner driven by the browser's online and offline events, and while offline disable submit buttons with a short explanation rather than letting requests fail.

Phone layout at 375 px wide: no horizontal scroll, tap targets at least 44 px, the bottom tab bar clear of the phone's safe area and not covering the last item of any list or the floating Report button, and the camera screen usable with one hand.

Accessibility: every input has a label, icon-only buttons have accessible names, focus is visible, status is never shown by colour alone (the chip always has text), and text on amber and teal backgrounds meets contrast.

Report back as a table of route by check (loading, empty, error, 375 px, keyboard), marking what you verified by running it and what you only read in the code.
```

## Reusable: switch an endpoint to real

Fill in the two brackets each time B announces an endpoint.

```text
B has announced that [ENDPOINT] is live. Switch [SCREEN] from mock to real.

1. Add the endpoint to the real-endpoint list in lib/client/api-config.ts. Do not delete its mock: I still need it for offline work, and it is excluded from the production build.

2. If B has pushed types/api.ts and types/enums.ts and lib/client/contract.ts is still the temporary mirror, turn it into a re-export and fix the type errors that appear. Each error is a place where the mirror and B's real types disagree, so list them for me.

3. Run the screen against the real endpoint and check that the response parses against the schema, that the loading, empty and error states still work, that a 401 goes to login, and that a 403 shows the no-access state.

4. Report any mismatch between the real response and shared/API_CONTRACT.md by quoting the field and what you received. Do not patch around a mismatch in the frontend; B and I will decide whether the contract or the endpoint changes.
```

## Phase 9: pre-freeze audit

```text
Pre-freeze audit. Start read-only: inspect, report, and wait for me before fixing anything. We are close to feature freeze and I want to choose which fixes are worth the risk.

Check and report on each of these:

1. Mocks. With NEXT_PUBLIC_USE_MOCKS unset, does any code path still reach lib/mock? Is lib/mock imported anywhere other than through the dynamic switch? Is any complaint, job, AI result or dashboard number hardcoded in a component?

2. Honesty rules. Does every rendering of an AI result carry the Advisory badge? Is there any place where a missing citizen response is shown in green, labelled as accepted, or counted in a verified total? Is there any place where a failed AI check shows anything other than "AI check pending, try again"?

3. Simulated labels. Are they present on the dashboard and on the contractor dropdown?

4. Keys. Does any client code reference a service-role key or the Gemini key, or any env var without the NEXT_PUBLIC_ prefix?

5. Ownership. Has frontend work modified anything under app/api, lib/supabase, lib/gemini, lib/audit, lib/permissions, lib/validation, types/, supabase/ or middleware.ts?

6. Contract. Does the frontend read any field or call any route that is not in shared/API_CONTRACT.md?

7. Dependencies. List every package in package.json so I can check it against TECH_STACK_AND_DECLARATIONS.md.

8. The results of the type check and the production build.

Give me the findings ordered by how badly each would hurt in a live demo, with the file and line, and for each one a suggested fix and how risky that fix is.
```
