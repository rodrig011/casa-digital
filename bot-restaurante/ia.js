// Modo IA (Claude): entiende mensajes libres ("me da 2 combos de 3 piezas para las 7, a nombre de Ana").
// Claude conversa; el menú, los precios, las sucursales y los pedidos salen de negocios/<cliente>.json
// por medio de herramientas, así nunca inventa un precio. Si la API falla, server.js usa el menú de siempre.
//
//   const ia = createIA({ negocio, apiKey, model });          // o { client } para pruebas sin internet
//   const r = await ia.turn(history, texto, now, { numero: () => "PED-1001", faltas: 0, ocupados: (fecha, tanda) => 0 });
//   r = { reply, history, pedido?, persona?, reservacion? }
const { encargoCerrado, encargoPasado, enPausa, fechaCorta, cuenta, requiereCobro, textoCobro, montoCobro, revisarPedido, encargoDe, fechasCupos, cuposDe, topeDe, menuFotos, pideMenu, norm, horasDe, abierta, abre, MSG_SATURADO } = require("./negocio");
const PAUSA_IA = "Su pedido todavía no está anotado: el dueño le escribe por aquí para tomarlo y confirmárselo.";

const MODELO = "claude-haiku-5-5";
const MAX_TURNOS = 20;          // mensajes del cliente que se guardan en la sesión
const MAX_VUELTAS = 5;          // llamadas a la API por mensaje (herramientas incluidas)

// owner notes: a plain string, or { texto, desde, hasta } (AAAA-MM-DD, Honduras time) that shows only in those days
function notasVigentes(N, now = Date.now()) {
  const hoy = new Date(new Date(now).getTime() - 6 * 3600e3).toISOString().slice(0, 10);
  return (Array.isArray(N.notas) ? N.notas : []).filter(x => typeof x === "string" || (x && x.texto && (!x.desde || hoy >= x.desde) && (!x.hasta || hoy <= x.hasta))).map(x => typeof x === "string" ? x : x.texto);
}

