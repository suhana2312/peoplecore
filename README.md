# PeopleCore — HRMS / Workforce Management
An educational implementation of **Project 07**. Synthetic employees only. This is a substantial first runnable checkpoint, not a claim that all 15 assessment requirements have been fully verified or deployed. See docs/REQUIREMENTS.md for the assessment-by-assessment gaps.
## Live project
**[Open PeopleCore — Public Demo](https://peoplecore-wheat.vercel.app/)**

No GitHub, Vercel, or Render account is needed to view the site. The example employee credentials are prefilled; click **Sign in** to explore synthetic data. Private assessor accounts remain separate.

## Stack
Next.js App Router, React, TypeScript, Tailwind CSS, TanStack Query; Express, Zod, JWT; PostgreSQL (pg pool or embedded PGlite for local synthetic demo), FastAPI/Pydantic/Decimal, Redis/BullMQ, Vitest/Supertest, pytest, Playwright.
## Quick start — local synthetic demo
Requirements: Node 22.22.2+ (or Node 24.15+), npm, Python 3.12+. Run from the project root:
```sh
npm ci
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux:
source .venv/bin/activate
pip install -r services/workforce/requirements.txt
python -m uvicorn main:app --app-dir services/workforce --port 8000
```
In terminal 2:
```sh
# macOS/Linux
DEMO_SEED=true DEMO_DB_PATH=./.data npm run dev:api
# Windows PowerShell:
# $env:DEMO_SEED="true"; $env:DEMO_DB_PATH="./.data"; npm run dev:api
```
For a clean ephemeral demo simply omit DEMO_DB_PATH. PGlite stores data in memory by default. In terminal 3:
```sh
npm run dev:web
```
Open http://localhost:3000. API: http://localhost:4000/api/v1. Swagger: http://localhost:4000/docs. FastAPI: http://localhost:8000/docs (private service key in local dev is local-dev-service-key).
## Synthetic credentials
Local seeded assessment accounts use **PeopleCoreDemo!26** when no custom password is configured. The hosted assessor accounts use a separately configured private password. Local demo login shortcuts populate the local values.
| Role | Email |
|---|---|
| Employee | maya@example.test |
| Manager | daniel@example.test |
| HR officer | priya@example.test |
| Payroll specialist | sofia@example.test |
| Administrator | avery@example.test |
## Public example login
The hosted example login pre-fills `demo@example.test` / `PeopleCoreExample!26`. This deliberately public employee account is isolated from the assessor tenant; no privileged credential is published. Enable only in a synthetic environment using `PUBLIC_DEMO_LOGIN=true` with synthetic seed enabled on the API, and `NEXT_PUBLIC_PUBLIC_DEMO_LOGIN=true` at web build time. All public demo visitors share the same sample employee records; do not enter real personal data.
## Demonstration
1. Sign in as employee Maya and request leave on weekdays (avoid existing pending request).
2. Sign out, sign in as manager Daniel and approve, then HR Priya and finalize leave approval. Balance decreases only after HR approval.
3. Check in/out and submit an attendance correction. Manager or HR can approve other employees' corrections.
4. Administrator can add department, shift, and employee; complete onboarding tasks before activating. Offboarding disables login and revokes sessions.
5. Sign in as payroll specialist, prepare a monthly period e.g. 2026-10, run the same month again and verify no additional run. Finalize and export sandbox CSV. Only owner sees finalized payslip or payroll/admin sees payroll.
6. Ask AI "How do I request leave?" and inspect sources. Default deterministic fixture is not a live model; backend provider integration can be configured and disabled. Manager may propose an onboarding reminder for Arjun, then approve or reject.
## Tests
```sh
npm test
npm run test -w @peoplecore/web
cd services/workforce && python -m pytest -q && cd ../..
python services/workforce/eval/run.py
npm run build
npx playwright install chromium
bash scripts/e2e-local.sh
```
Browser tests require installed Chromium; on CI use the bundled Playwright browser.
## Docker / real PostgreSQL
Create .env from .env.example, replace placeholder secrets, adjust DATABASE_URL accordingly and choose a synthetic password if enabling demo. Run `docker compose up --build -d`. For synthetic seed in isolated assessment only, set `DEMO_SEED=true`, `ALLOW_SYNTHETIC_SEED=true` and `DEMO_PASSWORD` before starting API; the Docker web build disables shortcut credentials. Explicit migrations and seed scripts: `npm run db:migrate` and `npm run db:seed`. API boot applies idempotent schema. Only the web server binds host loopback port 3000. See docs/OPERATIONS.md for actual deployment, backups and approval gates. Docker build and remote deployment not verified here.
## Evidence and limitations
- docs/REQUIREMENTS.md: all 15 objectives and open items
- docs/ARCHITECTURE.md: service, ER and AI flow diagrams
- docs/OPERATIONS.md: deployment and incident runbook
- docs/openapi.json and docs/PeopleCore.postman_collection.json: initial API contract and collection
- docs/evidence/: actual test outputs
- .github/: review policy and CI workflow (remote execution pending)
- The AI default is a deterministic fixture, retrieval is a small corpus hashed-vector baseline, email is sandbox outbox file, bank export is sandbox-only. No real payroll or external transactions.
- No live GitHub repository, cloud VM, HTTPS, backups or external model credentials were supplied; those requirements cannot be marked complete.
