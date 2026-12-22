# Qué vender, a qué precio y a quién: plan de Clientia Tech

16 de noviembre de 2026. Documento interno: aquí van precios y márgenes, no se le manda a ningún cliente.

> **Revisión del 21 de diciembre de 2026 (lo que cambió desde que se escribió esto):**
> - **Primer cliente que paga:** Con Sabor a Pueblo. Lo acordado desde el principio: L15,000 de instalación + L2,500 al mes. Pagó el primer mes (L2,500) por Stripe el 20 de diciembre (cubre hasta el 20 de enero); la instalación de L15,000 está pendiente.
> - **Encargos de Navidad:** se cerró sin ventas. No se ofrece más en 2026; se puede repetir para Semana Santa o Navidad 2027.
> - **El costo real es mucho más alto que el de la tabla.** Meta cobra cada respuesta del bot después de las primeras 1,000 del mes (US$0.0112 en Honduras, según el Insights de rodrigo). Con Sabor a Pueblo, del 18 nov. al 20 dic.: 7,466 respuestas y US$70.31 de Meta, más Dualhook US$12, Render US$7.25 y Claude unos US$5-10. Son unos **US$95-100 (≈ L2,600) en un mes de Navidad**, contra L2,500 que entran (US$87.73 netos después de Stripe). Un mes normal (100-250 respuestas al día después del arreglo del 12 dic.) baja a unos US$45-90.
> - Por eso la propuesta del consejo (12 y 20 dic.) es que cada plan incluya un número de respuestas (Pedidos 3,000) y paquetes de 1,000 por L550 si se pasa. **No está aprobada por rodrigo todavía**: no se le promete a ningún cliente hasta que la apruebe. A Ricardo no se le cobra nada extra en enero; se habla en febrero con sus números.
> - Las columnas "Lo que nos cuesta" y "Lo que queda" de abajo son del 16 de noviembre y ya no valen.

## La decisión en corto

1. **Tres planes fijos, nada más.** El de entrada no cobra instalación. Así se quita el L15,000 que hizo caer a los tres interesados.
2. **Un producto de temporada ya: Encargos de Navidad.** Es lo que ya construimos para la pierna de Con Sabor a Pueblo, y diciembre es justo ahora.
3. **Nosotros armamos el menú.** Nunca más "mándenos su menú". Lo copiamos de sus redes y le preguntamos al dueño si está bien.
4. **Primero cerrar y entregar Con Sabor a Pueblo.** Un cliente funcionando vende más que cualquier video.

Todo lo que sigue sale de lo que ya pasó en la campaña (16 contactos, 5 respuestas, 3 que oyeron la propuesta, 0 clientes) y de lo que el bot ya hace hoy. Donde digo "mi criterio", es opinión, no un dato.

## Los tres planes

Todos llevan los primeros 30 días gratis, sin comisión por pedido, y el dueño puede cancelar cuando quiera. Antes de prender la prueba, el dueño tiene que saber por escrito cuánto paga después y qué incluye.

| | **Pedidos** (entrada) | **Negocio** (el que más conviene) | **Cadena** |
|---|---|---|---|
| Para quién | Un local que quiere ordenar sus pedidos de WhatsApp | Negocio con repartidores propios, apartados o 2 sucursales | 3 a 5 sucursales |
| Instalación | **L0** | L7,500 (mitad día 30, mitad día 60) | L15,000 (mitad día 30, mitad día 60) |
| Mensualidad | **L2,500** | **L3,500** | **L5,500** |
| Lo que incluye | WhatsApp con IA que toma el pedido completo y da el total, pedido a la pantalla de cocina, aviso al dueño, "su pedido está listo" al cliente, panel con ventas del día y lo más pedido, menú que el dueño edita, pausar pedidos, 1 sucursal | Todo lo de Pedidos, más: repartidores propios (se asigna al más libre, el cliente recibe "en camino" y la ubicación del repartidor), cobro antes por transferencia con comprobante, apartados y encargos con cupo y anticipo, hasta 2 sucursales con menú propio | Todo lo de Negocio, cada sucursal con su WhatsApp de avisos y su cocina, ventas por sucursal |
| Lo que nos cuesta al mes (aprox.) | L650 | L700 | L900 |
| **Lo que queda al mes** | **≈ L1,850** | **≈ L2,800** | **≈ L4,600** |

Cómo saqué el costo: servidor Render con disco US$7.25, IA de Claude con tope diario (el modelo más barato) unos US$10 a 15, y lo que cobre Meta por mensajes. Es lo que ya se calculó antes: US$20 a 25 por cliente al mes, a unos L26.5 por dólar. Cadena sube porque hay más conversaciones. Son estimaciones, hay que revisarlas con la primera factura real.

