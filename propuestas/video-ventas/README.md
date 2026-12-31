# Casa Digital · video de ventas con cliente real (52 s)

Video vertical 1080×1920 del 26 dic 2026. Es el que se manda a cualquier restaurante **en lugar del link del demo** (el demo se enseña solo en llamada). Parte del video corto general (`../video-general/`) y le agrega una parte con Con Sabor a Pueblo, nuestro único cliente.

Archivo final: `../casa-digital-video-ventas.mp4`.

> **Antes de mandarlo:** pedirle permiso a Ricardo (Con Sabor a Pueblo) para usar su nombre, logo, fotos y cifras.

## Qué dice

1. Viernes, 7 de la noche. El WhatsApp no para.
2. ¿Quién contesta, anota el pedido y le avisa a la cocina?
3. Eso puede hacerse solo.
4. El pedido se toma completo por WhatsApp.
5. Llega ordenado a la cocina. Y al cliente le llega el aviso.
6. Y usted ve el día desde su celular.
7. Todo esto queda automático.
8. **Con Sabor a Pueblo ya confía en nosotros.** (su logo y dos fotos de su TikTok)
9. **Su primer mes con nosotros.** Nuestro asistente contesta su WhatsApp desde el 18 de noviembre. **7,400+** mensajes de sus clientes contestados. **349** clientes distintos atendidos en solo 48 horas.
10. ¿Lo vemos con su menú? Rodrigo Herrera, +1 (765) 543-4251. De hondureños, para hondureños. Casa Digital by Clientia Tech.

## De dónde sale cada cosa

| En pantalla | Qué es |
|---|---|
| Mensajes, conversación | De ejemplo; lo dice en pantalla. Menú de `bot-restaurante/negocios/ejemplo.json`. |
| Tarjeta de cocina y panel | Capturas del panel real **nuevo** (rediseño del 23 dic) con "Su Restaurante" y pedidos de ejemplo (`capturas.mjs`). |
| Logo y fotos de Con Sabor a Pueblo | De su TikTok @consaborapueblohn, a su tamaño (576 px y 259 px), sin agrandar. Copiados de `con-sabor-a-pueblo/video/src/`. |
| 7,400+ mensajes | Meta Insights, 18 nov – 20 dic 2026 (la misma cifra del correo "Así le fue a su asistente"). |
| 349 clientes en 48 h | Descarga del panel de Con Sabor a Pueblo, 5 dic 2026 3:26 PM. |

Con Sabor a Pueblo se presenta como **un** cliente. No se dice que ahí el bot toma pedidos (sus pedidos por el bot están en pausa; el asistente contesta preguntas), por eso la parte del cliente habla solo de mensajes contestados. No aparecen datos de sus clientes, ni el precio de nuestro servicio, ni promesas de ventas.

## Cómo se genera

```bash
cp /mnt/project-files/musica/stylish-fassounds.mp3 src/musica.mp3   # la música no va en el repo
node capturas.mjs              # solo si cambia el panel (DEST=/tmp/x para probar sin pisar src/)
node render.mjs --hoja         # build/hoja.jpg para revisar
node render.mjs                # build/casa-digital-video-ventas.mp4 (unos 6 minutos)
```
