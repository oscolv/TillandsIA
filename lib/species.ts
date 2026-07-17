/**
 * Especies nativas del Valle del Mezquital ofrecidas en el selector de
 * reforestación. Fuente única compartida entre el cliente (dropdown) y el
 * servidor (validación). El pirul (Schinus molle) se excluye a propósito por
 * ser introducido, no nativo.
 *
 * Se guarda el nombre común en `plantings.species` (consistente con el valor
 * previo 'Ahuehuete'). Los nombres científicos son solo ayuda visual en la UI.
 */
export const NATIVE_SPECIES = [
  "Ahuehuete",
  "Mezquite",
  "Huizache",
  "Garambullo",
  "Palo dulce",
  "Tepozán",
  "Sauce",
  "Maguey",
  "Nopal",
] as const;

/** Nombre científico por especie, para mostrar como ayuda en el dropdown. */
export const SPECIES_SCIENTIFIC: Record<string, string> = {
  Ahuehuete: "Taxodium mucronatum",
  Mezquite: "Prosopis laevigata",
  Huizache: "Vachellia farnesiana",
  Garambullo: "Myrtillocactus geometrizans",
  "Palo dulce": "Eysenhardtia polystachya",
  Tepozán: "Buddleja cordata",
  Sauce: "Salix bonplandiana",
  Maguey: "Agave salmiana",
  Nopal: "Opuntia spp.",
};

/** Valor de la opción "Otro" en el selector (placeholder, no una especie real). */
export const OTHER_SPECIES = "Otro";

/** Largo máximo de una especie escrita a mano en "Otro". */
export const MAX_SPECIES_LEN = 60;

/**
 * Limpia y valida una especie. Devuelve la cadena recortada si es válida, o
 * `null` si es inválida: no-string, vacía, más larga que `MAX_SPECIES_LEN`, o
 * el placeholder "Otro" (que significa "sin especificar").
 */
export function normalizeSpecies(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (s.length < 1 || s.length > MAX_SPECIES_LEN) return null;
  if (s.toLowerCase() === OTHER_SPECIES.toLowerCase()) return null;
  return s;
}
