#!/usr/bin/env python3
"""Maneja mapa, curaduría y reforestación en la instancia local, en celular.

Uso:
  drive-pages.py mapa EVIDENCIA_DIR --nivel=N --municipio=NOMBRE [--focus=ID]
      Menú → mapa, filtra por nivel y por municipio, abre un pin y limpia.
      Con --focus, además abre /mapa?focus=ID y exige que su popup se abra solo.
  drive-pages.py curaduria EVIDENCIA_DIR ACCION [ACCION...]
      ACCION: aceptar=ID | corregir=ID:NIVEL | rechazar=ID
      Pie de página → login → cada acción con sus botones → cerrar sesión.
  drive-pages.py reforestacion EVIDENCIA_DIR FOTO [--especie=Mezquite] [--gps=LAT,LNG]
      Pie de página → especie → foto → GPS → mapa de reforestaciones.
Requiere el entorno de env.sh (APP_PORT, ADMIN_TOKEN). Escribe capturas y
drive.json (pasos y respuestas /api/*) en EVIDENCIA_DIR, también si falla
(fallo.png). Sale con 1 si un paso no deja el estado esperado.
"""
import glob, json, os, re, sys
from playwright.sync_api import TimeoutError as PWTimeout, expect, sync_playwright

pos = [a for a in sys.argv[1:] if not a.startswith("--")]
opt = dict(a[2:].split("=", 1) for a in sys.argv[1:] if a.startswith("--"))
if len(pos) < 2 or pos[0] not in ("mapa", "curaduria", "reforestacion"):
    sys.exit(__doc__)
mode, out, rest = pos[0], pos[1], pos[2:]
base = f"http://localhost:{os.environ.get('APP_PORT', '3917')}"
lat, lng = (float(x) for x in opt.get("gps", "20.0630,-99.3410").split(","))
os.makedirs(out, exist_ok=True)
shells = sorted(glob.glob(os.path.expanduser(
    "~/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell")))
log, steps = [], {}


def check(ok, msg):
    if not ok:
        raise AssertionError(msg)


def on_response(r):
    if "/api/" in r.url:
        log.append({"status": r.status, "method": r.request.method, "path": r.url.replace(base, "")})


def shot(pg, name):
    pg.screenshot(path=f"{out}/{name}.png")


def pins(pg):
    """Niveles de los pines dibujados, ordenados."""
    return sorted(pg.locator(".observation-pin text").all_text_contents())


def popup_solo(pg):
    """El pin enfocado debe abrir su popup ~1 s después de cargar los datos."""
    try:
        pg.locator(".leaflet-popup-content").wait_for(timeout=5000)
        return True
    except PWTimeout:
        return False


def mapa(pg):
    nivel, muni = opt["nivel"], opt["municipio"]
    pg.goto(base + "/", wait_until="networkidle")
    pg.get_by_role("button", name="Abrir menú").click()
    pg.locator("a[href='/mapa']:visible").first.click()
    pg.wait_for_url(re.compile(r"/mapa$"))
    pg.locator(".observation-pin").first.wait_for()
    steps["todos"] = pins(pg); shot(pg, "mapa1-todos")
    pg.get_by_role("button", name=re.compile("^Filtros")).click()
    panel = pg.locator("#filter-panel")
    boton = panel.locator("button", has=pg.locator("span", has_text=re.compile(f"^{nivel}$")))
    boton.click()
    pg.wait_for_timeout(300)
    steps["nivel"] = pins(pg); shot(pg, "mapa2-nivel")
    check(steps["nivel"] == [p for p in steps["todos"] if p == nivel], "el filtro de nivel no cuadra")
    boton.click()
    pg.get_by_label("Municipio").select_option(muni)
    pg.wait_for_timeout(300)
    steps["municipio"] = pins(pg); shot(pg, "mapa3-municipio")
    api = pg.evaluate("() => fetch('/api/observations?limit=500').then(r => r.json())")["observations"]
    check(steps["municipio"] == sorted(str(o["level"]) for o in api if o["municipality"] == muni),
          "el filtro de municipio no cuadra con /api/observations")
    check(steps["municipio"], f"no hay pines en {muni}: publica uno antes (--gps)")
    pg.locator(".observation-pin").first.click()
    popup = pg.locator(".leaflet-popup-content")
    popup.wait_for()
    pg.wait_for_timeout(600)
    steps["popup"] = re.sub(r"\n+", " | ", popup.inner_text()); shot(pg, "mapa4-popup")
    check(muni in steps["popup"], "el popup no muestra el municipio")
    pg.get_by_role("button", name="Limpiar filtros").click()
    pg.wait_for_timeout(300)
    steps["limpio"] = pins(pg)
    check(steps["limpio"] == steps["todos"], "Limpiar filtros no devolvió todos los pines")
    if "focus" in opt:
        pg.goto(f"{base}/mapa?focus={opt['focus']}")
        pg.locator(".observation-pin").first.wait_for()
        steps["popup_automatico"] = popup_solo(pg); shot(pg, "mapa5-focus")
        check(steps["popup_automatico"], "/mapa?focus= no abrió el popup del pin en 5 s")


