#!/usr/bin/env python3
"""Maneja el flujo de captura en la instancia local como un usuario en celular.

Uso: drive-capture.py EVIDENCIA_DIR FOTO [FOTO...] [--publish] [--token] [--gps=LAT,LNG]
  --publish  pulsa "Confirmar y publicar" (solo contra la instancia local).
  --token    visita /setup-token?token=verify-local-brigada antes.
  --gps      ubicación simulada; por defecto 20.0630,-99.3410 (Tula).
Escribe capturas (paso1..paso4.png), texto de cada paso y las respuestas
/api/* (estado y ms) en EVIDENCIA_DIR/drive.json. Si algo falla, drive.json se
escribe igual, con steps.error si la app mostró un error, y fallo.png.
"""
import glob, json, os, re, sys
from playwright.sync_api import sync_playwright

args = [a for a in sys.argv[1:] if not a.startswith("--")]
out, photos = args[0], args[1:]
publish, token = "--publish" in sys.argv, "--token" in sys.argv
gps = next((a[6:] for a in sys.argv[1:] if a.startswith("--gps=")), "20.0630,-99.3410")
lat, lng = (float(x) for x in gps.split(","))
base = f"http://localhost:{os.environ.get('APP_PORT', '3917')}"
os.makedirs(out, exist_ok=True)
shells = sorted(glob.glob(os.path.expanduser(
    "~/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell")))
log, steps = [], {}
# La clasificación terminó cuando el botón ya no dice "Analizando…" y hay un
# aviso: "Identificación lista", "Identificación incierta" (confianza baja o
# especie sin identificar: se puede continuar) o un error de la app (role=alert).
CLASIFICADA = ("() => !/Analizando/i.test(document.body.innerText)"
               " && (/Identificación (lista|incierta)/i.test(document.body.innerText)"
               " || !!document.querySelector('main [role=alert]'))")

def text(pg):
    return re.sub(r"\n+", " | ", pg.inner_text("main"))[:1500]

def on_response(r):
    if "/api/" in r.url:
        # ms hasta el primer byte: en Vercel /api/classify se corta a los 30 000.
        log.append({"status": r.status, "method": r.request.method, "path": r.url.replace(base, ""),
                    "ms": round(r.request.timing.get("responseStart", -1))})

pg = None
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=shells[-1] if shells else None)
        try:
            ctx = b.new_context(viewport={"width": 412, "height": 915}, device_scale_factor=2,
                                is_mobile=True, has_touch=True, locale="es-MX",
                                geolocation={"latitude": lat, "longitude": lng, "accuracy": 15},
                                permissions=["geolocation"])
            pg = ctx.new_page()
            pg.on("response", on_response)
            if token:
                pg.goto(f"{base}/setup-token?token=verify-local-brigada", wait_until="networkidle")
                steps["token"] = re.sub(r"\n+", " | ", pg.inner_text("body"))[:400]
            pg.goto(base + "/", wait_until="networkidle")
            for ph in photos:
                pg.locator("input[type=file]").last.set_input_files(ph)
                pg.wait_for_function(CLASIFICADA, timeout=90000)
                alerta = pg.locator("main [role=alert]")
                if alerta.count():
                    steps["error"] = alerta.first.inner_text()
                    raise RuntimeError("la app mostró un error al clasificar: " + steps["error"])
            steps["paso1_fotos"] = text(pg); pg.screenshot(path=f"{out}/paso1.png", full_page=True)
            pg.get_by_role("button", name=re.compile("Continuar")).first.click()
            pg.get_by_role("button", name=re.compile("Usar mi ubicación")).click()
            pg.get_by_text(re.compile("RESULTADO DEL ANÁLISIS", re.I)).wait_for(timeout=60000)
            steps["paso3_resultado"] = text(pg); pg.screenshot(path=f"{out}/paso3.png", full_page=True)
            if publish:
                with pg.expect_response(lambda r: "/api/observations" in r.url and r.request.method == "POST",
                                        timeout=60000):
                    pg.get_by_role("button", name=re.compile("Confirmar y publicar")).click()
                # La app navega al mapa 1.2 s después de publicar (más si reintenta un 5xx).
                pg.wait_for_url(re.compile(r"/mapa\?focus="), timeout=30000)
                pg.wait_for_timeout(1500)  # que el mapa pinte antes de la captura
                steps["paso4_url"] = pg.url.replace(base, "")
                steps["paso4_publicado"] = re.sub(r"\n+", " | ", pg.inner_text("body"))[:1500]
                pg.screenshot(path=f"{out}/paso4.png", full_page=True)
        except Exception:
            if pg is not None:
                try:
                    steps["fallo_url"] = pg.url.replace(base, "")
                    pg.screenshot(path=f"{out}/fallo.png", full_page=True)
                except Exception:
                    pass
            raise
        finally:
            b.close()
finally:
    with open(f"{out}/drive.json", "w", encoding="utf-8") as f:
        json.dump({"steps": steps, "api": log}, f, ensure_ascii=False, indent=1)
    print(json.dumps({"steps": steps, "api": log}, ensure_ascii=False, indent=1))
