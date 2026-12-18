#!/usr/bin/env bash
# En primer plano: fake-blob + next start. Ctrl-C o down.sh lo detienen.
set -euo pipefail
source "$(dirname "$0")/env.sh"
mkdir -p "$STATE"
node "$HARNESS/fake-blob.mjs" > "$STATE/fake-blob.log" 2>&1 &
BLOB_PID=$!
cd "$REPO"
"$REPO/node_modules/.bin/next" start -p "$APP_PORT" &
APP_PID=$!
echo "$$ $BLOB_PID $APP_PID" > "$STATE/serve.pids"
# next start lanza un hijo "next-server" que es el que escucha: matar también a los hijos.
stop(){ pkill -TERM -P $APP_PID 2>/dev/null; kill $APP_PID $BLOB_PID 2>/dev/null; rm -f "$STATE/serve.pids"; }
trap stop EXIT INT TERM
wait $APP_PID
