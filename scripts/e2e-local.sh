#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python -m uvicorn main:app --app-dir services/workforce --host 127.0.0.1 --port 8000 >/tmp/pc-python.log 2>&1 & py=$!
DEMO_SEED=true PORT=4000 node apps/api/src/index.mjs >/tmp/pc-api.log 2>&1 & api=$!
mkdir -p apps/web/.next/standalone/apps/web/.next
cp -r apps/web/.next/static apps/web/.next/standalone/apps/web/.next/
HOSTNAME=127.0.0.1 PORT=3000 node apps/web/.next/standalone/apps/web/server.js >/tmp/pc-web.log 2>&1 & web=$!
trap 'kill "$py" "$api" "$web" 2>/dev/null || true' EXIT
for i in {1..60}; do if curl -fsS http://127.0.0.1:4000/health >/dev/null && curl -fsS http://127.0.0.1:3000 >/dev/null; then break;fi; sleep 1;done
cd apps/web
npx playwright test
