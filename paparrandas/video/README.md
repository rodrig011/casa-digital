# Paparrandas · video de propuesta (59 s, formato Loca Luna v4)

Hecho el 10 dic 2026 porque rodrigo pidió "un video como el de Loca Luna". Es copia del motor de `loca-luna/video-v4/` (cámara continua, desenfoque de movimiento real, tarjetas en 3D, canción Better Times are Coming). El video corto de 43 s sigue en `../video-corto/`.

Archivo final: `../paparrandas-casa-digital-vertical.mp4`.

## De dónde sale cada dato
| En pantalla | Fuente |
|---|---|
| Logo | Foto de perfil de su TikTok @paparrandas (720 px, se muestra a 320). |
| Americana, Spicy Jalapeño, Cheeseburger, Crispy Onion, 88 Burger | Nombres tal como los escriben en sus publicaciones. |
| Chat, pedidos de cocina, aviso | De ejemplo y lo dicen en pantalla. Sin precios: no sabemos los suyos. El aviso es el texto del bot (`bot-restaurante/avisos.js`) sin total ni emoji. |
| Panel en el celular | Captura real del panel con el nombre Paparrandas (`capturas.mjs`), cifras de ejemplo, recortada antes de la tabla de productos. |
| Con Sabor a Pueblo, 46.7K | TikTok @consaborapueblohn, leído el 10 dic 2026. Solo se dice que nuestro asistente contesta en su WhatsApp. |

No aparece el precio de nuestro servicio ni promesas de ventas. Sin bandera ni el nombre de Dylan (regla de Loca Luna v4).

## Cómo se genera
```bash
cp /mnt/project-files/musica/better-times-are-coming-mixkit.mp3 src/musica.mp3
node render.mjs --hoja   # build/hoja.jpg
node render.mjs          # build/paparrandas-casa-digital-vertical.mp4 (unos 12 min)
```
