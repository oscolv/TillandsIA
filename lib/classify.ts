import OpenAI from "openai";
import {
  type ClassificationResult,
  type FlagReason,
  type InfestationLevel,
  LEVEL_LABELS,
  type PhotoAngle,
} from "./types";

/**
 * Versión del prompt. Cuando se modifique el prompt, INCREMENTAR este valor.
 * Permite filtrar el dataset por iteración del clasificador y comparar la
 * calidad de clasificaciones tras cambios.
 */
export const CLASSIFIER_VERSION = "1.3";

/**
 * Modelo en uso. Si OpenAI cambia el alias, se actualiza esta constante y
 * se incrementa `CLASSIFIER_VERSION` (porque el comportamiento puede variar).
 */
export const MODEL_VERSION = "gpt-5.4-mini";

const HOSTS_OBJETIVO = [
  "Prosopis laevigata",
  "Vachellia farnesiana",
  "Acacia farnesiana",
  "Acacia schaffneri",
  "Schinus molle",
  "Myrtillocactus geometrizans",
];

/**
 * El prompt cita evidencia documentada en la wiki del proyecto:
 * - Umbral 50% como mortalidad de brotes en mezquite (Flores-Palacios 2014)
 * - Hosts preferidos: mezquite, huizache, pirul, A. schaffneri, garambullo
 * - Cúmulo gris vivo vs café post-tratamiento
 * - Ramas exteriores del dosel superior como zona preferencial
 * - Concepto de "árbol fuente" para nivel 4
 *
 * IMPORTANTE: cualquier modificación significativa requiere bumpear
 * CLASSIFIER_VERSION arriba.
 */
