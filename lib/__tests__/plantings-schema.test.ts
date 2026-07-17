import { describe, it, expect } from "vitest";
import { NewPlantingSchema } from "@/lib/plantings-schema";

describe("NewPlantingSchema", () => {
  const base = {
    lat: 20.48,
    lng: -99.22,
    accuracy: 12,
    photoBase64: "abc",
    species: "Mezquite",
  };

  it("acepta un payload válido", () => {
    expect(NewPlantingSchema.parse(base)).toEqual(base);
  });

  it("acepta accuracy null", () => {
    expect(NewPlantingSchema.parse({ ...base, accuracy: null }).accuracy).toBeNull();
  });

  it("rechaza lat no numérica", () => {
    expect(() => NewPlantingSchema.parse({ ...base, lat: "x" })).toThrow();
  });

  it("rechaza photoBase64 vacío", () => {
    expect(() => NewPlantingSchema.parse({ ...base, photoBase64: "" })).toThrow();
  });

  it("rechaza species faltante o vacío", () => {
    const { species, ...noSpecies } = base;
    void species;
    expect(() => NewPlantingSchema.parse(noSpecies)).toThrow();
    expect(() => NewPlantingSchema.parse({ ...base, species: "" })).toThrow();
  });
});
