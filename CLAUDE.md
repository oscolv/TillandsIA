# TillandsIA

**Mapeo ciudadano del heno motita con inteligencia artificial**

App móvil web que permite a cualquier persona fotografiar árboles infestados de heno motita (*Tillandsia recurvata*), clasificar automáticamente el nivel de infestación con IA, y registrar la ubicación GPS. Los registros se muestran en un mapa interactivo público. Sin registro, sin rostros, completamente anónimo.

---

## Stack técnico

| Capa | Tecnología |
|------|-----------|
| Framework | Next.js 16 App Router (TypeScript, React 19) |
| Despliegue | Vercel (Fluid Compute) |
| Almacenamiento de fotos | Vercel Blob |
| Base de datos | Neon Postgres (Vercel Marketplace) |
| Clasificación IA | GPT-5.4 mini (vision) vía OpenAI API |
| Mapa | Leaflet + React-Leaflet |
| GPS | Browser Geolocation API |
| Cámara | `<input type="file" accept="image/*" capture="environment">` |
| Estilos | Tailwind CSS v4 (CSS-first) + shadcn/ui |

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
- **Sin IP ni datos personales almacenados.** Solo: foto, coordenadas GPS, nivel de infestación, timestamp.
- **Sin cuota por persona.** El único tope es el rate limit por IP (30/h, o 200/h con bypass token), que frena bots.

---

## Esquema de base de datos

La fuente de verdad es `lib/db/schema.ts` (Drizzle); las migraciones están en `drizzle/`. Tablas: `observations`, `plantings` (reforestación) y `classification_events`. En `observations`:

- `photo_urls` e `image_hashes` son arreglos paralelos de 1 a 3 fotos del mismo árbol: itera siempre, no asumas una.
- `level` es la etiqueta de la IA; la corrección humana va en `human_level` y `human_review_status`.
- `classifier_version` y `model_version` permiten filtrar el dataset por iteración. Al cambiar el prompt o el modelo, incrementa `CLASSIFIER_VERSION` en `lib/classify.ts`.

---

## Rutas de la aplicación

| Ruta | Descripción |
|------|-------------|
| `/` | Flujo principal: 1–3 fotos → clasificación → GPS → resultado y confirmación |
| `/mapa` | Mapa público con todos los registros; clic en pin → foto + datos |
| `/api/observations` | `GET` lista paginada; `POST` nueva observación |
| `/api/classify` | `POST` imagen → GPT-5.4 mini Vision → nivel de infestación |
| `/setup-token` | Configura el bypass token de brigadista en `localStorage` |
| `/reforestacion`, `/reforestacion/mapa` | Registro y mapa de árboles plantados (`/api/plantings`) |
| `/sobre` | Información del proyecto |
| `/api/stats` | Estadísticas públicas |
| `/admin/*`, `/api/admin/*` | Revisión humana, reporte y exportación; `proxy.ts` exige `ADMIN_TOKEN` |

---

## Estructura de directorios

- `app/`: páginas y rutas de API (ver tabla anterior)
- `components/`: `UploadFlow.tsx` es el stepper de captura; `components/admin/` es la revisión; `components/ui/` es shadcn
- `lib/classify.ts`: prompt, modelo y `CLASSIFIER_VERSION`
- `lib/db/`: cliente Neon (`index.ts`) y schema Drizzle (`schema.ts`)
- `lib/rate-limit.ts`, `lib/classification-cache.ts`: Upstash Redis
- `lib/sanitize-image.ts`: quita EXIF/GPS con `sharp` antes de clasificar y guardar
- `lib/__tests__/`: pruebas de Vitest (`npm test`)
- `drizzle/`: migraciones; `scripts/`: utilidades de base y exportación

---

## Variables de entorno

```bash
# OpenAI
OPENAI_API_KEY=

# Neon Postgres
DATABASE_URL=

# Vercel Blob
BLOB_READ_WRITE_TOKEN=

# Upstash Redis: rate limit y cache de clasificación (también acepta UPSTASH_REDIS_REST_*)
KV_REST_API_URL=
KV_REST_API_TOKEN=

# Sal del HMAC del IP (mínimo 16 caracteres; sin ella la API responde 500)
RATE_LIMIT_SALT=

# Acceso a /admin (sin ella, /admin responde 503)
ADMIN_TOKEN=

# Bypass tokens para brigadistas (separados por coma). Suben el rate limit
# por IP de 30/h a 200/h. Se distribuyen vía /setup-token?token=XXX.
BYPASS_TOKENS=

# Opcional: límite de tamaño de foto en MB (default: 10)
MAX_PHOTO_MB=10

# Opcional: topes por hora (default: 30 y 200)
RATE_LIMIT_NORMAL=
RATE_LIMIT_BYPASS=
```

`vercel env pull .env.local` trae la base de **producción** y deja `OPENAI_API_KEY` vacía porque es sensible: lo que publiques en local con ese archivo llega al mapa público, y `npm run db:migrate` migra producción. Para probar sin tocar producción usa la skill `verify-tillandsia`.

---

## Comandos de desarrollo

```bash
npm install
vercel env pull .env.local   # requiere vercel CLI y proyecto vinculado
npm run dev                  # http://localhost:3000

# Migraciones de base de datos
npm run db:migrate            # aplica las migraciones pendientes de drizzle/
npm run db:studio             # Drizzle Studio (opcional)
```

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