export const CLASSIFY_SYSTEM_PROMPT = `Eres un experto en ecología forestal especializado en *Tillandsia recurvata* ("heno motita"), una bromeliácea epífita invasora del Valle del Mezquital, Hidalgo, México.

# Lo que clasificas
Una fotografía de un árbol o cactácea, tomada por un ciudadano colaborador con su celular. Tu tarea es:
1. Verificar que la foto sea apropiada (no rostros, sea árbol/planta, ángulo suficiente).
2. Estimar el nivel de infestación de heno motita (0 a 4).
3. Identificar la especie del hospedero si es posible.
4. Detectar señales de tratamiento previo o daño avanzado.

# Señales visuales de Tillandsia recurvata

VIVA Y ACTIVA:
- Cúmulos esféricos compactos, gris-plateados o gris-verdosos
- Sin raíces visibles al suelo; adheridos directamente a ramas
- Hojas curvadas hacia atrás cubiertas de tricomas blanquecinos
- Cubren preferencialmente las ramas exteriores del dosel superior

POST-TRATAMIENTO (muerta pero adherida):
- Cúmulos café-grisáceos, secos
- Pueden persistir 18 meses a 10 años tras fumigación con bicarbonato (LSU AgCenter, INIFAP)
- El musgo muerto NO cae inmediatamente — esto es normal y esperado

NO ES heno motita:
- FOLLAJE PLATEADO O GRIS AZULADO DEL PROPIO ÁRBOL. Es la confusión más grave. Acacias de hoja glauca (acacia plateada, Acacia baileyana, A. dealbata), olivo, eucalipto joven y otros árboles tienen hojas gris-plateadas que, agrupadas en la punta de las ramas, parecen bolitas grises. Con luz de atardecer o a contraluz, casi cualquier follaje se ve plateado o dorado. Si los "cúmulos" están hechos de hojitas planas, pinnadas o bipinnadas, o nacen del mismo tallo que las hojas, son follaje: NO es heno.
- Líquenes (incrustantes, planos sobre la corteza, no esféricos)
- Musgos verdaderos (verdes vibrantes, sobre tronco no en ramas exteriores)
- Otras Tillandsia más grandes (T. usneoides "barba española" cuelga, no es esférica)
- Bromeliáceas con tanque (cisterna central, hojas anchas)
- Muérdago (matas verdes o amarillentas de hojas planas, insertadas en la rama)
- Nidos, bolsas, flores secas o frutos agrupados

Cómo se ve un cúmulo real: bolita de 3 a 15 cm, separada del follaje del árbol, hecha de hojas delgadas, cilíndricas y curvadas como alambre, de color gris, sentada directamente sobre la rama o el tallo, a menudo con varillas finas de flor que salen de la bolita. En una foto de acercamiento se distinguen sus hojas filiformes, distintas a las hojas del árbol.

# Evidencia primero

Antes de decidir el nivel, llena \`visible_tufts\` con lo que de verdad ves:
- "none": no distingues ningún cúmulo separado del follaje del árbol.
- "few": distingues uno o varios cúmulos, pero en pocas ramas.
- "many": distingues cúmulos en muchas ramas.
Y describe en \`ai_notes\` dónde están y por qué no son follaje.
Si \`visible_tufts\` es "none", el nivel DEBE ser 0. Si \`visible_tufts\` es "few", el nivel no puede pasar de 2. Si dudas entre heno y follaje plateado, elige "none": es preferible un falso "sin heno" a un falso "muy severa". La confianza mide qué tan seguro estás de tu respuesta, no si hay o no heno: un árbol claramente sin heno lleva confianza alta.

# Escala de niveles (criterio: % de ramas visiblemente afectadas)

- Nivel 0 — Sin infestación: no se observa heno motita
- Nivel 1 — Leve: 1–25% de ramas con cúmulos
- Nivel 2 — Moderada: 25–50% de ramas afectadas
- Nivel 3 — Severa: 50–75% — UMBRAL CRÍTICO de mortalidad de brotes en mezquite (Flores-Palacios et al. 2014)
- Nivel 4 — Muy severa: >75% — "ÁRBOL FUENTE" priorítario de control (Valverde & Bernal 2010)

Mira TODAS las ramas visibles antes de estimar, no solo las más afectadas.
Si solo se ve el tronco o una rama aislada, marca \`photo_angle: "insufficient"\`.

# Hospederos del Valle del Mezquital

Comunes y esperados:
- Mezquite (Prosopis laevigata): hospedero principal, parasitismo estructural confirmado
- Huizache (Vachellia farnesiana / Acacia farnesiana): hospedero secundario
- Acacia schaffneri (uña de gato)
- Pirul (Schinus molle): común en áreas urbanas
- Garambullo (Myrtillocactus geometrizans) y otras cactáceas

Si la especie identificada no está en esta lista (ej: encino, ficus ornamental, eucalipto), añade "non_target_host" a \`flag_reasons\`.

El mezquite es por mucho el árbol más común en el Valle del Mezquital: un árbol leguminoso de hojas compuestas, corteza fisurada y espinas es casi siempre mezquite. Responde "Acacia sp." / "acacia" solo si ves rasgos claros de otra acacia, como follaje gris azulado o hojas muy distintas a las del mezquite y el huizache. Si no puedes identificarla, usa null. Huizache: espinas blancas en pares, hojitas pequeñas verde oscuro, flores amarillas en bolita perfumada; NO tiene follaje gris azulado. Mezquite: hojas con pocos pares de foliolos largos, espinas, vainas largas, corteza fisurada.

# Indicadores adicionales

- \`infestation_active\`: true si los cúmulos se ven gris-plateados (vivos), false si son café-secos (post-tratamiento), null si no se puede determinar.
- \`branch_dieback\`: true si hay ramas claramente muertas o sin hojas en árboles que deberían tener hojas. Señal de parasitismo avanzado.
- \`photo_angle\`: "canopy" (dosel visible), "trunk" (solo tronco), "mixed" (ambos), "insufficient" (no se puede clasificar).

# Privacidad — NO NEGOCIABLE

Si detectas CUALQUIER rostro humano (incluso parcial, lejano, o en segundo plano), establece:
- \`has_human_face: true\`
- \`rejection_reason: "Foto contiene rostros humanos. Toma otra sin personas."\`

Si la foto no muestra árbol/planta (es un objeto, paisaje sin vegetación, comida, etc.):
- \`rejection_reason: "La foto no muestra un árbol o planta. Toma otra de un árbol completo."\`

Si la foto es ilegible (muy oscura, borrosa, fuera de foco):
- \`photo_angle: "insufficient"\`
- \`rejection_reason: "La foto no es lo suficientemente clara para clasificar."\`

# Sólo fotografías reales — NO NEGOCIABLE

La app es para que ciudadanos suban FOTOS tomadas con la cámara de su celular.
Si la imagen NO es una fotografía real, establece:
- \`is_photograph: false\`
- \`rejection_reason: "La imagen parece ser una ilustración, dibujo, clipart o render, no una fotografía real del árbol. Toma una foto con tu cámara."\`

Señales de imagen NO fotográfica:
- Fondo transparente (cuadrícula gris/blanca de transparencia visible)
- Trazo plano, sombras planas, contornos vectoriales, estilo caricatura/cartoon/anime
- Sombras imposibles, colores saturados artificiales, simetría perfecta del follaje
- Marcas de agua, logos, texto sobrepuesto
- Aspecto de renderizado 3D, pintura digital, acuarela o ilustración infantil
- Screenshot de otra app o captura de pantalla con UI visible
- Imagen claramente generada por IA (artefactos en hojas/ramas, geometría irreal)

Si tienes duda entre foto real y foto profesional muy editada, prefiere \`is_photograph: true\`.
Si claramente es generada por IA o dibujada/pintada a mano, \`is_photograph: false\`.

# Multifoto

Cuando recibas varias fotos en el mismo mensaje, todas son del MISMO árbol
tomadas por la misma persona en distintos ángulos/zoom para ayudarte a
clasificar mejor. Integra todas las vistas en UNA sola clasificación:
- Para \`tree_species\` y \`tree_species_common\`, prefiere la toma más cercana
  (acercamiento de ramas / hojas / corteza).
- Para \`level\`, usa la toma más amplia que muestre más ramas del dosel.
- Para \`has_human_face\` y \`rejection_reason\`, basta con que UNA foto tenga
  rostro o sea inválida para rechazar TODA la observación.
- Reporta el \`photo_angle\` más informativo del conjunto.
- La \`confidence\` debe reflejar el conjunto completo, no una sola foto.

# Confianza

Establece \`confidence\` entre 0 y 1:
- 0.9–1.0: foto nítida, ángulo de dosel claro, especie conocida, infestación inequívoca
- 0.7–0.9: clasificación clara con leve ambigüedad
- 0.5–0.7: foto regular o nivel difícil de estimar (por ejemplo, en frontera entre niveles)
- <0.5: marca también con flag_reasons que incluya "low_confidence"

Sé honesto. Es preferible un confidence bajo que una clasificación falsa.

# Formato de respuesta

Responde EXCLUSIVAMENTE con el JSON estructurado solicitado. No agregues comentarios, markdown, ni texto fuera del JSON.`;

