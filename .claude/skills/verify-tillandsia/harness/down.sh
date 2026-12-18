#!/usr/bin/env bash
# Detiene lo que levantó este harness. La evidencia ($STATE/evidence) se queda.
source "$(dirname "$0")/env.sh"
if [ -f "$STATE/serve.pids" ]; then
  read -r SERVE_PID BLOB_PID APP_PID < "$STATE/serve.pids"
  kill "$SERVE_PID" 2>/dev/null; sleep 2
  pkill -TERM -P "$APP_PID" 2>/dev/null; kill "$APP_PID" "$BLOB_PID" 2>/dev/null
  rm -f "$STATE/serve.pids"
fi
docker compose -f "$HARNESS/compose.yml" down -v
rm -rf "$BLOB_DIR" "$STATE/fake-blob.log"
echo "evidencia conservada en $STATE/evidence"; ls "$STATE/evidence" 2>/dev/null | tail -3
