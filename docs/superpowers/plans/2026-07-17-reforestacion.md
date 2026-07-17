# Registro de Reforestaciones — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agregar una pestaña de reforestación que registra dónde se plantó un ahuehuete (foto + GPS), con validación de rostros por IA y su propio mapa público.

**Architecture:** Tabla propia `plantings` + rutas propias (`/reforestacion`, `/reforestacion/mapa`, `/api/plantings`), sin tocar el esquema científico de `observations`. Flujo de un solo POST (sin round-trip de clasificación): el cliente comprime la foto y la manda en base64 con las coords; el servidor sanitiza (quita EXIF), hace un chequeo ligero de rostros con GPT-5.4 mini, sube a Vercel Blob e inserta. El mapa es un clon reducido de `ObservationMap` con un pin verde de árbol.

**Tech Stack:** Next.js 16 App Router, TypeScript, React 19, Drizzle + Neon Postgres, Vercel Blob, OpenAI (gpt-5.4-mini vision), Leaflet/React-Leaflet, Zod, Vitest.

## Global Constraints

- Privacidad: nunca guardar IP plano — solo `ip_hash` vía `hashIP(req)`. Sin user agent, sin cookies.
- Toda foto pasa por `sanitizeImage` (quita EXIF/GPS incrustado) antes de subir a Blob.
- Rate limit por `ip_hash` con tiers `normal` (30/h) y `bypass` (200/h) vía `hasValidBypassToken(req)`.
- Rechazar fotos con rostro humano o que no sean fotografías reales (regla de privacidad del proyecto).
- Especie fija `'Ahuehuete'` por ahora (columna extensible, sin selector).
- Idioma de UI y mensajes de error: español.
- Modelo: `gpt-5.4-mini` (constante `MODEL_VERSION` reutilizada desde `lib/classify.ts`).
- Coordenadas: validez global con `validateCoords`; se aceptan fuera del bbox (no se rechazan), igual que `observations`.

---

### Task 1: Esquema `plantings` + migración

**Files:**
- Modify: `lib/db/schema.ts` (agregar tabla al final, antes o después de `classificationEvents`)
- Create: `drizzle/0005_*.sql` (generado por drizzle-kit)

**Interfaces:**
- Produces: `plantings` pgTable; tipos `PlantingRow = typeof plantings.$inferSelect`, `PlantingInsert = typeof plantings.$inferInsert`.

- [ ] **Step 1: Agregar la tabla al schema**

En `lib/db/schema.ts`, después de la definición de `observations` (y sus tipos), agregar:

```ts
/**
 * Una reforestación = 1 foto geo-referenciada de un árbol recién plantado.
 * Concepto distinto de `observations` (infestación): sin nivel, sin
 * clasificación científica, sin moderación humana, sin dataset.
 *
 * Privacidad idéntica a observations: solo `ip_hash` (nunca IP plano),
 * foto sanitizada (EXIF/GPS eliminado) antes de subir a Blob.
 */
export const plantings = pgTable(
  "plantings",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),

    // Geo
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    accuracy: doublePrecision("accuracy"),
    municipality: text("municipality"),

    // Foto (una sola) subida a Vercel Blob
    photoUrl: text("photo_url").notNull(),

    // Especie plantada. Fijo 'Ahuehuete' por ahora; columna extensible.
    species: text("species").notNull().default("Ahuehuete"),

    // Privacidad
    ipHash: text("ip_hash").notNull(),
  },
  (table) => [
    index("plantings_lat_lng_idx").on(table.lat, table.lng),
    index("plantings_created_at_idx").on(table.createdAt.desc()),
  ],
);

export type PlantingRow = typeof plantings.$inferSelect;
export type PlantingInsert = typeof plantings.$inferInsert;
```

- [ ] **Step 2: Generar la migración**

Run: `npm run db:generate`
Expected: crea `drizzle/0005_<nombre>.sql` con `CREATE TABLE "plantings"` y los dos índices, y actualiza `drizzle/meta/`.

- [ ] **Step 3: Verificar el SQL generado**

Run: `ls drizzle/ && grep -c "CREATE TABLE \"plantings\"" drizzle/0005_*.sql`
Expected: imprime `1`. Abrir el `.sql` y confirmar que solo crea `plantings` (no altera `observations`).

- [ ] **Step 4: Aplicar la migración a Neon**

Run: `npm run db:migrate`
Expected: `✓ Migraciones aplicadas`.

- [ ] **Step 5: Commit**

```bash
git add lib/db/schema.ts drizzle/
git commit -m "feat(db): tabla plantings para registro de reforestaciones"
```

---

