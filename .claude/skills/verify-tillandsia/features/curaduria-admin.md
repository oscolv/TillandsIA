# Curaduría (admin)

`/admin/revision` es la cola de revisión humana: el curador acepta, corrige el nivel o rechaza cada observación. `/admin/reporte` es un reporte interno. Protegido por la cookie `admin_token` (`ADMIN_TOKEN`).

## Sub-features

- `login`: `/admin/login` → `POST /api/admin/login` con `{"token": ...}`.
- `cola`: `GET /api/admin/queue` por estado de revisión; filtro con `aria-label="Filtro por estado"`.
- `revisar`: `PATCH /api/admin/review/:id` con `{"status": "accepted" | "corrected" | "rejected"}`; `corrected` exige `"humanLevel"` de 0 a 4.
- `reporte`: `/admin/reporte`.

## How to get to it (user POV)

- Pie de página → "CURADURÍA", o `/admin/revision` directo (redirige al login).

## Driving it with drive-capture.py

Sin receta probada todavía. Punto de partida desde la fuente:

- **Login.** `curl -c $STATE/cj -X POST localhost:3917/api/admin/login -H 'content-type: application/json' -d '{"token":"verify-local-admin-token-0123456789"}'` → `{"ok":true}`.
- **Cola.** `curl -b $STATE/cj 'localhost:3917/api/admin/queue?status=all'` lista las observaciones publicadas en local (sin `status` solo da las pendientes, 20 por página).
- **Revisión en UI.** Con Playwright, poner la cookie `admin_token` en el contexto, abrir `/admin/revision` y corregir el nivel de una fila; probar con `select human_review_status, human_level from observations`.

## Gotchas

- Sin `ADMIN_TOKEN` el área responde 503 ("Admin deshabilitado").
- Necesita al menos una observación publicada en la base local.
