# Assessment traceability — PeopleCore implementation checkpoint
Status is not a final evaluator score. "Implemented" means source exists; tests specifically noted below. Unverified/incomplete areas remain open.
| # | Objective | Source / verification | Remaining evidence or gaps |
|---|---|---|---|
| 01 | HRMS frontend | Next App Router, React/TS, Tailwind, TanStack Query; login, directory, organization, onboarding, attendance, approvals, payroll, payslips, reviews, docs, AI | Browser E2E evidence in docs/evidence; progressive loading rather than token streaming; richer UI and RTL tests |
| 02 | HRMS APIs & LLM boundary | Express versioned routes, Zod, JWT refresh/revocation, role/tenant scopes, provider client, request IDs | Extend filtering/pagination beyond directory/audit, API contract completeness, more error-path coverage |
| 03 | HR database and AI retrieval | SQL constraints, transactions, indexes, migration, chunks and source metadata; local embedded PostgreSQL test | Actual managed Postgres migration and restore evidence; vector index and retention cleanup |
| 04 | Security | Hashed passwords, authorization, restricted salary/payslip access, document revocation, validation, audit; tests role boundaries | Full threat-model and penetration review, distributed rate limit, document binary storage, refresh abuse/concurrency tests |
| 05 | Python payroll | Decimal, rounding, configurable components, overtime, unpaid leave, gross/net; Python tests | Real-world payroll rules not claimed; add configurable policy versions, proration and adjustment engine; full HTTP latency/load benchmark |
| 06 | FastAPI workforce analytics | Pydantic, service auth, separate payroll and analytics endpoints, AI fixture/provider, health endpoints | Trend series, cohort metrics/time windows; load/performance benchmarking |
| 07 | Time/leave/agent | Overnight shift, timezone, holiday/workday rules, approval stages, corrections, transactional balances, checkpointed proposal | More multi-step agent failure/escalation and attendance correction cases |
| 08 | Integrations/tools | Sandbox pay CSV, calendar ICS API, outbox/worker sandbox output, 2 read tools + 1 approval-controlled reminder | Real sandbox email/calendar vendor connectivity, webhook signing, MCP-compatible adapter, worker integration tests |
| 09 | Docker | Compose: web, API, Postgres, Redis, FastAPI, worker; non-root runtime and health checks | Docker unavailable here, builds and stack must be ran in CI/deployment |
| 10 | Git governance | Local meaningful commits, review template, versioned prompts | Actual remote, protected branches, CODEOWNERS owners and peer review |
| 11 | CI/CD | GitHub Actions tests, security audit, migration/test against PostgreSQL, web build, E2E, Docker build, approval placeholder | Actual run evidence; deployment target configuration; deterministic AI quality gates expansion |
| 12 | Tests & AI evaluation | Vitest/Supertest API, pytest/HTTPX Python tests, Playwright E2E definitions | Broader React Testing Library coverage and adversarial golden dataset expansion; CI and production-like tests |
| 13 | Documentation | OpenAPI starter spec, Swagger UI, Postman collection, architecture/ER/sequence | Fully detailed operation-specific schemas and response contracts; reviewer run |
| 14 | Secure deployment | Private network Compose config, TLS/backup/restore runbook | Actual domain/HTTPS, cloud credentials, encrypted backup/restore, monitoring and retention evidence |
| 15 | Incident/capstone | Concurrent duplicate run regression, failure transaction rollback, salary access test; incident runbook | Live incident demonstration, measured observability and completed operational exercise |
