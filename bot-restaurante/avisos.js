// Avisos por WhatsApp: cada pedido nuevo y cada "quiero hablar con una persona" le llegan al dueño
// y a la sucursal que lo atiende (si tiene WhatsApp propio en negocios/<cliente>.json).
// Así nadie depende de que alguien esté pendiente del celular del negocio.
//
// WhatsApp solo deja mandar texto libre a alguien que le escribió al número del bot en las últimas 24 h.
// Por eso, en producción, los avisos al dueño salen con una plantilla aprobada por Meta (TWILIO_ALERT_CONTENT_SID).
// El "su pedido está listo" al cliente sí va como texto libre: el cliente acaba de escribir.
const { lineaTexto, L } = require("./negocio");

// "+504 3189-6607", "50431896607" o "whatsapp:+50431896607" -> "whatsapp:+50431896607"
const waAddr = n => { const d = String(n || "").replace(/\D/g, ""); return d ? "whatsapp:+" + d : null; };
const digits = n => String(n || "").replace(/\D/g, "");

function fichaTexto(p, fmt = L, relevo = false) {
  if (p.tipo === "persona") return {
    titulo: p.comprobante ? `Comprobante de pago ${p.n} · ${p.sucursal}` : `${p.nombre || "Un cliente"} pidió hablar con una persona · ${p.sucursal}`,
    // with Meta the owner answers by swiping this notice: the bot sends his text from the business number (wa.me would open his personal chat)
    lineas: [`👤 ${p.nombre || "Sin nombre"} · +${digits(p.tel)}`, p.motivo ? `💬 ${p.motivo}` : null,
      p.comprobante ? `Revise que el dinero esté en la cuenta y toque *Pago recibido* (o conteste *OK ${String(p.n).replace(/\D/g, "")}*): al cliente le llega que su pago fue recibido.` : null,
      `Responder: https://wa.me/${digits(p.tel)}`, relevo ? "(Opcional: deslice este aviso y escriba, y le llega al cliente desde el número del negocio.)" : null].filter(Boolean),
  };
  if (p.tipo === "reservacion") return {
    titulo: `${p.grupo ? "Reservación de grupo" : "Nueva reservación"} ${p.n} · ${p.sucursal}`,
    lineas: [`👤 ${p.nombre || "Sin nombre"} · +${digits(p.tel)}`, `📅 ${p.dia}, ${p.hora}`, `👥 ${p.personas} ${p.personas === 1 ? "persona" : "personas"}`, p.ocasion ? `🎉 ${p.ocasion}` : null, "Confirme o diga que no hay cupo desde el panel: al cliente le llega el aviso.", `Responder: https://wa.me/${digits(p.tel)}`].filter(Boolean),
  };
  const porPagar = p.estado === "por_pagar", espera = p.estado === "en_espera";
  return {
    titulo: `${espera ? "Lista de espera" : porPagar ? "Pedido por pagar" : "Nuevo pedido"} ${p.n} · ${p.sucursal}`,
    lineas: [
      espera ? `⏳ No había cupo: quiere ${p.cupos} ${p.cupos === 1 ? "cupo" : "cupos"} para ${p.dia}. Si se libera uno, escríbale.` : null,
      p.encargo ? `🗓️ Encargo para el ${p.dia}` : null,
      p.tanda ? (!String(p.hora || "").includes(p.tanda) ? `📅 ${p.dia.replace(/^\p{L}/u, c => c.toUpperCase())}` : `📅 ${p.dia.replace(/^\p{L}/u, c => c.toUpperCase())} · tanda de ${p.tanda} · ${p.cupos} ${p.cupos === 1 ? "cupo" : "cupos"}`) : null,
      porPagar ? `⏳ Todavía no va a cocina: espera ${p.anticipo ? `el anticipo de ${fmt(p.anticipo)}` : "el pago"}` : null,
      p.pagado && p.metodoPago === "tarjeta" ? "💳 Pagado con tarjeta" : null,
      p.faltas ? `⚠️ Este número no vino a recoger ${p.faltas === 1 ? "1 vez" : p.faltas + " veces"} antes` : null,
      `👤 ${p.nombre || "Sin nombre"} · +${digits(p.tel)}`,
      ...(p.lineas || []).map(l => lineaTexto(l, fmt)),
      `💰 Total ${fmt(p.total)}`,
      p.entrega === "domicilio" ? `🛵 A domicilio: ${p.direccion}${p.envio != null ? ` · envío ${fmt(p.envio)} (total ${fmt(p.total + p.envio)})` : ""}` : p.tanda || espera || p.encargo ? "📍 Lo recoge" : p.hora ? `🕒 Recoge: ${p.hora}` : null,
      !porPagar && !espera && p.estado !== "por_envio" ? "👉 Cuando esté listo, conteste *listo*" : null,
    ].filter(Boolean),
  };
}

