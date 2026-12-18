// Andamiaje de verificación: sustituye la API de Vercel Blob. Guarda cada
// PUT en $BLOB_DIR y lo sirve por GET. Registra cada petición en stdout.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const dir = process.env.BLOB_DIR;
const port = Number(process.env.BLOB_PORT || 3919);
fs.mkdirSync(dir, { recursive: true });
http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  console.log(new Date().toISOString(), req.method, u.pathname + u.search);
  if (req.method === "GET" && u.pathname.startsWith("/files/")) {
    const f = path.join(dir, path.basename(u.pathname));
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": "image/jpeg" });
    return fs.createReadStream(f).pipe(res);
  }
  if (req.method === "PUT") {
    const pathname = u.searchParams.get("pathname") || u.pathname.replace(/^\//, "");
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const name = pathname.replace(/\//g, "__");
      fs.writeFileSync(path.join(dir, name), Buffer.concat(chunks));
      const url = `http://localhost:${port}/files/${name}`;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ url, downloadUrl: url, pathname, contentType: "image/jpeg", contentDisposition: "inline" }));
    });
    return;
  }
  res.writeHead(404); res.end("{}");
}).listen(port, () => console.log("fake-blob listo en", port));
