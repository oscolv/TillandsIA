import { describe, it, expect } from "vitest";
import { parseModeration } from "../moderate-photo";

describe("parseModeration", () => {
  it("parsea una foto válida sin rostro", () => {
    const raw = JSON.stringify({ has_human_face: false, is_photograph: true });
    expect(parseModeration(raw)).toEqual({
      has_human_face: false,
      is_photograph: true,
    });
  });

  it("detecta rostro humano", () => {
    const raw = JSON.stringify({ has_human_face: true, is_photograph: true });
    expect(parseModeration(raw).has_human_face).toBe(true);
  });

  it("coacciona a booleano (defensivo)", () => {
    const raw = JSON.stringify({ has_human_face: 1, is_photograph: 0 });
    const r = parseModeration(raw);
    expect(r.has_human_face).toBe(true);
    expect(r.is_photograph).toBe(false);
  });

  it("lanza si el JSON es inválido", () => {
    expect(() => parseModeration("no-json")).toThrow();
  });
});
