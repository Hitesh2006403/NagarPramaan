# A_TASKS.md: Member A (Frontend and UI/UX) checklist

T0 = official coding start. One commit per task. Blocked 20 minutes? Tell the team. Contract: `shared/API_CONTRACT.md`.

## Tonight (NO project code)
- [ ] Read the shared contract, `A_CONTRACT.md`, `RULES.md`
- [ ] Node.js, npm and Antigravity working; skim MDN getUserMedia and Geolocation
- [ ] Take staged test photos (consent, no faces or plates)
- [ ] Time the Round 1 pitch; pack bag; sleep

## Phase 0 (T0 to T0+1h)
- [ ] Create repo, Next.js scaffold (TypeScript, App Router, Tailwind, shadcn/ui); first commit
- [ ] Design tokens: indigo #3730A3, teal #0D9488, green #16A34A, amber #F59E0B, red #DC2626, violet #7C3AED, bg #F8FAFC
- [ ] App shell with role navigation; shared `StatusChip`
- [ ] Mock API client in `lib/client` + fixtures in `lib/mock` following the contract (`NEXT_PUBLIC_USE_MOCKS`)
- [ ] Deploy to Vercel; check it opens on a phone
**Gate T0+1h:** scaffold deployed, B's schema and types pushed, both have commits.

## T0+1 to T0+3h
- [ ] Login page; role redirects (switch to real auth when B announces)
- [ ] Consent screen
- [ ] Report form: title, description, category chips, ward, photo, optional location toggle
- [ ] Citizen dashboard: stat cards, complaint cards with thumbnail and status chip, floating "Report issue" button
- [ ] Swap to real `/api/complaints` when B announces it
**Gate T0+3h:** real submit works, survives refresh, contractor sees the job, another citizen denied.

## T0+3 to T0+6h
- [ ] Officer dashboard: ward complaints, contractor dropdown, assign button
- [ ] Contractor dashboard: assigned jobs, status chips, reopen banner slot
- [ ] Job page with "Capture BEFORE" and "Capture AFTER"
- [ ] Live camera: preview, capture button, GPS accuracy chip, time chip, before-photo ghost overlay (30%), denied-permission states, idempotency key
- [ ] Swap to real `/api/assignments`, `/api/contractor/jobs`, `/api/evidence`

## T0+6 to T0+9h
- [ ] Citizen status page `/citizen/complaints/[id]`: timeline, before/after view, `AiResultCard`, response buttons (Fixed, Partially Fixed, Not Fixed), "Awaiting your response" state
- [ ] After AFTER upload call `POST /api/ai/compare`; "AI check pending, try again" on failure
- [ ] `AiResultCard`: outcome, reason, limitations, confidence, "Advisory" badge, severity if not null
- [ ] Officer review `/officer/review/[id]`: before/after, AI card, citizen response, four decision buttons, mandatory reason box
- [ ] Contractor reopen banner showing the officer's reason
- [ ] Swap to real `/api/citizen-response`, `/api/ai/compare`, `/api/officer-decision`, `/api/reopen`
**Gate T0+10h:** full loop, real data, mocks off.

## T0+10 to T0+11h
- [ ] Dinner and rest

## T0+11 to T0+17h
- [ ] Audit timeline: events with actor, role, action, time; hashes in monospace; "Chain verified" badge from `chain_valid`; label "Tamper-evident hash-linked log"
- [ ] Accountability dashboard `/dashboard`: Verified Closure Rate hero with numerator, denominator, period; stat cards; ward bar chart; status donut; "Simulated data" badge; no personal data
- [ ] Motion: fade-up stagger, press scale, timeline step animation, AI card slide-up, count-up
- [ ] Empty, error, loading and offline states; phone layout on a real phone
- [ ] UI test of the full flow 3 times; staged photo sets NP-001 to NP-004 ready
- [ ] Fallback screen recording (full demo) + short dispute-loop clip, saved on laptop and USB
- [ ] Slides for Round 1, Round 2 and Finals

## T0+17 to T0+24h
- [ ] Sleep rotation (one always awake)
- [ ] T0+19 to T0+21h: final test on the deployed URL
- [ ] **T0+21h feature freeze**
- [ ] Confirm `NEXT_PUBLIC_USE_MOCKS` is off in Vercel
- [ ] Update `TECH_STACK_AND_DECLARATIONS.md`
- [ ] Rehearse demo and Q&A; cross-questioning drill with B

## Screen specs (quick reference)
| Route | Data | Main actions | States |
|---|---|---|---|
| `/login` | none | Sign in | error, loading |
| `/citizen/dashboard` | `GET /api/complaints` | Open complaint, Report issue | empty, loading |
| `/citizen/report` | none | Consent, submit multipart | validation, error, success |
| `/citizen/complaints/[id]` | `GET /api/complaints?id=` | Fixed / Partially Fixed / Not Fixed | awaiting, AI pending |
| `/officer/dashboard` | `GET /api/assignments` | Assign contractor | empty |
| `/officer/review/[id]` | complaint + AI + response | Decision + reason, reopen | reason required |
| `/contractor/dashboard` | `GET /api/contractor/jobs` | Open job | reopen banner |
| `/contractor/jobs/[id]` | job | Capture BEFORE/AFTER | camera denied, GPS denied, upload error |
| `/dashboard` | `GET /api/dashboard` | Filter by ward | empty, simulated badge |

## Overflow (if you finish early; B approves)
- [ ] Dashboard SQL view  - [ ] Seed scripts  - [ ] API test scripts  - [ ] Voice-to-text (Phase 2)

## Final checklist
- [ ] Mocks off in the deployed build
- [ ] Advisory and Simulated badges visible
- [ ] Fallback recording on laptop and USB
- [ ] Commits from you throughout (no fake or backdated commits)
- [ ] You can explain every screen and the camera limits
