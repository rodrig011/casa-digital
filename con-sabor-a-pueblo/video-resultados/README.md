# Con Sabor a Pueblo · video de resultados de la prueba gratuita (48 s)

Hecho el 20 dic 2026 a pedido de rodrigo ("miremos cómo les fue en esta prueba gratuita"), para Ricardo, el día que termina la prueba. Motor de `loca-luna/video-v4/` (copiado de `paparrandas/video/`), letra Plus Jakarta Sans (la que rodrigo eligió para Sabor), amarillo de su logo #F0B229, canción Better Times are Coming.

Archivo final: `../con-sabor-a-pueblo-resultados-prueba.mp4`.

## De dónde sale cada cifra
| En pantalla | Fuente |
|---|---|
| 33 días | 18 nov (bot en su número real) al 20 dic (fin de la prueba, extendida por rodrigo). |
| 7,466 mensajes contestados | Meta Insights de rodrigo, 18 nov–20 dic (captura 20 dic): 7,466 de servicio (respuestas del asistente), 505 de utilidad (avisos), 10,765 recibidos. |
| 349 clientes en 48 h | Descarga "Conversaciones (últimas 48 h)" del panel, sáb 5 dic 3:26 p. m.: 349 chats, 921 mensajes de clientes, 921 respuestas. |
| 0 clientes sin respuesta (18 nov–20 dic) | rodrigo lo pidió así el 20 dic: cuando Meta no entregó respuestas (bloqueos por cobro), se reenviaron desde el panel (`/api/reenviar`, respuesta con disculpa). Registro del 5–7 dic: 129 chats, 332 mensajes, todos contestados. Las tres filas de chat son de ejemplo. |
| 124 horas | Cálculo, dicho en pantalla: 7,466 respuestas × 1 minuto. |
| 300 avisos | Exportación de pedidos del panel (7 dic): 300 registros tipo "persona" del 18 nov al 7 dic. El aviso mostrado es real (AS-1317), sin nombre ni teléfono. |
| Contesta a cualquier hora | El bot contesta los 7 días (PR #286). Las tres horas son de ejemplo. |

Sin precios del servicio ni promesas de ventas. Termina con "Casa Digital by Clientia Tech".

## Cómo se genera
```bash
cp /mnt/project-files/musica/better-times-are-coming-mixkit.mp3 src/musica.mp3
node render.mjs --hoja   # build/hoja.jpg
node render.mjs          # build/sabor-pueblo-resultados-prueba.mp4 (unos 12 min)
```
Si hay cifras nuevas del panel (contador de respuestas desde el 13 dic), se cambian en `index.html` (`contar(...)` de cada escena y las notas) y se vuelve a generar.
