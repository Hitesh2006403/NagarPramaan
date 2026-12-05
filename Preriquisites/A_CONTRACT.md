# A_CONTRACT.md: Member A (Frontend and UI/UX)

Name: ________  | Project: NagarPramaan | HackBites 4.0

You build everything the user sees and touches. Member B builds everything behind it. You never wait for B: you build against dev-only mocks that match `shared/API_CONTRACT.md`, and swap each screen to the real API the hour B announces that endpoint.

Read first (10 min): `shared/API_CONTRACT.md`, `RULES.md`, `AGENTS.md`, this file, then `A_TASKS.md`.

## 1. You own (edit freely)
- All pages and layouts: `app/**` EXCEPT `app/api/**`
- `components/**`, global styles, animations, `public/`
- `lib/client/**`: typed API client (uses types from `types/api.ts`), React hooks, camera capture helper, optional client-side SHA-256 (for UX only; the server hash is the real one)
- `lib/mock/**`: dev-only fixtures matching the API shapes
- Repo scaffold (Next.js, Tailwind, shadcn/ui) and Vercel deployment with its env vars
- Staged demo photos NP-001 to NP-004, fallback screen recording, slides, demo driving

## 2. You never touch (ask B)
`app/api/**`, `lib/supabase/**`, `lib/gemini/**`, `lib/audit/**`, `lib/permissions/**`, `lib/validation/**`, `types/api.ts`, `types/enums.ts`, `middleware.ts`, `supabase/**`, the service-role key, the Gemini key.

You only use the Supabase **anon key** in the browser. Never the service-role key.

## 3. What you get from B, and when
| By | You get | You do |
|---|---|---|
| T0+1h | Auth, 4 seeded accounts, `types/api.ts`, `types/enums.ts` | Switch login to real |
| T0+2h | `/api/complaints` | Switch report form and citizen dashboard to real |
| T0+3h | `/api/assignments`, `/api/contractor/jobs` | Switch officer and contractor screens |
| T0+5h | `/api/evidence` | Switch camera upload |
| T0+6h | `/api/citizen-response` | Switch response buttons |
| T0+7.5h | `/api/ai/compare` | Switch AI card |
| T0+9h | `/api/officer-decision`, `/api/reopen`, `/api/audit` | Switch review page, reopen banner, audit timeline |
| T0+11h | `/api/dashboard` | Switch dashboard |

If B is late, keep the mock for that screen and keep building the next screen. Tell B in the chat, do not wait.

## 4. What B needs from you
1. After the contractor uploads the AFTER photo, call `POST /api/ai/compare { complaint_id }`. If it fails, show "AI check pending, try again". Never a fake result.
2. Generate a unique `idempotency_key` (e.g. `crypto.randomUUID()`) for every capture and resend the same key on retry.
3. Send multipart exactly as in the contract (`image`, `complaint_id`, `evidence_type`, `captured_at`, optional GPS fields).
4. Show the "Advisory" badge on every AI result and a "Simulated" badge on demo data.
5. Report contract problems immediately ("field X missing in response").

## 5. Mock policy
- Mocks live in `lib/mock/**` and match the contract shapes exactly.
- Switch with `NEXT_PUBLIC_USE_MOCKS`. It must be `false` or removed in Vercel by T0+10h.
- Mock AI results are labelled "MOCK" in dev and never ship in the demo.

## 6. UX and design duties
- Simple, trustworthy, attractive: white space, rounded cards, soft shadows, indigo + teal palette, status colours (green verified, amber awaiting, red dispute, violet AI advisory).
- Motion, kept subtle: fade-up with stagger, button press scale, timeline steps animating in, AI card slide-up, number count-up on the dashboard.
- Every async action has loading, success and error states. Empty states and an offline banner.
- Phone-first for the contractor camera and citizen flow; desktop for officer and dashboard. Test on a real phone over the Vercel HTTPS URL.
- Camera: permission denied, GPS denied, GPS poor accuracy (still allow capture, show accuracy), no gallery upload in the live flow (if a demo fallback exists, label it "demo mode").
- Privacy copy in the consent screen: why a photo, location optional, who sees it, how to request deletion. Do not claim legal compliance.

## 7. Definition of done
| Deliverable | Due | Done when |
|---|---|---|
| Scaffold, design system, shell, mocks, deploy | T0+1h | Deployed; role nav works on mocks |
| Login, consent, report form, citizen dashboard | T0+3h | Real calls; survives refresh |
| Officer dashboard and assignment UI, contractor list | T0+4h | Real calls |
| Live camera capture | T0+6h | Uploads through `/api/evidence` |
| Citizen status page, AI card, response buttons | T0+8h | Real calls; Advisory badge present |
| Officer review page | T0+9h | Real calls; reason mandatory |
| Audit timeline, accountability dashboard | T0+13h | Real hashes and metrics; Simulated badge |
| Motion, states, phone layout | T0+14h | Checked on a real phone |
| Staged photos, recording, slides | T0+17h | Ready |

## 8. Gates
- **T0+3h:** a real citizen submits a complaint, it survives refresh, the contractor sees the job, another citizen cannot open it.
- **T0+10h:** full loop with real data and mocks disabled.
- **T0+21h:** feature freeze.

## 9. If you finish early (overflow, needs B's approval)
1. `/api/dashboard` aggregate SQL view, 2. seed data scripts, 3. API test scripts, 4. Phase 2 voice-to-text (frontend only). B reviews anything touching RLS, auth or keys.

## 10. What you must be able to explain to the judges
The user flow, the camera and GPS limits, why AI is advisory, how "no reply = awaiting" is shown, the dashboard metric (numerator and denominator), and at a high level how RLS and the audit chain protect the data (B explains the depth).

## 11. Pitch and demo duties
You lead: problem, evidence, impact, metric slides and the live demo driving (separate browser or device per role). B backs you up. Prepare the fallback recording and rehearse the 3-minute demo three times.
