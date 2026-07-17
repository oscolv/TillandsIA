# Diseño: Registro de reforestaciones (ahuehuetes)

**Fecha:** 2026-07-17
**Estado:** Aprobado (pendiente de review del usuario)

## Contexto

TillandsIA mapea infestación de *Tillandsia recurvata* (foto + GPS + clasificación IA
de nivel 0–4 + moderación humana + dataset de entrenamiento). Se necesita una
funcionalidad nueva y conceptualmente distinta: **registrar reforestaciones**
—dónde se plantó un ahuehuete— con foto y GPS, en una pestaña con su propio mapa.

Reforestación NO tiene "nivel de infestación", ni moderación humana, ni dataset
científico. Por eso vive en su propia tabla y sus propias rutas, sin contaminar el
esquema de `observations`.

## Decisiones tomadas (brainstorming)

1. **Datos por planta:** foto + GPS (mínimo). Especie fija `'Ahuehuete'` por ahora.
2. **Validación IA:** solo chequeo de rostros (regla de privacidad). Sin clasificación.
3. **Mapa:** pestaña separada, no toggle sobre el mapa de infestación.
4. **Zona:** dentro del Valle del Mezquital. Se reutiliza la validación de coords existente.
5. **Arquitectura:** tabla propia `plantings` + rutas propias (Opción A).

## 1. Esquema de datos

Nueva tabla `plantings` (migración Drizzle `0005_plantings`). No se toca `observations`.

```
plantings
  id           uuid pk          default gen_random_uuid()
  created_at   timestamptz      not null default now()
  lat          double precision not null
  lng          double precision not null
  accuracy     double precision                       -- precisión GPS en metros
  photo_url    text             not null              -- URL pública de Vercel Blob
  municipality text                                   -- derivado de coords (municipalityFor)
  species      text             not null default 'Ahuehuete'
  ip_hash      text             not null              -- HMAC-SHA-256, misma privacidad
```

Índices: `(lat, lng)` y `(created_at desc)`, igual que `observations`.

Privacidad idéntica a `observations`: solo se guarda `ip_hash` (nunca IP plano),
sin user agent, sin cookies. La foto se sanitiza (EXIF/GPS incrustado eliminado)
antes de subirse.

## 2. Rutas

| Ruta | Descripción |
|------|-------------|
| `/reforestacion` | Flujo de captura: foto → GPS → guardar (mobile-first, espejo de `/`) |
| `/reforestacion/mapa` | Mapa público de ahuehuetes plantados |
| `POST /api/plantings` | Valida coords → rate limit → chequeo rostros → sanitiza → Blob → inserta |
| `GET /api/plantings` | Lista pública paginada para el mapa |

## 3. Flujo de captura

A diferencia del flujo de infestación, **no hay clasificación que mostrar**, así que
no se necesita el round-trip separado a `/api/classify` ni el cache de Redis con
integridad criptográfica. Es un solo POST:

1. Usuario toma foto (reutiliza `CameraCapture` + `compress-image` cliente).
2. Browser captura GPS (reutiliza `LocationCapture`).
3. `POST /api/plantings` con `{ lat, lng, accuracy, photoBase64 }`.
4. Servidor:
   - `validateCoords` (validez global WGS84) — 400 si inválidas.
   - `checkRateLimit` por `ip_hash` (reutiliza tiers 30/h y 200/h con bypass token).
   - `sanitizeImage` (quita EXIF/GPS, re-encode, límites anti-bomba).
   - **Chequeo de rostros** (`moderatePhoto`) — si `has_human_face`, 422 con mensaje al usuario.
   - `municipalityFor(lat, lng)` para derivar municipio (se acepta fuera de bbox
     igual que `observations`, que no rechaza `out_of_bbox`).
   - `uploadPhoto` a Vercel Blob (prefijo `plant/`).
   - `insert` en `plantings`.
   - Responde `{ id }`.
