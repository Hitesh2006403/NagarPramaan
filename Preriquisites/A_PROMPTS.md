# A_PROMPTS.md: Antigravity prompts for Member A (Frontend)

How to use: open `AGENTS.md` once so the assistant has the rules. Paste the **Header** first in every new chat, then ONE module prompt at a time. Review the diff before committing. Never paste API keys. Do not run unattended with auto-approve.

## Header (paste before every prompt)
```
Project: NagarPramaan, a civic complaint closure-verification web app.
Stack: Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, lucide-react, Recharts, Leaflet (only if asked).
I am the FRONTEND developer. Only edit: app/** (not app/api), components/**, styles, lib/client/**, lib/mock/**.
Never edit: app/api/**, lib/supabase, lib/gemini, lib/audit, types/api.ts, types/enums.ts, supabase/**, middleware.ts.
Use only the response/request shapes in shared/API_CONTRACT.md. Never invent fields or routes.
Mocks are dev-only (NEXT_PUBLIC_USE_MOCKS) and must match the contract.
AI results are advisory: always show an "Advisory" badge. Never fake an AI result in real mode.
Never use the service-role key in the browser. Add loading, success and error states.
Before changing code: list the files you will create or modify. After: run the TypeScript check and npm run build, then report what is done and what is not.
Design: simple and trustworthy. Palette indigo #3730A3, teal #0D9488, green #16A34A, amber #F59E0B, red #DC2626, violet #7C3AED (AI), background #F8FAFC, white cards, 16px radius, soft shadows. Font Plus Jakarta Sans or Inter. Subtle motion only.
```

## 1. Scaffold, design system and mock client (T0)
```
Create the project scaffold and design system.
- Next.js App Router + TypeScript + Tailwind + shadcn/ui.
- Global theme tokens for the palette above, light theme, rounded cards.
- App shell with a header (app name NagarPramaan, role pill) and role-based navigation: bottom tab bar on mobile, side nav on desktop.
- Shared components: StatusChip (colour by status from the contract enums), Card, PageHeader, EmptyState, Skeleton, Toast, SimulatedBadge, AdvisoryBadge.
- lib/client/api.ts: a typed fetch client for every endpoint in shared/API_CONTRACT.md. If NEXT_PUBLIC_USE_MOCKS=true it returns data from lib/mock/** instead.
- lib/mock/**: fixtures for ComplaintItem, JobItem, AiAssessment, AuditEvent, DashboardData exactly matching the contract. Mock AI results show a "MOCK" label.
Expected output: app runs, shell navigates between placeholder pages for every route in the contract, mocks switchable by env flag.
```

## 2. Login and role redirects
```
Build /login with email and password using the Supabase client helpers provided by the backend (lib/supabase/client). Do not write server auth code.
- Split layout: brand panel with tagline "Say it. Fix it. Prove it." and a simple road/checkmark illustration; form on the right.
- After login redirect by role: CITIZEN -> /citizen/dashboard, CONTRACTOR -> /contractor/dashboard, OFFICER -> /officer/dashboard, ADMIN -> /dashboard.
- Clear error messages, loading state, logout button in the header.
Expected output: working login flow against real auth when available, with a mock fallback in mock mode.
```

## 3. Consent and report form (citizen)
```
Build /citizen/report as a two-step flow.
Step 1 consent: explain why a photo is needed, that location is optional, who can see the evidence, how to request deletion. Checkbox + Continue. Do not claim legal compliance.
Step 2 form: title, description, category chips (Road, Drainage, Footpath, Streetlight), ward dropdown, photo upload with preview, optional "share my location" toggle (browser geolocation only if toggled).
Submit multipart to POST /api/complaints with consent_version.
Requirements: Zod client validation, loading, success (show the complaint ID NP-xxx and a link to the status page) and error states. Do not collect phone numbers or other personal data.
Expected output: a connected report flow that survives refresh through the status page.
```

