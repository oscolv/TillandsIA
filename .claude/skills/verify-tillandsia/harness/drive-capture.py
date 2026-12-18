#!/usr/bin/env python3
"""Maneja el flujo de captura en la instancia local como un usuario en celular.

Uso: drive-capture.py EVIDENCIA_DIR FOTO [FOTO...] [--publish] [--token]
  --publish  pulsa "Confirmar y publicar" (solo contra la instancia local).
  --token    visita /setup-token?token=verify-local-brigada antes.
Escribe capturas (paso1..paso4.png), texto de cada paso y las respuestas
/api/* en EVIDENCIA_DIR/drive.json.
"""
import glob, json, os, re, sys
from playwright.sync_api import sync_playwright

args = [a for a in sys.argv[1:] if not a.startswith("--")]
out, photos = args[0], args[1:]
publish, token = "--publish" in sys.argv, "--token" in sys.argv
base = f"http://localhost:{os.environ.get('APP_PORT', '3917')}"
os.makedirs(out, exist_ok=True)
shells = sorted(glob.glob(os.path.expanduser(
    "~/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell")))
log, steps = [], {}

def text(pg):
    return re.sub(r"\n+", " | ", pg.inner_text("main"))[:1500]

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=shells[-1] if shells else None)
    ctx = b.new_context(viewport={"width": 412, "height": 915}, device_scale_factor=2,
                        is_mobile=True, has_touch=True, locale="es-MX",
                        geolocation={"latitude": 20.0630, "longitude": -99.3410, "accuracy": 15},
                        permissions=["geolocation"])
    pg = ctx.new_page()
    pg.on("response", lambda r: log.append({"status": r.status, "method": r.request.method,
                                            "path": r.url.replace(base, "")}) if "/api/" in r.url else None)
    if token:
        pg.goto(f"{base}/setup-token?token=verify-local-brigada", wait_until="networkidle")
        steps["token"] = re.sub(r"\n+", " | ", pg.inner_text("body"))[:400]
    pg.goto(base + "/", wait_until="networkidle")
    for ph in photos:
        pg.locator("input[type=file]").last.set_input_files(ph)
        pg.wait_for_function("() => /IDENTIFICACIÓN LISTA|rechaz|Error/i.test(document.body.innerText)"
                             " && !/Analizando|Clasificando|Identificando/i.test(document.body.innerText)",
                             timeout=90000)
    steps["paso1_fotos"] = text(pg); pg.screenshot(path=f"{out}/paso1.png", full_page=True)
    pg.get_by_role("button", name=re.compile("Continuar")).first.click()
    pg.get_by_role("button", name=re.compile("Usar mi ubicación")).click()
    pg.get_by_text(re.compile("RESULTADO DEL ANÁLISIS", re.I)).wait_for(timeout=60000)
    steps["paso3_resultado"] = text(pg); pg.screenshot(path=f"{out}/paso3.png", full_page=True)
    if publish:
        with pg.expect_response(lambda r: "/api/observations" in r.url and r.request.method == "POST",
                                timeout=60000):
            pg.get_by_role("button", name=re.compile("Confirmar y publicar")).click()
        pg.wait_for_timeout(2500)
        steps["paso4_url"] = pg.url.replace(base, "")
        steps["paso4_publicado"] = re.sub(r"\n+", " | ", pg.inner_text("body"))[:1500]
        pg.screenshot(path=f"{out}/paso4.png", full_page=True)
    b.close()

json.dump({"steps": steps, "api": log}, open(f"{out}/drive.json", "w"), ensure_ascii=False, indent=1)
print(json.dumps({"steps": steps, "api": log}, ensure_ascii=False, indent=1))
