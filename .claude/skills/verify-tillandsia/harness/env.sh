# Variables del entorno aislado. Uso: source harness/env.sh
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
HARNESS="$REPO/.claude/skills/verify-tillandsia/harness"
STATE="${XDG_STATE_HOME:-$HOME/.local/state}/verify-tillandsia"
export REPO HARNESS STATE
export APP_PORT=3917 BLOB_PORT=3919 BLOB_DIR="$STATE/blob"
export LOCAL_PG="postgres://postgres:postgres@localhost:55432/tillandsia"
export DATABASE_URL="postgres://postgres:postgres@db.localtest.me:5432/tillandsia"
export DATABASE_URL_UNPOOLED="$DATABASE_URL"
export KV_REST_API_URL="http://localhost:8079" KV_REST_API_TOKEN="verify-local-token"
# next start/build completan desde .env.local toda variable que no exista, y la
# app prefiere UPSTASH_* sobre KV_*: se fijan al Redis local, no se borran.
export UPSTASH_REDIS_REST_URL="$KV_REST_API_URL" UPSTASH_REDIS_REST_TOKEN="$KV_REST_API_TOKEN"
# Por lo mismo, los límites por hora quedan en 30/200 salvo que se exporten antes.
export RATE_LIMIT_NORMAL="${RATE_LIMIT_NORMAL:-30}" RATE_LIMIT_BYPASS="${RATE_LIMIT_BYPASS:-200}"
export BLOB_READ_WRITE_TOKEN="vercel_blob_rw_verifylocal_0000000000000000"
export VERCEL_BLOB_API_URL="http://localhost:$BLOB_PORT"
export RATE_LIMIT_SALT="verify-local-salt-0123456789"
export ADMIN_TOKEN="verify-local-admin-token-0123456789"
export BYPASS_TOKENS="verify-local-brigada"
export OPENAI_BASE_URL="https://api.openai.com/v1"
if [ -z "${VERIFY_OPENAI_API_KEY:-}" ]; then
  # Sin la línea o sin .env.local queda vacía y up.sh lo explica: bajo el set -e
  # de up.sh/serve.sh, el grep sin coincidencias no debe cortar el script aquí.
  VERIFY_OPENAI_API_KEY="$(grep -E '^OPENAI_API_KEY=' "$REPO/.env.local" 2>/dev/null | cut -d= -f2- | tr -d '"' || true)"
fi
export OPENAI_API_KEY="$VERIFY_OPENAI_API_KEY"
export NODE_OPTIONS="--require $HARNESS/preload.cjs"
