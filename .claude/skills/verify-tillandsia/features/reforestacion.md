# Reforestación

`/reforestacion` registra un árbol plantado (foto + GPS) con `POST /api/plantings`; `/reforestacion/mapa` los muestra.

## Sub-features

- `registrar`: flujo de `components/PlantingFlow.tsx`.
- `mapa`: `components/PlantingMap.tsx`.
- `enfoque`: tras registrar, `/reforestacion/mapa?focus=<id>` centra el pin y abre su popup.

## How to get to it (user POV)

- Pie de página → "REFORESTAR" (enlace con nombre accesible "Registrar una reforestación").

## Driving it with drive-pages.py

Precondiciones: `DOCTOR OK` y un JPG de árbol en `$STATE/fixtures/`.

- **Registrar.** `python3 -I $HARNESS/drive-pages.py reforestacion "$STATE/evidence/$(date +%Y%m%d-%H%M%S)-reforestacion" "$STATE/fixtures/acacia.jpg" --especie=Huizache`. `drive.json` muestra `200 POST /api/plantings`, `steps.mapa_url` con el id nuevo y `steps.popup` con la especie y el municipio. Si el popup no se abre solo, sale con 1 y `popup_automatico: false`, pero abre el pin a mano para comprobar el resto.
- **Efecto guardado.** `psql "$LOCAL_PG" -Atc "select id, species, municipality, photo_url from plantings"` tiene ese id, y `ls "$BLOB_DIR"` el archivo `plant__<uuid>.jpg`.
- **Sin cubrir.** La opción "Otro (especificar…)" y el rechazo de rostros.

## Gotchas

- La foto pasa por OpenAI real (rostros y "¿es una fotografía?"), pero no se clasifica: que el árbol no sea el de la especie elegida no importa.
- Usa los mismos topes por hora (`RATE_LIMIT_*`) y el mismo almacén de fotos que la captura, pero su propio contador (`plant:`): agotar el de la captura no bloquea esta ruta.
