// Mensualidad del cliente (Clientia Tech) por Stripe: si no se recibe el pago, el bot se apaga solo para los clientes
// después de unos días de gracia, y vuelve solo cuando Stripe avisa que se pagó. No toca la configuración del dueño.
//
//   POST /stripe   Stripe > Developers > Webhooks: invoice.paid, invoice.payment_failed,
//                  customer.subscription.deleted, checkout.session.completed (firma con STRIPE_WEBHOOK_SECRET)
//
// Pagado hasta: el fin del período que cubre la última factura pagada (la mensualidad del link de Stripe).
// Si nunca ha pagado, vence el día después de la prueba (negocio.pruebaHasta) a medianoche de Honduras.
// Corte = vence + graciaDias. Antes del corte el panel avisa "pago pendiente"; después el bot no le contesta a los clientes.
// Sin STRIPE_WEBHOOK_SECRET todo esto queda apagado (el bot nunca se corta por pagos).
// Seguro: aunque haya secreto, el corte solo se arma cuando Stripe ya llegó a POST /stripe al menos una vez con firma buena.
// Si el webhook no está creado en Stripe (o apunta mal), no hay forma de saber si el cliente pagó: el bot NO se corta
// ni el panel le dice "pago pendiente" a un cliente que sí pagó.
// SUSCRIPCION_PAGADO_HASTA=AAAA-MM-DD (o "pagadoHasta" en negocios/<cliente>.json) da por pagado hasta ese día.
// El primer pago que llega "aparta" al cliente de Stripe (cus_...): pagos de otros clientes de la misma cuenta no cuentan.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { leerJSON, escribirJSON } = require("./cifrado");

const DIA = 864e5;
const HN = "T00:00:00-06:00";
const fecha = s => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? Date.parse(s + HN) : NaN);
const diaHN = ms => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);

// Stripe-Signature: "t=<segundos>,v1=<hmac hex>[,v1=...]"; HMAC-SHA256 de "<t>.<cuerpo crudo>" con el secreto whsec_
function firmaStripe(crudo, cabecera, secreto, ahoraMs = Date.now(), toleranciaS = 300) {
  if (!secreto || !crudo || !cabecera) return false;
  const partes = String(cabecera).split(",").map(p => p.trim().split("="));
  const t = +((partes.find(([k]) => k === "t") || [])[1]);
  const firmas = partes.filter(([k]) => k === "v1").map(([, v]) => v || "");
  if (!t || !firmas.length || Math.abs(ahoraMs / 1000 - t) > toleranciaS) return false;
  const esperado = Buffer.from(crypto.createHmac("sha256", secreto).update(`${t}.`).update(crudo).digest("hex"));
  return firmas.some(f => { const b = Buffer.from(f); return b.length === esperado.length && crypto.timingSafeEqual(b, esperado); });
}

