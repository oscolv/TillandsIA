import { createHash } from "node:crypto";
import { Redis } from "@upstash/redis";
import type { ClassificationResult } from "./types";

/**
 * Cache puente entre `/api/classify` y `/api/observations`.
 *
 * Razón: el cliente no puede ser autoridad sobre la clasificación. Si
 * `/api/observations` recibiera `level/confidence` directamente del cliente,
 * cualquiera podría falsificar el dataset enviando `level: 4` con cualquier
 * foto. En cambio:
 *
 *   1. `/api/classify` calcula sha256 de cada imagen sanitizada y un
 *      `combinedHash` sobre la concatenación de los hashes en orden de
 *      subida. Guarda `{combinedHash → classification}` en Upstash con TTL
 *      60 min.
 *   2. `/api/observations` recibe los hashes individuales + `combinedHash`
 *      + photos base64. Recalcula cada hash y el combinedHash, los compara,
 *      y lee la classification del cache.
 *
 * Esto ata la classification al conjunto exacto de 1–3 fotos que el modelo
 * vio en ese orden.
 */

// 60 min: en campo, un equipo puede tardar en llenar su hoja o en conseguir
// ubicación con poca señal antes de publicar. `/api/observations` usa el
// mismo plazo como ventana de idempotencia.
export const CLASSIFICATION_TTL_SECONDS = 60 * 60;
const KEY_PREFIX = "tillandsia:classify:";

let _redis: Redis | null = null;

function getRedis(): Redis {
  if (_redis) return _redis;
  const url =
    process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (!url || !token) {
    throw new Error(
      "Upstash Redis no configurado: faltan KV_REST_API_URL/TOKEN (o equivalentes UPSTASH_REDIS_REST_*)",
    );
  }
  _redis = new Redis({ url, token });
  return _redis;
}

/** sha256 hex de un buffer de imagen. */
export function hashImage(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

/**
 * Deriva los hashes individuales (uno por foto) y el combinedHash sobre la
 * concatenación de los hashes en orden de subida. El combinedHash identifica
 * al conjunto completo (1–3 fotos) y se usa como llave del cache de
 * classification.
 *
 * El orden importa: reordenar las fotos en el cliente cambia el combinedHash
 * y rompe la verificación cripto en `/api/observations`.
 */
export function deriveHashes(bufs: Buffer[]): {
  individual: string[];
  combined: string;
} {
  const individual = bufs.map(hashImage);
  const combined = createHash("sha256")
    .update(individual.join(""))
    .digest("hex");
  return { individual, combined };
}

/**
 * La clasificación junto con la versión del clasificador que la produjo. Una
 * clasificación hecha antes de un despliegue que sube CLASSIFIER_VERSION se
 * publica con su versión, no con la del código que la guarda. Las entradas
 * escritas antes de que existiera el campo no lo traen.
 */
export type CachedClassification = ClassificationResult & {
  classifier_version?: string;
};

export async function cacheClassification(
  imageHash: string,
  classification: ClassificationResult,
  classifierVersion: string,
): Promise<void> {
  const redis = getRedis();
  const value: CachedClassification = {
    ...classification,
    classifier_version: classifierVersion,
  };
  await redis.set(`${KEY_PREFIX}${imageHash}`, JSON.stringify(value), {
    ex: CLASSIFICATION_TTL_SECONDS,
  });
}

/**
 * Lee la classification cacheada para un imageHash dado.
 * Devuelve null si no existe o expiró.
 *
 * Upstash auto-deserializa JSON que parece objeto, así que aceptamos ambas formas.
 */
export async function getCachedClassification(
  imageHash: string,
): Promise<CachedClassification | null> {
  const redis = getRedis();
  const value = await redis.get<string | CachedClassification>(
    `${KEY_PREFIX}${imageHash}`,
  );
  if (value === null || value === undefined) return null;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as CachedClassification;
    } catch {
      return null;
    }
  }
  return value;
}
