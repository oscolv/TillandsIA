#!/usr/bin/env bash
# Levanta Postgres+proxy neon, Redis+REST, aplica migraciones y compila.
# SKIP_BUILD=1 reutiliza el .next existente (solo si no cambió el código).
set -euo pipefail
source "$(dirname "$0")/env.sh"
[ -n "$OPENAI_API_KEY" ] || { echo "falta OPENAI_API_KEY en .env.local o VERIFY_OPENAI_API_KEY"; exit 1; }
# next build vacía .next debajo de un next start vivo, que seguiría sirviendo código viejo.
if [ "${SKIP_BUILD:-0}" != 1 ] && curl -s -m 5 -o /dev/null "http://localhost:$APP_PORT/"; then
  echo "serve.sh sigue sirviendo en :$APP_PORT: detenlo antes de recompilar y vuelve a lanzarlo después"; exit 1
fi
docker compose -f "$HARNESS/compose.yml" up -d --wait --quiet-pull
# El proxy neon no tiene healthcheck: esperar a que conteste una consulta.
for i in $(seq 1 30); do
  curl -sf -X POST http://localhost:4444/sql -H "Neon-Connection-String: $DATABASE_URL" \
    -H 'Content-Type: application/json' -d '{"query":"select 1","params":[]}' >/dev/null && break
  sleep 1
done
cd "$REPO"
npx tsx scripts/migrate.ts
psql "$LOCAL_PG" -Atc "select count(*) from drizzle.__drizzle_migrations" | sed 's/^/migraciones aplicadas: /'
if [ "${SKIP_BUILD:-0}" != 1 ]; then npm run build >/dev/null && echo "build listo"; fi
