# Video de propuesta para Fum Yim (27 dic 2026)

`../fumyim-casa-digital.mp4`: 68 s, 1080x1920, con el logo, los colores, los platos y los videos públicos de Fum Yim.

- `index.html`: el video entero en función de `t` (`window.seek(t)`). Cortes al compás de "Stylish" (FASSounds, 110 BPM).
- `clips.sh`: corta sus videos de Facebook en cuadros (`src/clips/`, fuera del repo por el peso).
- `capturas.mjs`: capturas del panel real con `negocio-fumyim.json`. Antes: `npm ci` en `bot-restaurante`. Solo el precio de la Súper Caja (L 530) es real, de su anuncio; los demás precios, pedidos y ventas son de ejemplo y el video lo dice.
- `render.mjs`: saca el MP4 a `build/`. La entrega se comprime con `-crf 24 -maxrate 6M -bufsize 12M`. La música no va en el repo: copiar `/mnt/project-files/musica/stylish-fassounds.mp3` a `src/musica.mp3`.
- `SIN_CLIENTE=1` saca el video sin nombrar a Con Sabor a Pueblo (no se entrega: hay permiso, confirmado por Rodrigo el 27 dic).
- Números de Con Sabor a Pueblo: más de 7,400 respuestas (Meta Insights, 18 nov al 20 dic) y 0 sin respuesta en 129 chats revisados (5 al 7 dic).
- El bot toma pedidos a cualquier hora solo si el negocio no tiene `horas` configuradas. Al instalarlo, no ponerlas o los pedidos de noche se rechazan.
