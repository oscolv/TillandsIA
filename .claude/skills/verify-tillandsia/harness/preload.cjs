// Andamiaje de verificación: el driver neon-http llama a https://<host>/sql y
// cambia el primer segmento del host por "api" (db.localtest.me →
// api.localtest.me). Aquí se desvía cualquier *.localtest.me al proxy local.
const orig = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (/^https:\/\/[a-z]+\.localtest\.me\/sql/.test(url)) {
    return orig("http://localhost:4444/sql", init);
  }
  return orig(input, init);
};
