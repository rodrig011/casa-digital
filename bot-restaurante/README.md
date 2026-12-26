# Bot de WhatsApp para restaurantes · instalación

Un solo código sirve para todos los restaurantes. Lo que cambia por cliente es un archivo: `negocios/<cliente>.json` (menú, precios, sucursales, horario, apps de domicilio).

Qué hace el bot por WhatsApp, a cualquier hora:

- muestra el menú con precios,
- toma pedidos para recoger (productos, sucursal, hora, nombre) y da el total,
- da direcciones, teléfonos y horario de cada sucursal,
- explica cómo pedir a domicilio (PedidosYa, Bip Bip) si el restaurante no tiene repartidores,
- con repartidores propios, le asigna cada envío al más libre y le avisa por WhatsApp (sección 9),
- pasa a una persona cuando el cliente lo pide.

Cada pedido le llega por WhatsApp al dueño y a la sucursal, aparece en el **panel** y en la **pantalla de cocina**. Cuando la cocina toca **Listo**, al cliente le llega "su pedido está listo". Con la clave de Claude, el bot entiende mensajes escritos con sus palabras; sin clave funciona con el menú de opciones.

Para instalarle a un cliente desde EE. UU., ver también [INSTALACION-A-DISTANCIA.md](../INSTALACION-A-DISTANCIA.md).

## Archivos

| Archivo | Qué hace |
|---|---|
| `negocios/ejemplo.json` | Datos de ejemplo. Se copia uno por cliente. |
| `negocio.js` | Lee y revisa el archivo del cliente; busca productos por número o por nombre. |
| `engine.js` | La conversación con menú de opciones. |
| `ia.js` | Modo IA opcional con Claude (precios siempre del archivo del cliente). |
| `server.js` | Webhook de WhatsApp, API de pedidos y panel. |
| `meta.js` | WhatsApp directo con Meta (Cloud API): botones, listas, plantillas y fotos de comprobantes. |
| `avisos.js` | Avisos al dueño y a la sucursal; "pedido listo" al cliente. |
| `pagos.js` | Pago con tarjeta por pasarela (Tilopay): link por pedido y consulta del pago. |
| `cifrado.js` | Cifra en el disco (AES-256-GCM, llave `DATA_KEY`) pedidos, conversaciones, usuarios y bitácora. |
| `bitacora.js` | Anota cada entrada al panel, intento fallido, bloqueo y cambio de pedido; el dueño la ve en Seguridad. |
| `uso.js` | Medidor: mensajes que manda el bot (a clientes, dueño, repartidores), cuáles cobró Meta y cuánto gastó Claude, por día. `GET /api/uso`. |
| `store.js` | Guarda pedidos y conversaciones en `DATA_DIR`. Los pedidos cerrados con más de 30 días pasan a `archivo/pedidos-AAAA-MM.json` para que `pedidos.json` no crezca para siempre. |
| `auth.js`, `usuarios.js` | Entrada al panel con correo, contraseña y código por WhatsApp. |
| `seguridad.js` | Cabeceras de seguridad, https forzado y freno de mensajes por número (ver `SEGURIDAD.md` en la raíz). |
| `panel/panel.html` | Panel: Hoy, Pedidos, Cocina, Por atender, Menú, Seguridad (y Cupos o Reservaciones si el negocio los usa). |
| `test.js` | Pruebas sin Twilio ni internet: `npm test`. |

## 1. Probarlo en la computadora

Necesita Node 22 o más nuevo.

```bash
cd bot-restaurante
npm install
npm test                       # debe decir "fail 0"
cp .env.example .env           # poner SKIP_TWILIO_SIGNATURE=true y un PANEL_SECRET
npm run usuario -- agregar yo@correo.com "Rodrigo"
npm start
```

Hablarle sin Twilio:

```bash
curl -X POST localhost:3000/whatsapp -d "From=whatsapp:+50499999999" -d "Body=hola"
```

y abrir `http://localhost:3000/panel`.

## 2. Llenar el archivo del cliente

1. Copiar `negocios/ejemplo.json` a `negocios/<cliente>.json`.
2. Llenar **solo con lo que el cliente confirmó**: nombre exacto de cada producto como en su menú, precio en lempiras, sucursales con dirección y teléfono. Un horario que no confirmó se deja `""` y el bot dice que una persona lo confirma.
   Para un negocio de Guatemala o El Salvador, agregar `"moneda": "GTQ"` (quetzales, Q45) o `"moneda": "USD"` (dólares, $3.50). Sin `moneda` el bot cobra en lempiras. El bot también dice el país correcto al hablar con la IA.
