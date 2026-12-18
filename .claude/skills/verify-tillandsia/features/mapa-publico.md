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
- **Filtros y popup.** Sin receta probada todavía: abrir "FILTROS" y tocar un pin con Playwright, y anotar aquí los selectores que funcionen.

## Gotchas

- `/api/stats` y la lista llevan `s-maxage`; detrás de `next start` local no hay CDN, pero en producción puede tardar segundos en reflejar un pin nuevo.
- Las fotos de los popups no cargan en local (CSP; ver captura-y-publicacion).
