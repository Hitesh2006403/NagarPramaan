# NagarPramaan (Frontend)

**Say it. Fix it. Prove it.**  
Frontend for the civic complaint closure-verification web app (Member A).

## Project Structure

```text
NagarPramaan/
├── frontend/          # Next.js App Router UI, components, API client, and dev mocks
├── shared/            # Single contract between frontend and backend (API_CONTRACT.md)
└── Preriquisites/     # Original hackathon planning & contract docs
```

## Run the Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` in your browser. It opens `/login` with quick one-click demo sign-in for all four roles (`Citizen`, `Ward Officer`, `Contractor`, `Admin`).

## Key Frontend Folders (`frontend/`)

- `frontend/app/` — All 9 routes (`/login`, `/citizen/*`, `/officer/*`, `/contractor/*`, `/dashboard`)
- `frontend/components/` — Reusable UI (`ai/`, `audit/`, `field/`, `shared/`, `ui/`)
- `frontend/lib/client/` — Typed API client, Zod contract mirror, session, camera, constants
- `frontend/lib/mock/` — Dev-only stateful mock store (active when `NEXT_PUBLIC_USE_MOCKS=true`)
- `frontend/public/mock/` — Local placeholder evidence images