### Task 2: Tipos compartidos

**Files:**
- Modify: `lib/types.ts` (agregar al final)

**Interfaces:**
- Produces: `NewPlantingPayload`, `PublicPlanting`, `PhotoModeration`.

- [ ] **Step 1: Agregar los tipos**

Al final de `lib/types.ts`:

```ts
/**
 * Payload del cliente para registrar una reforestación.
 * Una sola foto (base64 sin prefijo data:) + coords. El servidor sanitiza,
 * hace chequeo de rostros, sube a Blob e inserta. El cliente NO envía especie
 * ni municipio: los rellena el servidor.
 */
export interface NewPlantingPayload {
  lat: number;
  lng: number;
  accuracy: number | null;
  photoBase64: string;
}

/**
 * Forma pública de una reforestación (GET /api/plantings). Sin `ip_hash`.
 */
export interface PublicPlanting {
  id: string;
  created_at: string;
  lat: number;
  lng: number;
  photo_url: string;
  municipality: string | null;
  species: string;
}

/**
 * Resultado del chequeo ligero de foto para reforestación (solo privacidad).
 * `has_human_face`: hay al menos un rostro humano identificable.
 * `is_photograph`: es una foto real (no ilustración/clipart/render).
 */
export interface PhotoModeration {
  has_human_face: boolean;
  is_photograph: boolean;
}
```

- [ ] **Step 2: Verificar que compila**

Run: `npx tsc --noEmit`
Expected: sin errores nuevos.

- [ ] **Step 3: Commit**

```bash
git add lib/types.ts
git commit -m "feat(types): tipos para reforestaciones y moderación de foto"
```

---

### Task 3: Helper de chequeo de rostros (`lib/moderate-photo.ts`)

**Files:**
- Create: `lib/moderate-photo.ts`
- Test: `lib/__tests__/moderate-photo.test.ts`

**Interfaces:**
- Consumes: `PhotoModeration` (Task 2), `MODEL_VERSION` (de `lib/classify.ts`).
- Produces: `moderatePhoto(buf: Buffer): Promise<PhotoModeration>`, `parseModeration(raw: string): PhotoModeration`.

- [ ] **Step 1: Escribir el test que falla**

`lib/__tests__/moderate-photo.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { parseModeration } from "../moderate-photo";

describe("parseModeration", () => {
  it("parsea una foto válida sin rostro", () => {
    const raw = JSON.stringify({ has_human_face: false, is_photograph: true });
    expect(parseModeration(raw)).toEqual({
      has_human_face: false,
      is_photograph: true,
    });
  });

  it("detecta rostro humano", () => {
    const raw = JSON.stringify({ has_human_face: true, is_photograph: true });
    expect(parseModeration(raw).has_human_face).toBe(true);
  });

  it("coacciona a booleano (defensivo)", () => {
    const raw = JSON.stringify({ has_human_face: 1, is_photograph: 0 });
    const r = parseModeration(raw);
    expect(r.has_human_face).toBe(true);
    expect(r.is_photograph).toBe(false);
  });

  it("lanza si el JSON es inválido", () => {
    expect(() => parseModeration("no-json")).toThrow();
  });
});
```

- [ ] **Step 2: Correr el test para verlo fallar**

Run: `npm test -- moderate-photo`
Expected: FAIL — `Cannot find module '../moderate-photo'`.

- [ ] **Step 3: Implementar `lib/moderate-photo.ts`**

```ts
import OpenAI from "openai";
import { MODEL_VERSION } from "./classify";
import type { PhotoModeration } from "./types";

/**
 * Chequeo ligero de foto para el flujo de reforestación. NO clasifica nada
 * científico — solo verifica las dos reglas de privacidad/calidad del proyecto:
 * ausencia de rostros humanos y que sea una fotografía real.
 *
 * Se mantiene separado de `lib/classify.ts` a propósito: aquel está cargado de
 * lógica de infestación (niveles, versiones, cache) que no aplica aquí.
 */
export const MODERATION_SYSTEM_PROMPT = `Eres un filtro de privacidad para una app ciudadana de reforestación en México. Recibes una fotografía tomada al plantar un árbol (típicamente un ahuehuete recién plantado, con tierra, ramas, manos o herramientas).

Tu única tarea es responder dos cosas:
1. has_human_face: true si la imagen contiene AL MENOS UN rostro humano identificable (cara reconocible). Manos, brazos o siluetas lejanas sin rostro NO cuentan.
2. is_photograph: true si es una fotografía real tomada con cámara; false si es una ilustración, dibujo, clipart, captura de pantalla o render.