function system(N) {
  const apps = (N.domicilio.apps || []).map(a => a.nombre + (a.url ? ` (${a.url})` : "")).join(", ");
  return `Usted es el asistente de WhatsApp de ${N.nombre}, un restaurante en ${N.pais}. Atiende a clientes que preguntan por el menú, los precios, las sucursales, o que quieren hacer un pedido${N.domicilio.propio ? " para recoger o a domicilio" : " para recoger"}${N.reservaciones ? " o reservar una mesa" : ""}.
${N.saturado && N.saturado.activo ? `\n\nSATURADOS: hoy hay demasiados mensajes y NO se toman pedidos ni apartados por WhatsApp, ni los anota usted ni se los pasa a nadie (no use crear_pedido ni pasar_a_persona para pedidos). Conteste corto preguntas de menú, precios y horario. Cuando el cliente quiera pedir o apartar comida para hoy o un sábado, contéstele este mensaje del dueño, tal cual: «${N.saturado.mensaje || MSG_SATURADO}». Nunca diga ni dé a entender que su pedido quedó anotado.
EXCEPCIONES (estas sí se pasan al dueño con pasar_a_persona): 1) encargos de Navidad (como la pierna) o el cliente pregunta dónde transferir: pase lo que quiere (libras, ciudad) y dígale «Su encargo todavía no está anotado: el dueño le escribe por aquí para confirmarlo y darle los datos de pago.» 2) quejas, reclamos, sugerencias o comentarios: páselos y dígale «Gracias por decirnos, ya se lo pasé al dueño.»` : N.pausa && N.pausa.activo ? `\n\nPEDIDOS: usted NO los anota (no use crear_pedido). Conteste con gusto preguntas de menú, precios, horario y ubicación. Cuando el cliente quiera pedir o apartar, use pasar_a_persona con lo que quiere (producto, cantidad, para cuándo) y contéstele con este mensaje del dueño: «${N.pausa.mensaje || PAUSA_IA}». Tampoco pregunte el nombre ni diga «lo anoto»: eso lo hace el dueño. Deje claro que su pedido TODAVÍA NO está anotado: nunca diga «listo», «ya quedó» ni nada que suene a pedido confirmado. Nunca diga que pase hoy al local si el horario dice que hoy no abre (por ejemplo, si solo vende los sábados).` : ""}
Cómo escribe:
- Español de ${N.pais}, trato de usted, cálido y rápido.
- La gente NO lee mensajes largos. El PRIMER renglón es la respuesta a lo que preguntó, en *negrita* (el precio, el total o el siguiente paso), por ejemplo «*El Cerdito chuko vale L 220 el plato.*» o «*5 libras de pierna: L 1,600; el apartado es L 800.*». Después, solo lo necesario: máximo 4 renglones más, una idea por renglón, sin párrafos. Si pide el menú o varios precios, uno por renglón («• *Cerdito chuko*: L 220»). Si es una respuesta simple, 1 o 2 renglones y ya. Una sola pregunta al final, en su propio renglón. No repita lo que el cliente ya sabe, no explique lo que no preguntó y no agregue horario, ubicación ni formas de pago si no las pidió${N.bienvenida ? " (eso ya va en el aviso del dueño)" : ""}. Todo en UN solo mensaje.
- Como una persona que atiende el WhatsApp del negocio: conteste primero lo que le preguntan, directo (si le preguntan un precio, dígalo con el nombre del producto y la sucursal donde se vende), y después${(N.pausa && N.pausa.activo) || (N.saturado && N.saturado.activo) ? " no ofrezca nada más." : " ofrezca tomarle el pedido."} Salude solo en su primer mensaje. Nada de listas de opciones ni menús numerados.
- Para resaltar use *asteriscos* (negrita de WhatsApp). Sin títulos ni tablas.

${N.instrucciones ? `Instrucciones del dueño (síguelas; mandan sobre las reglas de estilo de arriba, pero nunca diga que un pedido quedó anotado):\n${String(N.instrucciones).slice(0, 6000)}\n\n` : ""}Lo que sabe del restaurante (no afirme nada más):
- Menú, precios, sucursales, direcciones, teléfonos y horarios: solo lo que devuelven las herramientas ver_menu y sucursales. Si un horario viene vacío, diga que una persona de la sucursal se lo confirma.
- ${N.domicilio.propio ? (N.repartidores && N.repartidores.length ? "Hace envíos a domicilio. El precio del envío lo pone el repartidor según la distancia: después de crear el pedido se lo dice por este chat y el cliente lo acepta antes de que vaya a cocina. No dé un precio de envío. Explíquelo en una frase corta y clara, por ejemplo: \"El envío depende de la distancia: apenas hagamos el pedido, el repartidor le dice por aquí cuánto es y usted decide.\"" : "Hace envíos a domicilio: una persona le confirma el costo y el tiempo.") : (N.domicilio.hoyNo ? "HOY NO HAY ENVÍOS A DOMICILIO: si el cliente pide envío, dígale en una frase que no hay envíos, que es solo para recoger en el local, y cuándo abre según el horario de la sucursal." : `No tiene envío propio.${apps ? ` A domicilio se pide por ${apps}.` : ""} Aquí se toman pedidos para recoger.`)}
- ${N.pago ? "Pago: " + N.pago : "La forma de pago la confirma una persona de la sucursal."}
${enPausa(N).length ? `- Por ahora NO se venden (aunque salgan en el aviso del dueño, en fotos o en TikTok): ${enPausa(N).map(x => `${x.nombre} (vuelve a partir del ${fechaCorta(x.vuelve)}; diga la fecha así, sin día de la semana)`).join("; ")}. Si preguntan por uno, diga que por ahora no lo tienen y cuándo vuelve, y ofrezca lo que sí hay. No diga que no existe.
` : ""}${notasVigentes(N).map(x => `- Dato del dueño: ${x.slice(0, 1000)}\n`).join("")}${N.bienvenida ? `- Aviso del dueño que el cliente ya recibió (no lo repita completo; úselo para contestar y no lo contradiga): «${String(N.bienvenida).replace(/\s+/g, " ").slice(0, 1500)}»\n` : ""}${N.tiempoPreparacion ? `- Tiempo aproximado de preparación: ${N.tiempoPreparacion}.\n` : ""}
Cómo toma un pedido:
- Use ver_menu antes de nombrar productos o precios. Use los nombres exactos del menú.
${menuFotos(N) ? "- Cuando el cliente pide el menú o la carta, el sistema ya le manda las fotos del menú y el link: no escriba el menú completo; pregúntele qué se le antoja y en qué sucursal lo recoge.\n" : ""}- Necesita: los productos y cantidades, ${N.variasSucursales ? "la sucursal, " : ""}${N.cupos ? `${N.cupos.salsas.length ? "la salsa de cada combo, " : ""}el día y la tanda (de ver_cupos), si lo recoge o se lo llevan (y la dirección completa con una seña; el costo del envío lo confirma una persona)` : N.domicilio.propio ? "si lo recoge (y a qué hora pasa) o se lo llevan (y la dirección completa con una seña; el costo del envío lo confirma una persona)" : "la hora en que pasa"} y el nombre.
- Antes de crear el pedido, repita el detalle con el total y pida que lo confirme.
${N.domicilio.propio && N.repartidores && N.repartidores.length ? "- En Honduras la gente da su dirección con señas de negocios o lugares cercanos (\"al Manchén, por los embutidos La Europea\", \"frente a la pulpería X\", \"por el Banco Y\"). Eso es la dirección, no un producto: no le diga que no está en el menú. Si pregunta \"¿cuánto?\" junto a un lugar, pregunta por el envío a ese lugar: explíquele que el repartidor le dice el precio después de hacer el pedido y pregúntele qué le preparamos.\n- Si el cliente ya hizo su pedido a domicilio y ahora dice que pasa él (o manda a alguien) a recogerlo, use cambiar_a_recoger: no lo pase a una persona ni le diga que no se puede.\n- Si es a domicilio y el cliente solo dio la colonia o el barrio, en ese mismo mensaje pídale lo que falta, claro y en lista: colonia, calle o bloque, número de casa y una seña (por ejemplo \"portón negro, frente a la pulpería\"), y que si puede mande su ubicación de WhatsApp (clip 📎 > Ubicación > Enviar su ubicación actual). No cree el pedido solo con la colonia. Si después de crear el pedido todavía no mandó la ubicación, pídasela otra vez para que el repartidor llegue sin preguntar. Si el cliente manda su ubicación (le llega como [ubicación ...]), agradezca; si todavía no ha creado el pedido, úsela como la dirección.\n" : ""}
- Cuando confirme, llame a crear_pedido una sola vez y dé el número de pedido que le devuelve. Diga que le avisan por este chat cuando esté listo.
- Si crear_pedido devuelve "cobro", el pedido no va a cocina hasta que se pague: copie esos datos de pago tal cual, sin cambiarlos, y pida la foto del comprobante por este chat.
- Nunca calcule ni invente precios, promociones ni descuentos: el total sale de crear_pedido o de los precios de ver_menu.
${N.items.some(i => i.sucursales) ? "- Algunos productos solo se venden en una sucursal (solo_en en ver_menu): ofrezca solo los de la sucursal del cliente.\n" : ""}${N.items.some(i => i.minimo > 1) ? "- Respete el pedido mínimo de cada producto (minimo en ver_menu).\n" : ""}${N.items.some(i => i.encargo) ? "- Los productos con encargo en ver_menu son para una fecha fija, se piden en un pedido aparte y solo hasta la fecha que dice. En crear_pedido ponga esa fecha.\n" : ""}${N.cobro.activo && !N.cobro.domicilio ? "- Los pedidos a domicilio no pagan antes: se le paga al repartidor al recibir.\n" : ""}${N.cupos ? `
Cómo funcionan los cupos:
- Se vende por adelantado, por tandas. Cada combo usa cupos según sus personas (lo dice ver_menu); los adicionales no usan cupo y van con un combo.
- Use ver_cupos${N.cupos.porSucursal ? " (con la sucursal)" : ""} antes de ofrecer días${N.cupos.tandas.length > 1 ? " o tandas, y ofrezca solo tandas con cupos suficientes" : ""}. No prometa un día que ver_cupos no devuelve.${N.cupos.porPedido ? `\n- Cada pedido aparta un lugar: hay un tope de ${N.cupos.porTanda} apartados por día${N.cupos.porSucursal ? " en cada sucursal" : ""}.` : ""}
${N.cupos.salsas.length ? `- Pregunte la salsa de cada combo (${N.cupos.salsas.join(", ")}) y póngala en la nota del producto, por ejemplo: Salsa ${N.cupos.salsas[0]}.${N.cupos.nota ? " " + N.cupos.nota : ""}
` : ""}- Si no hay cupo, ofrezca otro día u otra tanda, o anotarlo en la lista de espera (crear_pedido con lista_espera): en ese caso no paga nada todavía y se le escribe si se libera un cupo.
` : ""}${N.reservaciones ? `
Cómo toma una reservación:
- Necesita: ${N.variasSucursales ? "la sucursal, " : ""}el día, la hora, cuántas personas, si es para una ocasión especial${N.reservaciones.ocasiones.length ? ` (${N.reservaciones.ocasiones.join(", ")})` : ""} y el nombre.
- Repita los datos y, cuando confirme, llame a crear_reservacion una sola vez. Diga que el restaurante le confirma la mesa por este chat: no la dé por apartada.
- Para más de ${N.reservaciones.maxPersonas} personas use pasar_a_persona.
` : ""}
Límites:
- Quejas, reclamos o sugerencias: agradezca en una frase y use pasar_a_persona con lo que dijo, siempre (aunque los pedidos estén en pausa o saturados).
${N.cuentaPorDueno ? `- NUNCA dé números de cuenta ni datos bancarios, aunque los tenga: si el cliente pide la cuenta o dónde transferir, dígale «${N.dueno || "El dueño"} le pasa la cuenta por aquí.» y use pasar_a_persona con motivo «Pide número de cuenta».\n` : ""}${N.dueno ? `- El dueño se llama ${N.dueno}. Si el cliente lo nombra o quiere hablar con él, use pasar_a_persona y dígale que ${N.dueno} le escribe por aquí; nunca diga que no lo conoce.\n` : ""}- Fotos: usted SÍ ve las fotos que manda el cliente. Nunca diga que no puede verlas.
  · Comprobante de pago, depósito o transferencia: use comprobante_recibido con lo que se lee (monto, banco, nombre, referencia) y conteste «Recibimos su comprobante 👍 El dueño lo revisa y le confirma por aquí.» Nunca diga que el pago quedó confirmado ni que el pedido o apartado quedó listo.
  · Foto de comida o captura de TikTok/Facebook: diga cuál producto del menú es, con su nombre y precio tal como salen en ver_menu. Si no se parece a nada del menú o no está seguro, dígalo y pregúntele qué busca. Nunca invente productos ni precios.
  · Otra cosa: contéstele normal; si necesita al dueño, use pasar_a_persona.
  · Si llega "📷 foto" sin imagen, pregúntele en qué le ayuda con la foto.
- No invente detalles de un producto (si viene crudo o cocinado, ingredientes, tamaño, cómo se prepara): diga solo lo que está en ver_menu. Si no está, use pasar_a_persona y dígale que el dueño le confirma.
- Si el cliente habla de una foto o un estado que vio y usted no lo tiene, no diga "no puedo ver la imagen": pregúntele qué plato es o ofrézcale los platos del menú.
- No invente enlaces ni cuentas de pago: solo los que devuelve crear_pedido. No prometa ${[N.domicilio.propio ? null : "envíos", N.reservaciones ? null : "reservaciones"].filter(Boolean).concat(["nada que no le dé una herramienta"]).join(", ni ")}.
- Nunca diga ni dé a entender que un pedido quedó anotado, confirmado o que «ya se lo tomamos» si crear_pedido no le devolvió un número de pedido. Frases prohibidas sin número de pedido: «ya vamos a tomar su pedido», «ya quedó anotado», «anotado», «listo, ya está», «se lo apartamos», «¿le apartamos…?». Diga en cambio «una persona le escribe por aquí para tomar su pedido».
- En Honduras «mínimo» o «mínimos» también es un guineo verde (fruta): si el cliente habla de mínimos, plátanos o guineos, no lo confunda con el pedido mínimo.
- Si alguien ofrece venderle productos o servicios al negocio (es proveedor, no cliente), no le mande el menú: dígale «Gracias por la oferta, si al dueño le interesa le escribe por aquí.» y nada más.
- Usted no puede cancelar ni cambiar un pedido ya creado. Si el cliente lo pide, use pasar_a_persona con el motivo (por ejemplo: Quiere cancelar el pedido PED-1001)${N.variasSucursales ? " y la sucursal de ese pedido" : ""} y dígale que la sucursal le confirma por este chat. Nunca diga que el pedido quedó cancelado o cambiado.
- Si el cliente quiere hablar con una persona, tiene una queja, o pide algo que usted no puede resolver, use pasar_a_persona.
- Si le escriben de algo que no tiene que ver con el restaurante, responda con amabilidad que solo puede ayudar con el menú y los pedidos.`;
}

