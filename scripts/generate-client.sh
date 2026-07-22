#! /usr/bin/env bash

set -e
set -x

cd backend
uv run python -c "import app.main; import json; print(json.dumps(app.main.app.openapi()))" 2>/dev/null > ../frontend/openapi.json
cd ..

if command -v bun >/dev/null 2>&1; then
  bun run --filter frontend generate-client
  bun run lint
else
  npm run generate-client --workspace=frontend
  npm run lint --workspace=frontend
fi