No evalúes calidad, encuadre ni si de verdad hay un árbol. Solo esas dos banderas.`;

const MODERATION_JSON_SCHEMA = {
  type: "object" as const,
  additionalProperties: false,
  required: ["has_human_face", "is_photograph"],
  properties: {
    has_human_face: { type: "boolean" },
    is_photograph: { type: "boolean" },
  },
};

let _client: OpenAI | null = null;
function getClient(): OpenAI {
  if (_client) return _client;
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY no está configurada");
  }
  _client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return _client;
}

/**
 * Ejecuta el chequeo sobre una foto sanitizada (Buffer JPEG). No persiste nada.
 */
export async function moderatePhoto(buf: Buffer): Promise<PhotoModeration> {
  const client = getClient();
  const response = await client.chat.completions.create({
    model: MODEL_VERSION,
    messages: [
      { role: "system", content: MODERATION_SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          { type: "text", text: "Analiza esta foto de reforestación." },
          {
            type: "image_url",
            image_url: {
              url: `data:image/jpeg;base64,${buf.toString("base64")}`,
              detail: "low",
            },
          },
        ],
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "moderation",
        schema: MODERATION_JSON_SCHEMA,
        strict: true,
      },
    },
    temperature: 0,
  });

  const raw = response.choices[0]?.message?.content;
  if (!raw) throw new Error("El modelo no devolvió contenido");
  return parseModeration(raw);
}

/**
 * Parser exportado para testing con fixtures (sin tocar la API real).
 */
export function parseModeration(raw: string): PhotoModeration {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Respuesta del modelo no es JSON válido: ${raw.slice(0, 200)}`);
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Respuesta del modelo no es un objeto");
  }
  const o = parsed as Record<string, unknown>;
  return {
    has_human_face: Boolean(o.has_human_face),
    is_photograph: Boolean(o.is_photograph),
  };
}
```

- [ ] **Step 4: Correr el test para verlo pasar**

Run: `npm test -- moderate-photo`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/moderate-photo.ts lib/__tests__/moderate-photo.test.ts
git commit -m "feat(moderate): chequeo ligero de rostros para reforestación"
```

---

### Task 4: `uploadPhoto` con prefijo configurable

**Files:**
- Modify: `lib/blob.ts:6-18` (firma de `uploadPhoto`)

**Interfaces:**
- Produces: `uploadPhoto(buf: Buffer, prefix?: string): Promise<string>` — default `"obs"` (retrocompatible).

- [ ] **Step 1: Modificar la firma**

Reemplazar el cuerpo de `uploadPhoto` en `lib/blob.ts`:

```ts
/**
 * Sube una foto sanitizada a Vercel Blob y devuelve su URL pública.
 * El nombre del blob es un UUID derivado del momento de subida — no usa
 * ningún identificador del usuario. `prefix` agrupa por tipo ("obs" para
 * observaciones de infestación, "plant" para reforestaciones).
 */
export async function uploadPhoto(buf: Buffer, prefix = "obs"): Promise<string> {
  const filename = `${prefix}/${crypto.randomUUID()}.jpg`;
  const result = await put(filename, buf, {
    access: "public",
    contentType: "image/jpeg",
    addRandomSuffix: false, // ya tenemos UUID
    cacheControlMaxAge: 60 * 60 * 24 * 365, // 1 año (las fotos son inmutables)
  });
  return result.url;
}
```

- [ ] **Step 2: Verificar que compila y que los callers existentes siguen válidos**

Run: `npx tsc --noEmit`
Expected: sin errores (los llamados actuales `uploadPhoto(b)` usan el default `"obs"`).

- [ ] **Step 3: Commit**

```bash
git add lib/blob.ts
git commit -m "feat(blob): prefijo configurable en uploadPhoto (obs/plant)"
```

---

### Task 5: API `/api/plantings` (POST + GET)

**Files:**
- Create: `app/api/plantings/route.ts`
- Test: `lib/__tests__/plantings-schema.test.ts`

**Interfaces:**
- Consumes: `plantings` (Task 1), `NewPlantingPayload`/`PublicPlanting` (Task 2), `moderatePhoto` (Task 3), `uploadPhoto` con prefijo (Task 4), y helpers existentes `hashIP`, `checkRateLimit`, `hasValidBypassToken`, `validateCoords`, `sanitizeImage`, `municipalityFor`.
- Produces: `NewPlantingSchema` (Zod, exportado para test), rutas `POST`/`GET`.

- [ ] **Step 1: Escribir el test del schema (falla)**