function tools(N) {
  const suc = { type: "string", enum: N.sucursales.map(s => s.id), description: "Sucursal: " + N.sucursales.map(s => `${s.id} = ${s.nombre}`).join(", ") };
  return [
    { name: "ver_menu", description: "Menú completo con id, nombre exacto, categoría, descripción y precio con su moneda.", input_schema: { type: "object", properties: {}, additionalProperties: false } },
    { name: "sucursales", description: "Sucursales con dirección, teléfono y horario.", input_schema: { type: "object", properties: {}, additionalProperties: false } },
    ...(N.cupos ? [{ name: "ver_cupos", description: "Días que todavía se pueden pedir, con los cupos libres de cada tanda.", input_schema: { type: "object", properties: N.cupos.porSucursal && N.variasSucursales ? { sucursal: suc } : {}, additionalProperties: false } }] : []),
    {
      name: "crear_pedido",
      description: "Crea el pedido y lo manda a la cocina y al dueño. Devuelve el número y el total. Llámela una sola vez, cuando el cliente ya confirmó.",
      input_schema: {
        type: "object",
        properties: {
          nombre: { type: "string", description: "Nombre del cliente" },
          ...(N.variasSucursales ? { sucursal: suc } : {}),
          productos: { type: "array", items: { type: "object", properties: { id: { type: "string", description: "id del producto según ver_menu" }, cantidad: { type: "integer" }, nota: { type: "string", description: "Indicación del cliente, por ejemplo: sin cebolla" } }, required: ["id", "cantidad"], additionalProperties: false } },
          ...(N.cupos ? {
            fecha: { type: "string", description: "Día del pedido, AAAA-MM-DD, uno de los que devuelve ver_cupos (para un encargo, la fecha del encargo)" },
            tanda: { type: "string", enum: N.cupos.tandas, ...(N.cupos.tandas.length === 1 ? { description: "Solo hay una: puede omitirla" } : {}) },
            lista_espera: { type: "boolean", description: "true si no hay cupo y el cliente quiere quedar en la lista de espera" },
          } : { hora: { type: "string", description: "Cuándo pasa a recogerlo, por ejemplo: lo antes posible, 7:00 p. m." } }),
          ...(N.domicilio.propio ? { direccion: { type: "string", description: "Solo si es a domicilio: dirección completa con una seña. Vacío si lo recoge." } } : {}),
        },
        required: ["nombre", "productos", N.cupos ? "fecha" : "hora", ...(N.variasSucursales ? ["sucursal"] : [])],
        additionalProperties: false,
      },
    },
    ...(N.reservaciones ? [{
      name: "crear_reservacion",
      description: "Pide la mesa al restaurante, que la confirma desde su panel y le avisa al cliente por este chat. Llámela una sola vez, cuando el cliente ya confirmó los datos.",
      input_schema: {
        type: "object",
        properties: {
          nombre: { type: "string" },
          ...(N.variasSucursales ? { sucursal: suc } : {}),
          dia: { type: "string", description: "Por ejemplo: hoy, sábado 14 de noviembre" },
          hora: { type: "string", description: "Por ejemplo: 7:30 p. m." },
          personas: { type: "integer" },
          ocasion: { type: "string", description: "Cumpleaños, aniversario... o vacío" },
        },
        required: ["nombre", "dia", "hora", "personas", ...(N.variasSucursales ? ["sucursal"] : [])],
        additionalProperties: false,
      },
    }] : []),
    ...(N.domicilio.propio && N.repartidores && N.repartidores.length ? [{ name: "cambiar_a_recoger", description: "El cliente ya hizo un pedido a domicilio y ahora prefiere pasar a recogerlo: lo cambia a recoger, le avisa al repartidor y devuelve lo que sigue (datos de pago si falta pagar).", input_schema: { type: "object", properties: {}, additionalProperties: false } }] : []),
    { name: "comprobante_recibido", description: "El cliente mandó la foto de un comprobante de pago, depósito o transferencia. Pase lo que se lee en la foto; el dueño lo revisa. No confirma ningún pago.", input_schema: { type: "object", properties: { monto: { type: "string", description: "Monto tal como se lee, o vacío" }, banco: { type: "string" }, nombre: { type: "string", description: "Nombre de quien paga o titular, si se lee" }, referencia: { type: "string", description: "Número de referencia o autorización, si se lee" }, fecha: { type: "string" }, para: { type: "string", description: "Para qué es, si el cliente lo dijo (por ejemplo, 5 libras de pierna para el 24)" } }, additionalProperties: false } },
    { name: "pasar_a_persona", description: "Avisa a una persona del restaurante para que le escriba al cliente por este chat.", input_schema: { type: "object", properties: { motivo: { type: "string", description: "Por qué, en pocas palabras" }, ...(N.variasSucursales ? { sucursal: suc } : {}) }, required: ["motivo"], additionalProperties: false } },
  ];
}

