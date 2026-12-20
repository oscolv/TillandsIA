import { describe, expect, it } from "vitest";
import { safeAdminNext } from "@/lib/safe-admin-next";

describe("safeAdminNext", () => {
  it("conserva las rutas de curaduría", () => {
    expect(safeAdminNext("/admin/reporte")).toBe("/admin/reporte");
    expect(safeAdminNext("/admin/revision?status=all")).toBe("/admin/revision?status=all");
  });

  it.each([
    null,
    "",
    "https://example.com/admin/",
    "//example.com/admin/",
    "/\\example.com/admin/",
    "/admin/..//example.com",
    "/\t/example.com/admin/",
    "javascript:alert(1)",
    "/mapa",
    "http://[",
  ])("manda a la cola de revisión con %j", (next) => {
    expect(safeAdminNext(next)).toBe("/admin/revision");
  });
});
