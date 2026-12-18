# Token de brigada

`/setup-token?token=XXX` guarda un token en `localStorage`. Con él, `/api/classify` y `/api/observations` cuentan contra el límite de brigadista (`RATE_LIMIT_BYPASS`, 200/h por defecto) en vez del normal (`RATE_LIMIT_NORMAL`, 30/h).

## Sub-features

- `guardar`: la página dice "Token guardado en este navegador."
- `borrar`: botón "Borrar token".
- `limite`: el 429 dice "Has alcanzado el límite de N fotos por hora".

## How to get to it (user POV)

- Escanear el QR de la hoja impresa, que abre `/setup-token?token=...`.

## Driving it with drive-capture.py

Precondiciones: `DOCTOR OK`. El token local válido es `verify-local-brigada` (`BYPASS_TOKENS` en `env.sh`).

- **Guardar.** `drive-capture.py ... --token` visita la página; `drive.json` → `steps.token` contiene "Token guardado en este navegador."
- **Límite sin gastar OpenAI.** Un `POST /api/classify` sin foto cuenta contra el límite antes de validar y responde 400. Para ver el 429, levanta con `RATE_LIMIT_NORMAL=3` exportado antes de `serve.sh` y manda 4: la cuarta devuelve 429 con el mensaje. Con la cabecera `x-bypass-token: verify-local-brigada` cuenta contra `RATE_LIMIT_BYPASS`.

## Gotchas

- El límite va por hash de IP, con un contador por ruta (`classify:`, `obs:`, `plant:`) y por tier (normal o brigada): en local todas las pruebas de una misma ruta y tier comparten contador durante una hora. `down.sh` lo reinicia al borrar Redis.
- Un token que no está en `BYPASS_TOKENS` se trata como normal sin avisar.