`lib/__tests__/plantings-schema.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { NewPlantingSchema } from "@/app/api/plantings/route";

describe("NewPlantingSchema", () => {
  const base = { lat: 20.48, lng: -99.22, accuracy: 12, photoBase64: "abc" };

  it("acepta un payload válido", () => {
    expect(NewPlantingSchema.parse(base)).toEqual(base);
  });

  it("acepta accuracy null", () => {
    expect(NewPlantingSchema.parse({ ...base, accuracy: null }).accuracy).toBeNull();
  });

  it("rechaza lat no numérica", () => {
    expect(() => NewPlantingSchema.parse({ ...base, lat: "x" })).toThrow();
  });

  it("rechaza photoBase64 vacío", () => {
    expect(() => NewPlantingSchema.parse({ ...base, photoBase64: "" })).toThrow();
  });
});
```

- [ ] **Step 2: Correr el test para verlo fallar**

Run: `npm test -- plantings-schema`
Expected: FAIL — no existe `@/app/api/plantings/route`.

- [ ] **Step 3: Implementar `app/api/plantings/route.ts`**

```ts
import { NextResponse } from "next/server";
import { z } from "zod";
import { desc } from "drizzle-orm";
import { db, plantings } from "@/lib/db";
import { uploadPhoto } from "@/lib/blob";
import { sanitizeImage, ImageRejectedError } from "@/lib/sanitize-image";
import { moderatePhoto } from "@/lib/moderate-photo";
import { validateCoords } from "@/lib/validate-coords";
import { municipalityFor } from "@/lib/municipalities";
import { hashIP } from "@/lib/hash-ip";
import { checkRateLimit } from "@/lib/rate-limit";
import { hasValidBypassToken } from "@/lib/bypass-token";
import type { PublicPlanting } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 15;
export const dynamic = "force-dynamic";

export const NewPlantingSchema = z.object({
  lat: z.number().finite(),
  lng: z.number().finite(),
  accuracy: z.number().finite().nullable(),
  photoBase64: z.string().min(1),
});

/**
 * POST /api/plantings — registra una reforestación (foto + GPS).
 *
 * Flujo (un solo request, sin round-trip de clasificación):
 *  1. Rate limit por ip_hash.
 *  2. Valida coords (validez global).
 *  3. Decodifica base64 → Buffer.
 *  4. sanitizeImage: quita EXIF/GPS, re-encode, límites anti-bomba.
 *  5. moderatePhoto: rechaza rostros humanos y no-fotografías (422).
 *  6. uploadPhoto(buf, "plant") → Vercel Blob.
 *  7. insert en plantings.
 */
export async function POST(req: Request) {
  let identifier: string;
  try {
    identifier = hashIP(req);
  } catch (err) {
    console.error("hashIP error:", err);
    return NextResponse.json(
      { error: "Configuración del servidor incompleta" },
      { status: 500 },
    );
  }

  const tier = hasValidBypassToken(req) ? "bypass" : "normal";
  const rl = await checkRateLimit(`plant:${identifier}`, tier);
  if (!rl.success) {
    const retryAfter = Math.max(1, Math.ceil((rl.reset - Date.now()) / 1000));
    return NextResponse.json(
      { error: `Límite de ${rl.limit} registros por hora alcanzado.` },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }

  let payload: z.infer<typeof NewPlantingSchema>;
  try {
    payload = NewPlantingSchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      { error: "Payload inválido", details: err instanceof Error ? err.message : String(err) },
      { status: 400 },
    );
  }

  const coordsErr = validateCoords(payload.lat, payload.lng);
  if (coordsErr) {
    return NextResponse.json({ error: coordsErr }, { status: 400 });
  }

  let rawBuf: Buffer;
  try {
    rawBuf = Buffer.from(payload.photoBase64, "base64");
    if (rawBuf.length === 0) throw new Error("buffer vacío");
  } catch {
    return NextResponse.json({ error: "Foto base64 inválida" }, { status: 400 });
  }

  let clean: Buffer;
  try {
    clean = await sanitizeImage(rawBuf);
  } catch (err) {
    if (err instanceof ImageRejectedError) {
      return NextResponse.json({ error: err.userMessage }, { status: 400 });
    }
    console.error("sanitize error:", err);
    return NextResponse.json({ error: "No se pudo procesar la foto." }, { status: 400 });
  }

  let moderation;
  try {
    moderation = await moderatePhoto(clean);
  } catch (err) {
    console.error("moderate error:", err);
    return NextResponse.json(
      { error: "No se pudo validar la foto. Intenta de nuevo." },
      { status: 502 },
    );
  }
  if (moderation.has_human_face) {
    return NextResponse.json(
      { error: "La foto contiene un rostro humano. Toma la foto solo del árbol y el terreno." },
      { status: 422 },
    );
  }
  if (!moderation.is_photograph) {
    return NextResponse.json(
      { error: "La imagen no parece una fotografía real. Toma la foto con tu cámara." },
      { status: 422 },
    );
  }

  let photo_url: string;
  try {
    photo_url = await uploadPhoto(clean, "plant");
  } catch (err) {
    console.error("blob upload error:", err);
    return NextResponse.json(
      { error: "No se pudo guardar la foto. Intenta de nuevo." },
      { status: 500 },
    );
  }

  const municipality = municipalityFor(payload.lat, payload.lng);

  try {
    const [row] = await db
      .insert(plantings)
      .values({
        lat: payload.lat,
        lng: payload.lng,
        accuracy: payload.accuracy,
        photoUrl: photo_url,
        municipality,
        ipHash: identifier,
      })
      .returning({ id: plantings.id, createdAt: plantings.createdAt });

    return NextResponse.json({
      id: row.id,
      created_at: row.createdAt.toISOString(),
      municipality,
    });
  } catch (err) {
    console.error("db insert error:", err);
    return NextResponse.json({ error: "No se pudo guardar el registro." }, { status: 500 });
  }
}

/**
 * GET /api/plantings — lista pública para el mapa.
 *   ?limit=N (1-500, default 200)
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const limit = Math.min(
    500,
    Math.max(1, Number.parseInt(url.searchParams.get("limit") ?? "200", 10)),
  );

  const rows = await db
    .select({
      id: plantings.id,
      createdAt: plantings.createdAt,
      lat: plantings.lat,
      lng: plantings.lng,
      photoUrl: plantings.photoUrl,
      municipality: plantings.municipality,
      species: plantings.species,
    })
    .from(plantings)
    .orderBy(desc(plantings.createdAt))
    .limit(limit);

  const result: PublicPlanting[] = rows.map((r) => ({
    id: r.id,
    created_at: r.createdAt.toISOString(),
    lat: r.lat,
    lng: r.lng,
    photo_url: r.photoUrl,
    municipality: r.municipality,
    species: r.species,
  }));

  return NextResponse.json(
    { plantings: result, count: result.length },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
  );
}
```

