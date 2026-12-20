---
name: verify-tillandsia
description: Levanta TillandsIA (Next.js, web móvil) en un entorno local aislado con Postgres, Redis y almacén de fotos propios, y la maneja con Playwright como un usuario en celular. Úsala para probar captura, clasificación, publicación, mapa, token de brigada o curaduría sin tocar la base ni el mapa de producción.
---

# Verificar TillandsIA

La app real usa Neon, Upstash Redis y Vercel Blob. La vista previa de Vercel comparte la base de **producción** (mismo host Neon), así que publicar ahí ensucia el mapa público. Este harness levanta todo en local:

| Servicio real | Sustituto local | Puerto |
|---|---|---|
| Neon (driver neon-http) | postgres:17 + `local-neon-http-proxy` | 55432, 4444 |
| Upstash Redis | redis:7 + `serverless-redis-http` | 8079 |
| Vercel Blob | `harness/fake-blob.mjs` (guarda en disco) | 3919 |
| OpenAI | **real** (cuesta centavos por foto) | — |
| App | `next start` sobre el build de producción | 3917 |

`harness/preload.cjs` (vía `NODE_OPTIONS`) desvía `https://*.localtest.me/sql` al proxy: el driver neon-http no acepta otro endpoint sin tocar el código del producto. Todos los puertos escuchan solo en `localhost`: la instancia lleva la llave real de OpenAI y tokens que están en el repo.

Todo el estado vive en `${XDG_STATE_HOME:-~/.local/state}/verify-tillandsia/`: `evidence/` y `fixtures/` (se conservan), `blob/` y logs (se borran en cleanup). No hay dos instancias a la vez: los puertos son fijos. Si `doctor.sh` muestra `serve.sh vivo` y no lo levantaste tú, no lo manejes; pregunta.

## Launch

```bash
.claude/skills/verify-tillandsia/harness/up.sh      # docker + migraciones + npm run build (~1 min)
.claude/skills/verify-tillandsia/harness/serve.sh   # primer plano: fake-blob + next start :3917
```

- `up.sh` necesita `OPENAI_API_KEY` en `.env.local` (o `VERIFY_OPENAI_API_KEY`). `vercel env pull` la baja vacía porque es sensible.
- El build baja fuentes de Google: si falla con un error de `next/font/google`, suele ser la red; repite `up.sh`.
- `SKIP_BUILD=1 up.sh` reutiliza `.next` si el código no cambió. Para recompilar, detén `serve.sh` antes y vuelve a lanzarlo después: `up.sh` se niega a compilar mientras sirve.
- El build no fija la base, Redis, Blob ni OpenAI: `next start` los lee al arrancar de lo que exporta `env.sh`. Nunca arranques `next start` o `npm start` sin `serve.sh`: completarían todo desde `.env.local`, que apunta a producción.
- Desde el REPL de Claude Code, arranca `serve.sh` con `.timeout(6000)` para que pase al fondo y quede como tarea detenible.
- Está listo cuando `doctor.sh` imprime `DOCTOR OK`. Base vacía al empezar: 0 observaciones.

## Doctor

```bash
.claude/skills/verify-tillandsia/harness/doctor.sh
```

Revisa Postgres, que estén aplicadas todas las migraciones de `drizzle/`, proxy neon, Redis REST, fake-blob, que `serve.sh` siga vivo y que `/api/stats` cuente lo mismo que la base local. Si esa última falla, la app está leyendo otra base: detente.

## Drive

```bash
source .claude/skills/verify-tillandsia/harness/env.sh
python3 -I $HARNESS/drive-capture.py "$STATE/evidence/$(date +%Y%m%d-%H%M%S)-captura" \
  "$STATE/fixtures/acacia.jpg" [--publish] [--token] [--gps=LAT,LNG]
python3 -I $HARNESS/drive-pages.py mapa|curaduria|reforestacion EVIDENCIA_DIR ...   # sin argumentos imprime el uso
```

`drive-capture.py` cubre `/` y deja los datos que usan los demás; `drive-pages.py` cubre las otras pantallas. Las recetas exactas están en `features/`.

En una terminal propia, haz el `source` dentro de `( … )`: `env.sh` exporta `NODE_OPTIONS`, `DATABASE_URL` y la llave de OpenAI del harness, y se quedarían para todo lo que corras después en esa terminal.

Celular 412×915 con GPS simulado en el Parque Nacional Tula (cámbialo con `--gps`). Pasos de `drive-capture.py`: `/setup-token?token=verify-local-brigada` (con `--token`), `input[type=file]` → espera "IDENTIFICACIÓN LISTA" o "IDENTIFICACIÓN INCIERTA" (confianza baja o especie sin identificar; se puede continuar) → botón "Continuar con N foto(s)" → "Usar mi ubicación" → "RESULTADO DEL ANÁLISIS" → (con `--publish`) "Confirmar y publicar", que lleva a `/mapa?focus=<id>` con el aviso "¡Observación publicada!". Fixtures: cualquier JPG de árbol en `$STATE/fixtures/`. Si falta, baja una foto pública con `curl -s https://app.henomotita.mx/api/observations?limit=5` y su `photo_urls[0]`.

El navegador es el `chrome-headless-shell` más nuevo en `~/.cache/ms-playwright/`: el paquete Python de Playwright pide otra versión y el MCP de Playwright suele estar ocupado por otra sesión.

API directa: `curl -F photo=@foto.jpg http://localhost:3917/api/classify`. Admin: `curl -c cj -X POST localhost:3917/api/admin/login -H 'content-type: application/json' -d '{"token":"verify-local-admin-token-0123456789"}'` y luego `-b cj`.

## Evidence

Cada drive escribe en su carpeta `paso1.png`, `paso3.png`, `paso4.png` (con `--publish`) y `drive.json` (texto visible de cada paso y cada respuesta `/api/*` con su estado y `ms`). `drive-pages.py` hace lo mismo con una captura por paso y `steps.ok` = true solo si todo cuadró; sale con 1 si no. Si el drive falla, igual deja `drive.json` y `fallo.png`; si la app mostró un error (rechazo, 429, 500), está en `steps.error`. Una prueba de publicación además lee el efecto real:

```bash
psql "$LOCAL_PG" -Atc "select id, level, classifier_version, photo_urls from observations order by created_at"
ls "$BLOB_DIR"; tail "$STATE/fake-blob.log"
```

Estándar: maneja la ruta del usuario (botones, no `fetch` a mano), captura la acción y el estado que deja, y confirma la fila y la foto, no solo la pantalla. OpenAI va real; Blob es un falso porque es un sistema externo detrás de su propia API.

`next start` no corta por `maxDuration` (30 s en `/api/classify`, 15 s en `/api/observations`) ni limita el cuerpo a 4.5 MB como Vercel: una respuesta que aquí tarda más de 30000 `ms` en `drive.json` sería un 504 en producción.

## Cleanup

```bash
.claude/skills/verify-tillandsia/harness/down.sh
```

Mata solo los pids de `serve.pids` que siguen siendo `serve.sh`, `next` o `fake-blob` (el archivo puede quedar viejo y su pid ser ya de otro proceso), baja los contenedores del proyecto `verify-tillandsia` con sus volúmenes y borra `blob/`. `evidence/` y `fixtures/` se quedan. Si `serve.sh` corre como tarea de Claude Code, detén también esa tarea.

## Helpers

Todos en `harness/`, ejecutables: `up.sh`, `serve.sh`, `doctor.sh`, `down.sh`, `drive-capture.py`, `drive-pages.py`; `env.sh` se usa con `source`. Mapa de funciones en `features/README.md`.
