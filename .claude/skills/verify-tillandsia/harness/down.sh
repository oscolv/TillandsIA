#!/usr/bin/env bash
# Detiene lo que levantó este harness. La evidencia ($STATE/evidence) se queda.
source "$(dirname "$0")/env.sh"
# serve.pids puede quedar viejo (Ctrl-C, reinicio) y su pid ser ya de otro
# proceso: solo se mata un pid si su línea de comando sigue siendo la nuestra.
ours(){ [ -n "$1" ] && ps -o args= -p "$1" 2>/dev/null | grep -qE "$2"; }
if [ -f "$STATE/serve.pids" ]; then
  read -r SERVE_PID BLOB_PID APP_PID < "$STATE/serve.pids"
  ours "$SERVE_PID" 'serve\.sh' && kill "$SERVE_PID" 2>/dev/null && sleep 2
  ours "$APP_PID" 'next-server|next start' && kill "$APP_PID" 2>/dev/null
  ours "$BLOB_PID" 'fake-blob\.mjs' && kill "$BLOB_PID" 2>/dev/null
  rm -f "$STATE/serve.pids"
fi
docker compose -f "$HARNESS/compose.yml" down -v
rm -rf "$BLOB_DIR" "$STATE/fake-blob.log"
echo "evidencia conservada en $STATE/evidence"; ls "$STATE/evidence" 2>/dev/null | tail -3