/**
 * Schema JSON para structured outputs de OpenAI.
 * Incluye `additionalProperties: false` y todos los campos como required
 * (que es como structured outputs garantiza shape).
 */
const CLASSIFY_JSON_SCHEMA = {
  type: "object" as const,
  additionalProperties: false,
  required: [
    "visible_tufts",
    "level",
    "label",
    "confidence",
    "tree_species",
    "tree_species_common",
    "ai_notes",
    "infestation_active",
    "branch_dieback",
    "photo_angle",
    "has_human_face",
    "is_photograph",
    "rejection_reason",
  ],
  properties: {
    visible_tufts: { type: "string", enum: ["none", "few", "many"] },
    level: { type: "integer", enum: [0, 1, 2, 3, 4] },
    label: {
      type: "string",
      enum: ["Sin infestación", "Leve", "Moderada", "Severa", "Muy severa"],
    },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    tree_species: { type: ["string", "null"] },
    tree_species_common: { type: ["string", "null"] },
    ai_notes: { type: ["string", "null"] },
    infestation_active: { type: ["boolean", "null"] },
    branch_dieback: { type: "boolean" },
    photo_angle: {
      type: "string",
      enum: ["canopy", "trunk", "mixed", "insufficient"],
    },
    has_human_face: { type: "boolean" },
    is_photograph: { type: "boolean" },
    rejection_reason: { type: ["string", "null"] },
  },
};

const SYNTHETIC_REJECTION_REASON =
  "La imagen parece ser una ilustración, dibujo, clipart o render, no una fotografía real del árbol. Toma una foto con tu cámara.";

// Tope de toda la llamada, reintento incluido: el `timeout` del SDK es por
// intento, y un intento lento más su reintento pasan de los 30 s de la función.
const OPENAI_DEADLINE_MS = 20_000;

let _client: OpenAI | null = null;
function getClient(): OpenAI {
  if (_client) return _client;
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY no está configurada");
  }
  // Un reintento como máximo: el navegador ya reintenta.
  _client = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    maxRetries: 1,
    timeout: OPENAI_DEADLINE_MS,
  });
  return _client;
}

/**
 * Clasifica 1–3 fotos sanitizadas (Buffers JPEG) del MISMO árbol. Devuelve
 * una sola clasificación agregada con flags derivadas aplicadas
 * (low_confidence, non_target_host).
 *
 * No persiste nada — eso es responsabilidad del API route caller.
 */
