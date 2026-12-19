@AGENTS.md

# TillandsIA

**Mapeo ciudadano del heno motita con inteligencia artificial**

App móvil web que permite a cualquier persona fotografiar árboles infestados de heno motita (*Tillandsia recurvata*), clasificar automáticamente el nivel de infestación con IA, y registrar la ubicación GPS. Los registros se muestran en un mapa interactivo público. Sin registro, sin rostros, completamente anónimo.

---

## Niveles de infestación

El modelo GPT-5.4 mini clasifica cada observación (1–3 fotos del mismo árbol, en una sola llamada) en uno de cinco niveles:

| Nivel | Etiqueta | Criterio visual |
|-------|----------|-----------------|
| 0 | Sin infestación | No se observa heno motita en el árbol |
| 1 | Leve | 1–25 % de ramas con heno motita |
| 2 | Moderada | 25–50 % de ramas afectadas |
| 3 | Severa | 50–75 % de ramas afectadas |
| 4 | Muy severa | Más del 75 % de ramas cubiertas |

La respuesta del modelo también incluye: especie de árbol detectada (si es identificable), notas descriptivas, y nivel de confianza (0–1).

---

## Reglas de privacidad

- **Sin registro ni login.** Cero cookies de seguimiento de usuarios.
- **Sin rostros.** Antes de almacenar, el prompt a GPT-5.4 mini verifica si hay rostros humanos; si los detecta, se rechaza la foto con mensaje al usuario.
- **Solo manos, ramas y árboles.** La UI guía al usuario explícitamente.
- **Sin IP en claro ni datos personales.** Del IP solo se guarda `ip_hash` (HMAC con `RATE_LIMIT_SALT`). Nunca lo expongas en la API pública.
- **Sin cuota por persona.** El único tope es el rate limit por IP (30/h, o 200/h con bypass token), que frena bots.

---

## Esquema de base de datos

La fuente de verdad es `lib/db/schema.ts` (Drizzle); las migraciones están en `drizzle/`. Tablas: `observations`, `plantings` (reforestación) y `classification_events`. En `observations`:

- `photo_urls` e `image_hashes` son arreglos paralelos de 1 a 3 fotos del mismo árbol: itera siempre, no asumas una.
- `level` es la etiqueta de la IA; la corrección humana va en `human_level` y `human_review_status`.
- `classifier_version` y `model_version` permiten filtrar el dataset por iteración. Al cambiar el prompt o el modelo, incrementa `CLASSIFIER_VERSION` en `lib/classify.ts`.

---

## Variables de entorno

Lista en `README.md` §Variables de entorno (faltan ahí `RATE_LIMIT_NORMAL` y `RATE_LIMIT_BYPASS`: ver `lib/rate-limit.ts`). Sin `RATE_LIMIT_SALT` (mínimo 16 caracteres) la API responde 500; sin `ADMIN_TOKEN`, `/admin` responde 503.

`vercel env pull .env.local` trae la base de **producción** y deja `OPENAI_API_KEY` vacía porque es sensible: lo que publiques en local con ese archivo llega al mapa público, y `npm run db:migrate` migra producción. Para probar sin tocar producción usa la skill `verify-tillandsia`.

---

## Decisiones arquitectónicas

**¿Por qué sin autenticación?**
El objetivo es máxima participación ciudadana. Cualquier fricción (registro, email) reduce drásticamente las contribuciones. GPT-5.4 mini rechaza rostros e imágenes que no son fotos al clasificar; después, una persona revisa en `/admin/revision`, y lo rechazado sale del mapa.

**¿Por qué GPT-5.4 mini y no un modelo fine-tuned?**
El dataset inicial es pequeño. GPT-5.4 mini con un prompt específico para *Tillandsia recurvata* funciona bien out-of-the-box y ya está validado en producción (CompostaLirio). Se puede migrar a un modelo fine-tuned cuando se acumulen suficientes observaciones etiquetadas.

**¿Por qué Leaflet y no Google Maps?**
Open-source, sin cuotas por uso, fácil integración con Next.js, y suficiente para este caso de uso. Tiles de OpenStreetMap.

**¿Por qué Vercel Blob y no S3?**
Integración nativa con Vercel, latencia baja desde las funciones, URL pública directa sin configuración adicional.

**¿Por qué dos tiers de rate limit (30/h normal, 200/h bypass)?**
30/h frena bots sin estorbar al ciudadano que sube unas fotos al pasar. En jornadas de campo serias (brigadistas, talleres) 30/h se queda corto, así que existe un tier de 200/h que se desbloquea con un token compartido vía `/setup-token?token=XXX`. El bucket sigue clavado al hash del IP — el token desbloquea el tier, no es cheque ilimitado contra OpenAI. Detalles en `README.md` §"Rate limiting y bypass tokens para brigadistas".

**Flujo de una observación:**
1. Usuario toma de 1 a 3 fotos del mismo árbol
2. `POST /api/classify` las sanitiza y las clasifica en una sola llamada a GPT-5.4 mini; si hay un rostro o no es una foto, responde 422 y no guarda la imagen
3. Browser captura coordenadas GPS (lat, lng, accuracy)
4. Usuario ve el resultado y confirma
5. `POST /api/observations` verifica los hashes, lee la clasificación del cache de Redis, sube las fotos a Vercel Blob e inserta la fila en Neon
6. Observación aparece en `/mapa` inmediatamente, con revisión humana pendiente

---

## Contexto del proyecto

- **Especie objetivo:** *Tillandsia recurvata* ("heno motita") — epífita invasora que prolifera sobre mezquite, huizache y otros árboles del Valle del Mezquital, Hidalgo, México.
- **Propósito científico:** Generar un dataset georeferenciado de distribución e intensidad de infestación para apoyar estudios de control y prevención.
- **Audiencia:** Habitantes locales, investigadores, técnicos de campo, estudiantes.
- **Wiki de referencia:** `~/wiki/topics/heno-motita/` — contiene 71 fuentes y 19 artículos compilados sobre la especie.
