#!/usr/bin/env bash
# En primer plano: fake-blob + next start. Ctrl-C o down.sh lo detienen.
set -euo pipefail
source "$(dirname "$0")/env.sh"
[ -n "$OPENAI_API_KEY" ] || { echo "falta OPENAI_API_KEY en .env.local o VERIFY_OPENAI_API_KEY"; exit 1; }
# Puertos fijos: si ya responde algo (otro serve.sh), no arrancar otro ni pisar su serve.pids.
for port in "$APP_PORT" "$BLOB_PORT"; do
  if curl -s -m 5 -o /dev/null "http://localhost:$port/"; then echo "el puerto $port ya está en uso (¿otro serve.sh?): no se arranca otro"; exit 1; fi
done
mkdir -p "$STATE"
BLOB_PID= APP_PID=
# next start sirve en su propio proceso (solo cambia su título a "next-server",
# no tiene hijos). Con set -e, un kill que falla porque el proceso ya murió no
# debe cortar la limpieza: cada paso lleva || true.
stop(){ kill $APP_PID $BLOB_PID 2>/dev/null || true; rm -f "$STATE/serve.pids"; }
trap stop EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
node "$HARNESS/fake-blob.mjs" > "$STATE/fake-blob.log" 2>&1 &
BLOB_PID=$!
cd "$REPO"
# Solo en localhost: la instancia usa la llave real de OpenAI y tokens que están en el repo.
# TZ=UTC como en Vercel: con la hora de México, /admin/reporte pierde las capturas hechas después de las 18:00.
TZ=UTC "$REPO/node_modules/.bin/next" start -H localhost -p "$APP_PORT" &
APP_PID=$!
echo "$$ $BLOB_PID $APP_PID" > "$STATE/serve.pids"
wait "$APP_PID"