def curaduria(pg):
    check(rest, "falta al menos una acción")
    pg.goto(base + "/", wait_until="networkidle")
    pg.locator("a[href='/admin/revision']").click()
    pg.wait_for_url(re.compile("/admin/login"))
    pg.get_by_placeholder("ADMIN_TOKEN").fill(os.environ["ADMIN_TOKEN"])
    pg.get_by_role("button", name="Entrar").click()
    pg.wait_for_url(re.compile("/admin/revision"))
    for i, accion in enumerate(rest, 1):
        verbo, arg = accion.split("=", 1)
        oid, _, nivel = arg.partition(":")
        # "Todas" deja la tarjeta a la vista con su estado nuevo; en
        # "Pendientes" desaparece al revisarla.
        pg.goto(base + "/admin/revision?status=all", wait_until="networkidle")
        card = pg.locator("article", has=pg.locator(f"img[alt*='{oid}']"))
        card.wait_for()
        if verbo == "aceptar":
            card.get_by_role("button", name="Aceptar").click()
            badge = "Aceptada"
        elif verbo == "corregir":
            card.get_by_role("button", name="Corregir nivel").click()
            card.get_by_role("button", name=re.compile(f"^{nivel} ·")).click()
            card.get_by_placeholder("Notas (opcional)").fill("verify: corrección de prueba")
            shot(pg, f"curaduria{i}-form")
            card.get_by_role("button", name="Guardar corrección").click()
            badge = f"Corregida → nivel {nivel}"
        elif verbo == "rechazar":
            card.get_by_role("button", name="Rechazar").click()
            card.get_by_placeholder(re.compile("líquenes")).fill("verify: rechazo de prueba")
            shot(pg, f"curaduria{i}-form")
            card.get_by_role("button", name="Confirmar rechazo").click()
            badge = "Rechazada"
        else:
            raise ValueError(f"acción desconocida: {verbo}")
        expect(card.locator("header")).to_contain_text(badge, ignore_case=True)
        steps[f"{i}_{verbo}"] = re.sub(r"\s+", " ", card.locator("header").inner_text())
        shot(pg, f"curaduria{i}-{verbo}")
        pg.goto(base + "/admin/revision", wait_until="networkidle")
        check(pg.locator(f"img[alt*='{oid}']").count() == 0, f"{oid} sigue en Pendientes")
    steps["pestanas"] = re.sub(r"\s+", " ", pg.get_by_label("Filtro por estado").inner_text())
    pg.get_by_role("link", name=re.compile("reporte interno")).click()
    pg.wait_for_url(re.compile("/admin/reporte"))
    pg.wait_for_load_state("networkidle")
    steps["reporte"] = re.sub(r"\n+", " | ", pg.inner_text("body"))[:1200]
    pg.screenshot(path=f"{out}/curaduria-reporte.png", full_page=True)
    pg.goto(base + "/admin/revision", wait_until="networkidle")
    pg.get_by_role("button", name="Cerrar sesión").click()
    pg.wait_for_url(re.compile("/admin/login"))
    pg.goto(base + "/admin/revision")
    check("/admin/login" in pg.url, "tras cerrar sesión la cola sigue abierta")
    steps["sesion_cerrada"] = pg.url.replace(base, "")


def reforestacion(pg):
    especie = opt.get("especie", "Mezquite")
    pg.goto(base + "/", wait_until="networkidle")
    pg.get_by_role("link", name="Registrar una reforestación").click()
    pg.wait_for_url(re.compile("/reforestacion$"))
    pg.get_by_label("Especie plantada").select_option(especie)
    pg.locator("#photo-input").set_input_files(rest[0])
    pg.get_by_text("Confirma la ubicación").wait_for()
    shot(pg, "reforestacion1-ubicacion")
    with pg.expect_response(lambda r: "/api/plantings" in r.url and r.request.method == "POST",
                            timeout=60000) as resp:
        pg.get_by_role("button", name="Usar mi ubicación").click()
    if resp.value.status != 200:
        steps["error"] = resp.value.text()
        raise AssertionError("POST /api/plantings: " + steps["error"])
    pg.get_by_text("¡Reforestación registrada!").wait_for()
    shot(pg, "reforestacion2-registrada")
    pg.wait_for_url(re.compile(r"/reforestacion/mapa\?focus="))
    steps["mapa_url"] = pg.url.replace(base, "")
    pin = pg.locator(".planting-pin")
    pin.first.wait_for()
    steps["popup_automatico"] = popup_solo(pg)
    if not steps["popup_automatico"]:
        pin.last.click()  # a mano, para comprobar igual lo que se guardó
    popup = pg.locator(".leaflet-popup-content")
    popup.wait_for()
    pg.wait_for_timeout(600)
    steps["popup"] = re.sub(r"\n+", " | ", popup.inner_text())
    steps["pines"] = pg.locator(".planting-pin").count()
    shot(pg, "reforestacion3-mapa")
    check(especie in steps["popup"], "el popup no muestra la especie")
    check(steps["popup_automatico"], "registro correcto, pero el mapa no abrió el popup del pin en 5 s")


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
            {"mapa": mapa, "curaduria": curaduria, "reforestacion": reforestacion}[mode](pg)
            steps["ok"] = True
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
