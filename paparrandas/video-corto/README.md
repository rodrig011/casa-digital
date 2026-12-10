# Paparrandas · video corto (43 s)

Vertical 1080×1920, hecho el 10 dic 2026 con el mismo motor que `alitas-aleman/video-corto` (Playwright + ffmpeg, sin HyperFrames). Archivo final: `../paparrandas-corto.mp4`.

## Qué dice y de dónde sale cada dato

| En pantalla | Fuente |
|---|---|
| 9,999 vistas, "¿Por qué le puse Paparrandas?" | Su TikTok @paparrandas, video del 10 nov (leído el 10 dic 2026). |
| Fotos (Diego en la plancha, Americana, Crispy Onion, Spicy Jalapeño, Cheeseburger) | Cuadros de sus propios videos a 576 px, su tamaño original, sin agrandar. |
| Los tres comentarios | Copiados de `../redes/tiktok-datos.json`. |
| 3215-2946 y "Armá tu pedido al WhatsApp" | Texto de sus publicaciones de noviembre y diciembre. |
| Chat y tarjeta de pedido | De ejemplo, con los nombres reales de sus burgers y sin precios (no sabemos los suyos). |
| Panel "Usted ve el día" | Captura real del panel con negocio "Su Restaurante" y cifras de ejemplo, recortada antes de la tabla de productos (eran de pollo). |
| Con Sabor a Pueblo, 46.7K seguidores | TikTok @consaborapueblohn, leído el 10 dic 2026. Se dice que nuestro asistente contesta en su WhatsApp (es lo que hace hoy); no se dice que toma pedidos ni que paga. |

No aparece el precio de nuestro servicio, ninguna promesa de ventas ni cifras de comisiones de las apps.

## Cómo se genera

```bash
cp /mnt/project-files/musica/stylish-fassounds.mp3 src/musica.mp3
node render.mjs --hoja   # build/hoja.jpg
node render.mjs          # build/paparrandas-corto.mp4
```