**Por qué así (mi criterio):**
- Los tres que se cayeron se cayeron en la instalación, no en la mensualidad. Con Pedidos, el dueño no pone nada al principio y en el día 31 paga L2,500, que es lo mismo que ya se le había dicho a Libby's y a Gambos.
- La ganancia de verdad está en la mensualidad. Un cliente de Pedidos que se queda un año deja unos L22,000 netos. La instalación es un extra, no la base.
- Si alguien pide rebaja, se baja la instalación, nunca la mensualidad. Si alguien en Pedidos quiere repartidores o apartados, sube a Negocio.
- Pedidos no tiene repartidores ni cobro antes a propósito: así hay una razón clara para subir de plan.

**Con Sabor a Pueblo:** se respeta lo que ya se le dijo (L15,000 en dos mitades + L2,500/mes). Si el dueño se frena por la instalación, se le ofrece Negocio (L7,500 + L3,500/mes). En un año sale parecido para nosotros (L45,000 contra L49,500) y para él es más fácil entrar.

**Lo que no se vende todavía:** pago con tarjeta (el código de Tilopay nunca se probó con una cuenta real), inventario con aviso a proveedores, costo de envío por zona. Si un dueño lo pide, se dice "eso viene después" y no se cobra.

## Cómo contestar las dos cosas que mataron las ventas

**"¿Cuánto cuesta?"** Se contesta con el plan que le toca, completo, en un solo mensaje:

> Le cuento cómo funciona: los primeros 30 días no paga nada. Si le sirve, desde el día 31 son L2,500 al mes, sin pagar instalación y sin comisión por pedido. Si un mes ya no le sirve, lo apagamos y su WhatsApp sigue igual que antes. ¿Le parece si lo dejamos funcionando esta semana?

(Para Negocio: "...son L3,500 al mes, y la instalación de L7,500 se paga en dos partes, la primera en el día 30".)

**"Mándenos el menú" o el dueño que no manda nada.** Coco Chicken aceptó la prueba y nunca mandó el menú. Desde ahora:

1. Armamos el menú nosotros con lo que publican en TikTok, Facebook, Instagram o PedidosYa.
2. Le mandamos al dueño una sola pregunta: "Así quedó su menú, ¿está bien o le cambio algo?".
3. Del dueño solo se necesitan tres cosas: que diga si el menú está bien, a qué número le llegan los pedidos, y conectar su WhatsApp en Meta en una llamada de 15 minutos.

## Producto de temporada: Encargos de Navidad

**Qué es:** del 1 al 31 de diciembre, el WhatsApp del negocio toma encargos para el 24 y el 31 (pierna, pavo, nacatamales, pasteles, cenas). Pide el anticipo con la foto del comprobante, tiene un tope de encargos por día, cierra en la fecha que el dueño diga y le da a cada cliente su número de encargo. El dueño ve todos los encargos en el panel, por día y por hora de entrega.

**Ya está hecho:** es la función de apartados con cupo, cierre y anticipo, y las reglas de la pierna de Con Sabor a Pueblo (mínimo de libras, anticipo del 50%, fecha límite). No hay que construir nada; solo cargar el menú de cada negocio.

**Precio:** **L3,900 por diciembre, pago único**, la mitad al empezar y la mitad el 15 de diciembre. Sin prueba gratis, porque la temporada dura un mes. Si en enero quiere seguir, pasa al plan Pedidos (L2,500/mes, sin instalación). Nos cuesta unos L650 el mes, quedan unos L3,250.

**Por qué ahora (mi criterio):** es una venta con fecha. El dueño no tiene que creer en algo para siempre, solo en diciembre, y diciembre es cuando los encargos por WhatsApp se le desordenan. Y es la puerta para que en enero se quede.

**A quién:** negocios que ya reciben encargos por WhatsApp: carnicerías y asaderos (pierna), panaderías y reposterías (pasteles), los que venden nacatamales, y restaurantes que hacen cenas para llevar. Los que ya tenemos en la lista y venden carne: Cholucarnes & Más, Carniceros, Carnes El Argentino, Asados Mary, Carnitas Mary.

**Fechas:** escribir esta semana (16 al 22 de noviembre). Si el 25 de noviembre nadie dijo que sí, se deja hasta Semana Santa, que funciona igual.

**Primer mensaje** (sin precio, como dice la regla):

