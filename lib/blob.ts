import { put } from "@vercel/blob";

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
