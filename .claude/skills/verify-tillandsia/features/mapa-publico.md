# Mapa público

`/mapa` muestra cada observación como un pin coloreado por nivel, con filtros y leyenda. `?focus=<id>` centra el mapa en una observación. La portada muestra estadísticas de `/api/stats`.

## Sub-features

- `pines`: `GET /api/observations?limit=500` alimenta el mapa.
- `enfoque`: `/mapa?focus=<id>` tras publicar.
- `filtros`: botón "FILTROS" y leyenda "NIVEL DE INFESTACIÓN".
- `estadisticas`: en `/`, "ÁRBOLES MAPEADOS", "MUNICIPIOS", "SEVERA O MUY SEVERA" (con su %) y "ESTA SEMANA". Con 0 observaciones el panel no aparece; con 1 dice "ÁRBOL MAPEADO" y "MUNICIPIO". Con el GPS fijo todas caen en Tula de Allende: siempre 1 municipio.

## How to get to it (user POV)

- Menú → "MAPA PÚBLICO", o el redireccionamiento al publicar.

## Driving it with drive-capture.py

Precondiciones: al menos una observación publicada (ver captura-y-publicacion).

- **Llegada tras publicar.** El paso 4 de `drive-capture.py --publish` ya abre `/mapa?focus=<id>` y guarda `paso4.png`.
- **Lista pública.** `curl -s localhost:3917/api/observations?limit=500` incluye cada uuid de la tabla local salvo las rechazadas en curaduría (`human_review_status = 'rejected'`), que `/api/stats` sí cuenta.
- **Estadísticas.** `curl -s localhost:3917/api/stats` cuenta lo mismo que `select count(*) from observations` (el doctor ya lo revisa).
- **Filtros y popup.** Publica una acacia en Tula y `mezquite-severo.jpg` con `--gps=20.4836,-99.2163`, y corre `python3 -I $HARNESS/drive-pages.py mapa "$STATE/evidence/$(date +%Y%m%d-%H%M%S)-mapa" --nivel=4 --municipio=Ixmiquilpan` (`--nivel` = el nivel que obtuvo el mezquite). `steps.nivel` y `steps.municipio` traen solo los pines que cumplen, `steps.popup` muestra nivel, especie, municipio y fecha, y `steps.limpio` es igual a `steps.todos`.
- **Enfoque.** Agrega `--focus=<id>`: exige que el popup de ese pin se abra solo en 5 s (`steps.popup_automatico`).

## Gotchas

- El mapa pinta `level` (la IA), no `human_level`: una observación corregida en curaduría conserva su pin original. Una rechazada desaparece.

- `/api/stats` y la lista llevan `s-maxage`; detrás de `next start` local no hay CDN, pero en producción puede tardar segundos en reflejar un pin nuevo.
- Las fotos de los popups no cargan en local (CSP; ver captura-y-publicacion).
