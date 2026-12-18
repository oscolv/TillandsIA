# Reforestación

`/reforestacion` registra un árbol plantado (foto + GPS) con `POST /api/plantings`; `/reforestacion/mapa` los muestra.

## Sub-features

- `registrar`: flujo de `components/PlantingFlow.tsx`.
- `mapa`: `components/PlantingMap.tsx`.

## How to get to it (user POV)

- Pie de página → "REFORESTAR".

## Driving it with drive-capture.py

Sin receta probada todavía. `drive-capture.py` solo cubre `/`; para esta función hay que escribir un drive análogo con los botones de `PlantingFlow.tsx`, y probar con `select * from plantings` y `ls "$BLOB_DIR"` (prefijo `plant__`).

## Gotchas

- Comparte límite por hora y almacén de fotos con la captura.