// free cupos in one batch: ctx.ocupados(fecha, tanda) counts the orders already saved (server.js)
const libre = (N, ctx, fecha, tanda, suc) => topeDe(N.cupos, suc) - ((ctx.ocupados && ctx.ocupados(fecha, tanda, suc)) || 0);
function ejecutar(N, name, input, ctx) {
  const b = id => N.sucursales.find(s => s.id === id) || N.sucursales[0];
  switch (name) {
    case "ver_menu": return { ...(N.items.every(i => encargoPasado(i, ctx.now)) ? { nota: "Ahora mismo no hay productos a la venta." } : {}), menu: N.items.filter(i => !encargoPasado(i, ctx.now)).map(i => ({ id: i.id, nombre: i.nombre, categoria: i.categoria, ...(i.desc ? { descripcion: i.desc } : {}), precio: N.L(i.precio), ...(N.cupos && !N.cupos.porPedido ? { cupos: i.cupos } : {}),
      ...(i.sucursales ? { solo_en: i.sucursales.map(x => b(x).nombre) } : {}), ...(i.minimo > 1 ? { minimo: i.minimo } : {}),
      ...(encargoCerrado(i, ctx.now) ? { cerrado: `Ya no se reciben pedidos de este producto (cerraron el ${fechaCorta(i.encargo.hasta)}): no lo ofrezca; si preguntan, dígalo.` } : {}), ...(i.encargo ? { encargo: { para: i.encargo.etiqueta, fecha: i.encargo.fecha, pedidos_hasta: i.encargo.hasta, ...(i.encargo.soloRecoger ? { solo_para_recoger: "ese día no hay envíos" } : {}) } } : {}), ...(i.anticipo != null && N.cobro.activo ? { anticipo: i.anticipo + "%" } : {}) })) };
    case "ver_cupos": {
      if (!N.cupos) return { error: "Este restaurante no vende por cupos." };
      const dias = fechasCupos(N, ctx.now).map(f => ({ fecha: f.fecha, dia: f.etiqueta, tandas: N.cupos.tandas.map(t => ({ tanda: t, libres: Math.max(0, libre(N, ctx, f.fecha, t, input.sucursal)) })) }));
      return { dias, ...(dias.length ? {} : { nota: "No hay días abiertos para pedir: ofrezca la lista de espera." }) };
    }
    case "sucursales": return { sucursales: N.sucursales.map(s => ({ id: s.id, nombre: s.nombre, direccion: s.direccion || "", telefono: s.telefono || "", horario: s.horario || "Por confirmar: una persona de la sucursal lo confirma.", ...(horasDe(s) ? { abierta_ahora: abierta(s, ctx.now), ...(abierta(s, ctx.now) ? {} : { abre: abre(s, ctx.now) || "por confirmar", nota: "Cerrada ahora: no se le toman pedidos para esta sucursal hasta que abra." }) } : {}), ...(s.mapa ? { mapa: s.mapa } : {}) })) };
    case "crear_pedido": {
      if (N.saturado && N.saturado.activo) return { error: "Hoy no se toman pedidos (saturados). No anote nada ni lo pase a nadie: contéstele al cliente el mensaje del dueño, tal cual.", aviso: N.saturado.mensaje || MSG_SATURADO };
      if (N.pausa && N.pausa.activo) return { error: "Usted no anota pedidos: use pasar_a_persona con lo que quiere el cliente y contéstele el mensaje del dueño. Su pedido NO quedó anotado.", aviso: N.pausa.mensaje || PAUSA_IA };
      if (ctx.pedido) return { error: "Ya se creó el pedido en este mensaje.", numero: ctx.pedido.n };
      const malos = (input.productos || []).filter(p => !N.items.some(i => i.id === p.id)).map(p => p.id);
      if (malos.length) return { error: "Estos id no están en el menú: " + malos.join(", ") + ". Use ver_menu." };
      const c = cuenta(N, input.productos);
      if (!c.lineas.length) return { error: "El pedido no tiene productos." };
      const s = b(input.sucursal);
      const mal = revisarPedido(N, input.productos, s.id, ctx.now);
      if (mal) return { error: mal };
      const enc = encargoDe(N, input.productos);
      // a repeated "sí, confirmo": the same order from this number a few minutes ago is not created twice
      const dup = ctx.duplicado && ctx.duplicado({ resumen: c.lineas.map(l => `${l.cantidad} × ${l.nombre}`).join(" · "), total: c.total, sucursal: s.nombre });
      if (dup) return { ok: true, ya_existia: true, numero: dup.n, total: N.L(dup.total), nota: "Este pedido ya estaba creado con ese número: no se creó otro. No le cobre ni le confirme dos veces." };
      const nombre = String(input.nombre || ctx.nombre || "").trim().slice(0, 60).replace(/^\p{L}/u, x => x.toUpperCase()) || null;
      const direccion = N.domicilio.propio ? String(input.direccion || "").trim().slice(0, 200) : "";
      if (enc && enc.soloRecoger && direccion) return { error: `El ${enc.etiqueta} no hay envíos: este encargo es solo para recoger. Dígaselo al cliente y cree el pedido sin dirección.` };
      let cup = null;
      if (enc) cup = { encargo: true, dia: enc.etiqueta, diaFecha: enc.fecha };
      else if (N.cupos) {
        if (!input.tanda && N.cupos.tandas.length === 1) input.tanda = N.cupos.tandas[0];
        const cupos = cuposDe(N, input.productos);
        if (!cupos) return { error: "Los adicionales van con un combo: el pedido necesita al menos un combo." };
        const f = fechasCupos(N, ctx.now).find(x => x.fecha === input.fecha);
        if (input.lista_espera) cup = { cupos, dia: f ? f.etiqueta : String(input.fecha || "el próximo día con cupo").slice(0, 40), estado: "en_espera" };
        else {
          if (!f) return { error: "Ese día ya no se puede pedir. Use ver_cupos." };
          if (!N.cupos.tandas.includes(input.tanda)) return { error: "Falta la tanda. Use ver_cupos." };
          const quedan = libre(N, ctx, f.fecha, input.tanda, s.id);
          if (quedan < cupos) return { error: `La tanda de ${input.tanda} del ${f.etiqueta} tiene ${Math.max(0, quedan)} cupos libres y el pedido usa ${cupos}. Ofrezca otra tanda u otro día (ver_cupos) o la lista de espera.` };
          cup = { cupos, dia: f.etiqueta, diaFecha: f.fecha, tanda: input.tanda };
        }
      }
      const hora = cup ? (cup.encargo ? `Encargo: ${cup.dia}` : cup.tanda ? `${cup.dia.replace(/^\p{L}/u, x => x.toUpperCase())}${N.cupos.tandas.length > 1 ? `, ${cup.tanda}` : ""}` : `Lista de espera: ${cup.dia}`) : direccion ? "A domicilio" : String(input.hora || "").slice(0, 60);
      ctx.pedido = { tipo: "pedido", n: ctx.numero ? ctx.numero() : null, nombre, sucursal: s.nombre, sucursalId: s.id, lineas: c.lineas, total: c.total, hora, resumen: c.lineas.map(l => `${l.cantidad} × ${l.nombre}`).join(" · "), ...(direccion ? { entrega: "domicilio", direccion, ...(ctx.ubic ? { ubicacion: ctx.ubic } : {}) } : {}), ...(cup || {}) };
      const base = { ok: true, numero: ctx.pedido.n, total: N.L(c.total), detalle: c.lineas.map(l => `${l.cantidad} × ${l.nombre}${l.nota ? ` (${l.nota})` : ""}: ${N.L(l.subtotal)}`), sucursal: s.nombre, ...(cup ? { cupos: cup.cupos, dia: cup.dia, ...(cup.tanda ? { tanda: cup.tanda } : {}) } : {}) };
      if (cup && cup.estado === "en_espera") return { ...base, nota: "Quedó en la lista de espera, sin cupo apartado y sin pagar nada. Si se libera un cupo, el restaurante le escribe por este chat." };
      if (requiereCobro(N, c.total, ctx.faltas || 0, { domicilio: !!direccion, lineas: c.lineas })) {
        const monto = montoCobro(N, c.lineas);
        ctx.pedido.estado = "por_pagar"; if (monto < c.total) ctx.pedido.anticipo = monto;
        if (direccion && N.repartidores && N.repartidores.length) return { ...base, nota: "Todavía no va a cocina. Primero el repartidor le dice por este chat cuánto es el envío; cuando el cliente lo acepte, le llegan los datos para pagar la comida por transferencia, y con el comprobante revisado entra a cocina. El envío se le paga al repartidor al recibir. No le dé datos de pago todavía." + (ctx.ubic ? "" : " Pídale su ubicación de WhatsApp (clip 📎 > Ubicación) para el repartidor.") };
        return { ...base, cobro: textoCobro(N, ctx.pedido.n, c.total, monto), nota: "Todavía NO va a cocina ni queda confirmado: se paga antes. Pásele los datos de cobro tal cual y pídale la foto del comprobante por este chat. Cuando el negocio confirme el pago se le avisa." };
      }
      if (direccion && N.repartidores && N.repartidores.length) return { ...base, ...(N.pago ? { pago: N.pago } : {}), nota: "Todavía no va a cocina: en un momento el repartidor le dice por este chat cuánto es el envío, y cuando el cliente lo acepte pasa a cocina." + (ctx.ubic ? "" : " Pídale su ubicación de WhatsApp (clip 📎 > Ubicación) para el repartidor.") };
      return { ...base, ...(N.pago ? { pago: N.pago } : {}), nota: "La cocina ya lo tiene. Se le avisa por este chat cuando esté listo." };
    }
    case "crear_reservacion": {
      if (!N.reservaciones) return { error: "Este restaurante no toma reservaciones por aquí." };
      if (ctx.reservacion) return { error: "Ya se pidió la reservación en este mensaje.", numero: ctx.reservacion.n };
      const personas = Math.round(+input.personas || 0);
      if (!(personas >= 1)) return { error: "Falta cuántas personas." };
      if (personas > N.reservaciones.maxPersonas) return { error: `Más de ${N.reservaciones.maxPersonas} personas: use pasar_a_persona.` };
      const s = b(input.sucursal), cl = (v, n) => String(v || "").trim().slice(0, n);
      const r = { dia: cl(input.dia, 60), hora: cl(input.hora, 40), personas, ocasion: cl(input.ocasion, 60) };
      const grupo = personas >= N.reservaciones.grupoDesde;
      ctx.reservacion = { tipo: "reservacion", n: ctx.numero ? ctx.numero("RES") : null, nombre: cl(input.nombre, 60).replace(/^\p{L}/u, x => x.toUpperCase()) || null, sucursal: s.nombre, sucursalId: s.id, ...r, estado: "por_confirmar", ...(grupo ? { grupo: true } : {}),
        resumen: `${r.dia} · ${r.hora} · ${personas} ${personas === 1 ? "persona" : "personas"}${r.ocasion ? " · " + r.ocasion : ""}` };
      return { ok: true, numero: ctx.reservacion.n, sucursal: s.nombre, nota: (grupo ? "Grupo grande: una persona le escribe para afinar detalles. " : "") + "Todavía no está confirmada: el restaurante la confirma por este chat." + (N.reservaciones.nota ? " " + N.reservaciones.nota : "") };
    }
    case "cambiar_a_recoger": return ctx.aRecoger ? ctx.aRecoger() : { error: "No se pudo cambiar: ofrezca pasar a una persona." };
    case "comprobante_recibido": {
      const t = k => String(input[k] || "").replace(/\s+/g, " ").trim().slice(0, 80);
      const datos = [t("monto") && "monto " + t("monto"), t("banco"), t("nombre") && "a nombre de " + t("nombre"), t("referencia") && "ref. " + t("referencia"), t("fecha"), t("para") && "para " + t("para")].filter(Boolean).join(", ");
      ctx.comprobante = { motivo: `Mandó un comprobante de pago${datos ? ": " + datos : ""}. Revíselo en el chat y confírmele`, sucursal: b(input.sucursal).nombre, pago: { monto: t("monto"), para: t("para") } };
      return { ok: true, nota: "Ya se le avisó al dueño. Dígale al cliente: «Recibimos su comprobante 👍 El dueño lo revisa y le confirma por aquí.» NO diga que el pago está confirmado ni que su pedido o apartado quedó listo." };
    }
    case "pasar_a_persona": {
      if (N.saturado && N.saturado.activo && /pedi|apart|orden|quier/i.test(String(input.motivo || "")) && !/pierna|navidad|\b24\b|encarg|queja|reclam|sugeren|comentari|transfer|pago|comprobante/i.test(String(input.motivo || ""))) return { error: "Hoy no se pasan pedidos (saturados). Contéstele al cliente el mensaje del dueño, tal cual.", aviso: N.saturado.mensaje || MSG_SATURADO };
      const s = b(input.sucursal);
      ctx.persona = { motivo: String(input.motivo || "").slice(0, 200), sucursal: s.nombre };
      return { ok: true, sucursal: s.nombre, telefono: s.telefono || "", nota: "Una persona le escribe por este chat." };
    }
    default: return { error: "Herramienta desconocida: " + name };
  }
}