## 4. Citizen dashboard and status page
```
Build /citizen/dashboard and /citizen/complaints/[id].
Dashboard: greeting, 3 stat cards (Open, Awaiting my response, Verified fixed), complaint cards with thumbnail, id, category, ward, StatusChip, and a floating "Report issue" button. Empty state included.
Status page: header with id and StatusChip; vertical timeline using the contract's timeline steps with animated step reveal; before/after photo comparison when available; AiResultCard (outcome, reason, limitations, location confidence, severity if present, Advisory badge); response buttons Fixed (green), Partially Fixed (amber), Not Fixed (red) that call POST /api/citizen-response; show "Awaiting your response" when none yet; thank-you state after responding; short guidance text about the official grievance/appeal route (not an integration).
Expected output: data comes from GET /api/complaints (real or mock), no hardcoded complaint data in components.
```

## 5. Officer dashboard (assignment)
```
Build /officer/dashboard.
- List of complaints in the officer's ward from GET /api/assignments, with filters by status.
- Each row: thumbnail, id, category, status, and a contractor dropdown with an Assign button calling POST /api/assignments.
- Rows in review states have a "Review" button linking to /officer/review/[id].
- Label demo contractors as "Simulated".
Expected output: assignment works end-to-end with loading, error and empty states.
```

## 6. Contractor dashboard and live camera capture
```
Build /contractor/dashboard and /contractor/jobs/[id].
Dashboard: assigned jobs from GET /api/contractor/jobs with StatusChip; a highlighted banner "Sent back for further repair" with the officer's reason when reopen_reason exists.
Job page: before photo, buttons "Capture BEFORE" and "Capture AFTER".
Camera component (lib/client/camera + components/field/CameraCapture):
- navigator.mediaDevices.getUserMedia live preview, capture a frame via canvas to a JPEG Blob.
- navigator.geolocation.getCurrentPosition with accuracy; show chips "GPS accuracy: X m" and "Time recorded". Poor accuracy must NOT block capture.
- Ghost overlay of the before photo at 30% opacity with a hint to match the angle.
- No gallery upload in the live flow. If a demo fallback is added, label it "demo mode".
- Handle denied camera, denied GPS, no camera available.
- Generate an idempotency_key with crypto.randomUUID() per capture and reuse it on retry.
- Upload multipart to POST /api/evidence. After a successful AFTER upload, call POST /api/ai/compare { complaint_id }; on failure show "AI check pending, try again".
Expected output: a working capture-to-upload flow on a phone over HTTPS, with all error states.
```

## 7. Officer review page
```
Build /officer/review/[id].
Left: complaint details, before and after images side by side. Right: AiResultCard with the Advisory badge, the citizen's response (or "Awaiting response", never treated as acceptance), previous decisions history.
Decision buttons: Verified Complete, Further Repair Required, Evidence Insufficient, Dispute Under Review. A reason textarea is REQUIRED (disable submit until filled). Submit to POST /api/officer-decision. For Further Repair Required also call POST /api/reopen with the same reason.
Expected output: working decision flow with confirmation toast and updated status chip.
```

## 8. Audit timeline and accountability dashboard
```
Build components/audit/AuditTimeline and /dashboard.
AuditTimeline: events from GET /api/audit with actor role, action, time, and sha256 hashes in monospace (previous hash, current hash) with a link icon between blocks; a green "Chain verified" badge from chain_valid and a red "Chain broken" state; caption "Tamper-evident hash-linked log".
Dashboard: ward filter; hero card "Verified Closure Rate" with big number, numerator/denominator and period; stat cards for Claimed complete, Verified, Awaiting citizen response, Disputes, Further repair, Evidence insufficient; Recharts bar chart by ward and a donut for status mix; a "Simulated data" badge when simulated is true; no personal data or exact locations. Never count awaiting responses as acceptance.
Expected output: real data from GET /api/dashboard and GET /api/audit with count-up animation.
```

## 9. Motion and polish
```
Add subtle motion across the app with CSS or Framer Motion (check its docs): fade-up on card load with 60ms stagger, button press scale 0.97, timeline steps animating in sequence, AiResultCard slide-up with a soft glow, StatusChip colour transition, number count-up on the dashboard, smooth page transitions. Respect prefers-reduced-motion. Add skeleton loaders, empty states, an offline banner, and verify the phone layout at 375px width.
Expected output: polished UI with no layout shift and no extra dependencies beyond what is declared.
```

## Rules for yourself
- One module per prompt; read the diff; commit; then the next.
- If a prompt makes the assistant touch backend files, reject the change.
- Update `TECH_STACK_AND_DECLARATIONS.md` when you add a library.