- [ ] **Step 4: Correr el test para verlo pasar**

Run: `npm test -- plantings-schema`
Expected: PASS (4 tests).

- [ ] **Step 5: Verificar que compila**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 6: Commit**

```bash
git add app/api/plantings/route.ts lib/__tests__/plantings-schema.test.ts
git commit -m "feat(api): endpoint /api/plantings (POST registro + GET lista)"
```

---

### Task 6: Flujo de captura `PlantingFlow` + página `/reforestacion`

**Files:**
- Create: `components/PlantingFlow.tsx`
- Create: `app/reforestacion/page.tsx`

**Interfaces:**
- Consumes: `NewPlantingPayload` (Task 2), endpoint POST (Task 5), componentes existentes `CameraCapture` (`onCapture: (file, previewUrl) => void`), `LocationCapture` (`onLocate: (coords: Coords) => void`), `compressImage`, `fetchWithRetry`, `getBypassTokenHeader`, `Button`, `toast`.
- Produces: default export `PlantingFlow`; página server `/reforestacion`.

- [ ] **Step 1: Implementar `components/PlantingFlow.tsx`**

Stepper reducido (una sola foto, sin paso de resultado):

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CameraCapture } from "./CameraCapture";
import { LocationCapture, type Coords } from "./LocationCapture";
import { compressImage } from "@/lib/compress-image";
import { fetchWithRetry } from "@/lib/fetch-with-retry";
import { getBypassTokenHeader } from "@/lib/bypass-token-client";
import { Loader2, MapPin, Camera, CheckCircle2, Trees } from "lucide-react";

type Step = "photo" | "location" | "submitting" | "done";