5. Cliente muestra confirmación → el pin aparece en `/reforestacion/mapa`.

Componente nuevo `PlantingFlow.tsx` (stepper reducido: `gallery → location → submitting → done`),
inspirado en `UploadFlow.tsx` pero sin el paso `result`/clasificación. Una sola foto
por registro (no 1–3).

## 4. Chequeo de rostros

Nuevo helper `lib/moderate-photo.ts`: una llamada mínima a GPT-5.4 mini (vision) con
structured output que devuelve solo:

```ts
interface PhotoModeration {
  has_human_face: boolean;
  is_photograph: boolean;   // rechaza ilustraciones/clipart
}
```

No se reutiliza `/api/classify` porque está cargado de lógica científica (niveles,
cache, versiones de modelo/clasificador). Un helper chico y dedicado es más limpio y
no acopla reforestación al pipeline de infestación. Reutiliza el mismo cliente OpenAI
y patrón de prompt/structured-output que `lib/classify.ts`.

Si `has_human_face === true` o `is_photograph === false` → `POST /api/plantings`
responde 422 con mensaje claro ("La foto contiene un rostro / no parece una foto real").

## 5. Mapa

Componente nuevo `PlantingMap.tsx` (clon reducido de `ObservationMap.tsx`):

- Pin único verde con ícono de árbol (no número de nivel). Un solo estilo — no hay semáforo.
- Encuadre inicial: bbox del Valle del Mezquital (reutiliza `VALLE_BBOX`).
- Soporta `?focus=<id>` para `flyTo` al pin recién publicado (mismo patrón que el mapa actual).
- Popup: foto + fecha + municipio + especie.
- Sin filtros de nivel ni municipio (se pueden agregar después; YAGNI ahora).

Página `/reforestacion/mapa/page.tsx` espejo reducido de `app/mapa/page.tsx`:
`SiteHeader`, carga dinámica de `PlantingMap` (ssr:false), FAB "Plantar árbol" → `/reforestacion`.

## 6. Reutilización y cambios en código existente

**Se reutiliza tal cual:** `CameraCapture`, `LocationCapture`, `compress-image`,
`sanitize-image`, `rate-limit`, `hash-ip`, `validate-coords`, `municipalities`,
`SiteHeader`, `MobileNavMenu`, cliente OpenAI.

**Cambios menores en código existente:**
- `lib/blob.ts` — `uploadPhoto` fija el prefijo `obs/`. Agregar parámetro opcional
  de prefijo (`uploadPhoto(buf, prefix = "obs")`) para poder subir a `plant/`.
- `components/SiteHeader.tsx` y `components/MobileNavMenu.tsx` — agregar enlace
  "Reforestación" apuntando a `/reforestacion/mapa`.

**Tipos nuevos** en `lib/types.ts`:
```ts
export interface NewPlantingPayload { lat: number; lng: number; accuracy: number | null; photoBase64: string; }
export interface PublicPlanting { id: string; created_at: string; lat: number; lng: number; photo_url: string; municipality: string | null; species: string; }
export interface PhotoModeration { has_human_face: boolean; is_photograph: boolean; }
```

## 7. Testing

- Unit: validación del payload (Zod) en `POST /api/plantings`; `moderate-photo` con
  mock del cliente OpenAI (rostro → rechaza; foto válida → pasa).
- Reutiliza el patrón de tests existente en `lib/__tests__`.
- Verificación manual en campo mañana: subir una foto de prueba y confirmar que aparece
  el pin en `/reforestacion/mapa`.

## 8. Fuera de alcance (YAGNI)

- Seguimiento de supervivencia del árbol en el tiempo.
- Registro de plantador/brigada (rompería anonimato).
- Múltiples especies con selector (se deja `species` extensible pero fijo por ahora).
- Filtros en el mapa de reforestación.
- Moderación humana / dataset de entrenamiento.
```
