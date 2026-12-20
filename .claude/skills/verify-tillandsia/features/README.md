# Mapa de verificación de TillandsIA

Fuente mantenida para verificar lo que ve un usuario de TillandsIA. Lee este índice antes de manejar la app y usa el archivo de cada función como receta.

## Funciones

| Archivo | Función | Probada en vivo |
|---|---|---|
| [captura-y-publicacion.md](captura-y-publicacion.md) | Foto → ubicación → clasificación → publicar | sí, 2026-12-19 |
| [mapa-publico.md](mapa-publico.md) | `/mapa`, pin enfocado y estadísticas | sí, 2026-12-19 |
| [token-brigada.md](token-brigada.md) | `/setup-token` y límite por hora | parcial, 2026-12-19 (guardar y 429; falta "Borrar token") |
| [curaduria-admin.md](curaduria-admin.md) | `/admin/revision`, aceptar/corregir/rechazar | sí, 2026-12-19 |
| [reforestacion.md](reforestacion.md) | `/reforestacion` y su mapa | sí, 2026-12-19 |

## Condiciones base

- Instancia levantada con `harness/up.sh` + `harness/serve.sh` y `harness/doctor.sh` en `DOCTOR OK`.
- Base local vacía al arrancar; cada publicación deja una fila. `down.sh` la borra.
- Nunca manejes `app.henomotita.mx` con `--publish`: crea pines públicos.

## Convenciones

- Botones por nombre accesible (`get_by_role("button", name=...)`); textos de estado en mayúsculas tal como se ven ("IDENTIFICACIÓN LISTA", "RESULTADO DEL ANÁLISIS").
- Cada prueba guarda capturas y `drive.json` en `$STATE/evidence/<fecha>-<función>/`.
- Una mutación se prueba con una segunda vista: `psql "$LOCAL_PG"` y `ls "$BLOB_DIR"`.
