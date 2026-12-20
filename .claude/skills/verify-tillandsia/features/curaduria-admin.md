# Curaduría (admin)

`/admin/revision` es la cola de revisión humana: el curador acepta, corrige el nivel o rechaza cada observación. `/admin/reporte` es un reporte interno. Protegido por la cookie `admin_token` (`ADMIN_TOKEN`).

## Sub-features

- `login`: `/admin/login` → `POST /api/admin/login` con `{"token": ...}`.
- `cola`: `GET /api/admin/queue` por estado de revisión; filtro con `aria-label="Filtro por estado"`.
- `revisar`: `PATCH /api/admin/review/:id` con `{"status": "accepted" | "corrected" | "rejected"}`; `corrected` exige `"humanLevel"` de 0 a 4.
- `reporte`: `/admin/reporte`.

## How to get to it (user POV)

- Pie de página → "CURADURÍA", o `/admin/revision` directo (redirige al login).

## Driving it with drive-pages.py

Precondiciones: `DOCTOR OK` y dos observaciones publicadas; sus ids salen de `psql "$LOCAL_PG" -Atc "select id, level from observations"`.

- **Revisar en la UI.** `python3 -I $HARNESS/drive-pages.py curaduria "$STATE/evidence/$(date +%Y%m%d-%H%M%S)-curaduria" aceptar=<id1> corregir=<id1>:3 rechazar=<id2>`. Entra por el pie de página, se identifica con `ADMIN_TOKEN` de `env.sh`, hace cada acción con sus botones, comprueba la etiqueta nueva y que la tarjeta salga de "Pendientes", abre el reporte y cierra sesión. `steps.sesion_cerrada` debe ser `/admin/login?next=...`.
- **Efecto guardado.** `psql "$LOCAL_PG" -Atc "select id, level, human_level, human_review_status, reviewer_notes from observations"`: `corrected` con `human_level` 3 y `level` intacto; `rejected` sin `human_level`.
- **Efecto público.** `curl -s localhost:3917/api/observations` ya no trae la rechazada; `/api/stats` la sigue contando.
- **Sin cubrir.** "Cargar más" (necesita más de 20 filas) y el botón de exportar.

## Gotchas

- Sin `ADMIN_TOKEN` el área responde 503 ("Admin deshabilitado").
- Necesita al menos una observación publicada en la base local.
- Una misma observación se puede revisar varias veces: queda la última decisión.
- El reporte agrupa los días en UTC; `serve.sh` fija `TZ=UTC` para que cuadre como en Vercel.
