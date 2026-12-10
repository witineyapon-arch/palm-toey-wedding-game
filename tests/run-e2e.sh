#!/usr/bin/env bash
# Needs: PostgreSQL with the migration applied (see docs), Node 22.18+, Playwright.
set -e; cd "$(dirname "$0")"
node simulate.mjs >/dev/null            # leaves the local database empty
(cd ../frontend && VITE_API_BASE=http://127.0.0.1:8787/functions/v1/wedding-game npx vite build --outDir /tmp/e2e-dist --emptyOutDir >/dev/null)
node local-server.mjs >/tmp/backend.log 2>&1 & B=$!
(cd ../frontend && exec npx vite preview --outDir /tmp/e2e-dist --host 127.0.0.1 --port 4173 >/tmp/web.log 2>&1) & W=$!
trap 'kill $B $W' EXIT; sleep 3; node e2e.cjs