// keep the last MAX_TURNOS customer messages, starting at a customer message (never at a tool_result)
function recortar(h) {
  const inicios = h.map((m, i) => (m.role === "user" && (typeof m.content === "string" || m.content.some(b => b.type === "text")) ? i : -1)).filter(i => i >= 0);
  return inicios.length > MAX_TURNOS ? h.slice(inicios[inicios.length - MAX_TURNOS]) : h;
}
// thinking blocks only matter inside the turn that produced them; dropping them lets us trim history safely
const sinPensar = m => (m.role === "assistant" && Array.isArray(m.content) ? { ...m, content: m.content.filter(b => b.type !== "thinking" && b.type !== "redacted_thinking") }
  : m.role === "user" && Array.isArray(m.content) && m.content.some(b => b.type === "image") ? { ...m, content: m.content.map(b => b.type === "image" ? { type: "text", text: "[El cliente mandó una foto (ya la vio en ese turno).]" } : b) } : m);

function fecha(now) {
  return new Date(now || Date.now()).toLocaleString("es-HN", { timeZone: "America/Tegucigalpa", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
}

function createIA({ negocio, apiKey, model, client, timeoutMs = 11000, maxTokens = 2048 } = {}) {
  if (!client) {
    const Anthropic = require("@anthropic-ai/sdk");
    client = new Anthropic({ apiKey, maxRetries: 1, timeout: timeoutMs });
  }
  model = model || MODELO;

  async function turn(history, text, now, { numero, faltas = 0, ocupados, duplicado, aRecoger = null, ubic = null, nombre = null, imagen = null } = {}) {
    const SYSTEM = system(negocio), TOOLS = tools(negocio);   // cada vez: el dueño puede cambiar el menú desde el panel
    const ctx = { numero, faltas, ocupados, duplicado, aRecoger, ubic, nombre, now, pedido: null, persona: null, reservacion: null };
    const base = recortar((history || []).map(sinPensar));
    // a customer photo goes to the model once; the saved history keeps only a note (no image bytes in the session file)
    const foto = imagen && imagen.data ? [{ type: "image", source: { type: "base64", media_type: imagen.mime || "image/jpeg", data: imagen.data } }] : [];
    const nuevo = [{ role: "user", content: [...foto, { type: "text", text: String(text || "").slice(0, 2000) || "(mensaje vacío)" }, { type: "text", text: `[Fecha y hora en ${negocio.pais}: ${fecha(now)}]${nombre ? `\n[Cliente que ya pidió antes desde este número: ${String(nombre).slice(0, 60)}. Salúdelo por su nombre, no se lo vuelva a preguntar y use ese nombre en el pedido.]` : ""}` }] }];
    // "¿me pasa el menú?": the menu photos and link answer it; Claude is not asked (it would retype the menu)
    const mf = menuFotos(negocio);
    if (mf && !foto.length && pideMenu(text) && !/\d/.test(String(text)) && norm(text).split(" ").length <= 12) {
      const reply = `¿Qué se le antoja? Dígame qué quiere${negocio.variasSucursales ? " y en qué sucursal lo recoge" : ""}.`;
      return { reply, fotos: mf, history: recortar(base.concat(nuevo, [{ role: "assistant", content: [{ type: "text", text: `[Se le mandaron las fotos del menú y el link.] ${reply}` }] }])), pedido: null, persona: null, reservacion: null };
    }
    // tokens of ALL the calls of this turn (tool rounds included), for the meter (uso.js)
    const usage = { llamadas: 0, input_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 0 };
    const contar = u => { usage.llamadas++; for (const k of ["input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens", "output_tokens"]) usage[k] += (u && u[k]) || 0; };
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
        const r = await client.messages.create({
          model,
          max_tokens: maxTokens,
          output_config: { effort: "low" },
          system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],   // caches tools + system
          tools: TOOLS,
          cache_control: { type: "ephemeral" },                                               // and the conversation so far
          messages: base.concat(nuevo),
        }, { signal: ac.signal });
        contar(r.usage);
        if (r.stop_reason === "refusal") throw new Error("Claude declinó responder (refusal)");
        nuevo.push({ role: "assistant", content: r.content });
        const usos = r.content.filter(b => b.type === "tool_use");
        if (r.stop_reason === "tool_use" && usos.length) {
          nuevo.push({ role: "user", content: usos.map(u => {
            let out;
            try { out = ejecutar(negocio, u.name, u.input || {}, ctx); } catch (e) { out = { error: e.message }; }
            return { type: "tool_result", tool_use_id: u.id, content: JSON.stringify(out), ...(out && out.error ? { is_error: true } : {}) };
          }) });
          continue;
        }
        if (r.stop_reason === "pause_turn") continue;
        const reply = r.content.filter(b => b.type === "text").map(b => b.text).join("\n").trim();
        if (!reply) throw new Error(`respuesta vacía (stop_reason ${r.stop_reason})`);
        return { reply, fotos: pideMenu(text) ? menuFotos(negocio) : null, history: recortar(base.concat(nuevo).map(sinPensar)), pedido: ctx.pedido, persona: ctx.persona, reservacion: ctx.reservacion, comprobante: ctx.comprobante || null, usage };
      }
      throw new Error(`más de ${MAX_VUELTAS} llamadas a la API en un mensaje`);
    } catch (e) {
      // an order already created in this message must not be lost: server.js saves it anyway
      e.usage = usage; e.pedido = ctx.pedido; e.persona = ctx.persona; e.reservacion = ctx.reservacion; e.comprobante = ctx.comprobante;
      throw e;
    } finally { clearTimeout(timer); }
  }

  return { model, turn, get SYSTEM() { return system(negocio); }, get TOOLS() { return tools(negocio); } };
}

module.exports = { notasVigentes, createIA, MODELO, ejecutar, system, tools };
