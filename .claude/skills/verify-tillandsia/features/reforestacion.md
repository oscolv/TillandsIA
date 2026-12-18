# Reforestación

`/reforestacion` registra un árbol plantado (foto + GPS) con `POST /api/plantings`; `/reforestacion/mapa` los muestra.

## Sub-features

- `registrar`: flujo de `components/PlantingFlow.tsx`.
- `mapa`: `components/PlantingMap.tsx`.

## How to get to it (user POV)

- Pie de página → "REFORESTAR" (enlace con nombre accesible "Registrar una reforestación").

## Driving it with drive-capture.py

Sin receta probada todavía. `drive-capture.py` solo cubre `/`; para esta función hay que escribir un drive análogo con los botones de `PlantingFlow.tsx`, y probar con `select * from plantings` y `ls "$BLOB_DIR"` (prefijo `plant__`).

## Gotchas

- Usa los mismos topes por hora (`RATE_LIMIT_*`) y el mismo almacén de fotos que la captura, pero su propio contador (`plant:`): agotar el de la captura no bloquea esta ruta.
