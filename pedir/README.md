# Página de pedidos (plantilla)

El cliente arma su pedido en una página (productos, cantidades, día, recoger o domicilio, nombre, nota) y al final le da **Enviar pedido por WhatsApp**: se abre WhatsApp con el pedido ya escrito, listo para mandar. Idea parecida a la de Gambos, pero hecha para entrar al bot.

- `plantilla.html`: la página (una sola para todos los clientes).
- `clientes/<cliente>/config.json` + `img/`: lo de cada cliente (fotos reales, textos cortos, colores, número). **Menú y precios no se escriben aquí**: salen del archivo del bot (`bot-restaurante/negocios/...`).
- `node pedir/build.mjs` arma `dist/<cliente>/index.html`. El flujo `pagina-clientia.yml` la publica en `clientiatech.com/pedir/<cliente>/`.

## Con Sabor a Pueblo: DEMO (rodrigo, 11-dic-2026)

https://clientiatech.com/pedir/con-sabor-a-pueblo/

Es solo para que Rodrigo la pruebe: **no está conectada al bot** y el pedido va al WhatsApp de Clientia Tech (+1 765 543-4251), nunca al número del restaurante. Tiene aviso de "Página de demostración" y `noindex`. Días: viernes y sábados (horario actual), con 2 días de anticipación como los apartados del bot; la pierna para el 24 o el 31 de diciembre, mínimo 5 libras, hasta el 18.

## Para conectarla de verdad (cuando Rodrigo diga)

`conectar-al-bot.patch` (sobre `main` del 11-dic-2026, 72 pruebas pasan) hace que el bot:
1. reconozca el mensaje de la página **sin usar la IA** (no gasta), lea los productos por su nombre exacto y saque el total con los precios del menú (nunca los del texto);
2. lo anote como pedido igual que la IA (cupos, mínimos, encargos, anticipo del 50 %, datos de transferencia) y conteste con el número de pedido; al dueño le llega con "Lo armó en la página de pedidos" y la nota;
3. con pedidos en pausa no anote nada: le pase el pedido completo al dueño; con "saturado" conteste el mensaje de saturado; apagado, silencio;
4. publique `GET /pagina/datos` (menú, precios, días con cupo y si se toman pedidos; nada privado) para que la página use lo del panel en vivo;
5. acepte en un encargo `"otras": ["2026-12-31"]` (la pierna también para el 31).

Pasos: `git apply pedir/conectar-al-bot.patch`, `npm test` en `bot-restaurante/`, y en `config.json` quitar `"demo": true`. La IA sigue contestando dudas como siempre.
