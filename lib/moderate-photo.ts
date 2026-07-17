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
