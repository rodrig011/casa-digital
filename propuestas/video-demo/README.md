# Casa Digital · video demo general (54 s)

Video vertical 1080×1920 del 5 dic 2026. Es el video de Loca Luna v4 (`../../loca-luna/video-v4/`), con la misma estructura y el mismo movimiento, pero **sin el nombre ni los datos de ningún restaurante**: sirve para mandárselo a cualquier prospecto como demo de lo que hace Clientia Tech.

Archivo final: `../casa-digital-video-demo.mp4`. No reemplaza al video corto (`../casa-digital-video-corto.mp4`, 38 s, otro guion).

## Qué dice

1. ¿Y si cada pedido de su restaurante llegara solo a su cocina?
2. Eso es automatizar. Casa Digital: automatizamos sus pedidos, de principio a fin.
3. Su cliente escribe por WhatsApp, y el asistente toma el pedido completo.
4. Y lo manda solo a la cocina que toca (ejemplo con tres sucursales; con una sola funciona igual).
5. La cocina toca Listo y al cliente le llega el aviso.
6. Y usted ve todo en un solo panel.
7. Todo esto queda automático: tomar el pedido, mandarlo a su cocina, avisarle al cliente, asignar al repartidor, sumar la venta del día.
8. De hondureños, para hondureños. Soy Rodrigo Herrera, de Clientia Tech.
9. ¿Lo vemos con su menú? Rodrigo Herrera, por WhatsApp, +1 (765) 543-4251. Casa Digital by Clientia Tech.

## De dónde sale cada cosa

| En pantalla | Qué es |
|---|---|
| "Su Restaurante", sucursales Centro / Zona Norte / Zona Sur | Nombres neutros de ejemplo. |
| La conversación | De ejemplo; lo dice en pantalla. Productos y precios de `bot-restaurante/negocios/ejemplo.json`. |
| Tarjeta de cocina, panel y "Por sucursal" | Capturas del panel real (`bot-restaurante/panel/panel.html`) con pedidos de ejemplo (`capturas.mjs`). Lo dice en pantalla. |
| "¡Carlos, su pedido PED-1012 ya está listo!..." | El texto que manda el bot (`bot-restaurante/avisos.js`), sin el emoji ni el total. |

No aparece el precio del servicio, ningún cliente real, testimonio, cifra de resultados ni promesa de ventas. Sin bandera ni nombre de Dylan (pedido de Rodrigo para los videos de propuesta).

## Diseño

Igual que Loca Luna v4 (Outfit, palabra por palabra, tarjetas en 3D, desenfoque de movimiento real, cámara que barre o atraviesa). Lo único que cambia es el color: en vez del amarillo de Loca Luna va el ember de Clientia Tech (`#FB4903`, el de clientiatech.com, casi el naranja del panel), y la marca del inicio es el símbolo de Clientia.

## Cómo se genera

```bash
cp /mnt/project-files/musica/better-times-are-coming-mixkit.mp3 src/musica.mp3   # la música no va en el repo
node capturas.mjs              # solo si cambia el panel
node render.mjs --hoja         # build/hoja.jpg, cuadros sueltos para revisar
node render.mjs                # build/casa-digital-video-demo.mp4 (unos 12 minutos)
```
