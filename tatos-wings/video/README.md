# Tato's Wings · video de propuesta (2 dic 2026)

Video vertical 1080x1920, unos 66 s. Archivo final: `../tatos-wings-casa-digital-vertical.mp4`. Mismo motor y estilo que el video v4 de Loca Luna (desenfoque de movimiento real, cámara que nunca se detiene, Outfit), con el rojo exacto de su logo (#EF463F).

## La idea
Ya tienen agentes que toman pedidos por WhatsApp y mandan un link de pago. El video no propone reemplazarlos: "Su equipo se queda. Le quitamos lo repetitivo, para que ellos cierren pedidos."

1. Cuatro sucursales, un solo WhatsApp (logo y 3 fotos reales de su web).
2. Su equipo contesta cada mensaje.
3. Y casi siempre son las mismas preguntas (horario, salsas, ubicación, precio, Comayagua).
4. Su equipo se queda → Casa Digital.
5. El cliente escribe "¿Qué salsas tienen?" y el asistente contesta al instante con sus 7 salsas, arma el pedido (Alitas 12 unidades en Buffalo Parmesan, L 345, San Carlos) y lo pasa al equipo.
6. El agente lo recibe armado en "Esperando pago", manda su link de pago como hoy y toca "Pago recibido".
7. El pedido entra solo a la cocina de esa sucursal (San Carlos, Plaza Ciudad Nueva, Terravista SPS, Comayagua).
8. La cocina toca Listo y a Andrea le llega el aviso.
9. El dueño ve las 4 sucursales en un panel.
10. Lista de lo que queda automático, De hondureños para hondureños, cierre con Rodrigo y "by Clientia Tech".

## De dónde sale cada dato
Logo y fotos: www.tatoswings.com (originales de Wix, reducidos, nunca agrandados). Salsas, nombres y L 345: su menú de Tegucigalpa en la web (`../redes/menu-tgu.md`). Sucursales: su web. La conversación y los pedidos son de ejemplo y lo dice en pantalla. Las tarjetas de pago y cocina, el panel y "Por sucursal" son capturas del panel real (`capturas.mjs`). Sin precio de nuestro servicio ni promesas de ventas.

## Cómo se genera
```bash
cp /mnt/project-files/musica/better-times-are-coming-mixkit.mp3 src/musica.mp3   # la música no va en el repo
node capturas.mjs              # solo si cambia el panel
node render.mjs --hoja         # build/hoja.jpg, cuadros sueltos para revisar
node render.mjs                # build/tatos-wings-casa-digital-vertical.mp4
```