function createSuscripcion({ secreto = "", graciaDias = 2, pagadoHasta = "", cliente = "", link = "", negocio, dir = null, cifra = null, now = () => new Date(), log = console.log } = {}) {
  const activa = !!secreto;
  const file = dir ? path.join(dir, "suscripcion.json") : null;
  let s = { pagadoHasta: 0, cliente: cliente || "", ultimo: null };
  try { if (file && fs.existsSync(file)) s = { ...s, ...(leerJSON(file, {}, cifra) || {}) }; } catch (e) { log(`[suscripcion] no se pudo leer: ${e.message}`); }
  if (cliente) s.cliente = cliente;
  const guardar = () => { if (!file) return; try { fs.mkdirSync(dir, { recursive: true }); escribirJSON(file, s, cifra, 1); } catch (e) { log(`[suscripcion] no se pudo guardar: ${e.message}`); } };

  function vence() {
    const prueba = fecha(negocio && negocio.pruebaHasta);
    const manual = fecha(pagadoHasta), archivo = fecha(negocio && negocio.pagadoHasta);
    const ds = [s.pagadoHasta || 0, isNaN(prueba) ? 0 : prueba + 2 * DIA, isNaN(manual) ? 0 : manual + DIA, isNaN(archivo) ? 0 : archivo + DIA];
    return Math.max(...ds) || 0;
  }
  // al_dia | pendiente (venció, todavía en gracia) | apagado
  function estado() {
    if (!activa || !s.conectado) return null;           // Stripe never reached /stripe: we can't know, never cut
    const v = vence();
    if (!v) return null;                               // sin prueba ni pagos registrados: no hay con qué cortar
    const corte = v + graciaDias * DIA, t = now().getTime();
    const e = t < v ? "al_dia" : t < corte ? "pendiente" : "apagado";
    return { estado: e, vence: diaHN(v), corte: diaHN(corte), ...(link ? { link } : {}), ...(s.ultimo ? { ultimo: s.ultimo } : {}) };
  }
  let antes = null;
  function suspendido() {
    const e = estado(), ahora = !!(e && e.estado === "apagado");
    if (antes !== null && ahora !== antes) log(ahora ? `[suscripcion] no se recibió el pago (venció ${e.vence}): el bot ya no le contesta a los clientes` : "[suscripcion] pago recibido: el bot vuelve a contestar");
    antes = ahora;
    return ahora;
  }

  function anotar(hastaMs, ultimo, cus) {
    if (cus && s.cliente && cus !== s.cliente) { log(`[suscripcion] pago de otro cliente de Stripe (${cus}), no cuenta`); return false; }
    if (cus && !s.cliente) s.cliente = cus;
    if (hastaMs) s.pagadoHasta = Math.max(s.pagadoHasta || 0, hastaMs);
    s.ultimo = ultimo;
    guardar();
    return true;
  }
  // returns what it did, for the log and the tests
  function evento(ev) {
    const o = (ev && ev.data && ev.data.object) || {};
    const cus = typeof o.customer === "string" ? o.customer : o.customer && o.customer.id || "";
    const cuando = new Date(((ev && ev.created) || now().getTime() / 1000) * 1000).toISOString();
    if (ev.type === "invoice.paid" || ev.type === "invoice.payment_succeeded") {
      if (o.status && o.status !== "paid") return "ignorado";
      const fines = ((o.lines && o.lines.data) || []).map(l => +(l.period && l.period.end) || 0);
      const hasta = Math.max(0, +o.period_end || 0, ...fines) * 1000;
      const ok = anotar(hasta, { tipo: "pagado", fecha: cuando, monto: (+o.amount_paid || 0) / 100, moneda: String(o.currency || "").toUpperCase() }, cus);
      if (ok) log(`[suscripcion] pago recibido: al día hasta ${diaHN(s.pagadoHasta)}`);
      return ok ? "pagado" : "otro";
    }
    // one-time payment (a link without monthly fee): counts as one month
    if (ev.type === "checkout.session.completed" && o.mode === "payment" && o.payment_status === "paid") {
      const ok = anotar((+o.created || now().getTime() / 1000) * 1000 + 31 * DIA, { tipo: "pagado", fecha: cuando, monto: (+o.amount_total || 0) / 100, moneda: String(o.currency || "").toUpperCase() }, cus);
      return ok ? "pagado" : "otro";
    }
    if (ev.type === "invoice.payment_failed") {
      if (cus && s.cliente && cus !== s.cliente) return "otro";
      s.ultimo = { tipo: "fallo", fecha: cuando }; guardar();
      log("[suscripcion] Stripe no pudo cobrar la mensualidad");
      return "fallo";
    }
    if (ev.type === "customer.subscription.deleted") {
      if (cus && s.cliente && cus !== s.cliente) return "otro";
      s.ultimo = { tipo: "cancelada", fecha: cuando }; guardar();
      log("[suscripcion] la suscripción se canceló en Stripe; el bot sigue hasta el fin del período pagado + gracia");
      return "cancelada";
    }
    return "ignorado";
  }

  function montar(app, express) {
    app.post("/stripe", express.json({ limit: "200kb", verify: (req, res, buf) => { req.crudo = buf; } }), (req, res) => {
      if (!activa) return res.status(404).send("no");
      if (!firmaStripe(req.crudo, req.get("stripe-signature"), secreto, now().getTime())) { log("[suscripcion] aviso de Stripe con firma mala, rechazado"); return res.status(400).send("firma"); }
      if (!s.conectado) { s.conectado = now().toISOString(); guardar(); log("[suscripcion] Stripe ya llega a /stripe: el corte por falta de pago queda armado"); }
      try { res.json({ ok: true, hizo: evento(req.body || {}) }); }
      catch (e) { log(`[suscripcion] ${e.message}`); res.status(500).send("error"); }
    });
  }

  return { activa, conectado: () => !!s.conectado, estado, suspendido, evento, montar };
}

module.exports = { createSuscripcion, firmaStripe };