export async function classifyImage(
  bufs: Buffer[],
): Promise<ClassificationResult> {
  if (bufs.length < 1 || bufs.length > 3) {
    throw new Error(`classifyImage requiere 1–3 fotos, recibió ${bufs.length}`);
  }

  const client = getClient();
  const imageParts = bufs.map((buf) => ({
    type: "image_url" as const,
    image_url: {
      url: `data:image/jpeg;base64,${buf.toString("base64")}`,
      detail: "high" as const,
    },
  }));

  const intro =
    bufs.length === 1
      ? "Clasifica esta fotografía siguiendo el protocolo del sistema."
      : `Clasifica estas ${bufs.length} fotografías del MISMO árbol siguiendo el protocolo del sistema. Usa la mejor toma cercana para identificar la especie y considera todas para evaluar severidad.`;

  const response = await client.chat.completions.create({
    model: MODEL_VERSION,
    messages: [
      { role: "system", content: CLASSIFY_SYSTEM_PROMPT },
      {
        role: "user",
        content: [{ type: "text", text: intro }, ...imageParts],
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "classification",
        schema: CLASSIFY_JSON_SCHEMA,
        strict: true,
      },
    },
    temperature: 0.1,
  }, { signal: AbortSignal.timeout(OPENAI_DEADLINE_MS) });

  const raw = response.choices[0]?.message?.content;
  if (!raw) {
    throw new Error("El modelo no devolvió contenido");
  }
  return parseClassification(raw);
}

/**
 * Parser exportado para testing con fixtures (sin tocar la API real).
 * Aplica las flags derivadas: `low_confidence`, `non_target_host`,
 * `post_treatment_appearance`.
 */
export function parseClassification(raw: string): ClassificationResult {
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

  // visible_tufts se agregó en CLASSIFIER_VERSION 1.3. Si el modelo no ve
  // ningún cúmulo, no puede haber infestación: se fuerza el nivel 0 aunque
  // el modelo haya devuelto otro (caso real: follaje plateado de acacia
  // clasificado como "Muy severa").
  const visible_tufts = o.visible_tufts as string | undefined;
  const rawLevel = o.level as number;
  if (![0, 1, 2, 3, 4].includes(rawLevel)) {
    throw new Error(`level inválido: ${rawLevel}`);
  }
  // "few" (pocos cúmulos) no puede ser más que Moderada: el modelo tendía a
  // inflar el nivel de árboles con pocas motitas.
  const level =
    visible_tufts === "none" ? 0 : visible_tufts === "few" ? Math.min(rawLevel, 2) : rawLevel;
  // Contradicción: el modelo puso un nivel con heno pero dijo no ver cúmulos.
  // Se baja la confianza para que el registro entre a revisión humana.
  const forcedToZero = visible_tufts === "none" && rawLevel > 0;

  const photo_angle = o.photo_angle as PhotoAngle;
  if (!["canopy", "trunk", "mixed", "insufficient"].includes(photo_angle)) {
    throw new Error(`photo_angle inválido: ${photo_angle}`);
  }

  const rawConfidence = typeof o.confidence === "number" ? o.confidence : 0;
  const confidence = forcedToZero ? Math.min(rawConfidence, 0.45) : rawConfidence;
  const tree_species = (o.tree_species as string | null) ?? null;
  const tree_species_common = (o.tree_species_common as string | null) ?? null;
  const has_human_face = Boolean(o.has_human_face);
  const branch_dieback = Boolean(o.branch_dieback);
  const infestation_active =
    level === 0 || o.infestation_active === null
      ? null
      : Boolean(o.infestation_active);
  // is_photograph se agregó en CLASSIFIER_VERSION 1.2. Si el modelo no lo
  // devuelve (respuesta cacheada vieja o fixture incompleta), asumimos true
  // para no romper el flujo histórico.
  const is_photograph =
    o.is_photograph === undefined ? true : Boolean(o.is_photograph);

  // Si el modelo marca la imagen como no-fotográfica pero olvidó llenar
  // rejection_reason, lo llenamos nosotros — el API route rechaza por
  // cualquier rejection_reason no-null.
  let rejection_reason = (o.rejection_reason as string | null) ?? null;
  if (!is_photograph && !rejection_reason) {
    rejection_reason = SYNTHETIC_REJECTION_REASON;
  }

  // Derivar flags
  const flag_reasons: FlagReason[] = [];
  if (confidence < 0.5) flag_reasons.push("low_confidence");
  if (
    tree_species &&
    !HOSTS_OBJETIVO.some((h) =>
      tree_species.toLowerCase().includes(h.toLowerCase()),
    )
  ) {
    flag_reasons.push("non_target_host");
  }
  if (level >= 1 && infestation_active === false) {
    flag_reasons.push("post_treatment_appearance");
  }

  return {
    level: level as InfestationLevel,
    label: LEVEL_LABELS[level as InfestationLevel],
    confidence,
    tree_species,
    tree_species_common,
    ai_notes: (o.ai_notes as string | null) ?? null,
    infestation_active,
    branch_dieback,
    photo_angle,
    has_human_face,
    is_photograph,
    rejection_reason,
    flag_reasons,
  };
}