3. `whatsapp` en cada sucursal es opcional: si la sucursal tiene su propio WhatsApp, recibe sus pedidos además del dueño.
4. `npm test` revisa que todos los archivos de `negocios/` estén bien escritos.
5. Para cambiar un precio después: editar el archivo, subirlo a GitHub y Render lo actualiza solo.

## 3. Publicarlo (Render) y conectar WhatsApp directo con Meta

El bot habla con la API de WhatsApp de Meta (Cloud API, `meta.js`), sin Twilio: contestarle a un cliente que escribió primero no cuesta nada. Los menús salen con botones y listas de WhatsApp de verdad. Con `META_TOKEN` y `META_PHONE_ID` el bot usa Meta; sin ellos, Twilio (más abajo).

1. **Render:** New > Blueprint, `bot-restaurante/render.yaml` (copia por cliente, ver abajo). Anotar la URL (`https://<servidor>.onrender.com`).
2. **App de Meta:** en [developers.facebook.com](https://developers.facebook.com) > Mis apps > Crear app > tipo Negocio, ligada al Meta Business del cliente (donde Rodrigo es administrador). Agregar el producto **WhatsApp**.
3. **Número:** WhatsApp > Configuración de la API > Agregar número de teléfono, y el código que llega por SMS. Copiar el **identificador del número de teléfono** a `META_PHONE_ID` y el número a `META_NUMERO`. Para probar antes, Meta da un número de prueba gratis en esa misma pantalla.
4. **Token que no vence:** Configuración del negocio > Usuarios del sistema > Agregar (administrador) > Asignar activos: la app y la cuenta de WhatsApp con control total > Generar token con los permisos `whatsapp_business_messaging` y `whatsapp_business_management`. Va en `META_TOKEN`.
5. **Secreto de la app:** Configuración de la app > Básica > Clave secreta de la app, en `META_APP_SECRET`. Sin esto el bot rechaza todo (así nadie más puede hacerse pasar por Meta).
6. **Webhook:** WhatsApp > Configuración > Webhook: URL `https://<servidor>.onrender.com/meta`, token de verificación = el mismo texto que `META_VERIFY_TOKEN`. Después, en Campos del webhook, suscribirse a **messages**.
7. **Plantilla de avisos:** en el WhatsApp Manager > Plantillas de mensajes > Crear, categoría **Utilidad**, nombre `aviso_pedido`, idioma español, cuerpo: `Aviso de su negocio: {{1}}. Detalle: {{2}}`. Cuando Meta la apruebe, poner el nombre en `META_PLANTILLA`. Con ella le llegan al dueño los pedidos aunque no le haya escrito al bot en 24 horas, y al cliente el "su pedido está listo" de un pedido hecho el día anterior. Esas plantillas sí las cobra Meta (centavos), con la tarjeta que se pone en el WhatsApp Manager.
8. **Probar:** escribirle "hola" al número desde otro celular, hacer un pedido y revisar que al dueño le llegue el aviso. En Render > Logs, `[meta]` dice si algo falló.

Lo demás de Render:

- **Blueprint path:** `bot-restaurante/render.yaml`. Para cada cliente, copie el archivo (`render-<cliente>.yaml`), cambie `name` y `NEGOCIO=negocios/<cliente>.json`. Un servidor por cliente: los datos nunca se mezclan.
- **Con Twilio (respaldo):** igual que el bot de Steel Works ([steelworks/bot/README.md](../steelworks/bot/README.md), pasos 2 a 6), webhook `https://<su-servidor>.onrender.com/whatsapp` (POST) y plantilla de avisos en Twilio. Twilio cobra unos $0.005 por mensaje encima de Meta.
- **Usuarios del panel:** en Render > Shell, `npm run usuario -- agregar correo "Nombre" 504XXXXXXXX`. Con el número de WhatsApp, al entrar le llega un código (ver "Seguridad del panel" abajo).

### Seguridad del panel

- **Datos cifrados:** con `DATA_KEY` (Render la genera) los pedidos, nombres, teléfonos, direcciones, conversaciones, usuarios y bitácora se guardan cifrados con AES-256-GCM. Quien copie el disco no puede leer nada, y si alguien cambia un archivo el servidor lo nota y no arranca. En Render el servidor no arranca sin la llave. **Copie `DATA_KEY` al gestor de contraseñas el día que se crea**: si se pierde, los datos no se pueden abrir. No la cambie después de arrancar.
- **Dos pasos:** contraseña de 10 caracteres o más, y después un código de 6 números al WhatsApp de la persona, que vence en 5 minutos. Cinco códigos malos cortan el intento y bloquean esa conexión 15 minutos. "Recordar este teléfono" evita el código en ese teléfono por 30 días; cambiar la contraseña lo borra.
- **Plantilla del código (Meta):** Meta pide que los códigos salgan con una plantilla de categoría **Autenticación**. En WhatsApp Manager > Plantillas: nueva, categoría Autenticación, nombre `codigo_panel`, idioma español, botón "Copiar código". Cuando la aprueben, póngala en `META_PLANTILLA_CODIGO`. Mientras tanto el código sale como aviso normal (llega si la persona escribió al número en las últimas 24 h, o con `META_PLANTILLA`).
- **Bitácora:** el panel tiene la vista Seguridad (en el celular, tocando las iniciales): cómo está protegido, quién tiene acceso y las últimas entradas, intentos fallidos y cambios de pedido, con hora y equipo.
- **Ya estaba:** https forzado, cabeceras de seguridad, sesión de 12 horas en cookie firmada, "Salir" la anula en el servidor, contraseñas con hash scrypt, 5 contraseñas malas bloquean 15 minutos. Lista completa en [SEGURIDAD.md](../SEGURIDAD.md).

## 4. Cobrar antes de cocinar (pedidos que nunca llegan)

Si alguien pide para recoger y nunca llega, el pollo se pierde. Para eso está el bloque `cobro` en `negocios/<cliente>.json`:

```json
"cobro": { "desde": 500, "faltas": 1, "transferencia": "Banco …, cuenta de ahorro …, a nombre de …", "tarjeta": "" }
```

- **desde**: pedidos de ese total o más se pagan antes. Vacío = ninguno por monto; 0 = todos.
- **faltas**: cuando la cocina toca **No vino** en el panel, ese número suma una falta. Con esa cantidad de faltas, sus próximos pedidos se pagan antes (y al dueño le sale el aviso "no vino a recoger 1 vez").
- **transferencia**: los datos de la cuenta, tal cual los da el dueño.
- **tarjeta**: el enlace de pago de una pasarela a nombre del restaurante (PixelPay, Tilopay; Stripe no acepta negocios de Honduras). `{n}` y `{total}` se cambian por el número de pedido y el total.

Sin transferencia ni tarjeta el cobro está apagado y todo funciona como antes.

Cómo va un pedido que se paga antes:

1. El bot da el total con los datos de pago y pide la foto del comprobante. El pedido queda **Por pagar**: sale en el panel, no en cocina.
2. El cliente manda la foto: al dueño y a la sucursal les llega con la foto (si la sucursal tiene WhatsApp propio).
3. Alguien revisa que el dinero esté en la cuenta y toca **Pago recibido**. El pedido pasa a cocina y al cliente le llega "recibimos su pago".
4. El cliente puede tocar **Cancelar pedido** mientras no haya pagado.

Con transferencia, la confirmación es a mano en el panel.

**Tarjeta con confirmación automática (Tilopay).** Con `PAGOS_PASARELA=tilopay` y las claves del restaurante en Render (`TILOPAY_API_USER`, `TILOPAY_API_PASSWORD`, `TILOPAY_KEY`, ver `.env.example`):

1. Cada pedido que se paga antes recibe su propio link de un solo uso, por el total exacto, con el número de pedido como referencia.
2. El cliente paga. Tilopay avisa al bot (`/pagos/aviso/<pedido>`) y el cliente vuelve a una página "Pago recibido".
3. El bot no confía en el aviso solo: le pregunta a Tilopay si ese link tiene un pago aprobado por el total. Si sí, el pedido pasa a cocina, al cliente le llega "recibimos su pago" y a la sucursal el pedido con "Pagado con tarjeta".
4. Si el pago fue rechazado, al cliente le llega que no pasó y que puede intentar otra vez.
5. Tilopay manda el aviso una sola vez, así que cada 2 minutos el bot revisa los pedidos con link de las últimas 3 horas.

Pendiente antes del primer cliente real: confirmar con Tilopay que da servicio en Honduras y en lempiras, y hacer un pago de prueba para revisar los campos del pago (el bot acepta `code: "1"` o un estado "aprobado"; Tilopay no publica ese formato). Sin pasarela, `tarjeta` en el archivo del negocio sigue sirviendo para un link fijo, confirmado a mano. Si en Twilio está activada la protección de archivos con clave (HTTP basic auth on media), la foto no se reenvía al dueño: el aviso llega igual sin foto.

## 5. Venta por cupos y tandas (Gambos)

Para negocios que venden por adelantado y cocinan por tandas. En `negocios/<cliente>.json`:

- Cada producto lleva `"cupos"`: cuántas personas son (Combo individual 1, Duo de Mar 2...). Los adicionales van en 0 y no se venden solos.
- `"cupos": { "dias": [...], "tandas": [...], "porTanda": 12, "anticipacion": 1, "cierre": "21:00", "verDias": 7, "salsas": [...] }`.
  `anticipacion: 1` y `cierre: "21:00"` = cada día se puede pedir hasta las 9 de la noche del día anterior (hora de Honduras).

Lo que hace el bot: arma el pedido, pregunta la salsa de cada combo, si lo recoge o se lo llevan, el día (solo los que siguen abiertos) y la tanda (solo las que tienen cupo, con cuántos quedan). Antes de cerrar vuelve a revisar el cupo, por si otro cliente lo tomó mientras tanto. Si no cabe, ofrece otro día o la lista de espera: el pedido queda "Lista de espera" sin cupo y sin cobro. Los cupos se cuentan de los pedidos guardados (todos menos cancelados y lista de espera), así que un pedido cancelado libera sus cupos y al dueño le llega quién está en espera para escribirle. En el panel, **Cupos** muestra cada día con sus tandas y la lista de espera; Cocina solo muestra los pedidos de hoy, en orden de tanda. El modo IA hace lo mismo con la herramienta `ver_cupos`.

## 6. Lo que el dueño puede hacer por WhatsApp

Desde el número de `OWNER_WHATSAPP`, escribirle al bot **pedidos**: le contesta con los pedidos y clientes pendientes.

## 7. Cancelaciones y mensajes repetidos

- El bot **nunca cancela solo** un pedido que ya entró a cocina. Si el cliente escribe "cancelar mi pedido", le avisa a la sucursal de su último pedido ("Quiere cancelar el pedido PED-…") y le dice al cliente que una persona le confirma. Un pedido que todavía espera el pago sí se cancela con el botón **Cancelar pedido**.
- Cuando la sucursal cancela un pedido desde el panel, al cliente le llega un WhatsApp: "*Sucursal* canceló su pedido PED-…". Una sola vez.
- Los mensajes de un mismo cliente se contestan en orden, uno detrás del otro (dos mensajes seguidos ya no se pisan).
- Si el cliente confirma dos veces el mismo pedido en menos de 30 minutos, no se crea otro: se le repite el mismo número.

## 8. Respaldo de los datos

Antes de instalar con un cliente, y después **una vez al día**, baje un respaldo y guárdelo fuera de Render (por ejemplo en su computadora o en Google Drive):

```bash
LEADS_TOKEN=... DATA_KEY=... node respaldo.js bajar https://su-bot.onrender.com     # baja y comprueba que abre
DATA_KEY=... node respaldo.js comprobar respaldo-2026-11-01.json                   # dice cuántos pedidos y usuarios trae
DATA_KEY=... node respaldo.js restaurar respaldo-2026-11-01.json ./datos-nuevos     # solo en una carpeta vacía
```

El respaldo va cifrado con `DATA_KEY`: sin la llave no se puede leer ni restaurar. Guarde la llave en el gestor de contraseñas, nunca en la misma carpeta que los respaldos. Para restaurar en Render: restaure en una carpeta nueva del disco, apunte `DATA_DIR` a esa carpeta y reinicie.

## 9. Repartidores propios

Si el negocio reparte con su propia gente, se ponen en el archivo del cliente (el WhatsApp de 8 cifras se toma como Honduras):

```json
"repartidores": [
  { "id": "carlos", "nombre": "Carlos", "whatsapp": "+504 9999-0000", "sucursal": "tegucigalpa" },
  { "id": "jose", "nombre": "José", "whatsapp": "9999-0001" }
]
```

`sucursal` es opcional: sin ella, el repartidor lleva pedidos de todas. Los repartidores no instalan nada ni entran al panel; todo pasa por el mismo WhatsApp del negocio.

1. Entra un pedido a domicilio. **No va a cocina todavía**: queda "Esperando envío". El bot escoge al repartidor de esa sucursal con menos entregas (si empatan, al que hace más rato no recibe una) y le manda por WhatsApp: cliente y teléfono, dirección, qué lleva, link de Google Maps, y le pregunta cuánto es el envío. Al dueño le llega quién lo está cotizando.
2. El repartidor contesta **ENVÍO 60** (con varias: "envío 60 1004"). Al cliente le llega el precio y el total, y contesta:
   - **SÍ**: el pedido va a cocina; al dueño y a la sucursal les llega como pedido nuevo, con el envío.
   - **RECOGER**: pasa a ser para recoger, va a cocina y el repartidor queda libre.
   - **CANCELAR**: se cancela; se avisa al repartidor y al dueño.
   Así no hace falta tabla de precios por zona y nunca se cocina algo cuyo envío el cliente no aceptó. Si ningún repartidor contesta, el dueño o la sucursal escriben "envío 60 1004", o lo pasan a cocina desde el panel.
3. Cocina marca **Listo**: al repartidor le llega "pase a recogerlo" con cuánto cobrar, y al cliente "lo lleva Carlos".
4. El repartidor contesta **SALGO** (al cliente: "va en camino", con el total), **ENTREGADO** (al cliente: "gracias"; al dueño, quién lo entregó) o **NO PUEDO** (pasa al siguiente repartidor, nunca de vuelta a uno que dijo que no; si no queda nadie, avisa al dueño). Con varios listos, SALGO los saca todos. Cualquier otra cosa le recuerda sus entregas. Al número de un repartidor el bot no le contesta como a un cliente.
5. En el panel, la tarjeta dice quién cotiza o lleva el pedido y tiene **Pasar a cocina**, **En camino**, **Entregado** y **Otro repartidor** (al anterior le llega que ya no lo lleva).

Igual que los demás avisos, fuera de la ventana de 24 h de WhatsApp el mensaje al repartidor sale con la plantilla aprobada (`META_PLANTILLA`). Conviene que cada repartidor le escriba "hola" al número del negocio el día que empieza.

### La ubicación del cliente llega al repartidor

En un pedido a domicilio el bot pide, además de la dirección escrita, la ubicación de WhatsApp (clip 📎 > Ubicación > Enviar su ubicación actual). Si el cliente manda el pin en vez de escribir la dirección, también sirve. El pin se guarda en el pedido y al repartidor le llega como ubicación de WhatsApp (con Meta) y como link exacto de Google Maps en el texto; en el panel la ficha del pedido tiene «Ver la ubicación exacta». Si el cliente manda el pin después, se lo reenvía al repartidor que ya tiene el envío.

### Revisar que el servidor quedó bien

En Render > Shell: `npm run revisar` dice con ✓, ! o ✗ qué está bien y qué falta (negocio, disco, DATA_KEY, panel,
claves de Meta, WhatsApp del dueño, Claude), y qué hacer en cada caso, sin mostrar ninguna clave.
`npm run revisar -- --en-linea` además le pregunta a Meta por el número y a Claude por la clave (solo lecturas: no
manda mensajes ni gasta crédito).

### El dueño cambia la configuración desde el panel

En **Configuración** el dueño cambia, sin llamar a nadie: pausar o abrir los pedidos por WhatsApp (con su mensaje),
el máximo de apartados (general y por sucursal), los días que abre, la hora de cierre, la anticipación, las fechas
cerradas (feriados), cuánto se paga antes y desde qué monto, si a domicilio paga antes, los datos para transferencia,
y la dirección y el horario de cada sucursal. `POST /api/ajustes` lo revisa con las mismas reglas que el archivo del
negocio, lo aplica al instante (bot, IA y panel) y lo guarda cifrado en `DATA_DIR/ajustes.json`, que gana al archivo.
El respaldo (`respaldo.js`) incluye `menu.json`, `repartidores.json` y `ajustes.json`.

### El dueño cambia su menú desde el panel

En **Menú > Editar menú** el dueño cambia precios y nombres, agrega o quita productos, marca algo **Agotado** (el bot deja de ofrecerlo sin borrarlo) y elige en qué sucursal se vende. Al tocar **Guardar y aplicar** el bot y la IA usan el menú nuevo al instante, sin reiniciar. Se revisa con las mismas reglas que el archivo del negocio y queda guardado (cifrado) en `DATA_DIR/menu.json`, que manda sobre el menú del archivo. Lo que el panel no toca de cada producto (mínimo, anticipo, encargo, descripción) se conserva. Los pedidos que ya entraron se quedan con su precio.

### El dueño cambia su equipo desde el panel

En **Repartidores › Editar equipo** el dueño agrega, cambia, pausa o quita repartidores (nombre, WhatsApp, sucursal y «Recibe envíos») y toca **Guardar y aplicar**. Se aplica al instante: el próximo envío ya lo reparte con el equipo nuevo. Un repartidor pausado termina lo que tiene pero no recibe nuevos; uno con entregas pendientes no se puede quitar (hay que pausarlo). Lo guardado queda cifrado en `DATA_DIR/repartidores.json` y, desde ese momento, manda sobre `repartidores` del archivo del negocio y de `NEGOCIO_PRIVADO`. Cada cambio queda en Seguridad › Actividad.

## 10. Menú por sucursal, mínimos, encargos, anticipo y datos privados

En el archivo del negocio, por producto:
- `"sucursales": ["sps"]`: solo se vende ahí (el menú de cada sucursal muestra solo lo suyo).
- `"minimo": 5`: pedido mínimo de ese producto.
- `"encargo": { "fecha": "2026-12-24", "hasta": "2026-12-15" }`: se pide con tiempo para esa fecha, en un pedido aparte, hasta el día "hasta". No usa los cupos de los días normales y no sale en la pantalla de cocina hasta ese día.
- `"anticipo": 50`: de este producto se paga antes el 50 %. El resto, al recibir.

En `cobro`: `"domicilio": false` (a domicilio no se paga antes: se le paga al repartidor) y `"anticipo"` para todo el negocio.
En `cupos`: `"porPedido": true` (cada pedido aparta 1 lugar: tope de apartados), `"porSucursal": true` (cada sucursal su propio tope). Con una sola tanda el bot solo pregunta el día.

**Aprobar el pago por WhatsApp:** cuando llega el comprobante, al dueño y a la sucursal les llega "conteste *OK 1001*". Esa respuesta desde el número del dueño o de la sucursal confirma el pago, sin abrir el panel, y al cliente le llega que su apartado quedó confirmado.

**Datos privados:** el repositorio es público. Los WhatsApp de sucursales y repartidores y la cuenta del banco van en la variable `NEGOCIO_PRIVADO` de Render, no en el archivo:

```json
{ "sucursales": { "sps": { "whatsapp": "+504 ..." } }, "repartidores": [ ... ], "cobro": { "transferencia": "Banco ..., cuenta ..., a nombre de ..." } }
```

## Lo que todavía no hace

- Cobrar el costo del envío por zona: el bot pide la dirección y dice que el costo lo confirma el negocio.
- Pago con tarjeta: el código para Tilopay está hecho pero nunca se probó con una cuenta real (ver la sección 4). PixelPay todavía no está conectado.
- Inventario y aviso automático a proveedores (está en los paneles de demostración, falta conectarlo aquí).
- Nunca se ha probado con WhatsApp real (Meta o Twilio) ni con una clave real de Claude. Las pruebas de `npm test` simulan los dos. La prueba real se hace con el número de prueba de Meta, nunca con el número de un negocio.
- El respaldo diario no es automático todavía: hay que correr `respaldo.js bajar` (o programarlo en una computadora).

## 11. Ubicación en vivo, pago antes del envío y proveedores

- **Precio del envío**: el repartidor contesta solo el número ("120", "son 120", "L 120"). "ENVÍO 120" también sirve.
- **Pago por transferencia también a domicilio** (`cobro.domicilio: true`): primero el repartidor dice el envío, el cliente lo acepta y le llegan los datos para pagar la comida. Con el comprobante aprobado ("OK 1001" o "Pago recibido" en el panel) el pedido entra a cocina. El envío se le paga al repartidor al recibir.
- **Ubicación en vivo** (`ubicacion.js`, necesita `PUBLIC_URL`): con SALGO, el repartidor recibe un link `/r/<código>` para compartir su ubicación con la página abierta, y el cliente recibe `/seguir/<código>` con el mapa. Son códigos al azar, distintos para cada uno. La ubicación solo vive en la memoria y deja de funcionar al entregar.
- **Proveedores** (en `NEGOCIO_PRIVADO`, porque llevan teléfonos): `"proveedores": [{ "id", "nombre", "producto", "whatsapp", "sucursal", "nota" }]`. El panel muestra lo que ya está pedido para los próximos días y arma el mensaje de WhatsApp para cada proveedor.
- **Panel**: tiene vista de Repartidores (equipo, quién está libre, envíos de hoy) y Pedidos en tablero o en lista con buscador.

## 12. Horario por sucursal y clientes que regresan

**Horario.** Cada sucursal puede llevar `horas` en el archivo del cliente (hora de Honduras). Es opcional: sin `horas` la sucursal atiende a cualquier hora, como antes (`horario` sigue siendo solo el texto que ve el cliente).

```json
"horas": { "todos": "10:00-22:00", "viernes": "10:00-02:00", "domingo": "cerrado" }
```

- `todos` vale para los días que no se escriben. `10:00-02:00` cierra de madrugada.
- Si **todas** las sucursales están cerradas, el bot contesta solo que están cerrados y cuándo abren, y no toma nada.
- Si una está cerrada y otra abierta, el bot sigue atendiendo, pero no deja confirmar un pedido para la cerrada y dice cuándo abre.
- Los apartados por cupos y los encargos (son para otro día) no se bloquean por horario.
- La pausa del panel sigue funcionando igual y manda sobre el horario.
- Por ahora las horas se cambian en el archivo del cliente, no desde el panel.

**Clientes que regresan.** El bot reconoce el número de WhatsApp: si ese número ya hizo un pedido o una reservación, lo saluda por su nombre ("¡Hola, Ana!") y ya no le pregunta a nombre de quién va el pedido. El nombre sale de los pedidos guardados (también de los archivados); no hay que configurar nada.

## 13. Medidor de mensajes y de Claude

Desde el 1 de octubre de 2026 Meta cobra cada respuesta del bot (mensaje de servicio) después de 1,000 gratis al mes por número. Lo que el dueño escribe desde su app WhatsApp Business es gratis. El medidor (`uso.js`) cuenta, por día en hora de Honduras:

- **Enviados:** cada mensaje que sale por `meta.js`, por destinatario (`cliente`, `dueno` = dueño o sucursal, `repartidor`) y por tipo (texto, botones, imagen, plantilla).
- **Cobrados y gratis:** lo que Meta dice en cada estado `delivered` (objeto `pricing`). Se cuenta una vez por mensaje. Lo que no mandó el bot (por ejemplo, lo que el dueño manda desde su app) queda como `otro`.
- **Claude:** tokens de todas las llamadas de cada turno (entrada, caché leída, caché escrita, salida) y su costo en dólares para `claude-haiku-5-5`.

No cambia ninguna respuesta del bot. Se guarda en `DATA_DIR/uso.json`, cifrado con `DATA_KEY`, solo números (ni teléfonos ni textos), 120 días.

`GET /api/uso` (con sesión del panel o `Authorization: Bearer <LEADS_TOKEN>`) devuelve lo del mes y los últimos 31 días (`?dias=` hasta 120). El costo de Meta es una estimación: cobrados × `META_PRECIO_USD` (por defecto 0.0112, lo que muestra Insights en Honduras en diciembre de 2026). Lo exacto siempre está en Meta Business > Insights.

Los ids de mensajes ya contestados se guardan en `DATA_DIR/vistos.json` (cifrado), para que un reinicio no conteste dos veces un reintento de Meta.

**Prueba gratis y contador en el panel.** En el archivo del cliente: `pruebaHasta` (último día gratis, AAAA-MM-DD) y `mensajesIncluidos` (respuestas a clientes que incluye su plan). La pantalla Hoy muestra los días que quedan y las respuestas del mes contra las incluidas (amarillo al 80%, rojo al 100%). El aviso de fin de prueba no sale como mensaje aparte: va **una sola vez**, como una línea extra dentro del primer aviso al dueño (`OWNER_WHATSAPP`) desde `avisoPruebaDesde` (o 3 días antes, `avisoPruebaDias`), así no cuesta un mensaje más. Queda anotado en `DATA_DIR/aviso-prueba.json` para que no se repita; solo vuelve a salir si cambia `pruebaHasta`.

## 14. Mensualidad por Stripe: sin pago, el bot se apaga solo

`suscripcion.js`. Stripe avisa a `POST /stripe` cada vez que se paga (o no se puede cobrar) la mensualidad del link de pago.

- **Vence**: el día después de la prueba (`pruebaHasta` en el archivo del negocio) o, si ya pagó, el fin del mes que cubre la última factura pagada.
- **Gracia**: `SUSCRIPCION_GRACIA_DIAS` (2 por defecto). En esos días el panel del dueño muestra "pago pendiente" con el botón Pagar (`SUSCRIPCION_LINK`).
- **Después de la gracia**: el bot no le contesta a los clientes ni manda avisos (tampoco gasta Meta ni Claude). El dueño y los repartidores sí. La configuración del dueño no se toca.
- **Al pagar**: Stripe avisa, y el bot vuelve a contestar al instante, sin deploy.
- Sin `STRIPE_WEBHOOK_SECRET` todo esto está apagado: el bot nunca se corta por pagos.
- **Seguro**: aunque el secreto esté puesto, el corte solo se arma cuando Stripe ya llegó a `/stripe` con firma buena al menos una vez. Si el webhook no existe o apunta mal, el bot no puede saber si el cliente pagó, así que no se corta ni le muestra "pago pendiente" a un cliente que sí pagó. El log del arranque dice si Stripe ya llegó.
- Si el cliente pagó por otro lado, o pagó antes de que existiera el webhook: `"pagadoHasta": "AAAA-MM-DD"` en el archivo del negocio (va con el deploy) o `SUSCRIPCION_PAGADO_HASTA=AAAA-MM-DD` en Render. Con Sabor a Pueblo: pagó el 20 dic. 2026 por Stripe (factura NJCZQ3FN-0001, cubre hasta el 20 ene. 2027), cuando todavía no había webhook.
- El primer pago que llega queda como "el cliente" (cus_...); pagos de otros clientes en la misma cuenta de Stripe no cuentan. Para fijarlo a mano: `SUSCRIPCION_CLIENTE=cus_...`.

En Stripe: Developers > Webhooks > Add endpoint, URL `https://<servicio>.onrender.com/stripe`, eventos `invoice.paid`, `invoice.payment_failed`, `customer.subscription.deleted`, `checkout.session.completed`. Copie el "Signing secret" (whsec_...) a `STRIPE_WEBHOOK_SECRET` en Render. El estado queda en `DATA_DIR/suscripcion.json` (cifrado).

### Instalación pendiente

`"instalacion": { "pendiente": true, "monto": 15000, "vence": "AAAA-MM-DD" }` en el archivo del negocio.

- El panel (Hoy) muestra "Pago pendiente de la instalación del sistema" con el monto y, si hay `vence`, la fecha de pago y el día en que el asistente se pausa.
- Sin `vence` solo informa: nunca pausa nada.
- Con `vence`: vence al final de ese día (hora de Honduras); 2 días después (`graciaDias`, 2 por defecto) el bot deja de contestarle a los clientes, igual que con la mensualidad. Dueño y repartidores sí.
- Pagada: `"pendiente": false` en el archivo (va con el deploy) o `INSTALACION_PAGADA=si` en Render (al instante).

## Correos medidos (abiertos y clics)

`correos.js` y `correos.json`: para saber si el dueño abrió un correo de Casa Digital y qué botón tocó.

- Cada correo va en `correos.json` con un `id` al azar, el asunto, la imagen del encabezado y sus enlaces (`pagar`, `panel`...).
- En el correo, los botones apuntan a `https://<bot>/c/<id>/ir/<enlace>`: anota el clic y lleva al enlace del archivo, nunca a otro lado.
- La apertura se anota cuando el correo carga `https://<bot>/c/<id>/imagen.png`, que lleva a la imagen del encabezado. Tiene que ir como imagen remota: el conector de Gmail las quita en los borradores, así que en Gmail se mete con **Insertar foto > Dirección web (URL)**. Apple Mail y Gmail precargan imágenes, así que "abierto" puede salir sin que lo lea; el clic sí es la persona.
- Se ve en `https://<bot>/correos`. Si ya entró al panel con un correo de `CORREOS_USUARIOS` (por defecto rodrigo.herrera@clientiatech.com), lo ve sin clave; si no, pide la clave `CORREOS_CLAVE` (si no está, `LEADS_TOKEN`). El dueño del restaurante no lo ve. Se guarda en `DATA_DIR/correos.json`, cifrado, solo fechas.

## 15. Finanzas y Facturas

El panel trae dos secciones nuevas para el dueño (archivo `finanzas.js`, datos en `DATA_DIR/finanzas.json`, cifrados con `DATA_KEY` y dentro del respaldo):

- **Finanzas:** ventas de hoy, 7 días, el mes o el mes pasado comparadas con el periodo anterior; ventas por día; estado de resultados (ventas, ISV incluido, costo de la comida, gastos y lo que le queda); cómo le pagaron; los platos que más le dejan; el ISV cobrado; **cierre de caja** (ventas de mostrador, efectivo contado y la diferencia); **gastos** por categoría; **costo de cada plato** y qué productos pagan ISV 18 %. Botón «Descargar para el contador» (CSV con ventas, gastos y facturas).
- **Facturas:** nueva factura (desde cero o con «Facturar» en un pedido), consumidor final o con RTN, ISV 15 %, 18 % o exento, descuento, total en letras, imprimir o guardar PDF, anular con motivo.
- **Regla del SAR:** solo sale «FACTURA» cuando el dueño llenó sus datos del SAR (razón social, RTN, dirección, CAI, 000-001-01, rango, fecha límite) **y** confirmó que el SAR autorizó ese CAI para emitir desde un sistema. Si no, el panel hace «COMPROBANTE DE VENTA» con su propia numeración (CV-000001) y la leyenda «sin valor fiscal». No emite fuera del rango ni después de la fecha límite. Antes de usarlo con un cliente, que lo revise su contador.
- Para esconderlas en un negocio: `"finanzas": false` en su archivo `negocios/<cliente>.json`.

### Panel de demostración

Es **solo para enseñarlo en llamadas** (rodrigo, 26 dic): no se enlaza desde el sitio y la página publicada va cifrada. `DEMO_CLAVE=<clave> npm run demo-panel` arma `panel/demo/dist/panel.html` (cifrada con AES-256-GCM; sin la clave no se puede leer) y se publica en https://clientiatech.com/demos/panel.html. Sin `DEMO_CLAVE` solo sale `panel-abierto.html` para probar en la compu; ese archivo no se sube. Si se cambia la clave, avisarle a rodrigo. Es el mismo panel con un restaurante inventado («Fogón del Valle», `panel/demo/negocio-demo.json`): `simulador.js` contesta las rutas dentro de la página con pedidos de ejemplo generados a la hora del que mira, y Finanzas y Facturas usan la lógica real de `finanzas.js`. Nada sale de la página ni se guarda. Después de cambiar el panel, vuelva a correr `npm run demo-panel` y suba el resultado.