// client: Twilio client (or a mock with messages.create). Without client, messages only go to the log.
// canal: WhatsApp directo con Meta (meta.js); si está, los avisos salen por ahí y Twilio no se usa.
// extra(to): an optional one-time line that rides on the next notice to the owner (e.g. "your free trial ends...");
// it returns { texto, listo() } or null, and listo() is called once the notice went out, so it is not repeated.
function createNotifier({ client, canal, from, contentSid, sandbox, owner, negocio, log = console.log, extra = null }) {
  async function enviar(to, body, plantilla, media, botones) {
    const x = extra && waAddr(to) === waAddr(owner) ? extra(to) : null;
    if (x) {
      body = `${body}\n\n${x.texto}`;
      if (plantilla) plantilla = { ...plantilla, lineas: [...plantilla.lineas, x.texto] };
      let r = null;
      try { r = await enviarUno(to, body, plantilla, media, botones); } finally { if (r) x.listo(); else x.fallo(); }
      return r;
    }
    return enviarUno(to, body, plantilla, media, botones);
  }
  async function enviarUno(to, body, plantilla, media, botones) {
    if (canal) return canal.enviar(to, body, plantilla, media, botones);
    if (typeof media === "function") media = null;
    if (!client || !from) { log(`[mensaje sin enviar a ${to}: faltan credenciales de Twilio]\n${body}`); return null; }
    const msg = plantilla && contentSid && !sandbox
      // template variables cannot contain line breaks
      ? { from, to, contentSid, contentVariables: JSON.stringify({ 1: plantilla.titulo, 2: plantilla.lineas.join(" · ") }) }
      : { from, to, body, ...(media ? { mediaUrl: [media] } : {}) };
    try { return await client.messages.create(msg); }
    catch (e) { log(`[mensaje falló a ${to}] ${e.message}`); return null; }
  }

  // owner always; plus the branch, if it has its own WhatsApp
  function destinos(sucursal) {
    const b = negocio.sucursales.find(s => s.nombre === sucursal || s.id === sucursal);
    return [...new Set([owner, b && b.whatsapp].map(waAddr).filter(Boolean))];
  }

  // "talk to a person" notices outside the owner's 24 h window go as paid templates, one per customer (on a busy
  // day that's hundreds). There, the first goes out and the rest wait: at most one summary every AGRUPAR minutes
  // ("3 clientes más esperando"). Receipts and real orders always go one by one. negocio.avisos.agruparMin: 0 = off
  const AGRUPAR = (negocio.avisos && negocio.avisos.agruparMin != null ? +negocio.avisos.agruparMin : 30) * 60e3;
  const juntar = p => AGRUPAR > 0 && p.tipo === "persona" && !p.comprobante;
  const grupos = new Map();   // number -> { ultimo, pendientes: [p], timer }
  // at night (negocio.avisos.noche, Honduras time, default 8 PM to 7 AM) nothing paid goes out: one summary at 7 AM
  const noche = Object.assign({ desde: 20, hasta: 7 }, negocio.avisos && negocio.avisos.noche);
  const horaHN = (t = Date.now()) => new Date(t - 6 * 3600e3).getUTCHours() + new Date(t).getUTCMinutes() / 60;
  const deNoche = (t = Date.now()) => { if (noche.desde == null || noche.desde === noche.hasta) return false; const h = horaHN(t); return noche.desde > noche.hasta ? h >= noche.desde || h < noche.hasta : h >= noche.desde && h < noche.hasta; };
  const hastaManana = (t = Date.now()) => { let h = horaHN(t), falta = noche.hasta - h; if (falta <= 0) falta += 24; return Math.ceil(falta * 3600e3); };
  function agrupar(n, p, mandarYa) {
    const g = grupos.get(n) || { ultimo: 0, pendientes: [], timer: null };
    grupos.set(n, g);
    const deDia = !deNoche();
    if (deDia && Date.now() - g.ultimo >= AGRUPAR && !g.timer) { g.ultimo = Date.now(); return mandarYa(); }
    g.pendientes.push(p);
    if (!g.timer) {
      g.timer = setTimeout(() => {
        const ps = g.pendientes.splice(0); g.timer = null; g.ultimo = Date.now();
        if (!ps.length) return;
        const pierna = ps.filter(x => /pierna/i.test(x.motivo || "")).length;
        const t = { titulo: `${ps.length} ${ps.length === 1 ? "cliente más quiere" : "clientes más quieren"} hablar con una persona`,
          lineas: [pierna ? `${pierna} por pierna` : null, `Últimos: ${ps.slice(-3).map(x => "+" + digits(x.tel)).join(", ")}`, "Véalos en su WhatsApp Business o en el panel, en Por atender. Si me escribe aquí, los avisos le llegan uno por uno y gratis por 24 horas."].filter(Boolean) };
        enviar(n, `🔔 *${t.titulo}*\n\n${t.lineas.join("\n")}`, t).catch(() => {});
      }, deDia ? Math.max(0, g.ultimo + AGRUPAR - Date.now()) : hastaManana());
      if (g.timer.unref) g.timer.unref();
    }
    log(`[aviso agrupado a ${n}] ${p.n}: sale en el resumen`);
    return Promise.resolve(null);
  }

  return {
    destinos,
    // the customer's pin as a WhatsApp location (only Meta can send one; with Twilio the map link in the text is enough)
    ubicacion: (to, u) => canal && canal.ubicacion ? canal.ubicacion(to, u) : Promise.resolve(null),
    async ficha(p, media = null) {
      const t = fichaTexto(p, negocio.L, !!(canal && canal.vio)), to = destinos(p.sucursal);
      const body = `🔔 *${t.titulo}*\n\n${t.lineas.join("\n")}`;
      if (!to.length) { log(`[aviso sin destino: falta OWNER_WHATSAPP]\n${body}`); return []; }
      // one tap instead of typing: the button's id comes back as the command
      const num = String(p.n || "").replace(/\D/g, "");
      const botones = p.tipo === "pedido" && ["nuevo", "cocina"].includes(p.estado) ? [{ id: `LISTO ${num}`, title: "✅ Listo" }, { id: "pedidos", title: "📋 Pendientes" }]
        : p.tipo === "persona" && p.comprobante ? [{ id: `OK ${num}`, title: "✅ Pago recibido" }] : null;
      return Promise.all(to.map(n => juntar(p) && canal && canal.abierta && !canal.abierta(n) ? agrupar(n, p, () => enviar(n, body, t, media, botones)) : enviar(n, body, t, media, botones)));
    },
    // to the customer, when the kitchen marks the order as ready
    listo(p) {
      if (p.entrega === "domicilio") return enviar(waAddr(p.tel), `🛵 ¡${(p.nombre || "Hola").split(" ")[0]}, su pedido *${p.n}* ya va en camino! Total: ${negocio.L(p.total)}. ¡Gracias por su compra!`);
      const b = negocio.sucursales.find(s => s.nombre === p.sucursal);
      return enviar(waAddr(p.tel), `✅ ¡${(p.nombre || "Hola").split(" ")[0]}, su pedido *${p.n}* ya está listo! Puede pasar a recogerlo a *${p.sucursal}*${b && b.direccion ? ` (${b.direccion})` : ""}.\n\nTotal: ${negocio.L(p.total)}. ¡Gracias por su compra!`);
    },
    // the payment receipt photo, to the owner and branch: someone checks the bank and taps "Pago recibido"
    async comprobante(p, mediaUrl) {
      const t = { titulo: `Comprobante de pago ${p.n} · ${p.sucursal}`, lineas: [`👤 ${p.nombre || "Sin nombre"} · +${digits(p.tel)}`, p.anticipo ? `💰 Anticipo ${negocio.L(p.anticipo)} de ${negocio.L(p.total)}` : `💰 Total ${negocio.L(p.total)}`, `Revise que el dinero esté en la cuenta y conteste *OK ${p.n.replace(/\D/g, "")}* para aprobarlo (o toque Pago recibido en el panel). Hasta entonces no queda confirmado.`] };
      const to = destinos(p.sucursal);
      const body = `💳 *${t.titulo}*\n\n${t.lineas.join("\n")}`;
      if (!to.length) { log(`[aviso sin destino: falta OWNER_WHATSAPP]\n${body}`); return []; }
      return Promise.all(to.map(n => enviar(n, body, t, mediaUrl, [{ id: `OK ${String(p.n).replace(/\D/g, "")}`, title: "✅ Pago recibido" }])));
    },
    // to the customer, when the restaurant confirms the table (or has no room) from the panel
    reservacion(p) {
      const nom = (p.nombre || "Hola").split(" ")[0];
      const r = negocio.reservaciones || {};
      return enviar(waAddr(p.tel), p.estado === "confirmada"
        ? `✅ ${nom}, su mesa en *${p.sucursal}* queda apartada: ${p.dia}, ${p.hora}, ${p.personas} ${p.personas === 1 ? "persona" : "personas"}.${r.nota ? `\n${r.nota}` : ""}\n\n¡Le esperamos!`
        : `${nom}, lo sentimos: para ${p.dia} a las ${p.hora} ya no tenemos mesa para ${p.personas}. Si quiere otra hora o día, escríbanos por aquí y se la buscamos.`);
    },
    // to the customer, when the restaurant cancels the order from the panel
    cancelado(p) {
      const b = negocio.sucursales.find(s => s.nombre === p.sucursal);
      return enviar(waAddr(p.tel), `${(p.nombre || "Hola").split(" ")[0]}, *${p.sucursal}* canceló su pedido *${p.n}*.${p.pagado ? " Sobre su pago, una persona de la sucursal le escribe por aquí." : ""} Si tiene alguna duda, escríbanos por aquí${b && b.telefono ? ` o llame al ${b.telefono}` : ""}.`);
    },
    // to the customer, when someone confirms the payment in the panel
    pagado(p) {
      const monto = negocio.L(p.anticipo || p.total);
      if (p.encargo || (p.diaFecha && p.tanda)) return enviar(waAddr(p.tel), `✅ Recibimos su pago del pedido *${p.n}* (${monto}). Su apartado quedó confirmado para el *${p.dia}*.${p.anticipo ? ` El resto (${negocio.L(p.total - p.anticipo)}) se paga al recibir.` : ""} ¡Gracias!`);
      return enviar(waAddr(p.tel), `✅ Recibimos su pago del pedido *${p.n}* (${monto}). Ya está en cocina; le avisamos por aquí cuando esté listo.`);
    },
    // to the customer, when the owner taps "Pago recibido" on a receipt the AI passed on
    pagoComprobante(p) {
      const g = p.pago || {};
      return enviar(waAddr(p.tel), `✅ ${negocio.nombre} recibió su pago${g.monto ? ` de ${g.monto}` : ""}${g.para ? `, para ${g.para}` : ""}. ¡Muchas gracias!`);
    },
    enviar,
  };
}

module.exports = { createNotifier, fichaTexto, waAddr, digits };
