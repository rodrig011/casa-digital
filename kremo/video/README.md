# Video de propuesta para Kremó (27 dic 2026)

**Versión 3** (`../kremo-casa-digital-v3.mp4` y `../kremo-casa-digital-v3-sin-cliente.mp4`, 66 s): más oscura y con cortes secos, al ritmo de "City Of Sins" (Michael Ramir C., Mixkit Stock Music Free License, 90 BPM llevada a 92.8 con `atempo=1.03111,adelay=26:all=1`; archivo `/mnt/project-files/musica/city-of-sins-mixkit.mp3`). `index.html` es esta versión. La 2 (73 s, "Close Up") está en `../kremo-casa-digital-vertical.mp4` y su fuente en el historial (PR 340).

`../kremo-casa-digital-vertical.mp4`: 73 s, 1080x1920, con los colores, letras y fotos públicas de Kremó.

- `../kremo-casa-digital-sin-cliente.mp4`: igual, pero dice "Un restaurante de Tegucigalpa ya confía en nosotros" en vez de nombrar al cliente (`SIN_CLIENTE=1`).
- `index.html`: el video entero en función de `t` (`window.seek(t)`). Cortes al compás de "Close Up" (Michael Ramir C., Mixkit Stock Music Free License, 105 BPM).
- `capturas.mjs`: capturas del panel real con `negocio-kremo.json` (nombres y precios de su menú, pedidos de ejemplo). Antes: `npm ci` en `bot-restaurante`.
- `render.mjs`: saca el MP4 a `build/`; la entrega se comprime con `-crf 24 -maxrate 6M` para WhatsApp. La música no va en el repo: `/mnt/project-files/musica/close-up-mixkit.mp3` desde el segundo 0.05 a `src/musica.mp3`. `../kremo-casa-digital-musica-b.mp4` es la misma imagen con "Coffee or Tea" (Mixkit, también 105 BPM).
- Fotos: kremohn.github.io e Instagram @kremo.hn. Ninguna se agranda más allá de su tamaño original.
- `src/sabor-logo.jpg`: logo de TikTok de Con Sabor a Pueblo.
- Números de Con Sabor a Pueblo: 47,300 seguidores (perfil de TikTok, 27 dic 2026); más de 7,400 mensajes (Meta Insights, 18 nov al 20 dic); 0 sin respuesta en los 129 chats de la descarga del panel del 5 al 7 dic (el video lo dice en la nota). Sus pedidos por el bot están en pausa: solo se habla de mensajes contestados.
