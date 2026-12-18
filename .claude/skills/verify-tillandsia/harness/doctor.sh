#!/usr/bin/env bash
# Solo lectura: ¿vale la pena manejar esta instancia?
source "$(dirname "$0")/env.sh"
ok=1
chk(){ if eval "$2" >/dev/null 2>&1; then echo "ok    $1"; else echo "FALLA $1"; ok=0; fi; }
chk "postgres local (55432)" "psql '$LOCAL_PG' -c 'select 1'"
chk "migraciones aplicadas" "[ \$(psql '$LOCAL_PG' -Atc 'select count(*) from drizzle.__drizzle_migrations') -ge 6 ]"
chk "proxy neon (4444)" "curl -sf -X POST http://localhost:4444/sql -H 'Neon-Connection-String: $DATABASE_URL' -H 'Content-Type: application/json' -d '{\"query\":\"select 1\",\"params\":[]}'"
chk "redis REST (8079)" "curl -sf -X POST http://localhost:8079/ -H 'Authorization: Bearer verify-local-token' -H 'Content-Type: application/json' -d '[\"PING\"]' | grep -q PONG"
chk "fake-blob (3919)" "curl -s -o /dev/null -w '%{http_code}' http://localhost:3919/ | grep -q 404"
chk "serve.sh vivo (pids nuestros)" "[ -f '$STATE/serve.pids' ] && kill -0 \$(cut -d' ' -f3 '$STATE/serve.pids')"
chk "app responde (3917)" "curl -sf http://localhost:$APP_PORT/api/stats"
# La app debe leer la base local, no la de producción.
app=$(curl -s http://localhost:$APP_PORT/api/stats | grep -o '"total[A-Za-z]*":[0-9]*' | head -1 | grep -o '[0-9]*$')
db=$(psql "$LOCAL_PG" -Atc "select count(*) from observations" 2>/dev/null)
if [ -n "$app" ] && [ "$app" = "$db" ]; then echo "ok    app usa la base local ($db observaciones)"; else echo "FALLA app ($app) y base local ($db) no coinciden"; ok=0; fi
[ $ok = 1 ] && echo "DOCTOR OK" || { echo "DOCTOR FALLA"; exit 1; }
