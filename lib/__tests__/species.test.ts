import { describe, it, expect } from "vitest";
import { normalizeSpecies, NATIVE_SPECIES, MAX_SPECIES_LEN } from "../species";

describe("normalizeSpecies", () => {
  it("acepta una especie nativa de la lista", () => {
    expect(normalizeSpecies("Mezquite")).toBe("Mezquite");
  });

  it("acepta texto libre (especie 'Otro') y recorta espacios", () => {
    expect(normalizeSpecies("  Pirul  ")).toBe("Pirul");
  });

  it("rechaza el placeholder 'Otro' (sin especificar)", () => {
    expect(normalizeSpecies("Otro")).toBeNull();
    expect(normalizeSpecies("otro")).toBeNull();
  });

  it("rechaza cadena vacía o solo espacios", () => {
    expect(normalizeSpecies("")).toBeNull();
    expect(normalizeSpecies("   ")).toBeNull();
  });

  it("rechaza texto más largo que el máximo", () => {
    expect(normalizeSpecies("a".repeat(MAX_SPECIES_LEN + 1))).toBeNull();
  });

  it("rechaza tipos no-string", () => {
    expect(normalizeSpecies(null)).toBeNull();
    expect(normalizeSpecies(42)).toBeNull();
  });

  it("las 9 especies nativas son todas válidas", () => {
    for (const s of NATIVE_SPECIES) {
      expect(normalizeSpecies(s)).toBe(s);
    }
  });
});
