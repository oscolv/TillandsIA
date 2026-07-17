# Diseño: Selector de especie en reforestación

**Fecha:** 2026-07-17
**Estado:** Aprobado por el usuario (lista + comportamiento)
**Extiende:** [2026-07-17-reforestacion-design.md](2026-07-17-reforestacion-design.md)

## Contexto

El flujo de reforestación fija `species = 'Ahuehuete'` server-side. Mañana se plantarán
**varias especies nativas**, no solo ahuehuetes. Se necesita un selector de especie en el
flujo de captura.

## Decisiones (brainstorming, aprobadas)

1. **9 especies nativas** + una 10ª opción "Otro" con campo de texto libre:
   Ahuehuete, Mezquite, Huizache, Garambullo, Palo dulce, Tepozán, Sauce, Maguey, Nopal.
   (Pirul excluido por ser introducido, no nativo.)
2. **Selección obligatoria:** el selector arranca en un placeholder "— Selecciona especie —";
   hay que elegir antes de poder guardar. Evita registros mal etiquetados por descuido.
3. Se guarda el **nombre común** en la columna `species` existente (consistente con el
   valor previo `'Ahuehuete'`). "Otro" guarda el texto libre.

## Implementación

### `lib/species.ts` (nuevo, fuente única cliente+servidor)
```ts
export const NATIVE_SPECIES = [
  "Ahuehuete", "Mezquite", "Huizache", "Garambullo", "Palo dulce",
  "Tepozán", "Sauce", "Maguey", "Nopal",
] as const;
export const OTHER_SPECIES = "Otro";
export const MAX_SPECIES_LEN = 60;

// Limpia y valida. null si inválida (vacía, muy larga, o placeholder "Otro").
export function normalizeSpecies(raw: unknown): string | null;
```

### Cliente — `components/PlantingFlow.tsx`
- Estado nuevo: `species` (default `""`), `customSpecies` (default `""`).
- En el paso "location", **antes** de `LocationCapture`:
  - `<select>` con placeholder + las 9 nativas + "Otro".
  - Si `species === "Otro"`, mostrar `<input>` de texto para la especie.
- **`LocationCapture` solo se renderiza cuando la especie es válida** (elegida, y si es
  "Otro" el texto no está vacío). Como capturar GPS auto-envía, esto fuerza que la especie
  esté elegida antes de guardar, sin lógica extra de bloqueo. Mientras no sea válida, se
  muestra un texto guía "Selecciona la especie para continuar."
- En `onLocate`, incluir `species` en el payload: `species === "Otro" ? customSpecies.trim() : species`.

### Payload y validación
- `NewPlantingPayload` (types) y `NewPlantingSchema` (Zod) ganan `species: string`.
- El route llama `normalizeSpecies(payload.species)`; si `null` → 400 "Especie inválida".
- Insert usa la especie normalizada en vez del default.

### Mapa
- `PlantingMap` ya muestra `p.species` en el popup. Sin cambios.

## Testing
- `lib/__tests__/species.test.ts`: `normalizeSpecies` (nativa válida, "Otro"→null,
  vacía→null, >60→null, recorta espacios, texto libre válido).
- Actualizar `plantings-schema.test.ts`: `species` requerido en el payload.

## Fuera de alcance
- Nombres científicos almacenados (se guarda solo común, como antes). Se muestran en el
  dropdown como ayuda visual, opcional.
- Multi-especie por registro (un registro = un árbol = una especie).
