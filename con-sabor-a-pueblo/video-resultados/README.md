# Con Sabor a Pueblo · video de resultados de la prueba gratuita (55 s)

Hecho el 20 dic 2026 a pedido de rodrigo ("miremos cómo les fue en esta prueba gratuita"), para Ricardo, el día que termina la prueba. Motor de `loca-luna/video-v4/` (copiado de `paparrandas/video/`), letra Plus Jakarta Sans (la que rodrigo eligió para Sabor), amarillo de su logo #F0B229, canción Better Times are Coming.

Archivo final: `../con-sabor-a-pueblo-resultados-prueba.mp4`.

## De dónde sale cada cifra
| En pantalla | Fuente |
|---|---|
| 33 días | 18 nov (bot en su número real) al 20 dic (fin de la prueba, extendida por rodrigo). |
| 6,068 mensajes contestados | Meta Insights de rodrigo, 30 días 13 nov–12 dic: 6,068 mensajes de servicio (el bot empezó el 18 nov). No incluye 13–20 dic. |
| 349 clientes en 48 h | Descarga "Conversaciones (últimas 48 h)" del panel, sáb 5 dic 3:26 p. m.: 349 chats, 921 mensajes de clientes, 921 respuestas. |
| 0 sin respuesta | Descarga del lun 7 dic 2:33 p. m. (5–7 dic): 129 chats, 332 mensajes de clientes y 332 respuestas; ningún chat termina en un mensaje del cliente sin contestar. Las tres filas de chat son de ejemplo y lo dice la nota. |
| 101 horas | Cálculo, dicho en pantalla: 6,068 respuestas × 1 minuto. |
| 300 avisos | Exportación de pedidos del panel (7 dic): 300 registros tipo "persona" del 18 nov al 7 dic. El aviso mostrado es real (AS-1317), sin nombre ni teléfono. |
| 6 → 0 quejas en TikTok | Comentarios principales de @consaborapueblohn bajados el 20 dic. Antes del asistente (1 may–17 nov, 1,249 comentarios): 9 may "nada que contestan el teléfono", 23 may "llamo y llamo y llamo y nada", 23 may "tengo horas de estar llamando y nada", 5 jun "nunca contesta", 11 jul "nunca contestan en ese número de celular", 14 oct "no me contestaron si hacen envíos los sábados". Con el asistente, 12–20 dic (104 comentarios): ninguna. Del 18 nov al 11 dic hubo 5 (días en que Meta bloqueó envíos por el cobro); rodrigo pidió no mostrar ese tramo, y el video no lo cubre: dice las fechas de cada barra. |
| Contesta a cualquier hora | El bot contesta los 7 días (PR #286). Las tres horas son de ejemplo. |

Sin precios del servicio ni promesas de ventas. Termina con "Casa Digital by Clientia Tech".

## Cómo se genera
```bash
cp /mnt/project-files/musica/better-times-are-coming-mixkit.mp3 src/musica.mp3
node render.mjs --hoja   # build/hoja.jpg
node render.mjs          # build/sabor-pueblo-resultados-prueba.mp4 (unos 12 min)
```
Si hay cifras nuevas del panel (contador de respuestas desde el 13 dic), se cambian en `index.html` (`contar(...)` de cada escena y las notas) y se vuelve a generar.