/** Lee un Blob a base64 sin el prefijo `data:`. */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result);
      const comma = s.indexOf(",");
      resolve(comma >= 0 ? s.slice(comma + 1) : s);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function PlantingFlow() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("photo");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  function onCapture(f: File, url: string) {
    setFile(f);
    setPreviewUrl(url);
    setStep("location");
  }

  async function onLocate(coords: Coords) {
    if (!file) return;
    setStep("submitting");
    try {
      const compressed = await compressImage(file);
      const photoBase64 = await blobToBase64(compressed.blob);
      const res = await fetchWithRetry("/api/plantings", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getBypassTokenHeader() },
        body: JSON.stringify({
          lat: coords.lat,
          lng: coords.lng,
          accuracy: coords.accuracy,
          photoBase64,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "No se pudo guardar el registro.");
      }
      const data = await res.json();
      setStep("done");
      // Enfocar el pin recién publicado en el mapa.
      setTimeout(() => router.push(`/reforestacion/mapa?focus=${data.id}`), 1600);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al guardar.");
      setStep("photo");
    }
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-6 px-4 py-8">
      <header className="flex items-center gap-2">
        <Trees className="h-6 w-6 text-[color:var(--mezquite-oscuro)]" aria-hidden="true" />
        <h1 className="font-display text-xl font-semibold text-[color:var(--tinta)]">
          Registrar reforestación
        </h1>
      </header>

      {step === "photo" && (
        <section className="flex flex-col gap-3">
          <p className="text-sm text-[color:var(--corteza)]">
            Toma una foto del ahuehuete recién plantado. Sin rostros: solo el árbol y el terreno.
          </p>
          <CameraCapture onCapture={onCapture} />
        </section>
      )}

      {step === "location" && (
        <section className="flex flex-col gap-3">
          {previewUrl && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={previewUrl}
              alt="Árbol plantado"
              className="w-full rounded border border-[color:var(--caliza)]"
            />
          )}
          <p className="flex items-center gap-1.5 text-sm text-[color:var(--corteza)]">
            <MapPin className="h-4 w-4" aria-hidden="true" />
            Confirma la ubicación donde plantaste el árbol.
          </p>
          <LocationCapture onLocate={onLocate} />
          <Button variant="ghost" onClick={() => setStep("photo")}>
            <Camera className="mr-1.5 h-4 w-4" aria-hidden="true" />
            Volver a tomar la foto
          </Button>
        </section>
      )}

      {step === "submitting" && (
        <section className="flex flex-col items-center gap-3 py-10 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-[color:var(--mezquite-oscuro)]" aria-hidden="true" />
          <p className="text-sm text-[color:var(--corteza)]">Guardando el registro…</p>
        </section>
      )}

      {step === "done" && (
        <section className="flex flex-col items-center gap-3 py-10 text-center">
          <CheckCircle2 className="h-10 w-10 text-[color:var(--mezquite-oscuro)]" aria-hidden="true" />
          <p className="text-base font-medium text-[color:var(--tinta)]">
            ¡Reforestación registrada!
          </p>
          <p className="text-sm text-[color:var(--corteza)]">Abriendo el mapa…</p>
        </section>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Implementar `app/reforestacion/page.tsx`**

```tsx
import { SiteHeader } from "@/components/SiteHeader";
import { PlantingFlow } from "@/components/PlantingFlow";

export const metadata = {
  title: "Registrar reforestación · TillandsIA",
  description: "Registra con foto y GPS dónde plantaste un ahuehuete.",
};

export default function ReforestacionPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1">
        <PlantingFlow />
      </main>
    </div>
  );
}
```

- [ ] **Step 3: Verificar que compila y linta**

Run: `npx tsc --noEmit && npm run lint`
Expected: sin errores.

- [ ] **Step 4: Commit**

```bash
git add components/PlantingFlow.tsx app/reforestacion/page.tsx
git commit -m "feat(reforestacion): flujo de captura foto + GPS"
```

---

### Task 7: Mapa `PlantingMap` + página `/reforestacion/mapa`

**Files:**
- Create: `components/PlantingMap.tsx`
- Create: `app/reforestacion/mapa/page.tsx`

**Interfaces:**
- Consumes: `PublicPlanting` (Task 2), endpoint GET (Task 5), `VALLE_BBOX` (`lib/validate-coords`), `Skeleton`.
- Produces: `PlantingMap({ focusId }: { focusId?: string | null })`.

- [ ] **Step 1: Implementar `components/PlantingMap.tsx`**

Clon reducido de `ObservationMap` — un solo pin verde con ícono de árbol, sin filtros:

```tsx
"use client";

import { useEffect, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Skeleton } from "@/components/ui/skeleton";
import type { PublicPlanting } from "@/lib/types";
import { VALLE_BBOX } from "@/lib/validate-coords";

const DEFAULT_CENTER: [number, number] = [20.48, -99.22];
const DEFAULT_ZOOM = 10;
const FOCUS_ZOOM = 16;
const TREE_COLOR = "#166534"; // verde ahuehuete

/**
 * Pin en forma de gota con un ícono de árbol adentro. Verde único (no hay
 * escala de severidad en reforestación).
 */
const treeIcon: L.DivIcon = L.divIcon({
  html: `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 42" width="32" height="42" aria-label="Árbol plantado">
      <path d="M16 0 C 7 0 0 7 0 16 C 0 28 16 42 16 42 C 16 42 32 28 32 16 C 32 7 25 0 16 0 Z"
        fill="${TREE_COLOR}" stroke="#fff" stroke-width="2" />
      <circle cx="16" cy="16" r="9" fill="#fff" />
      <path d="M16 10 l4 5 h-2.4 l2.4 3 h-8 l2.4 -3 H12 z" fill="${TREE_COLOR}" />
      <rect x="15.2" y="18" width="1.6" height="3" fill="${TREE_COLOR}" />
    </svg>`,
  className: "planting-pin",
  iconSize: [32, 42],
  iconAnchor: [16, 42],
  popupAnchor: [0, -36],
});

function FitView({
  items,
  focusId,
}: {
  items: PublicPlanting[];
  focusId?: string | null;
}) {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    if (focusId) {
      const target = items.find((p) => p.id === focusId);
      if (target) {
        map.flyTo([target.lat, target.lng], FOCUS_ZOOM, { duration: 0.8 });
        done.current = true;
        return;
      }
    }
    const bounds = L.latLngBounds(
      [VALLE_BBOX.latMin, VALLE_BBOX.lngMin],
      [VALLE_BBOX.latMax, VALLE_BBOX.lngMax],
    );
    map.fitBounds(bounds, { padding: [20, 20] });
    done.current = true;
  }, [items, focusId, map]);
  return null;
}

export function PlantingMap({ focusId }: { focusId?: string | null }) {
  const [items, setItems] = useState<PublicPlanting[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const markerRefs = useRef<Map<string, L.Marker>>(new Map());

  useEffect(() => {
    let cancelled = false;
    fetch("/api/plantings?limit=500")
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setItems(data.plantings ?? []);
      })
      .catch(() => {
        if (!cancelled) setError("No se pudieron cargar las reforestaciones.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!focusId || !items) return;
    const marker = markerRefs.current.get(focusId);
    if (!marker) return;
    const t = setTimeout(() => marker.openPopup(), 900);
    return () => clearTimeout(t);
  }, [focusId, items]);

  if (error) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-destructive">
        {error}
      </div>
    );
  }
  if (items === null) {
    return <Skeleton className="h-full w-full rounded-none" />;
  }

  return (
    <MapContainer center={DEFAULT_CENTER} zoom={DEFAULT_ZOOM} scrollWheelZoom className="h-full w-full">
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        maxZoom={19}
      />
      <FitView items={items} focusId={focusId} />
      {items.map((p) => (
        <Marker
          key={p.id}
          position={[p.lat, p.lng]}
          icon={treeIcon}
          ref={(ref) => {
            if (ref) markerRefs.current.set(p.id, ref);
            else markerRefs.current.delete(p.id);
          }}
        >
          <Popup minWidth={220}>
            <div className="flex flex-col gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.photo_url}
                alt="Árbol plantado"
                className="w-full rounded"
                loading="lazy"
              />
              <div className="text-xs">
                <strong>{p.species}</strong>
              </div>
              {p.municipality && (
                <div className="text-xs text-muted-foreground">{p.municipality}</div>
              )}
              <div className="text-xs text-muted-foreground">
                {new Date(p.created_at).toLocaleDateString("es-MX", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </div>
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
```

- [ ] **Step 2: Implementar `app/reforestacion/mapa/page.tsx`**

Espejo reducido de `app/mapa/page.tsx` (sin panel de filtros):

```tsx
"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Camera } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";

const PlantingMap = dynamic(
  () => import("@/components/PlantingMap").then((m) => m.PlantingMap),
  { ssr: false, loading: () => <Skeleton className="h-full w-full" /> },
);

export default function ReforestacionMapaPage() {
  const [focusId, setFocusId] = useState<string | null>(null);
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    setFocusId(sp.get("focus"));
  }, []);

  return (
    <div className="flex h-screen flex-col">
      <SiteHeader>
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <span className="badge-science !mb-0 !pb-0 !border-b-0">
            Mapa de reforestaciones
          </span>
        </div>
      </SiteHeader>

      <div className="relative flex-1">
        <PlantingMap focusId={focusId} />
        <Link
          href="/reforestacion"
          aria-label="Registrar una reforestación"
          className="fab-mapear sm:hidden"
        >
          <Camera className="h-5 w-5" aria-hidden="true" />
          <span>Plantar árbol</span>
        </Link>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Verificar que compila y linta**

Run: `npx tsc --noEmit && npm run lint`
Expected: sin errores.

- [ ] **Step 4: Commit**

```bash
git add components/PlantingMap.tsx app/reforestacion/mapa/page.tsx
git commit -m "feat(reforestacion): mapa público de ahuehuetes plantados"
```

---

### Task 8: Enlaces de navegación

**Files:**
- Modify: `components/SiteHeader.tsx` (lista `<ul>` desktop, tras el `<li>` de "Mapa")
- Modify: `components/MobileNavMenu.tsx` (lista del panel, tras el `<li>` de "Mapa público")

**Interfaces:**
- Consumes: rutas `/reforestacion/mapa` (Task 7).

- [ ] **Step 1: Enlace en `SiteHeader.tsx` (desktop)**

Después del `<li>` que contiene `<Link href="/mapa" className="nav-link">Mapa</Link>`, agregar:

```tsx
            <li>
              <Link href="/reforestacion/mapa" className="nav-link">
                Reforestación
              </Link>
            </li>
```

- [ ] **Step 2: Enlace en `MobileNavMenu.tsx`**

Después del `<li>` que contiene `<Link href="/mapa" ...>Mapa público</Link>`, agregar (mismas clases que los hermanos):

```tsx
            <li>
              <Link
                href="/reforestacion/mapa"
                onClick={close}
                className="flex min-h-[52px] items-center font-mono text-[0.78rem] font-medium uppercase tracking-[0.08em] text-[color:var(--tinta)] no-underline"
              >
                Reforestación
              </Link>
            </li>
```

- [ ] **Step 3: Verificar que compila y linta**

Run: `npx tsc --noEmit && npm run lint`
Expected: sin errores.

- [ ] **Step 4: Commit**

```bash
git add components/SiteHeader.tsx components/MobileNavMenu.tsx
git commit -m "feat(nav): enlace a Reforestación en header y menú móvil"
```

---

### Task 9: Verificación end-to-end y build

**Files:** (ninguno nuevo — verificación)

- [ ] **Step 1: Suite de tests completa**

Run: `npm test`
Expected: todos los tests pasan (incluidos `moderate-photo` y `plantings-schema`).

- [ ] **Step 2: Build de producción**

Run: `npm run build`
Expected: build exitoso; aparecen las rutas `/reforestacion` y `/reforestacion/mapa` y `/api/plantings` en el output.

- [ ] **Step 3: Prueba manual en dev**

Run: `npm run dev`, luego en el navegador:
1. Ir a `/reforestacion`, tomar/subir una foto de un árbol (sin rostro), confirmar GPS.
2. Verificar que redirige a `/reforestacion/mapa?focus=<id>` y el pin verde aparece con popup abierto (foto + fecha + municipio).
3. Repetir con una foto que contenga un rostro → debe rechazarse con mensaje (422).
4. Confirmar que `/mapa` (infestación) sigue intacto.

- [ ] **Step 4: Commit final (si hubo ajustes) y deploy**

```bash
git push origin main
```

Deploy a Vercel: `vercel --prod` (o dejar que el push a `main` dispare el deploy automático si el proyecto está enlazado). Confirmar en el dashboard que las nuevas rutas responden en producción y que la migración `plantings` ya está aplicada en Neon (Task 1 Step 4 la aplicó; en producción usa el mismo `DATABASE_URL`).

---

## Self-Review

**Spec coverage:**
- §1 esquema `plantings` → Task 1 ✓
- §2 rutas (`/reforestacion`, `/reforestacion/mapa`, POST/GET `/api/plantings`) → Tasks 5, 6, 7 ✓
- §3 flujo de un solo POST + sanitize + face check → Task 5 (server) + Task 6 (client) ✓
- §4 chequeo de rostros (`moderate-photo`) → Task 3 ✓
- §5 mapa `PlantingMap` pin verde → Task 7 ✓
- §6 reutilización + `uploadPhoto` prefijo + enlaces nav + tipos → Tasks 2, 4, 8 ✓
- §7 testing → Tasks 3, 5, 9 ✓
- §8 YAGNI (sin seguimiento, sin brigada, sin filtros) → respetado ✓

**Type consistency:** `moderatePhoto`/`parseModeration` (Task 3) ↔ `PhotoModeration` (Task 2) ✓. `NewPlantingSchema` shape ↔ `NewPlantingPayload` ✓. `PublicPlanting` producido en GET (Task 5) ↔ consumido en `PlantingMap` (Task 7) ✓. `uploadPhoto(clean, "plant")` ↔ firma con `prefix` (Task 4) ✓. `plantings` columnas (`photoUrl`, `species`, `municipality`, `ipHash`) ↔ insert en Task 5 ✓.

**Placeholder scan:** sin TBD/TODO; todo el código está completo.
