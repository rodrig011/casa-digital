# Video de propuesta para Kremó (27 dic 2026)

`../kremo-casa-digital-completo.mp4`: 75 s, la versión vigente: el estilo y la música de la primera, con el chat de noche (contesta solo y toma el pedido), el panel en celular y computadora, el logo del cliente sin fotos y sus números, 1080x1920, con los colores, letras y fotos públicas de Kremó.

- `../kremo-casa-digital-completo-sin-cliente.mp4`: igual, pero dice "Un restaurante de Tegucigalpa ya confía en nosotros" en vez de nombrar al cliente (`SIN_CLIENTE=1`).
- `../kremo-casa-digital-original*.mp4`: la entrega anterior (68 s), sin el chat de noche ni la computadora.
- `index.html`: el video entero en función de `t` (`window.seek(t)`). Cortes al compás de "Stylish" (FASSounds, 110 BPM).
- `capturas.mjs`: capturas del panel real con `negocio-kremo.json` (nombres y precios de su menú, pedidos de ejemplo). Antes: `npm ci` en `bot-restaurante`.
- `render.mjs`: saca el MP4 a `build/`; la entrega se comprime con `-crf 24 -maxrate 6M` para WhatsApp. La música no va en el repo: copiar `/mnt/project-files/musica/stylish-fassounds.mp3` a `src/musica.mp3`. Las otras versiones están en el historial: la 2 (chat de noche y computadora, "Close Up") en el PR 342 y la 3 (tipo anuncio deportivo) en el 341.
- Fotos: kremohn.github.io e Instagram @kremo.hn. Ninguna se agranda más allá de su tamaño original.
- `src/sabor-logo.jpg`: logo de Con Sabor a Pueblo, de su TikTok.
- Números de Con Sabor a Pueblo: más de 7,400 respuestas que mandó el asistente (Meta Insights, 18 nov al 20 dic) y 0 sin respuesta en los 129 chats de la descarga del panel del 5 al 7 dic (el video lo dice en la nota). Sus pedidos por el bot están en pausa: solo se habla de respuestas.
