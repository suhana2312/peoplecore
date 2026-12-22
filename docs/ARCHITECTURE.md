# PeopleCore architecture and design
## Service boundary
```mermaid
flowchart LR
  B[Next.js / React browser] --> N[Next.js API proxy]
  N --> E[Express REST / RBAC]
  E --> P[(PostgreSQL)]
  E --> F[FastAPI workforce / AI service]
  F --> M[Configured model or fixture]
  P --> W[Outbox worker]
  W --> R[(Redis / BullMQ)]
  W --> S[Sandbox integration files]
```
Express exclusively owns authoritative business data. FastAPI is stateless: typed calculations, analytics and AI preparation/inference. Redis is a delivery mechanism only; PostgreSQL outbox is durable. Local PGlite uses the PostgreSQL engine in WASM for synthetic development without Docker; production uses pg pool and a private PostgreSQL server. Parameterized SQL makes transactions and constraints explicit; no ORM is used. A tenant transaction lock plus unique constraint serializes payroll run creation. Employee locks serialize leave overlap checks, balance locks prevent overdraft. Payroll snapshots preserve exact inputs/rule version; retries return existing ID rather than recomputing or paying. Updates after a snapshot require a separate correction policy; no real payments.
## ER diagram
```mermaid
erDiagram
 TENANTS ||--o{ EMPLOYEES : owns
 TENANTS ||--o{ DEPARTMENTS : owns
 DEPARTMENTS ||--o{ EMPLOYEES : includes
 SHIFTS ||--o{ EMPLOYEES : schedules
 EMPLOYEES ||--o{ EMPLOYEES : reports_to
 EMPLOYEES ||--|| USERS : account
 USERS ||--o{ SESSIONS : authenticates
 EMPLOYEES ||--o{ ATTENDANCE : clocks
 ATTENDANCE ||--o{ CORRECTIONS : corrects
 EMPLOYEES ||--o{ LEAVES : requests
 EMPLOYEES ||--o{ LEAVE_BALANCES : holds
 EMPLOYEES ||--o{ ONBOARDING_TASKS : completes
 EMPLOYEES ||--o| SALARY_COMPONENTS : receives
 PAYROLL_RUNS ||--o{ PAYSLIPS : snapshots
 EMPLOYEES ||--o{ PAYSLIPS : receives
 EMPLOYEES ||--o{ REVIEWS : reviewed
 DOCUMENTS ||--o{ DOCUMENT_CHUNKS : embeds
 TENANTS ||--o{ AUDIT_LOGS : records
 TENANTS ||--o{ AGENT_RUNS : checkpoints
 TENANTS ||--o{ OUTBOX : delivers
```
## Assistant sequence
```mermaid
sequenceDiagram
 participant U as User
 participant API as JWT/RBAC API
 participant DB as PostgreSQL
 participant PY as FastAPI
 U->>API: question
 API->>DB: allowed documents only
 API->>PY: validated chunk/embedding request
 PY-->>API: hash vectors
 API->>DB: reindex and filtered retrieval
 API->>PY: bounded question + top 3 evidence
 PY-->>API: structured answer and IDs
 API->>API: validate references
 API-->>U: response, citations, mode
```
Retrieval uses a versioned deterministic hashed bag-of-words vector stored as a PostgreSQL array and cosine ranking in Node. This is a small data alternative to pgvector, not scalable semantic retrieval. Tenant and role filters run before similarity and use current source timestamps/revocation. Prompt version hr-qa-v1; embedding version hash-bow-v1. Configured OpenAI-compatible model receives only allowed evidence. Demo fixture is explicitly labeled. No arbitrary SQL, URLs, shell or write tools. Agent workflow: authorize → read tasks → validate proposal → persist awaiting_approval → explicit approve/reject → transactional outbox; idempotency key unique per tenant. No model-direct action execution. The API uses request IDs, structured access logs without body, basic aggregate metrics and audit rows.
