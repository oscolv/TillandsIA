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
import {
  NATIVE_SPECIES,
  OTHER_SPECIES,
  SPECIES_SCIENTIFIC,
  MAX_SPECIES_LEN,
} from "@/lib/species";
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
  const [species, setSpecies] = useState<string>("");
  const [customSpecies, setCustomSpecies] = useState<string>("");

  // Especie efectiva (la que se guarda). "" mientras no sea válida.
  const effectiveSpecies =
    species === OTHER_SPECIES ? customSpecies.trim() : species;
  const speciesValid = effectiveSpecies.length > 0;

  function onCapture(f: File, url: string) {
    setFile(f);
    setPreviewUrl(url);
    setStep("location");
  }

  async function onLocate(coords: Coords) {
    if (!file || !speciesValid) return;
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
          species: effectiveSpecies,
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
        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="species-select"
              className="font-mono text-[0.7rem] uppercase tracking-[0.1em] text-[color:var(--corteza)]"
            >
              Especie plantada
            </label>
            <select
              id="species-select"
              value={species}
              onChange={(e) => setSpecies(e.target.value)}
              className="w-full border border-[color:var(--caliza)] bg-[color:var(--papel)] px-3 py-2 font-sans text-[0.95rem] text-[color:var(--tinta)] focus:border-[color:var(--mezquite-oscuro)] focus:outline-none"
            >
              <option value="">— Selecciona especie —</option>
              {NATIVE_SPECIES.map((s) => (
                <option key={s} value={s}>
                  {SPECIES_SCIENTIFIC[s] ? `${s} (${SPECIES_SCIENTIFIC[s]})` : s}
                </option>
              ))}
              <option value={OTHER_SPECIES}>Otro (especificar…)</option>
            </select>
            {species === OTHER_SPECIES && (
              <input
                type="text"
                value={customSpecies}
                onChange={(e) => setCustomSpecies(e.target.value)}
                maxLength={MAX_SPECIES_LEN}
                placeholder="Escribe la especie"
                aria-label="Especie (otra)"
                className="w-full border border-[color:var(--caliza)] bg-[color:var(--papel)] px-3 py-2 font-sans text-[0.95rem] text-[color:var(--tinta)] focus:border-[color:var(--mezquite-oscuro)] focus:outline-none"
              />
            )}
          </div>

          {speciesValid ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-[color:var(--corteza)]">
                Toma una foto del árbol recién plantado. Sin rostros: solo el árbol y el terreno.
              </p>
              <CameraCapture onCapture={onCapture} />
            </div>
          ) : (
            <p className="text-sm text-[color:var(--corteza)]">
              Selecciona la especie para continuar.
            </p>
          )}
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
          <p className="text-sm text-[color:var(--corteza)]">
            Especie: <strong className="text-[color:var(--tinta)]">{effectiveSpecies}</strong>
          </p>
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
