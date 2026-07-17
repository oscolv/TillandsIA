import { NextResponse } from "next/server";
import type { z } from "zod";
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
import { NewPlantingSchema } from "@/lib/plantings-schema";
import { normalizeSpecies } from "@/lib/species";
import type { PublicPlanting } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 15;
export const dynamic = "force-dynamic";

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

  const species = normalizeSpecies(payload.species);
  if (!species) {
    return NextResponse.json({ error: "Especie inválida" }, { status: 400 });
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
        species,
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
