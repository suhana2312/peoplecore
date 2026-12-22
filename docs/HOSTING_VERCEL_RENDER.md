# Public assessment deployment: Vercel + Render

The local project is a Next.js + Express + FastAPI + PostgreSQL + Redis application. Do not publish a static dashboard in place of the actual server-backed application.

## External PostgreSQL (Neon) option

Use `render.neon.yaml` in place of `render.yaml` when the Render workspace already has a free PostgreSQL instance. Create a separate Neon project in Singapore, using the Free plan. During Blueprint setup enter the direct Neon PostgreSQL connection string, with TLS enabled, as the API service's `DATABASE_URL`. Never store or commit the value. The external blueprint provisions only the two free web services and the free Key Value queue. The existing Render PostgreSQL database is not used or changed.

## Deployment order

1. Create a **new** private GitHub repository or use a separate branch/new repo by agreement. Push the PeopleCore source, not the zip, dependencies or any .env file.
2. In Render, import the repository as a Blueprint using the root render.yaml. Review resource names, availability, and quoted pricing before creating resources. The included plan selects free instances. It creates API and workforce services, a PostgreSQL database, and a Key Value queue.
3. Render generates the JWT secret, service-to-service secret and synthetic demo password. Keep them in the Render environment dashboard. No real personal or financial data belongs in the assessment environment. Use the demo account emails in README and the generated DEMO_PASSWORD (not the local default).
4. Wait for API and workforce /ready to return 200; confirm database migration and bootstrap logs. The worker runs alongside API only in this demo configuration: if Render sleeps, it stops processing until the service wakes. For dedicated always-on compute, use paid Render services and a background worker with apps/api/Dockerfile and command node apps/api/src/worker.mjs.
5. Import the same GitHub repository in Vercel. Select Next.js, root directory apps/web, and allow files outside the selected root for the build. Set environment variables:
   - API_URL = full public HTTPS address of Render's API (no trailing slash)
   - NEXT_PUBLIC_DEMO_LOGIN = false (avoids exposing the local demo-password shortcut)
6. Deploy the Vercel preview first. Open the new deployment, test login, employee/manager/HR leave approvals, attendance, payroll rerun, AI assistant, and sign-out. Set Render API WEB_ORIGIN to the canonical Vercel URL, then verify the final public URL.
7. Do not replace the existing live project without confirming it is the intended target and checking its environment configuration.

## Free-tier limitations

Render free web services can sleep, have cold starts and quota restrictions. The free database is temporary (30 days), and the free queue does not provide durable Redis persistence. The demo outbox remains in PostgreSQL; file-based sandbox integration receipts should be treated as ephemeral. The workforce HTTP endpoints are public but require the generated service key, and API docs are disabled there. These are assessment limitations, not a production-ready SLA.

No deployment or account access has been verified yet. These steps and the blueprint are prepared for a fresh demonstration deployment. Confirm actual service plan prices before provisioning anything billable.
