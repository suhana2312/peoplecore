# Deployment, governance and operational exercises
## Local vs production-like
Use local synthetic development as described in README. For a production-like VM, set strong random .env values, disable fixture credentials and demo UI, enable COOKIE_SECURE, use private PostgreSQL and Redis, bind web to loopback. Compose defines app/private/egress networks and health checks; do not expose 4000/8000/5432/6379. On an approved VM, configure a DNS A record and Caddy:
```
peoplecore.example.com {
 reverse_proxy 127.0.0.1:3000
}
```
Set WEB_ORIGIN to the HTTPS origin. Store env configuration in a secret manager. No live deployment has been performed in the assessment workspace. Before production, review privacy/retention, implement stronger distributed rate limiting and harden permissions; run independent security review.
## Encrypted backup/restore
On VM with controlled local storage, pipe pg_dump to GPG encryption with a separately controlled recipient key; test restoration in an isolated disposable database. Example:
```sh
docker compose exec -T db pg_dump -U peoplecore -Fc peoplecore | gpg --encrypt --recipient BACKUP_KEY -o backup.dump.gpg
gpg --decrypt backup.dump.gpg | docker compose exec -T db pg_restore -U peoplecore -d peoplecore_restore --clean --if-exists
```
Create restore database first and validate row counts, payroll totals, unique periods, and access permissions. Schedule daily backup, keep 30 days for synthetic environment, review retention with evaluator. Do not claim restore success until executed.
## Monitoring
Monitor /ready, API error rate, latency, worker queue depth and failed jobs; admin /metrics and /jobs are available. Alert on 5% 5xx in 5min, p95 >2s core requests, AI >12s, any denied high-impact agent proposal, repeated job failure. AI request outcome/latency/prompt version stored; token cost dashboard not yet implemented.
## Incident exercise and evidence
1. Duplicate payroll: concurrent API integration test proves same run ID and 9 unique slips; finalization repeated generates one outbox event. Inspect payroll_runs and payslips unique constraints; use existing immutable period.
2. Incorrect totals: Python Decimal test verifies rounding and deductions; negative net invalid. If discrepancy, compare snapshot inputs with rule v1; don't overwrite a finalized run. Add regression test and controlled adjustment in subsequent period.
3. Attendance discrepancy: request correction, manager/HR approves; after payroll snapshot API rejects correction. Fix approved policy through a new period adjustment.
4. Unauthorized salary access: salary route rejects employee/HR access; pay statements require owner and finalization. Test cross-tenant document denial.
5. Provider outage: API failure preserves core workflow; test calculation rollback prevents half-written runs. Set AI_ENABLED=false and restart API to contain. Review ai_requests by correlation ID; switch to fixture and retry after recovery.
6. Failed scheduled job: inspect admin /jobs and Redis job details, verify stable sandbox artifact. The worker retries three times and records failed status. Operator recovery currently requires controlled administrative procedure: review event, remove failed BullMQ job, update its row to pending, rerun worker. No automated recovery UI.
## Governance
Configure actual CODEOWNERS, protected main, mandatory PR reviews, migration and payroll peer review, and production environment required reviewer after publishing repository. No GitHub repository or cloud hosting connection was supplied, so local commit history exists but no remote evidence. CI YAML is a proposed reproducible quality gate; run on GitHub and capture results.
