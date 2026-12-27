# Video de propuesta para Kremó (27 dic 2026)

`../kremo-casa-digital-vertical.mp4`: 63 s, 1080x1920, con los colores, letras y fotos públicas de Kremó.

- `../kremo-casa-digital-sin-cliente.mp4`: igual, pero dice "Un restaurante de Tegucigalpa ya confía en nosotros" en vez de nombrar al cliente (`SIN_CLIENTE=1`).
- `index.html`: el video entero en función de `t` (`window.seek(t)`). Cortes al compás de "Stylish" (FASSounds, 110 BPM).
- `capturas.mjs`: capturas del panel real con `negocio-kremo.json` (nombres y precios de su menú, pedidos de ejemplo). Antes: `npm ci` en `bot-restaurante`.
- `render.mjs`: saca el MP4 a `build/`; la entrega se comprime con `-crf 24 -maxrate 6M` para WhatsApp. La música no va en el repo: copiar `/mnt/project-files/musica/stylish-fassounds.mp3` a `src/musica.mp3`.
- Fotos: kremohn.github.io e Instagram @kremo.hn. Ninguna se agranda más allá de su tamaño original.
- `src/sabor-*.jpg`: logo y fotos de TikTok de Con Sabor a Pueblo, las mismas del video de ventas (`propuestas/video-ventas`).
