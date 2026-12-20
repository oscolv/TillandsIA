# Captura y publicación

El flujo principal de `/`: el usuario toma de 1 a 3 fotos de un árbol, la app las clasifica con OpenAI al elegirlas, pide la ubicación, muestra nivel, confianza, especie y avisos, y al confirmar guarda la observación y lleva al mapa.

## Sub-features

- `clasificar-al-elegir`: cada foto agregada dispara `POST /api/classify` con todas las fotos.
- `ubicacion`: "Usar mi ubicación" lee el GPS del navegador.
- `resultado`: nivel 0–4, confianza, especie, nota del modelo; aviso "ÁRBOL FUENTE POTENCIAL" (CONANP/CONAFOR) en nivel ≥ 3.
- `publicar`: `POST /api/observations` sube fotos a Blob y escribe la fila con `classifier_version` del caché.
- `idempotencia`: publicar las mismas fotos dentro de 60 min devuelve la observación existente.
- `rechazo`: rostros o imágenes no fotográficas se rechazan antes de guardar.

## How to get to it (user POV)

- Abrir `/` y tocar "Tomar foto del árbol" (o el `+` de una foto más).
- Desde `/mapa` en celular, el enlace flotante "Mapear árbol" (nombre accesible "Mapear un nuevo árbol"; es enlace, no botón).

## Driving it with drive-capture.py

Precondiciones: `DOCTOR OK`; un JPG de árbol en `$STATE/fixtures/`.

- **Clasificar y publicar.** `python3 -I $HARNESS/drive-capture.py "$STATE/evidence/$(date +%Y%m%d-%H%M%S)-captura" "$STATE/fixtures/acacia.jpg" --publish --token`. `drive.json` muestra `200 POST /api/classify`, `200 POST /api/observations` y `paso4_url` = `/mapa?focus=<uuid>`; `paso4.png` muestra "¡Observación publicada!".
- **Efecto guardado.** `psql "$LOCAL_PG" -Atc "select id, level, classifier_version, photo_urls from observations"` tiene la fila con el mismo uuid y `classifier_version` = `CLASSIFIER_VERSION` de `lib/classify.ts`; `ls "$BLOB_DIR"` tiene el archivo de `photo_urls[0]` (`obs__<uuid>.jpg`, con un UUID aleatorio de la foto, no el id de la observación).
- **Idempotencia.** Repite el mismo comando con la misma foto. `paso4_url` enfoca el mismo uuid y la tabla no gana filas.
- **Árbol fuente.** Con una foto muy infestada (`mezquite-severo.jpg`), `paso3_resultado` incluye "ÁRBOL FUENTE POTENCIAL" y "CONANP".

## Gotchas

- La clasificación es OpenAI real: tarda 5–20 s (OpenAI tiene un plazo de 20 s; en producción la función se corta a los 30 s, aquí no: revisa `ms` en `drive.json`) y el nivel puede variar entre corridas; prueba el contrato (pasos, fila, foto), no un nivel exacto, salvo en casos claros (acacia sin heno → 0).
- El GPS simulado cae siempre en Tula, así que los pines se enciman: publica el segundo con `--gps=20.4836,-99.2163` (Ixmiquilpan).
- Las fotos del falso Blob son `http://localhost:3919/...`; la CSP de producción solo permite `*.public.blob.vercel-storage.com`, así que en el mapa local la foto del pin no carga. No es un fallo de la app.
- Después de publicar, la página ya no tiene `<main>`: lee `body`.
- Sin `--publish` no se crea ninguna observación, pero cada clasificación deja una fila en `classification_events` y escribe el caché en Redis (60 min).
