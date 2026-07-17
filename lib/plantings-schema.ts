import { z } from "zod";

/**
 * Schema del payload de `POST /api/plantings`. En su propio módulo (sin
 * importar `lib/db`) para poder validarlo en tests sin `DATABASE_URL`.
 */
export const NewPlantingSchema = z.object({
  lat: z.number().finite(),
  lng: z.number().finite(),
  accuracy: z.number().finite().nullable(),
  photoBase64: z.string().min(1),
});
