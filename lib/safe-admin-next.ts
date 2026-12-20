const DEFAULT_NEXT = "/admin/revision";

/**
 * Destino tras el login de curaduría. `next` viene de la URL, así que solo se
 * aceptan rutas propias bajo /admin/: un enlace preparado podría mandar a un
 * sitio ajeno que pida de nuevo el ADMIN_TOKEN.
 */
export function safeAdminNext(next: string | null): string {
  if (!next) return DEFAULT_NEXT;
  try {
    const base = "http://interno.invalid";
    const url = new URL(next, base);
    if (url.origin !== base || !url.pathname.startsWith("/admin/")) {
      return DEFAULT_NEXT;
    }
    return url.pathname + url.search + url.hash;
  } catch {
    return DEFAULT_NEXT;
  }
}