> Buenas, le escribe Rodrigo Herrera, de Clientia Tech. Somos hondureños y armamos sistemas de pedidos por WhatsApp para negocios de aquí. Vi que ustedes reciben encargos por WhatsApp. Para diciembre le dejamos su WhatsApp tomando los encargos del 24 y el 31 solo: pide el anticipo, lleva la cuenta de cuántos le quedan y le pasa la lista ordenada por día y hora. Si usted no es el dueño, ¿me haría el favor de pasarle este mensaje? Le puedo mandar un video corto de cómo se ve.

Para el video se usa la demo que ya existe: https://clientiatech.com/demos/con-sabor-a-pueblo.html (se le dice que es una demostración con otro negocio). No se hace video ni panel nuevo hasta que el dueño diga que sí.

## Lo que el código ya puede vender

| Ya hecho | A quién le sirve | Plan |
|---|---|---|
| Pedido completo con total y a la pantalla de cocina | Cualquier comedor que recibe pedidos por WhatsApp | Pedidos |
| Repartidores propios: asignación, SALGO / ENTREGADO, ubicación en vivo | Negocios con motos propias (pollerías, carnicerías, agua purificada a domicilio) | Negocio |
| Cobro antes con comprobante y "No vino" | Los que pierden comida por pedidos que nadie recoge | Negocio |
| Apartados con cupo, cierre y anticipo | Ventas solo de fin de semana, tandas, encargos | Negocio, o Navidad |
| Menú por sucursal y avisos por sucursal | Cadenas pequeñas (Loca Luna) | Cadena |
| Panel de cotizaciones y facturas de Steel Works (demo, sin conectar) | Talleres y fábricas | No vender todavía: primero restaurantes |

Agua purificada a domicilio entra en mi criterio porque es exactamente el mismo flujo (producto, dirección con ubicación, repartidor propio). Es la única idea fuera de comida que vale probar, y solo después de tener el primer cliente de comida.

## A quién escribirle ahora y a quién no

**Sí, en este orden:**
1. **Negocios de fin de semana o por encargo** que se agotan y ya apartan por WhatsApp, como Con Sabor a Pueblo. Es el único tipo de dueño que llamó solo. Súper Burras entra aquí (puestos en SPS, delivery por un solo número).
2. **Pollerías y asaderos con repartidores propios.** Lo que más nos diferencia de la IA gratis de Meta es la parte del repartidor y la cocina, no contestar.
3. **Cadenas pequeñas donde Rodrigo tiene contacto directo con el dueño** (Loca Luna).

**No:** hoteles (tienen sus sistemas), franquicias grandes, negocios que solo venden por PedidosYa, Guatemala y El Salvador hasta tener el primer cliente en Honduras. Nunca a dos rivales con el mismo material (Tito Wings, Alitas de la Alemán, Loca Luna).

## Próximos pasos, en orden

1. **Terminar Con Sabor a Pueblo.** Prueba real de una hora con el número de prueba de Meta, luego conectar su número. Es el primer cliente: si funciona, es la prueba para todos los demás. Lo que falta del dueño está en `con-sabor-a-pueblo/PUESTA-EN-MARCHA.md`.
2. **Mandarle a Loca Luna el video** (ya está hecho) con el plan Cadena. El dueño se contacta directo, no por el número del negocio.
3. **Mandar el mensaje de Navidad** a los negocios de carne y encargos de la lista, 10 por día, del 16 al 22 de noviembre.
4. **Contestarle a Carnes El Argentino** si todavía no se hizo. Dijo "hable amigo" el 26 de octubre.
5. **Hacer los seguimientos** a los 8 que tienen el mensaje nuevo en la página de WhatsApp. En toda la campaña se mandaron 0 seguimientos, y Con Sabor a Pueblo llamó justo después de uno.
6. **Cuando alguien pregunte el precio**, contestar ese mismo día con el texto de arriba. No mandar video ni panel nuevo antes del sí.
7. **Cobrar:** la instalación y diciembre por enlace de Stripe (ya está activo) o por transferencia. La mensualidad, suscripción de Stripe desde el día 31.
8. **Pedir referidos:** al cliente que nos pase otro negocio que se quede, un mes gratis. Cuesta L650 y no hay que buscar a nadie.
9. **Antes del primer cobro**, que un abogado revise el acuerdo de servicio (`kit-cliente/3-acuerdo-de-servicio.md`).
10. **Anotar todo en `campana/registro-campana.csv`**: quién contestó, quién preguntó precio, quién dijo que no. Sin eso no se sabe qué funciona.

## Lo que no se hace

- No prometer ventas ni "más pedidos". Se promete lo que el bot hace: pedidos ordenados a la cocina y al dueño.
- No poner precios en el primer mensaje ni en correos de Harvey.
- No construir paneles, videos ni funciones nuevas para alguien que todavía no dijo que sí.
- No hablar mal de PedidosYa ni de la IA de Meta.
