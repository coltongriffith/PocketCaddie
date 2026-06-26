#!/usr/bin/env bash
#
# Start the explorationmaps.com map bot web UI.
# Then open the printed URL (default http://127.0.0.1:8000) in your browser.
#
set -euo pipefail

cd "$(dirname "$0")"

# Load .env if present so WEB_HOST/WEB_PORT are available to this script.
if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

HOST="${WEB_HOST:-127.0.0.1}"
PORT="${WEB_PORT:-8000}"

echo "Starting map bot at http://${HOST}:${PORT}"
exec python3 -m uvicorn app.web.server:app --host "${HOST}" --port "${PORT}"
