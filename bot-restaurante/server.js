// Bot de WhatsApp para restaurantes · webhook de Twilio + panel del dueño.  npm start
//
//   POST /whatsapp                 Twilio > WhatsApp sender > "When a message comes in"
//   GET|POST /meta                 WhatsApp directo con Meta (Cloud API, ver meta.js): con META_TOKEN no hace falta Twilio
//   GET  /panel                    panel del dueño y pantalla de cocina (correo y contraseña, ver auth.js)
//   GET  /api/pedidos              pedidos en JSON (sesión del panel, o Authorization: Bearer <LEADS_TOKEN>)
//   POST /api/pedidos/:n/estado    { estado } por_pagar | nuevo | cocina | listo | entregado | no_vino | cancelado | atendido (sesión del panel)
//   GET  /api/respaldo             respaldo de los datos, cifrados (Bearer <LEADS_TOKEN> o sesión del panel; ver respaldo.js)
//   GET  /api/negocio              menú y sucursales para el panel (sesión del panel)
//   GET|POST /api/clia             Clia, la asistente del panel: dudas y datos, solo lectura (clia.js, sesión del panel)
//   POST /stripe                   aviso de Stripe de la mensualidad del cliente (suscripcion.js): sin pago, el bot se apaga tras la gracia
//   POST /pagos/aviso/:n?t=        aviso de la pasarela de pago (Tilopay webhook_url); el pago se confirma consultando la API
//   GET  /pagos/listo/:n?t=        a donde vuelve el cliente después de pagar con tarjeta
//   GET  /                         "<restaurante> · bot activo" (chequeo de salud)
//
// Cada pedido se guarda en pedidos.json y se avisa por WhatsApp al dueño y a la sucursal. Cuando la cocina
// lo marca "listo" en el panel, al cliente le llega "su pedido está listo". Configuración: .env (ver .env.example).
// Cobro antes de cocinar (negocio.cobro): el pedido queda "por_pagar"; el cliente manda la foto del comprobante,
// le llega al dueño, y al tocar "Pago recibido" en el panel pasa a "nuevo" (cocina). "No vino" cuenta faltas por número.
// Con pasarela (PAGOS_PASARELA=tilopay, ver pagos.js) cada pedido lleva su link de tarjeta y, si el pago sale bien,
// pasa solo a cocina: al cliente le llega "recibimos su pago" y a la sucursal el pedido.
// El restaurante (menú, precios, sucursales) está en negocios/<cliente>.json; NEGOCIO dice cuál.
// Con ANTHROPIC_API_KEY, WhatsApp contesta en modo IA (ia.js, Claude); si la API falla contesta el menú de engine.js.
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const express = require("express");
const twilio = require("twilio");
const { botHoy, cargarNegocio, LINK, fechasCupos, norm, aplicarMenu, menuGuardadoCon, idsDelMenu, menuDesdePanel, ajustesDe, aplicarAjustes, textoPausa, textoSaturado, derivarPor, textoCerrado, textoCobro } = require("./negocio");
const { createPasarela } = require("./pagos");
const { createEngine, toText } = require("./engine");
const { createStore } = require("./store");
const { createCifra, leerJSON, escribirJSON } = require("./cifrado");
const { createBitacora } = require("./bitacora");
const { createNotifier, fichaTexto, waAddr, digits } = require("./avisos");
const { createRepartos, prepararRepartidores, idsRepartidores } = require("./repartos");
const { createUsuarios, montarPanel } = require("./auth");
const { createIA, MODELO } = require("./ia");
const { cabeceras, soloHttps, createLimite } = require("./seguridad");
const { montarDemo } = require("./demo");
const { createUbicacion } = require("./ubicacion");
const { createMeta, mensajes: mensajesMeta, ecos: ecosMeta, fallidos: fallidosMeta, cobros: cobrosMeta } = require("./meta");
const { createUso } = require("./uso");
const { createTranscriptor } = require("./transcribir");
const { crearRespaldo } = require("./respaldo");
const { createSuscripcion } = require("./suscripcion");
const { createCorreos, cargarCorreos } = require("./correos");
const { createFinanzas, montarFinanzas } = require("./finanzas");
const { createClia, montarClia } = require("./clia");

const on = v => /^(1|true|on|si|sí|yes)$/i.test(String(v || "").trim());
const ESTADOS = ["por_pagar", "nuevo", "cocina", "listo", "en_camino", "por_envio", "entregado", "no_vino", "cancelado", "atendido", "por_confirmar", "confirmada", "sin_cupo", "en_espera"];

function loadConfig(env = process.env) {
  const sandbox = on(env.TWILIO_SANDBOX);
  return {
    port: +env.PORT || 3000,
    negocio: env.NEGOCIO || "negocios/ejemplo.json",
    negocioPrivado: env.NEGOCIO_PRIVADO || "",      // JSON con los WhatsApp de sucursales y repartidores, cuenta del banco (no van al repositorio)
    sid: env.TWILIO_ACCOUNT_SID || "",
    token: env.TWILIO_AUTH_TOKEN || "",
    sandbox,
    from: waAddr(env.TWILIO_WHATSAPP_FROM || env.META_NUMERO || (sandbox ? "+14155238886" : "")),
    // WhatsApp directo con Meta (Cloud API): con token e id del número, el bot habla por Meta y no usa Twilio
    meta: { token: env.META_TOKEN || "", phoneId: env.META_PHONE_ID || "", appSecret: env.META_APP_SECRET || "", verifyToken: env.META_VERIFY_TOKEN || "", apiUrl: env.META_API_URL || "", claveWebhook: env.META_WEBHOOK_CLAVE || "", pausaDuenoMin: Math.max(0, Number(env.PAUSA_DUENO_MIN || 60)) || 0, plantilla: env.META_PLANTILLA || "", plantillaListo: env.META_PLANTILLA_LISTO || "", plantillaPago: env.META_PLANTILLA_PAGO || "", plantillaCodigo: env.META_PLANTILLA_CODIGO || "", idioma: env.META_PLANTILLA_IDIOMA || "es" },
    contentSid: env.TWILIO_ALERT_CONTENT_SID || "",
    owner: env.OWNER_WHATSAPP || "",
    publicUrl: (env.PUBLIC_URL || "").replace(/\/$/, ""),
    google: { id: env.GOOGLE_CLIENT_ID || "", secreto: env.GOOGLE_CLIENT_SECRET || "" },   // "Entrar con Google" en el panel
    skipSignature: on(env.SKIP_TWILIO_SIGNATURE),
    leadsToken: env.LEADS_TOKEN || "",
    correos: env.CORREOS || "correos.json",          // correos de Casa Digital que medimos (abiertos y clics): ver correos.js
    correosClave: env.CORREOS_CLAVE || "",
    correosUsuarios: (env.CORREOS_USUARIOS || "rodrigo.herrera@clientiatech.com").split(",").map(x => x.trim().toLowerCase()).filter(Boolean), // panel users who see /correos without a password           // clave para ver /correos (si falta, LEADS_TOKEN)
    metaPrecioUSD: +env.META_PRECIO_USD || 0.0112,   // lo que Meta cobra por mensaje en Honduras (Insights, dic. 2026); solo para estimar
    panelSecret: env.PANEL_SECRET || "",
    panelUsuarios: env.PANEL_USUARIOS || "",
    dataDir: env.DATA_DIR === "" ? null : path.resolve(__dirname, env.DATA_DIR || "data"),
    // cifra pedidos, clientes y usuarios en el disco (cifrado.js). En Render es obligatoria
    dataKey: env.DATA_KEY || "",
    exigirCifrado: on(env.RENDER) || on(env.EXIGIR_CIFRADO),
    ttlHours: +env.SESSION_TTL_HOURS || 12,
    // a customer who sends several messages in a row gets ONE answer: wait this long for the next one (Meta charges each reply)
    juntarMs: env.JUNTAR_MS != null && env.JUNTAR_MS !== "" ? Math.max(0, +env.JUNTAR_MS || 0) : 5000,
    // modo IA (Claude): solo si hay clave y BOT_IA no es "off"
    anthropicKey: /^off$/i.test(String(env.BOT_IA || "").trim()) ? "" : env.ANTHROPIC_API_KEY || "",
    anthropicModel: env.ANTHROPIC_MODEL || MODELO,
    // Clia, la asistente del panel (clia.js): aparte del bot, con su propio tope. CLIA=off la apaga
    cliaKey: /^off$/i.test(String(env.CLIA || "").trim()) ? "" : env.ANTHROPIC_API_KEY || "",
    cliaLimiteDia: +env.CLIA_LIMITE_DIA || 40,
    cliaLimitePersona: +env.CLIA_LIMITE_PERSONA || 25,
    // pago con tarjeta (opcional): cuenta de comercio del restaurante en la pasarela
    pasarela: { proveedor: (env.PAGOS_PASARELA || "").trim().toLowerCase(), usuario: env.TILOPAY_API_USER || "", clave: env.TILOPAY_API_PASSWORD || "", key: env.TILOPAY_KEY || "", moneda: env.PAGOS_MONEDA || "HNL" },
    instalacionPagada: on(env.INSTALACION_PAGADA),   // the installation fee was paid: no notice, no cut (see negocio.instalacion)
    pagosSecret: env.PAGOS_SECRET || env.PANEL_SECRET || "",
    // mensualidad del cliente por Stripe (suscripcion.js): sin pago, el bot se apaga solo tras los días de gracia
    suscripcion: { secreto: env.STRIPE_WEBHOOK_SECRET || "", graciaDias: env.SUSCRIPCION_GRACIA_DIAS != null && env.SUSCRIPCION_GRACIA_DIAS !== "" ? Math.max(0, +env.SUSCRIPCION_GRACIA_DIAS || 0) : 2, pagadoHasta: env.SUSCRIPCION_PAGADO_HASTA || "", cliente: env.SUSCRIPCION_CLIENTE || "", link: env.SUSCRIPCION_LINK || "" },
    // freno por número de WhatsApp: mensajes cada 10 minutos, y respuestas con IA por día (después contesta el menú)
    limiteMensajes: +env.LIMITE_MENSAJES || 40,
    limiteIA: +env.LIMITE_IA_DIA || 80,
    // tope de TODO el bot por día (no solo por número): si alguien lo inunda desde muchos números o algo se queda en
    // bucle, la IA se detiene sola y contesta el menú hasta mañana. Una alerta de presupuesto avisa; esto sí frena.
    limiteIAUSD: env.LIMITE_IA_USD_DIA != null && env.LIMITE_IA_USD_DIA !== "" ? Math.max(0, +env.LIMITE_IA_USD_DIA || 0) : 5,
    limiteIATotal: env.LIMITE_IA_TOTAL_DIA != null && env.LIMITE_IA_TOTAL_DIA !== "" ? Math.max(0, +env.LIMITE_IA_TOTAL_DIA || 0) : 1500,
    // audios de WhatsApp -> texto con Groq Whisper (transcribir.js). Sin clave el bot no escucha audios
    groqKey: env.GROQ_API_KEY || "",
    limiteAudioUSD: env.LIMITE_AUDIO_USD_DIA != null && env.LIMITE_AUDIO_USD_DIA !== "" ? Math.max(0, +env.LIMITE_AUDIO_USD_DIA || 0) : 0.5,   // tope de gasto en audios por día
    // demostración con IA para la página de Clientia Tech (demo.js): DEMO_IA=on y la misma ANTHROPIC_API_KEY
    demoIA: on(env.DEMO_IA),
    demoKey: String(env.ANTHROPIC_API_KEY || "").trim(),
    demoOrigenes: String(env.DEMO_ORIGENES || "https://clientiatech.com,https://www.clientiatech.com").split(",").map(s => s.trim()).filter(Boolean),
    demoPorVisitante: +env.DEMO_LIMITE_VISITANTE || 15,
    demoPorDia: +env.DEMO_LIMITE_DIA || 400,
  };
}

function createApp(cfg = loadConfig(), deps = {}) {
  const log = deps.log || console.log;
  const negocio = deps.negocio || cargarNegocio(cfg.negocio, cfg.negocioPrivado);
  const pasarela = "pasarela" in deps ? deps.pasarela : createPasarela(cfg.pasarela);
  if (pasarela) negocio.cobro = { ...negocio.cobro, activo: true, pasarela: true };
  const motor = createEngine(negocio);
  const cifra = createCifra(cfg.dataKey);
  if (cfg.dataDir && !cifra && cfg.exigirCifrado) throw new Error("Falta DATA_KEY: en el servidor los datos de los clientes se guardan cifrados (ver README, Seguridad).");
  const store = deps.store || createStore(cfg.dataDir, { ttlHours: cfg.ttlHours, cifra, ...(deps.now ? { now: deps.now } : {}) });
  const bitacora = createBitacora({ dir: cfg.dataDir, cifra, now: deps.now || (() => new Date()), log });
  const now = deps.now || (() => new Date());
  const mc = cfg.meta || {};
  // meter (uso.js): what the bot sends, what Meta charges and what Claude costs, per day; GET /api/uso
  const uso = deps.uso || createUso({ file: cfg.dataDir ? path.join(cfg.dataDir, "uso.json") : null, cifra, now, precioMetaUSD: cfg.metaPrecioUSD || 0.0112, log });
  const suscripcion = createSuscripcion({ ...(cfg.suscripcion || {}), negocio, dir: cfg.dataDir, cifra, now, log });
  const transcribir = "transcribir" in deps ? deps.transcribir : createTranscriptor({ apiKey: cfg.groqKey });
  const quienEs = n => (esNegocio(n) ? "dueno" : repartos.deTel(n) ? "repartidor" : "cliente");
  const nuestros = new Set();   // ids of the messages the bot sent (the owner's app messages also bring statuses: those are not ours)
  const alEnviar = (to, tipo, id) => {
    uso.enviado(quienEs(to), tipo);
    if (id) { nuestros.add(id); if (nuestros.size > 5000) nuestros.delete(nuestros.values().next().value); }
  };
  const meta = "meta" in deps ? deps.meta : mc.token && mc.phoneId ? createMeta({ ...mc, log, alEnviar, ...(deps.metaFetch ? { fetch: deps.metaFetch } : {}) }) : null;
  const client = meta ? null : "client" in deps ? deps.client : cfg.sid && cfg.token ? twilio(cfg.sid, cfg.token) : null;
  // the free-trial notice: ONE line that rides on the first notice to the owner from negocio.avisoPruebaDesde
  // (default: negocio.avisoPruebaDias = 3 days before negocio.pruebaHasta), so it costs no extra message.
  // Once sent it is kept in DATA_DIR/aviso-prueba.json and never repeated (only again if pruebaHasta changes).
  const archivoPrueba = cfg.dataDir ? path.join(cfg.dataDir, "aviso-prueba.json") : null;
  let pruebaAvisada = null, pruebaEnCurso = false;   // en curso: two notices at the same moment don't both carry it
  try { pruebaAvisada = archivoPrueba && fs.existsSync(archivoPrueba) ? (leerJSON(archivoPrueba, {}, cifra) || {}).hasta || null : null; } catch (e) { log(`[prueba] no se pudo leer: ${e.message}`); }
  const DIAS_SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"], MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  function notaPrueba() {
    const hoyHN = new Date(now().getTime() - 6 * 3600e3).toISOString().slice(0, 10);
    const hasta = /^\d{4}-\d{2}-\d{2}$/.test(String(negocio.pruebaHasta || "")) ? negocio.pruebaHasta : null;
    if (!hasta || pruebaAvisada === hasta || pruebaEnCurso) return null;
    const dias = Math.round((Date.parse(hasta) - Date.parse(hoyHN)) / 864e5);
    const desde = /^\d{4}-\d{2}-\d{2}$/.test(String(negocio.avisoPruebaDesde || "")) ? negocio.avisoPruebaDesde
      : new Date(Date.parse(hasta) - (negocio.avisoPruebaDias != null ? +negocio.avisoPruebaDias : 3) * 864e5).toISOString().slice(0, 10);
    if (dias < 0 || hoyHN < desde) return null;
    pruebaEnCurso = true;
    const f = new Date(hasta + "T12:00:00Z");
    const cuando = dias === 0 ? "hoy" : `el ${DIAS_SEMANA[f.getUTCDay()]} ${f.getUTCDate()} de ${MESES[f.getUTCMonth()]}${dias === 1 ? " (queda 1 día)" : ` (quedan ${dias} días)`}`;
    return { texto: `📌 Clientia Tech: su prueba gratis del asistente termina ${cuando}. El asistente sigue contestando igual; cualquier duda, escríbale a Rodrigo.`,
      fallo: () => { pruebaEnCurso = false; },
      listo: () => {
        pruebaEnCurso = false; pruebaAvisada = hasta; log(`[prueba] aviso de fin de prueba (${hasta}) enviado con el primer aviso al dueño`);
        if (archivoPrueba) { try { fs.mkdirSync(cfg.dataDir, { recursive: true }); escribirJSON(archivoPrueba, { hasta, enviado: now().toISOString() }, cifra, 0); } catch (e) { log(`[prueba] no se pudo guardar: ${e.message}`); } }
      } };
  }
  const avisos = createNotifier({ client, canal: meta, from: cfg.from, contentSid: cfg.contentSid, sandbox: cfg.sandbox, owner: cfg.owner, negocio, log, extra: notaPrueba });
  // when the owner/branch numbers last wrote (24 h window for free notices), kept across deploys: only those numbers, not customers
  const archivoVentanas = cfg.dataDir ? path.join(cfg.dataDir, "ventanas.json") : null;
  const internos = () => new Set(negocio.sucursales.flatMap(s => avisos.destinos(s.nombre)).map(digits));
  if (meta && meta.cargar && archivoVentanas && fs.existsSync(archivoVentanas)) { try { meta.cargar(leerJSON(archivoVentanas, {}, cifra)); } catch (e) { log(`[ventanas] no se pudo leer: ${e.message}`); } }
  // small files written a second later (many messages, one write); on shutdown escribirYa() writes what is waiting
  const porEscribir = new Map();
  function alDisco(que, archivo, datos, espacios = 0) {
    const ya = () => { clearTimeout(porEscribir.get(ya)); porEscribir.delete(ya); try { fs.mkdirSync(cfg.dataDir, { recursive: true }); escribirJSON(archivo, datos(), cifra, espacios); } catch (e) { log(`[${que}] no se pudo guardar: ${e.message}`); } };
    return () => { if (!archivo || porEscribir.has(ya)) return; const t = setTimeout(ya, 1000); if (t.unref) t.unref(); porEscribir.set(ya, t); };
  }
  const escribirYa = () => { for (const ya of [...porEscribir.keys()]) ya(); };
  const ventanasAlDisco = alDisco("ventanas", archivoVentanas, () => Object.fromEntries([...internos()].map(k => [k, meta.cuando(k)]).filter(([, t]) => t)), 1);
  const vioInterno = n => { if (meta && meta.cuando && internos().has(digits(n))) ventanasAlDisco(); };
  const ia = "ia" in deps ? deps.ia : cfg.anthropicKey ? createIA({ negocio, apiKey: cfg.anthropicKey, model: cfg.anthropicModel }) : null;
  const pending = new Set();                      // messages in flight (tests wait on them)
  const track = p => { pending.add(p); p.finally(() => pending.delete(p)); return p; };
  const ubicacion = createUbicacion({ store, negocio, now, base: cfg.publicUrl });
  // the drivers the owner set in the panel win over the business file (saved encrypted, see POST /api/repartidores)
  const cartaPanel = () => negocio.menu.flatMap(c => (c.items || []).map(it => ({ id: it.id, nombre: it.nombre, categoria: c.categoria, precio: +it.precio, sucursales: it.sucursales || null, activo: it.activo !== false, ...(it.encargo ? { encargo: it.encargo.fecha || "" } : {}), ...(+it.minimo > 1 ? { minimo: +it.minimo } : {}), ...(it.pausaHasta && new Date(now().getTime() - 6 * 3600e3).toISOString().slice(0, 10) <= String(it.pausaHasta) ? { pausaHasta: String(it.pausaHasta) } : {}) })));
  // the menu the owner edited in the panel wins over the file's (prices, products, where each one is sold)
  const archivoMenu = cfg.dataDir ? path.join(cfg.dataDir, "menu.json") : null;
  const idsArchivo = idsDelMenu((negocio._crudo || negocio).menu);   // the file's products, before the panel's save
  if (archivoMenu && fs.existsSync(archivoMenu)) {
    try { aplicarMenu(negocio, menuGuardadoCon(negocio, leerJSON(archivoMenu, null, cifra))); }
    catch (e) { console.log(`Aviso: no se pudo usar el menú guardado desde el panel (${e.message}); uso el del archivo.`); }
  }
  // products paused until a date ("pausaHasta" in the file) come back by themselves: check every hour and
  // re-apply the menu when the set of paused products changes
  const pausados = () => ((negocio._crudo || negocio).menu || []).flatMap(c => (c.items || []).filter(it => it && it.pausaHasta && !negocio.items.some(i => i.id === it.id)).map(it => it.id)).join(",");
  if (((negocio._crudo || negocio).menu || []).some(c => (c.items || []).some(it => it && it.pausaHasta))) {
    let antes = pausados();
    setInterval(() => {
      try { aplicarMenu(negocio, (negocio._crudo || negocio).menu); const ahora = pausados(); if (ahora !== antes) log(`[menu] productos en pausa: ${ahora || "ninguno"}`); antes = ahora; }
      catch (e) { console.log("[menu] " + e.message); }
    }, 3600e3).unref();
  }
  // the settings the owner changed in the panel (apartados, pause, payments, hours) win over the file's
  const archivoAjustes = cfg.dataDir ? path.join(cfg.dataDir, "ajustes.json") : null;
  if (archivoAjustes && fs.existsSync(archivoAjustes)) {
    try { aplicarAjustes(negocio, leerJSON(archivoAjustes, null, cifra)); }
    catch (e) { console.log(`Aviso: no se pudo usar la configuración guardada desde el panel (${e.message}); uso la del archivo.`); }
  }
  const archivoRepartidores = cfg.dataDir ? path.join(cfg.dataDir, "repartidores.json") : null;
  if (archivoRepartidores && fs.existsSync(archivoRepartidores)) {
    try { negocio.repartidores = prepararRepartidores(leerJSON(archivoRepartidores, [], cifra), negocio.sucursales); }
    catch (e) { log(`[repartidores] no se pudo leer lo guardado en el panel: ${e.message}`); }
  }
  const repartos = createRepartos({ negocio, store, avisos, now, log, track, ubicacion });

  const app = express();
  app.set("trust proxy", true);
  app.disable("x-powered-by");
  app.use(soloHttps, cabeceras());
  app.use(express.urlencoded({ extended: false, limit: "20kb" }));
  const limite = createLimite({ max: cfg.limiteMensajes, minutos: 10 });

  // emails we send (correos.js): opened and clicked, seen by rodrigo at /correos (never in the owner's panel)
  const correos = deps.correos || createCorreos({ lista: cargarCorreos(path.resolve(__dirname, cfg.correos || "correos.json")), file: cfg.dataDir ? path.join(cfg.dataDir, "correos.json") : null, cifra, now, log });
  const limiteCorreos = createLimite({ max: 10, minutos: 15 });
  app.get("/c/:id/ir/:clave", (req, res) => {
    const url = correos.destino(req.params.id, req.params.clave);
    if (!url) return res.status(404).send("No encontrado");
    correos.clic(req.params.id, req.params.clave);
    res.set("Cache-Control", "no-store").redirect(302, url);
  });
  app.get("/c/:id/imagen.png", (req, res) => {
    const url = correos.imagen(req.params.id);
    if (!url) return res.status(404).send("No encontrado");
    correos.abierto(req.params.id);
    res.set("Cache-Control", "no-store, private").redirect(302, url);
  });
  const paginaCorreos = cuerpo => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Correos · Casa Digital</title><style>body{font:16px/1.5 -apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#0A1230;background:#F4F6FA;margin:0}main{max-width:720px;margin:0 auto;padding:28px 16px}h1{font-size:22px;margin:0 0 16px}.c{background:#fff;border:1px solid #E1E5EE;border-radius:12px;padding:16px 18px;margin-bottom:12px}.s{color:#5A627C;font-size:14px}.si{color:#127A4A;font-weight:600}.no{color:#9A3B12;font-weight:600}input,button{font:inherit;padding:10px 12px;border-radius:8px;border:1px solid #C9CFDD}button{background:#0A1230;color:#fff;border:0;margin-left:6px}ul{margin:6px 0 0;padding-left:18px}</style></head><body><main><h1>Correos de Casa Digital</h1>${cuerpo}</main></body></html>`;
  const hora = f => new Date(f).toLocaleString("es-HN", { timeZone: "America/Tegucigalpa", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const escH = t => String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const formCorreos = (error = "") => paginaCorreos(`<form method="post" action="/correos" class="c">${error ? `<p class="no">${error}</p>` : ""}<label>Clave <input type="password" name="clave" autocomplete="current-password" required></label><button>Ver</button></form>`);
  const verCorreos = req => { const u = panel.usuarioDe(req); return !!u && (cfg.correosUsuarios || []).includes(String(u.correo || "").toLowerCase()); };
  app.get("/correos", (req, res) => {
    res.set("Cache-Control", "no-store").type("html");
    res.send(verCorreos(req) ? listaCorreos() : formCorreos());
  });
  app.post("/correos", (req, res) => {
    res.set("Cache-Control", "no-store").type("html");
    if (!limiteCorreos.pasa(req.ip || "?")) return res.status(429).send(formCorreos("Demasiados intentos. Espere unos minutos."));
    const clave = cfg.correosClave || cfg.leadsToken;
    const a = Buffer.from(String((req.body || {}).clave || "").trim()), b = Buffer.from(clave.trim());
    if (!verCorreos(req) && (!clave || a.length !== b.length || !crypto.timingSafeEqual(a, b))) return res.status(401).send(formCorreos("Clave incorrecta."));
    res.send(listaCorreos());
  });
  function listaCorreos() {
    const lista = correos.resumen();
    return (paginaCorreos(lista.length ? lista.map(c => `<div class="c"><b>${escH(c.asunto)}</b><div class="s">Para ${escH(c.para)}${c.enviado ? ` · enviado ${escH(c.enviado)}` : ""}</div>`
      + `<p>${c.aperturas ? `<span class="si">Abierto</span> ${c.aperturas} ${c.aperturas === 1 ? "vez" : "veces"} · primera: ${hora(c.primeraApertura)} · última: ${hora(c.ultimaApertura)}` : `<span class="no">Sin abrir</span> (o su correo no cargó la imagen)`}</p>`
      + `<p>${c.clics.length ? `<span class="si">Tocó un botón</span><ul>${c.clics.slice(0, 20).map(k => `<li>${escH(k.que)} · ${hora(k.fecha)}</li>`).join("")}</ul>` : `<span class="no">No ha tocado ningún botón</span>`}</p></div>`).join("")
      : `<div class="c">Todavía no hay correos medidos.</div>`));
  }
  const limiteIA = createLimite({ max: cfg.limiteIA, minutos: 24 * 60 });
  // global daily brake on the AI (cfg.limiteIAUSD / cfg.limiteIATotal); logged once a day when it trips
  let topeAvisado = "";
  function iaConPresupuesto() {
    const h = uso.iaHoy ? uso.iaHoy() : { usd: 0, turnos: 0 };
    const usd = cfg.limiteIAUSD != null ? cfg.limiteIAUSD : 5, total = cfg.limiteIATotal != null ? cfg.limiteIATotal : 1500;
    if (h.usd < usd && h.turnos < total) return true;
    const d = now().toISOString().slice(0, 10);
    if (topeAvisado !== d) { topeAvisado = d; log(`[ia] tope diario del bot alcanzado (${h.turnos} respuestas, $${h.usd.toFixed(2)}): contesta el menú hasta mañana`); }
    return false;
  }

  // only Twilio may post to the webhook (SKIP_TWILIO_SIGNATURE=true for local tests)
  function firma(req, res, next) {
    if (cfg.skipSignature) return next();
    if (!cfg.token) { log("[error] falta TWILIO_AUTH_TOKEN para validar la firma de Twilio"); return res.status(500).send("Falta configuración"); }
    const url = (cfg.publicUrl || `${req.protocol}://${req.get("host")}`) + req.originalUrl;
    if (twilio.validateRequest(cfg.token, req.get("X-Twilio-Signature") || "", url, req.body || {})) return next();
    log(`[firma inválida] ${url}`);
    res.status(403).send("Firma de Twilio inválida");
  }

  const numero = pre => pre + "-" + (store.seq = store.seq + 1);
  const faltasDe = tel => store.faltas(tel);
  // cupos already taken in one batch (negocio.cupos): every order of that day and batch except cancelled ones and the waiting list
  // with cupos.porSucursal each branch counts only its own orders
  const ocupados = (fecha, tanda, sucursalId) => store.pedidos.reduce((a, p) => a + (p.tipo === "pedido" && p.diaFecha === fecha && p.tanda === tanda && !["cancelado", "en_espera"].includes(p.estado) && (!negocio.cupos || !negocio.cupos.porSucursal || !sucursalId || p.sucursalId === sucursalId) ? p.cupos || 0 : 0), 0);
  // the customer's last open order from the last 24 h (to tell the right branch about a cancellation)
  const ultimoDe = tel => store.pedidos.findLast(p => p.tipo === "pedido" && digits(p.tel) === digits(tel) && !["cancelado", "entregado", "no_vino"].includes(p.estado) && now() - new Date(p.fecha) < 24 * 3600e3) || null;
  // the same order (same items, total and branch) from the same number in the last 30 minutes: a repeated "sí, confirmo"
  const duplicadoDe = (tel, c) => store.pedidos.findLast(p => p.tipo === "pedido" && digits(p.tel) === digits(tel) && p.estado !== "cancelado" && p.resumen === c.resumen && p.total === c.total && p.sucursal === c.sucursal && now() - new Date(p.fecha) < 30 * 60e3) || null;
  const porPagar = tel => store.pedidos.findLast(p => p.estado === "por_pagar" && digits(p.tel) === digits(tel)) || null;
  function guardar(base, tel, convo, media = null) {
    const faltas = base.tipo === "pedido" ? faltasDe(tel) : 0;
    // own drivers: a delivery order waits for the driver's price and the customer's yes before the kitchen gets it
    // if it pays before (transfer), the payment data goes out after the customer accepts the delivery price
    const cotiza = base.tipo === "pedido" && base.entrega === "domicilio" && repartos.activo && ["nuevo", "por_pagar"].includes(base.estado || "nuevo");
    const p = store.addPedido({ ...base, ...(cotiza && base.estado === "por_pagar" ? { pagaAntes: true } : {}), n: base.n || numero({ persona: "AS", reservacion: "RES" }[base.tipo] || "PED"), tel: "+" + digits(tel), fecha: now().toISOString(), estado: cotiza ? "por_envio" : base.estado || "nuevo", ...(faltas ? { faltas } : {}), convo });
    log(`[${p.tipo} ${p.n} · ${p.sucursal}] ${p.tel} ${p.tipo === "pedido" ? negocio.L(p.total) : p.tipo === "reservacion" ? p.resumen : p.motivo || ""}`);
    // remember which WhatsApp message carried the notice: the owner swipes it and answers, the bot relays it to the customer
    if (cotiza) repartos.asignar(p.n, { por: "bot" }); else track(Promise.resolve(avisos.ficha(p, media)).then(rs => {
      const ids = (Array.isArray(rs) ? rs : []).map(r => r && r.messages && r.messages[0] && r.messages[0].id).filter(Boolean);
      if (ids.length) store.updatePedido(p.n, { avisoIds: ids });
    }));
    return p;
  }
  const persona = (motivo, sucursal, tel, convo, media = null, extra = {}) => guardar({ tipo: "persona", nombre: null, sucursal, motivo, ...extra }, tel, convo, media);
  // a receipt notice: the owner gets a "Pago recibido" button (OK <n>) that tells the customer the payment arrived
  const conPago = (c, fotoId) => ({ comprobante: true, ...(c && c.pago && (c.pago.monto || c.pago.para) ? { pago: c.pago } : {}), ...(fotoId ? { comprobanteFoto: String(fotoId) } : {}) });

  // one turn of the menu engine
  function conversar(key, text, ubic = null) {
    const sess = store.getSession(key) || { state: null, convo: [] };
    if (sess.state) sess.state.seq = store.seq;    // one numbering for all customers
    const r = motor.handle(sess.state, text, now(), { faltas: faltasDe(key), ocupados, ultimo: ultimoDe(key), ubic, nombre: store.nombre(key) });
    const out = r.messages.map(toText).filter(Boolean);
    out.mensajes = r.messages.filter(m => m.text);
    sess.convo = sess.convo.concat([[text, 1]], out.map(m => [m, 0])).slice(-40);
    if (r.state.lead) { store.seq = r.state.seq; out.pedido = guardar(r.state.lead, key, sess.convo); delete r.state.lead; }
    if (r.state.handoff) { persona(r.state.handoffMotivo || "", r.state.handoff, key, sess.convo); delete r.state.handoff; delete r.state.handoffMotivo; }
    if (r.state.cancelar) { cancelarPorCliente(r.state.cancelar, key); delete r.state.cancelar; }
    sess.state = r.state;
    store.setSession(key, sess);
    return out;
  }

  // AI mode: Claude answers; on any API error or timeout this message goes to the menu engine
  async function conversarIA(key, text, base, ubic = null, imagen = null, media = null, fotoId = null) {
    const sess = store.getSession(key) || { state: null, convo: [] };
    let r;
    try {
      r = await ia.turn(sess.ia || [], text, now(), { numero: (pre = "PED") => numero(pre), faltas: faltasDe(key), ocupados, duplicado: c => duplicadoDe(key, c), aRecoger: () => repartos.aRecoger(key), ubic, nombre: store.nombre(key), imagen });
      uso.ia(r.usage, ia.model);
    } catch (e) {
      uso.ia(e.usage, ia.model);
      log(`[ia] error, contesta el menú: ${e.constructor && e.constructor.name}${e.status ? " " + e.status : ""} ${e.message}`);
      if (!e.pedido && !e.persona && !e.reservacion && !e.comprobante) return null;
      // it failed after doing its job (the order is saved): the customer hears that, not the menu, or he orders again
      const convo = sess.convo.concat([[text, 1]]).slice(-40);
      const partes = [];
      if (e.pedido) {
        const p = guardar(e.pedido, key, convo), pagar = p.estado === "por_pagar";
        partes.push(`✅ Su ${p.diaFecha ? "apartado" : "pedido"} es el *${p.n}*: ${p.resumen}. Total *${negocio.L(p.total)}*${p.dia ? `, para el ${p.dia}` : ""}.`,
          p.estado === "en_espera" ? "Quedó en la lista de espera: si se libera un cupo le escribimos por aquí." : p.estado === "por_envio" ? "En un momento el repartidor le dice por aquí cuánto es el envío."
          : pagar ? `Se confirma cuando recibamos el pago:\n${textoCobro(negocio, p.n, p.total, p.anticipo || p.total)}` : "Le avisamos por aquí cuando esté listo.");
        if (pagar && pasarela) partes[1] = await conLink(partes[1], p, base);
      }
      if (e.reservacion) { const p = guardar(e.reservacion, key, convo); partes.push(`Recibimos su reservación *${p.n}* (${p.resumen}). El restaurante se la confirma por aquí.`); }
      if (e.comprobante) { persona(e.comprobante.motivo, e.comprobante.sucursal, key, convo, media, conPago(e.comprobante, fotoId)); partes.push("Recibimos su comprobante 👍 El dueño lo revisa y le confirma por aquí."); }
      if (e.persona) { persona(e.persona.motivo, e.persona.sucursal, key, convo); if (!partes.length) partes.push(`Ya le pasé su mensaje a ${negocio.dueno || "una persona del restaurante"}; le escribe por aquí en cuanto pueda.`); }
      const dicho = partes.join("\n\n").split(LINK).join("");
      sess.ia = (sess.ia || []).concat([{ role: "user", content: [{ type: "text", text: text || "(mensaje vacío)" }] }, { role: "assistant", content: [{ type: "text", text: dicho }] }]);
      sess.convo = convo.concat([[dicho, 0]]).slice(-40);
      store.setSession(key, sess);
      return dicho;
    }
    sess.ia = r.history;
    sess.convo = sess.convo.concat([[text, 1], [r.reply, 0]]).slice(-40);
    let reply = r.reply;
    if (r.pedido) {
      const p = guardar(r.pedido, key, sess.convo);
      if (p.estado === "por_pagar" && pasarela) {
        if (!reply.includes(LINK)) reply += `\n\n💳 *Con tarjeta:* ${LINK}`;
        reply = await conLink(reply, p, base);
      }
    }
    reply = reply.split(LINK).join("");          // never show the placeholder
    if (r.persona) persona(r.persona.motivo, r.persona.sucursal, key, sess.convo);
    if (r.reservacion) guardar(r.reservacion, key, sess.convo);
    if (r.comprobante) persona(r.comprobante.motivo, r.comprobante.sucursal, key, sess.convo, media, conPago(r.comprobante, fotoId));   // the receipt photo goes with the notice
    store.setSession(key, sess);
    return r.fotos ? Object.assign(new String(reply), { fotos: r.fotos }) : reply;
  }

  // ---- pago con tarjeta por pasarela ----
  const firmaPago = n => crypto.createHmac("sha256", cfg.pagosSecret || "sin-secreto").update("pago:" + n).digest("base64url").slice(0, 32);
  const firmaOk = (n, t) => { const a = Buffer.from(String(t || "")), b = Buffer.from(firmaPago(n)); return !!cfg.pagosSecret && a.length === b.length && crypto.timingSafeEqual(a, b); };
  // one card payment link per order; replaces the placeholder in the bot's message
  async function conLink(texto, p, base) {
    if (!texto.includes(LINK)) return texto;
    let url = p.pagoLink && p.pagoLink.url;
    if (!url && pasarela) {
      try {
        const q = `?t=${firmaPago(p.n)}`;
        const l = await pasarela.crearLink({ n: p.n, total: p.total, nombre: p.nombre, descripcion: `${negocio.nombre} · pedido ${p.n}: ${p.resumen || ""}`, webhookUrl: `${base}/pagos/aviso/${encodeURIComponent(p.n)}${q}`, volverUrl: `${base}/pagos/listo/${encodeURIComponent(p.n)}${q}` });
        store.updatePedido(p.n, { pagoLink: { ...l, proveedor: pasarela.proveedor, fecha: now().toISOString() } });
        url = l.url;
      } catch (e) { log(`[pago ${p.n}] no se pudo crear el link: ${e.message}`); }
    }
    return texto.split(LINK).join(url || "no está disponible en este momento. Puede pagar por transferencia o escribirnos.");
  }
  // marks the order paid and sends it to the kitchen (from the panel, or when the gateway confirms a card payment)
  function confirmarPago(p, { por, metodo }) {
    const t = now().toISOString();
    const q = store.updatePedido(p.n, { estado: "nuevo", t_nuevo: t, pagado: true, t_pagado: t, metodoPago: metodo, por });
    track(avisos.pagado(q));
    if (metodo === "tarjeta") track(avisos.ficha(q));   // the kitchen and owner get the order, now paid
    log(`[${q.n}] pago confirmado (${metodo}, ${por})`);
    return q;
  }
  // asks the gateway whether the order's link was paid; the gateway's notice alone is never trusted
  const revisando = new Map();
  function revisarPago(n, aviso = {}) {
    if (revisando.has(n)) return revisando.get(n);
    const tarea = (async () => {
      const p = store.getPedido(n);
      if (!pasarela || !p || !p.pagoLink) return p;
      if (p.estado !== "por_pagar") return p;
      let v;
      try { v = await pasarela.verificar(p.pagoLink.id, p.total); }
      catch (e) { log(`[pago ${n}] no se pudo consultar la pasarela: ${e.message}`); return p; }
      const actual = store.getPedido(n);
      if (actual.estado !== "por_pagar") return actual;
      if (v.pagado) return confirmarPago(actual, { por: pasarela.proveedor, metodo: "tarjeta" });
      const code = aviso.code ?? aviso.codigo;
      if (code != null && String(code) !== "1" && !actual.avisoRechazo) {
        store.updatePedido(n, { avisoRechazo: true });
        track(avisos.enviar(waAddr(actual.tel), `⚠️ Su pago con tarjeta del pedido *${n}* no pasó${aviso.codeDescription ? ` (${String(aviso.codeDescription).slice(0, 80)})` : ""}. Puede intentar otra vez con el mismo link o con otra tarjeta${negocio.cobro.transferencia ? ", o pagar por transferencia" : ""}.`));
      }
      return actual;
    })().finally(() => revisando.delete(n));
    revisando.set(n, tarea);
    return track(tarea);
  }
  // safety net: the gateway sends its notice once, so unpaid card orders from the last 3 hours are checked again
  function revisarPendientes() {
    const desde = now() - 3 * 3600e3;
    return Promise.all(store.pedidos.filter(p => p.estado === "por_pagar" && p.pagoLink && new Date(p.pagoLink.fecha) >= desde).map(p => revisarPago(p.n)));
  }

  // the customer cancels an order that was still waiting for payment
  function cancelarPorCliente(n, tel) {
    const p = store.getPedido(n);
    if (!p || p.estado !== "por_pagar" || digits(p.tel) !== digits(tel)) return;
    store.updatePedido(n, { estado: "cancelado", t_cancelado: now().toISOString(), por: "cliente" });
    log(`[${n}] cancelado por el cliente antes de pagar`);
    liberados(p);
  }
  // a cancelled order frees its cupos: the owner hears who is on the waiting list, to write to them
  function liberados(p) {
    if (!p.tanda) return;
    const espera = store.pedidos.filter(x => x.estado === "en_espera");
    if (!espera.length) return;
    const t = { titulo: `Se liberaron ${p.cupos} ${p.cupos === 1 ? "cupo" : "cupos"} · ${p.dia}, ${p.tanda}`,
      lineas: [`${p.n} se canceló. En lista de espera:`, ...espera.slice(0, 5).map(x => `👤 ${x.nombre || "Sin nombre"} · ${x.cupos} ${x.cupos === 1 ? "cupo" : "cupos"} para ${x.dia} · https://wa.me/${digits(x.tel)}`)] };
    track(Promise.all(avisos.destinos(p.sucursal).map(to => avisos.enviar(to, `🔔 *${t.titulo}*\n\n${t.lineas.join("\n")}`, t))));
  }
  // a photo from a customer with an unpaid order = the payment receipt: goes to the owner and branch
  function comprobante(from, mediaUrl, fotoId = null) {
    const p = porPagar(from);
    if (!p) return null;
    store.updatePedido(p.n, { comprobante: true, t_comprobante: now().toISOString(), ...(typeof mediaUrl === "string" ? { comprobanteUrl: mediaUrl } : {}), ...(fotoId ? { comprobanteFoto: String(fotoId) } : {}) });
    track(avisos.comprobante(p, mediaUrl));
    const sess = store.getSession(from);
    if (sess && sess.state && sess.state.step === "pago") { sess.state.step = "post"; sess.state.pago = null; sess.state.offer = null; store.setSession(from, sess); }
    log(`[${p.n}] comprobante recibido`);
    return `📩 Recibimos su comprobante del pedido *${p.n}*. Lo revisamos y, en cuanto se confirme, entra a cocina. Le avisamos por aquí.`;
  }

  const esDueno = from => cfg.owner && digits(from) === digits(cfg.owner);
  // the owner or a branch's WhatsApp
  const esNegocio = from => esDueno(from) || negocio.sucursales.some(s => s.whatsapp && digits(s.whatsapp) === digits(from));
  // "OK 1001" from the owner or the branch: the deposit is in the account, the order is confirmed without opening the panel
  function aprobar(from, text) {
    const m = norm(text).match(/^(?:ok|aprobar|aprobado|aprobada|confirmar|confirmado|pago recibido|recibido)\s*(?:ped-?\s*)?(\d{3,})$/);
    if (!m) return null;
    const p = store.pedidos.findLast(x => x.n.replace(/\D/g, "").endsWith(m[1]));
    if (!p) return `No encuentro el pedido ${m[1]}.`;
    // a receipt the AI passed on (no order in the bot): the owner checked the bank, the customer hears the payment arrived
    if (p.tipo === "persona" && p.comprobante) {
      if (p.pagado) return `El pago de ${p.n} ya estaba confirmado.`;
      const q = store.updatePedido(p.n, { pagado: true, t_pagado: now().toISOString(), estado: "atendido", t_atendido: now().toISOString(), por: "whatsapp:+" + digits(from) });
      track(avisos.pagoComprobante(q));
      bitacora.anotar("estado", { correo: q.por, pedido: q.n, de: p.estado, a: "atendido", ip: "whatsapp" });
      return `✅ Listo. Al cliente le llegó que su pago${q.pago && q.pago.monto ? ` de ${q.pago.monto}` : ""} fue recibido.`;
    }
    if (p.estado !== "por_pagar") return `${p.n} no está esperando pago (está ${p.estado.replace("_", " ")}).`;
    const q = confirmarPago(p, { por: "whatsapp:+" + digits(from), metodo: "manual" });
    bitacora.anotar("estado", { correo: q.por, pedido: q.n, de: "por_pagar", a: "nuevo", ip: "whatsapp" });
    return `✅ ${q.n} aprobado. Al cliente ya le llegó que su ${q.encargo || q.diaFecha ? "apartado" : "pedido"} quedó confirmado.`;
  }
  // a state change from the panel or from the owner's WhatsApp (LISTO 1030): the same notices either way
  function cambiarEstado(n, estado, por, ip, { avisar = true } = {}) {
    const antes = store.getPedido(n);
    const yaAvisado = antes.avisoListo, estadoAntes = antes.estado;
    const pagoRecibido = antes.estado === "por_pagar" && ["nuevo", "cocina", "listo", "en_camino", "entregado"].includes(estado) && !antes.pagado && antes.tipo === "pedido";
    if (pagoRecibido) confirmarPago(antes, { por: por, metodo: "manual" });
    const p = store.updatePedido(n, { estado, [`t_${estado}`]: now().toISOString(), por: por });
    const conRepartidor = repartos.activo && p.tipo === "pedido" && p.entrega === "domicilio";
    if (estado === "listo" && p.tipo === "pedido" && !yaAvisado) {
      store.updatePedido(p.n, { avisoListo: true });
      // own drivers: the bot picks one and tells him, the customer and the owner; otherwise the old notice
      if (conRepartidor) repartos.listo(p); else track(avisos.listo(p));
    }
    if (conRepartidor && estado === "en_camino" && estadoAntes !== estado) track(repartos.enCamino(p));
    if (conRepartidor && estado === "entregado" && estadoAntes !== estado && p.repartidor) track(repartos.entregado(p));
    if (p.tipo === "reservacion" && ["confirmada", "sin_cupo"].includes(estado) && estadoAntes !== estado) track(avisos.reservacion(p));
    if (estado === "cancelado" && !["cancelado", "en_espera"].includes(estadoAntes)) {
      liberados(p);
      if (p.tipo === "pedido" && avisar) track(avisos.cancelado(p));     // the customer hears it from the restaurant, not by silence
    }
    log(`[${String(por).startsWith("whatsapp:") ? "whatsapp" : "panel"}] ${p.n} -> ${estado} (${p.por})`);
    if (estadoAntes !== estado) bitacora.anotar("estado", { correo: p.por, pedido: p.n, de: estadoAntes, a: estado, ip });
    return p;
  }
  // the owner runs his orders from WhatsApp, without opening the panel: LISTO 1030, EN CAMINO 1030, ENTREGADO 1030, CANCELAR 1030
  function comandoDueno(from, text) {
    const m = norm(text).match(/^(listo|lista|en camino|entregado|entregada|cancelar|cancelado|cancelada)[.!]*\s*(?:ped-?\s*)?(\d{3,})?[.!]*$/);
    if (!m) return null;
    const estado = { listo: "listo", lista: "listo", "en camino": "en_camino", entregado: "entregado", entregada: "entregado", cancelar: "cancelado", cancelado: "cancelado", cancelada: "cancelado" }[m[1]];
    const palabra = m[1].replace("lista", "listo").replace(/entregada/, "entregado").replace(/cancelad[oa]/, "cancelar").toUpperCase();
    if (!m[2]) {
      // without a number: fine when only one order can take that step today; otherwise he says which
      if (estado === "cancelado") return "¿Cuál pedido cancela? Conteste *CANCELAR* y el número, por ejemplo *CANCELAR 1030*.";
      const desde = { listo: ["nuevo", "cocina"], en_camino: ["listo"], entregado: ["listo", "en_camino"] }[estado];
      const hoy = new Date(now() - 6 * 3600e3).toISOString().slice(0, 10), desdeMs = now() - 18 * 3600e3;   // Honduras date
      const c = store.pedidos.filter(x => x.tipo === "pedido" && desde.includes(x.estado) && (x.diaFecha ? x.diaFecha <= hoy : new Date(x.fecha) > desdeMs));
      if (!c.length) return `No tiene pedidos para marcar ${estado === "listo" ? "listos" : estado === "en_camino" ? "en camino" : "entregados"} ahora.`;
      if (c.length > 1) return `¿Cuál? Conteste ${c.slice(-6).map(x => `*${palabra} ${x.n.replace(/\D/g, "")}*`).join(" o ")}${c.length > 6 ? " (o escriba *pedidos* para ver todos)" : ""}.`;
      m[2] = c[0].n.replace(/\D/g, "");
    }
    const p = store.pedidos.findLast(x => x.tipo === "pedido" && x.n.replace(/\D/g, "").endsWith(m[2]));
    if (!p) return `No encuentro el pedido ${m[2]}.`;
    if (["cancelado", "entregado", "no_vino"].includes(p.estado)) return `${p.n} ya está ${{ cancelado: "cancelado", entregado: "entregado", no_vino: "marcado como no vino" }[p.estado]}.`;
    if (p.estado === "por_pagar" && estado !== "cancelado") return `${p.n} todavía espera el pago. Cuando lo vea en su cuenta, conteste *OK ${m[2]}*.`;
    if (p.estado === "por_envio" && estado !== "cancelado") return `${p.n} todavía espera el precio del envío. Conteste *ENVÍO 60 ${m[2]}* con el precio.`;
    const q = cambiarEstado(p.n, estado, "whatsapp:+" + digits(from), "whatsapp");
    const dom = q.entrega === "domicilio";
    return { listo: `✅ ${q.n} listo. ${dom ? (q.repartidor ? `Ya le avisamos a ${q.repartidor.nombre} que pase por él.` : "Le avisamos al repartidor.") : "Al cliente ya le llegó que puede pasar por él."}`,
      en_camino: `🛵 ${q.n} en camino. Al cliente ya le avisamos.`, entregado: `✅ ${q.n} entregado.`, cancelado: `❌ ${q.n} cancelado. Al cliente ya le avisamos.` }[estado];
  }
  function pendientes() {
    const ls = store.pedidos.filter(p => ["por_pagar", "por_envio", "nuevo", "cocina", "por_confirmar"].includes(p.estado)).slice(-10).reverse();
    if (!ls.length) return "📋 No hay pedidos ni clientes pendientes.";
    return "📋 *Pendientes*\n\n" + ls.map(p => { const t = fichaTexto(p, negocio.L); return `*${t.titulo}*\n${t.lineas.filter(l => !l.startsWith("Responder:")).join("\n")}`; }).join("\n\n");
  }

  const baseDe = req => cfg.publicUrl || `${req.protocol}://${req.get("host")}`;

  // ---- WhatsApp ----
  // one customer message -> the bot's replies [{ text, buttons? }] (the same for Twilio and Meta)
  // one customer's messages are answered one after the other: two quick messages ("2 combos" + "para las 7")
  // must not both start from the same conversation and lose one of them
  const colas = new Map();
  function turno(from, text, op) {
    const k = digits(from) || from;
    const antes = colas.get(k) || Promise.resolve();
    const este = antes.then(() => turnoUno(from, text, op)).then(out => unirSalida(conPresentacion(from, conBienvenida(from, out, text))));
    const cola = este.catch(() => {});
    colas.set(k, cola);
    cola.then(() => { if (colas.get(k) === cola) colas.delete(k); });
    return este;
  }
  // Meta charges every message the bot sends (service messages, since Oct 2026, after 1,000 free a month), so:
  // 1) the replies of one turn go as ONE WhatsApp message when they can (welcome + answer, two texts)
  function unirSalida(out) {
    if (!Array.isArray(out)) return out;
    const r = [];
    for (const m0 of out) {
      const m = typeof m0 === "string" ? { text: m0 } : m0;
      const prev = r[r.length - 1];
      const texto = prev && `${prev.text || ""}\n\n${m.text || ""}`;
      if (prev && !prev.aparte && !m.aparte && !prev.buttons && !(prev.imagenes || []).length && !(m.imagenes || []).length && prev.text && m.text && texto.length <= (m.buttons ? 1024 : 4000)) r[r.length - 1] = { ...m, text: texto };
      else r.push(m);
    }
    return r;
  }
  // 2) "gracias", "ok", "👍" after the bot already answered need no answer
  const ACUSE = /^(ok+|oka+y?|oki+|okis|va+|dale|listo|perfecto|excelente|genial|entendido|sale|buen[ií]simo|bendiciones|am[eé]n|gracias+|muchas gracias|mil gracias|gracias a usted|grax|thx|ah+ ?ok+|ok+ gracias|ok+ grax|perfecto gracias|listo gracias|dale gracias)[\s!.¡,]*$/i;
  // ...unless it answers something: "ok" / "dale" / "👍" after "¿se lo confirmo?" is the customer's yes, not a courtesy
  const CORTESIA = /algo m[aá]s|(en|con) qu[eé] (m[aá]s )?(le|lo|la) (puedo )?(ayud|sirv)|otra cosa|alguna (otra )?(duda|pregunta|consulta)/i;
  function esSi(text) {
    const t = String(text || "").trim();
    return /[\p{L}\p{N}]/u.test(t) ? ACUSE.test(t.replace(/[^\p{L}\p{N}\s!.¡,]/gu, "").trim()) && !/^((muchas|mil) )?graci|grax|thx|bendicion|am[eé]n/i.test(t) : /👍|👌|✅/u.test(t);
  }
  function esperaRespuesta(from) {
    if (store.pedidos.some(p => p.estado === "por_envio" && p.envio != null && digits(p.tel) === digits(from))) return true;   // the delivery price
    const s = store.getSession(from);
    if (!s) return false;
    const ultimo = (s.convo || []).findLast(c => c[1] === 0);
    if (!ultimo || String(ultimo[0]).startsWith("(Dueño)")) return false;     // the owner is the one talking
    if (!(s.ia && s.ia.length)) return !!(s.state && s.state.step === "carrito_ok");   // the only menu question a yes answers
    const preguntas = String(ultimo[0]).match(/[^.!?\n¿]*\?/g) || [];
    return preguntas.length > 0 && !CORTESIA.test(preguntas.at(-1));
  }
  function esAcuse(from, text) {
    const t = String(text || "").trim();
    const soloEmoji = t && !/[\p{L}\p{N}]/u.test(t);
    const sinEmoji = t.replace(/[^\p{L}\p{N}\s!.¡,]/gu, "").trim();
    if (!soloEmoji && !(sinEmoji && ACUSE.test(sinEmoji))) return false;
    const s = store.getSession(from);
    return !!(s && (s.convo || []).some(c => c[1] === 0));   // the bot already answered this chat
  }
  // 3) several messages in a row ("hola" + "precio?" + "del cerdito") -> one turn with all of them
  const rafagas = new Map();
  function juntarTexto(from, text) {
    const J = cfg.juntarMs || 0;
    if (!J) return Promise.resolve(text);
    const k = digits(from) || from;
    const r = rafagas.get(k) || { textos: [], espera: [], timer: null };
    rafagas.set(k, r);
    r.textos.push(text); clearTimeout(r.timer);
    return new Promise(res => {
      r.espera.push(res);
      r.timer = setTimeout(() => { rafagas.delete(k); const t = r.textos.join("\n"); r.espera.forEach((f, i) => f(i === r.espera.length - 1 ? t : null)); }, J);
    });
  }
  // chats the owner is answering from his own app (Coexistence echoes): customer number -> until when the bot stays quiet
  // (kept on disk, encrypted: a deploy must not make the bot interrupt a chat he is attending)
  const archivoCallados = cfg.dataDir ? path.join(cfg.dataDir, "atendiendo.json") : null;
  const callados = new Map();
  if (archivoCallados && fs.existsSync(archivoCallados)) { try { for (const [k, h] of Object.entries(leerJSON(archivoCallados, {}, cifra) || {})) if (+h > Date.now()) callados.set(k, +h); } catch (e) { log(`[atendiendo] no se pudo leer: ${e.message}`); } }
  const calladosAlDisco = alDisco("atendiendo", archivoCallados, () => Object.fromEntries([...callados].filter(([, h]) => h > Date.now())));
  const minutosDueno = () => negocio.duenoMin != null ? negocio.duenoMin : ((cfg.meta || {}).pausaDuenoMin || 0);
  // negocio.presentacion (e.g. "Soy el asistente virtual de ..."): customers must know it's a bot. It goes at the top of the
  // bot's first answer to each customer every 12 hours, inside the same WhatsApp message (no extra paid message)
  function conPresentacion(from, out) {
    const msg = String(negocio.presentacion || "").trim();
    if (!msg || !Array.isArray(out) || !out.length || esNegocio(from) || repartos.deTel(from)) return out;
    const sess = store.getSession(from) || { state: null, convo: [] };
    if (sess.presentado && now() - new Date(sess.presentado) < 12 * 3600e3) return out;
    sess.presentado = now().toISOString(); store.setSession(from, sess);
    const [a, ...resto] = out.map(m => typeof m === "string" ? { text: m } : m);
    if (a && a.text && !(a.imagenes || []).length) return [{ ...a, text: `${msg}\n\n${a.text}` }, ...resto];
    return [{ text: msg }, ...out];
  }
  // the owner's welcome notice (negocio.bienvenida, editable in the panel) goes first, once per customer every 12 hours
  // (also with orders paused when the AI answers questions; a bare "hola" gets only the welcome, not a second greeting)
  function conBienvenida(from, out, text = "") {
    const msg = String(negocio.bienvenida || "").trim();
    const soloPausa = textoPausa(negocio) && !(ia && negocio.modoBot !== "menu");
    if (!msg || !Array.isArray(out) || !out.length || esNegocio(from) || repartos.deTel(from) || soloPausa) return out;
    const sess = store.getSession(from) || { state: null, convo: [] };
    if (sess.bienvenida && now() - new Date(sess.bienvenida) < 12 * 3600e3) return out;
    sess.bienvenida = now().toISOString(); store.setSession(from, sess);
    if (/^(hola|holi|ola|buen[oa]s?( d[ií]as| tardes| noches)?|saludos|qu[eé] tal|hey)[\s!.¡,]*$/i.test(String(text).trim())) return [{ text: msg }];
    // bienvenidaAparte: the short answer goes first (it's what they asked) and the owner's long notice as a 2nd message
    // after it, once per customer every 12 h: one long message with both went unread (Ricardo 12-15)
    // bienvenidaAparte "abajo": same single message, but the answer on top and the notice under it (no extra cost)
    // (after a message with buttons or photos it can't be joined, so there it goes on top as before: never an extra message)
    if (negocio.bienvenidaAparte === "abajo") {
      const u = out[out.length - 1], ult = typeof u === "string" ? { text: u } : u;
      if (ult && ult.text && !ult.buttons && !(ult.imagenes || []).length) return [...out.slice(0, -1), { ...ult, text: `${ult.text}\n\n— — —\n${msg}` }];
      return [{ text: msg }, ...out];
    }
    if (negocio.bienvenidaAparte) return [...out, { text: msg, aparte: true }];
    return [{ text: msg }, ...out];
  }
  // the customer's WhatsApp pin: on his open delivery order (and to the driver); otherwise it answers the address question
  const textoUbic = u => `[ubicación de WhatsApp: ${[u.nombre, u.direccion].filter(Boolean).join(", ") || `${u.lat}, ${u.lng}`}]`;
  // the owner swiped a "pidió hablar con una persona" notice and wrote an answer: it goes to that customer from the business number
  async function relevo(from, text, contexto) {
    if (!contexto || !esNegocio(from) || !String(text || "").trim()) return null;
    const p = store.pedidos.findLast(x => Array.isArray(x.avisoIds) && x.avisoIds.includes(contexto));
    if (!p) return null;
    const r = await avisos.enviar(waAddr(p.tel), String(text).trim().slice(0, 4000));
    if (!r) return [{ text: `⚠️ No se pudo mandar su respuesta a +${digits(p.tel)}. Puede que hayan pasado más de 24 horas desde que el cliente escribió.` }];
    const key = digits(p.tel);
    const s = store.getSession(key) || { state: null, convo: [] };
    s.convo = (s.convo || []).concat([[`(Dueño) ${String(text).trim()}`, 0]]).slice(-40); store.setSession(key, s);
    if (p.estado === "nuevo") store.updatePedido(p.n, { estado: "atendido" });
    callados.set(digits(p.tel), Date.now() + minutosDueno() * 60000); calladosAlDisco();   // the owner is talking to this customer: the bot steps back
    log(`[relevo] el dueño le contestó a +${digits(p.tel)} desde el aviso`);
    return [{ text: `✅ Se lo mandamos a +${digits(p.tel)} desde el número del negocio.` }];
  }

  async function turnoUno(from, text, { foto, media, base, ubic = null, imagen = null, contexto = null, fotoId = null }) {
    const rel = await relevo(from, text, contexto);
    if (rel) return rel;
    let reply;
    // too many messages from one number: one notice, then silence until the window passes
    // the restaurant's own drivers answer SALGO / ENTREGADO / NO PUEDO on the same number
    // the monthly fee wasn't paid (Stripe, suscripcion.js) and the grace days are over: customers get no answer and the
    // owner gets no alerts; the owner's own settings stay as they were and it all comes back by itself once Stripe says it's paid
    if (!esNegocio(from) && !repartos.deTel(from) && (suscripcion.suspendido() || instalacionVencida())) return [];
    const deRepartidor = repartos.mensaje(from, text);
    if (deRepartidor) return deRepartidor;
    // the customer answers the delivery price (SÍ / RECOGER / CANCELAR)
    if ((reply = repartos.respuestaCliente(from, text))) return [{ text: reply }];
    if (!esNegocio(from) && !limite.pasa(digits(from) || from)) {
      if (!limite.primeraVezFuera(digits(from) || from)) return [];
      log(`[freno] ${from} pasó de ${cfg.limiteMensajes} mensajes en 10 minutos`);
      return [{ text: "Recibimos muchos mensajes seguidos. En unos minutos le seguimos atendiendo por aquí." }];
    }
    if (esNegocio(from) && /^(pedidos|pendientes|agenda)$/i.test(text.trim())) return [{ text: pendientes().slice(0, 1590) }];
    // topics the owner answers in person (Con Sabor a Pueblo: anything about San Pedro Sula): he gets the message, the bot says nothing about it
    const der = !esNegocio(from) && derivarPor(negocio, text, now());
    const saturado = !esNegocio(from) && negocio.modoBot !== "apagado" && textoSaturado(negocio);
    // saturated: the owner can't take more chats, so a derived topic gets the fixed facts + the saturated message, no alert
    if (der && saturado && der.avisar) return [{ text: (der.extra ? der.extra + " " : "") + saturado }];
    if (der) {
      const sess = store.getSession(from) || { state: null, convo: [] };
      sess.convo = (sess.convo || []).concat([[text, 1], [der.mensaje, 0]]).slice(-40);
      // one notice per customer every 2 hours, so a few messages in a row don't make several
      if (der.avisar && (!sess.derivado || now() - new Date(sess.derivado) > 2 * 3600e3)) { persona(der.motivo, der.sucursal, from, sess.convo); sess.derivado = now().toISOString(); }
      store.setSession(from, sess);
      return [{ text: der.mensaje }];
    }
    // the owner turned the bot off from the panel: he answers by hand from his own WhatsApp, the bot stays quiet
    if (!esNegocio(from) && negocio.modoBot === "apagado") return [];
    // the owner paused WhatsApp orders from the panel: customers get his message, nothing is taken
    // with the AI on, a paused bot still answers questions (menu, prices, hours) and only refuses orders and apartados
    const pausa = saturado || (!esNegocio(from) && textoPausa(negocio));
    // (a photo goes on: it's usually the receipt of an order he already made)
    if (pausa && !foto && !(ia && negocio.modoBot !== "menu")) return [{ text: pausa }];
    if (esNegocio(from) && (reply = aprobar(from, text) || comandoDueno(from, text) || repartos.envioNegocio(text, "whatsapp:+" + digits(from)))) return [{ text: reply }];
    if (foto && (reply = comprobante(from, media, fotoId))) return [{ text: reply }];
    // the AI looks at the photo (receipt -> owner gets the data; dish or TikTok -> which menu item and its price)
    if (foto && imagen && ia && negocio.modoBot !== "menu" && !esNegocio(from) && iaConPresupuesto() && limiteIA.pasa(digits(from) || from)) {
      const img = await imagen().catch(e => { log(`[meta] foto para la IA: ${e.message}`); return null; });
      if (img && (reply = await conversarIA(from, text === "📷 foto" ? "📷 (el cliente mandó esta foto sin texto)" : text, base, null, img, media, fotoId))) return [{ text: String(reply).slice(0, 1590) }];
    }
    // a photo with no text and no order waiting for payment, and the AI couldn't look at it (often a transfer receipt), so the owner gets it
    if (foto && text === "📷 foto" && !esNegocio(from)) {
      const sess = store.getSession(from) || { state: null, convo: [] };
      const msg = "Recibimos su foto 👍 Si es un comprobante de pago o una consulta, el dueño la revisa y le escribe por aquí.";
      sess.convo = (sess.convo || []).concat([[text, 1], [msg, 0]]).slice(-40);
      if (!sess.fotoAviso || now() - new Date(sess.fotoAviso) > 2 * 3600e3) { persona("Mandó una foto (¿comprobante?). Revísela en el chat", negocio.sucursales[0].nombre, from, sess.convo, media, conPago(null, fotoId)); sess.fotoAviso = now().toISOString(); }
      store.setSession(from, sess);
      return [{ text: msg }];
    }
    if (ubic && !esNegocio(from) && (reply = repartos.ubicacionCliente(from, ubic))) return [{ text: reply }];
    // outside every branch's hours (sucursales[].horas, Honduras time): the bot says when they open and takes nothing
    const cerrado = !esNegocio(from) && textoCerrado(negocio, now());
    if (cerrado) return [{ text: cerrado }];
    if (ubic) text = textoUbic(ubic);
    if (ia && negocio.modoBot !== "menu" && iaConPresupuesto() && limiteIA.pasa(digits(from) || from) && (reply = await conversarIA(from, text, base, ubic))) return [...(reply.fotos ? [reply.fotos] : []), { text: String(reply).slice(0, 1590) }];
    if (pausa) return [{ text: pausa }];
    const out = conversar(from, text, ubic);
    return Promise.all(out.mensajes.map(async m => ({ ...m, text: (out.pedido ? await conLink(m.text, out.pedido, base) : m.text).split(LINK).join("") })));
  }

  app.post("/whatsapp", firma, async (req, res) => {
    const p = req.body || {};
    const foto = Number(p.NumMedia || 0) > 0;
    const ubic = p.Latitude != null && p.Latitude !== "" && Number.isFinite(+p.Latitude) && Number.isFinite(+p.Longitude) ? { lat: +(+p.Latitude).toFixed(6), lng: +(+p.Longitude).toFixed(6), ...(p.Label ? { nombre: String(p.Label).slice(0, 80) } : {}), ...(p.Address ? { direccion: String(p.Address).slice(0, 160) } : {}) } : null;
    const text = (foto && !p.Body ? "📷 foto" : String(p.Body || "")).slice(0, 1000);
    const tw = new twilio.twiml.MessagingResponse();
    // one WhatsApp message per turn keeps the order and costs one message
    let buf = "";
    for (const t of (await turno(p.From || "anon", text, { foto, media: p.MediaUrl0, base: baseDe(req), ubic })).map(toText)) { if (buf && (buf + "\n\n" + t).length > 1590) { tw.message(buf); buf = t; } else buf = buf ? buf + "\n\n" + t : t; }
    if (buf) tw.message(buf.slice(0, 1590));
    res.type("text/xml").send(tw.toString());
  });

  // Meta Cloud API: answers 200 at once (Meta retries otherwise) and replies with its own calls
  if (meta) {
    // ids already answered; kept on disk so a restart doesn't answer Meta's retry of the same message twice
    const archivoVistos = cfg.dataDir ? path.join(cfg.dataDir, "vistos.json") : null;
    let vistosLista = [];
    if (archivoVistos && fs.existsSync(archivoVistos)) { try { vistosLista = leerJSON(archivoVistos, [], cifra) || []; } catch (e) { log(`[vistos] no se pudo leer: ${e.message}`); } }
    const vistos = new Set(Array.isArray(vistosLista) ? vistosLista.slice(-2000) : []);
    const vistosAlDisco = alDisco("vistos", archivoVistos, () => [...vistos].slice(-2000));
    // with a provider (Dualhook) Meta may sign with the provider's app: then the webhook address carries ?k=META_WEBHOOK_CLAVE
    const claveOk = k => { if (!mc.claveWebhook || mc.claveWebhook.length < 16) return false; const a = Buffer.from(String(k || "")), b = Buffer.from(mc.claveWebhook); return a.length === b.length && crypto.timingSafeEqual(a, b); };
    app.get("/meta", (req, res) => {
      const q = req.query;
      if (q["hub.mode"] === "subscribe" && mc.verifyToken && q["hub.verify_token"] === mc.verifyToken) return res.type("text/plain").send(String(q["hub.challenge"] || ""));
      res.sendStatus(403);
    });
    app.post("/meta", express.json({ limit: "200kb", verify: (req, res, buf) => { req.crudo = buf; } }), (req, res) => {
      if (!meta.firmaOk(req.crudo, req.get("X-Hub-Signature-256")) && !claveOk(req.query.k)) { log("[meta] firma inválida"); return res.sendStatus(403); }
      res.sendStatus(200);
      const base = baseDe(req);
      for (const f of fallidosMeta(req.body)) log(`[meta] Meta no entregó un mensaje a ${f.to}: ${f.error}`);
      // what Meta charged for each delivered message (only the bot's own; the owner's app messages are free and not ours)
      for (const c of cobrosMeta(req.body)) uso.cobro({ quien: c.id && !nuestros.has(c.id) ? "otro" : quienEs(c.to), categoria: c.categoria, cobrado: c.cobrado, tipo: c.tipo });
      // the owner answered this chat from his WhatsApp Business app: the bot stays quiet there for a while.
      // (2026-12-04: guessing "automatic" echoes by timing or repeated text was wrong: the owner pastes the same
      // reply to many customers and answers within seconds, so every echo counts as the owner.)
      // what the owner writes by hand from his app goes into that chat's history too (for the panel and the download)
      for (const { to: n, texto } of ecosMeta(req.body)) if (!esNegocio(n)) {
        const s2 = store.getSession(n) || { state: null, convo: [] };
        s2.convo = (s2.convo || []).concat([[`(Dueño) ${String(texto || "").trim() || "[foto u otro archivo]"}`, 0]]).slice(-40);
        store.setSession(n, s2);
      }
      for (const { to: n, texto } of ecosMeta(req.body)) if (minutosDueno() && !esNegocio(n)) {
        if (!callados.has(n)) log(`[meta] el dueño contestó a ${n} desde su app («${texto.slice(0, 40)}»): el bot se calla ${minutosDueno()} min en ese chat`);
        callados.set(n, Date.now() + minutosDueno() * 60000);
        if (callados.size > 2000) callados.delete(callados.keys().next().value);
        calladosAlDisco();
      }
      track((async () => {
        for (const m of mensajesMeta(req.body)) {
          if (vistos.has(m.id)) continue;                 // Meta can deliver the same message twice
          vistos.add(m.id); if (vistos.size > 2000) vistos.delete(vistos.values().next().value); vistosAlDisco();
          meta.vio(m.from);                               // inside 24 h: notices to this number go as normal messages
          vioInterno(m.from);
          const hasta = callados.get(digits(m.from));
          if (hasta && hasta > Date.now()) {
            log(`[meta] ${m.from} escribió; lo atiende el dueño, el bot no contesta`);
            const s3 = store.getSession(m.from) || { state: null, convo: [] };   // kept so the chat reads complete in the panel and the download
            s3.convo = (s3.convo || []).concat([[m.text || (m.foto ? "📷 foto" : "[mensaje]"), 1]]).slice(-40); store.setSession(m.from, s3);
            continue;
          }
          if (hasta) callados.delete(digits(m.from));
          const foto = !!m.foto;
          if (["reaction", "unsupported", "system", "ephemeral"].includes(m.tipo)) continue;   // a 👍 on a message is not a question
          // a voice note: to text (Groq Whisper) and answered like any message; capped by LIMITE_AUDIO_USD_DIA
          if (m.audio && !m.text && transcribir && meta.bajarAudio && !esNegocio(m.from) && !repartos.deTel(m.from)) {
            if (uso.audioHoyUSD() < (cfg.limiteAudioUSD != null ? cfg.limiteAudioUSD : 0.5)) {
              try {
                const a = await meta.bajarAudio(m.audio);
                const t = await transcribir(a.buf, a.mime);
                uso.audio(t.segundos, t.usd);
                if (t.texto) { m.text = `🎤 ${t.texto}`.slice(0, 1000); log(`[meta] audio de ${m.from} (${Math.round(t.segundos)} s) pasado a texto`); }
              } catch (e) { log(`[meta] no se pudo escuchar el audio de ${m.from}: ${e.message}`); }
            } else log(`[meta] audio de ${m.from}: se llegó al tope de gasto en audios de hoy`);
            if (!m.text) { await meta.responder(m.from, "No pude escuchar su audio. ¿Me lo puede escribir, por favor?").catch(e => log(`[meta] ${e.message}`)); continue; }
          }
          if (!foto && !m.text && !m.ubic) {   // audio, sticker...: the "only text" note once every 12 h, not to every sticker
            const s4 = store.getSession(m.from) || { state: null, convo: [] };
            if (s4.noLeo && now() - new Date(s4.noLeo) < 12 * 3600e3) { log(`[meta] ${m.from} mandó algo que no leo; ya se le dijo`); continue; }
            s4.noLeo = now().toISOString(); store.setSession(m.from, s4);
            await meta.responder(m.from, "Por ahora solo leo texto y fotos. ¿Me lo puede escribir?").catch(e => log(`[meta] ${e.message}`)); continue;
          }
          const cliente = !esNegocio(m.from) && !repartos.deTel(m.from);
          // days the bot doesn't answer (panel "Días que contesta el bot"): nothing is sent (Meta charges each message);
          // the chat stays in the panel and a photo (likely a receipt) waits in Por atender, without a paid notice
          if (cliente && !botHoy(negocio, now())) {
            const s6 = store.getSession(m.from) || { state: null, convo: [] };
            s6.convo = (s6.convo || []).concat([[m.text || (foto ? "📷 foto" : m.ubic ? "[ubicación]" : "[mensaje]"), 1]]).slice(-40); store.setSession(m.from, s6);
            if (foto) store.addPedido({ tipo: "persona", nombre: null, sucursal: negocio.sucursales[0].nombre, motivo: `Mandó una foto (¿comprobante?) un día sin bot${m.text ? `: ${m.text.slice(0, 120)}` : ""}`, comprobanteFoto: String(m.foto), n: numero("AS"), tel: "+" + digits(m.from), fecha: now().toISOString(), estado: "nuevo", convo: s6.convo.slice(-10) });
            log(`[meta] ${m.from} escribió un día sin bot: no se contesta (lo ve en el panel)`);
            continue;
          }
          let texto = m.text;
          if (!foto && !m.ubic && !m.contexto && cliente) {
            texto = await juntarTexto(m.from, m.text);
            if (texto == null) continue;                  // goes with the next message of the burst
            // the owner answered by hand while the bot was waiting for the rest of the burst: he has the chat
            if ((callados.get(digits(m.from)) || 0) > Date.now()) {
              const s9 = store.getSession(m.from) || { state: null, convo: [] };
              s9.convo = (s9.convo || []).concat([[texto, 1]]).slice(-40); store.setSession(m.from, s9);
              log(`[meta] ${m.from}: el dueño contestó primero, el bot no contesta`);
              continue;
            }
            if (esSi(texto) && esperaRespuesta(m.from)) { if (!/[\p{L}\p{N}]/u.test(texto)) texto = "sí"; }
            else if (esAcuse(m.from, texto)) {
              log(`[meta] ${m.from}: «${texto.slice(0, 40)}» no necesita respuesta`);
              const s5 = store.getSession(m.from) || { state: null, convo: [] };
              s5.convo = (s5.convo || []).concat([[texto, 1]]).slice(-40); store.setSession(m.from, s5);
              continue;
            }
          }
          let id = null;
          const media = foto ? () => (id = id || meta.reenviable(m.foto).catch(e => { log(`[meta] foto: ${e.message}`); return null; })) : null;
          try {
            // most bot answers per customer per day (panel "Máximo de respuestas por cliente al día"): then it goes to the owner
            const tope = +negocio.topeRespuestas || 0;
            const hoy = new Date(now().getTime() - 6 * 3600e3).toISOString().slice(0, 10);
            if (cliente && tope) {
              const s7 = store.getSession(m.from) || { state: null, convo: [] };
              const r = s7.respHoy && s7.respHoy.dia === hoy ? s7.respHoy : { dia: hoy, n: 0 };
              if (r.n >= tope) {
                s7.convo = (s7.convo || []).concat([[texto || (foto ? "📷 foto" : "[mensaje]"), 1]]).slice(-40);
                const yaPaso = r.pasado;
                r.pasado = true; s7.respHoy = r; store.setSession(m.from, s7);
                if (!yaPaso) {
                  persona(`Escribió más de ${tope} veces hoy; el bot ya no contesta: ${String(texto || "foto").slice(0, 120)}`, negocio.sucursales[0].nombre, m.from, s7.convo, null, foto ? { comprobanteFoto: String(m.foto) } : {});
                  await meta.responder(m.from, `Ya le pasé su consulta a ${negocio.dueno || "una persona del restaurante"}; le escribe por aquí en cuanto pueda.`).catch(e => log(`[meta] ${e.message}`));
                }
                log(`[meta] ${m.from}: llegó al máximo de ${tope} respuestas de hoy`);
                continue;
              }
            }
            const out = await turno(m.from, foto && !m.text ? "📷 foto" : texto, { foto, media, base, ubic: m.ubic, imagen: foto ? () => meta.bajar(m.foto) : null, contexto: m.contexto, fotoId: m.foto || null });
            log(`[meta] ${m.from} escribió; el bot contesta ${out.length} mensaje${out.length === 1 ? "" : "s"}${out.length ? "" : " (ninguno: freno o bot apagado)"}`);
            for (const r of out) await meta.responder(m.from, r);
            if (cliente && tope && out.length) { const s8 = store.getSession(m.from); if (s8) { const r = s8.respHoy && s8.respHoy.dia === hoy ? s8.respHoy : { dia: hoy, n: 0 }; r.n++; s8.respHoy = r; store.setSession(m.from, s8); } }
          } catch (e) { log(`[meta] no se pudo contestar a ${m.from}: ${e.message}`); }
        }
      })());
    });
  }

  // ---- Panel del dueño (correo y contraseña; ver auth.js) ----
  const usuarios = deps.usuarios || createUsuarios({ env: cfg.panelUsuarios, file: cfg.dataDir ? path.join(cfg.dataDir, "usuarios.json") : null, cifra });
  // the second step: a 6-digit code to the person's WhatsApp, from the business' own number
  const enviarCodigo = (meta || client) ? async (wa, c) => {
    const texto = `🔐 Su código para entrar al panel de ${negocio.nombre} es *${c}*. Vence en 5 minutos.\n\nNo se lo dé a nadie: nadie de ${negocio.nombre} ni de Casa Digital se lo va a pedir.`;
    if (meta) return meta.codigo(wa, c, texto);
    return !!(await avisos.enviar(waAddr(wa), texto, { titulo: `Código para entrar al panel: ${c}`, lineas: ["Vence en 5 minutos. No se lo dé a nadie."] }));
  } : null;
  const panel = montarPanel(app, { secret: cfg.panelSecret, usuarios, archivoPanel: path.join(__dirname, "panel", "panel.html"), archivoSesiones: cfg.dataDir ? path.join(cfg.dataDir, "sesiones-cerradas.json") : null, marca: negocio.nombre, color: negocio.color, logo: negocio.logo ? "/panel/logo" : "", log, enviarCodigo: deps.enviarCodigo || enviarCodigo, bitacora: bitacora.anotar,
    google: { ...(cfg.google || {}), base: cfg.publicUrl }, ...(deps.googleFetch ? { fetch: deps.googleFetch } : {}) });
  const sinSesion = (req, res) => { if (panel.usuarioDe(req)) return false; res.status(401).json({ error: "sin sesión" }); return true; };
  // Clia: contesta dudas del panel y preguntas sobre los datos, solo lectura (clia.js)
  // Finanzas y facturas del dueño (finanzas.js): gastos, cierre de caja, costos y facturas, guardados en DATA_DIR
  const finanzas = createFinanzas({ archivo: cfg.dataDir ? path.join(cfg.dataDir, "finanzas.json") : null, cifra, now, log });
  app.locals.finanzas = finanzas;
  montarFinanzas(app, { finanzas, sinSesion, usuarioDe: panel.usuarioDe, bitacora, idsMenu: () => (negocio.menu || []).flatMap(c => c.items.map(i => i.id)), log });

  const clia = "clia" in deps ? deps.clia : (cfg.cliaKey || deps.cliaClient) ? createClia({ negocio, pedidos: () => store.pedidos, uso, fuentes: negocio.finanzas !== false ? { finanzas: () => finanzas.resumen() } : {}, apiKey: cfg.cliaKey, client: deps.cliaClient, file: cfg.dataDir ? path.join(cfg.dataDir, "clia.json") : null, cifra,
    limiteDia: cfg.cliaLimiteDia, limitePersona: cfg.cliaLimitePersona, now: () => now().getTime(), log }) : null;
  montarClia(app, { clia, usuarioDe: panel.usuarioDe, express, log });

  // the last 500, plus any older order still open or set aside for a coming day (many messages a day push them out)
  const delPanel = () => { const L = store.pedidos, hoy = new Date(now().getTime() - 6 * 3600e3).toISOString().slice(0, 10);
    return L.filter((p, i) => i >= L.length - 500 || ["por_pagar", "nuevo", "cocina", "listo", "en_camino", "por_envio", "por_confirmar", "en_espera"].includes(p.estado) && p.tipo !== "persona" || (p.diaFecha && p.diaFecha >= hoy)).reverse(); };
  app.get("/api/pedidos", (req, res) => {
    res.set("Cache-Control", "no-store");
    if (panel.usuarioDe(req)) return res.json(delPanel());
    const given = (req.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const a = Buffer.from(given), b = Buffer.from(cfg.leadsToken);
    if (!cfg.leadsToken || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: "token inválido" });
    res.json(delPanel());
  });
  // backup of the data folder (still encrypted with DATA_KEY): respaldo.js downloads it, checks it and restores it
  // the meter: messages sent and charged this month and per day, and what Claude cost (panel session or LEADS_TOKEN)
  app.get("/api/uso", (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!panel.usuarioDe(req)) {
      const given = (req.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const a = Buffer.from(given), b = Buffer.from(cfg.leadsToken);
      if (!cfg.leadsToken || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: "sin sesión" });
    }
    res.json(uso.resumen(Math.min(120, Math.max(1, +req.query.dias || 31))));
  });
  app.get("/api/respaldo", (req, res) => {
    res.set("Cache-Control", "no-store");
    const given = (req.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const a = Buffer.from(given), b = Buffer.from(cfg.leadsToken);
    const conToken = !!cfg.leadsToken && a.length === b.length && crypto.timingSafeEqual(a, b);
    if (!conToken && !panel.usuarioDe(req)) return res.status(401).json({ error: "sin sesión" });
    if (!cfg.dataDir) return res.status(409).json({ error: "sin DATA_DIR: no hay datos en disco" });
    store.flush();
    bitacora.anotar("respaldo", { correo: conToken ? "token" : panel.usuarioDe(req).correo, ip: req.ip });
    res.set("Content-Disposition", `attachment; filename="respaldo-${now().toISOString().slice(0, 10)}.json"`).json(crearRespaldo(cfg.dataDir, now()));
  });
  // the receipt photo, for the panel: fetched from Meta when asked (Meta keeps it about 30 days), never stored here. Panel session only
  app.get("/api/comprobante/:n", async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    if (sinSesion(req, res)) return;
    const p = store.getPedido(String(req.params.n));
    if (!p || !p.comprobanteFoto || !meta) return res.status(404).json({ error: "sin foto" });
    try {
      const img = await meta.bajar(p.comprobanteFoto);
      bitacora.anotar("comprobante", { correo: panel.usuarioDe(req).correo, pedido: p.n, ip: req.ip });
      res.set({ "Content-Security-Policy": "default-src 'none'", "X-Content-Type-Options": "nosniff" }).type(img.mime).send(Buffer.from(img.data, "base64"));
    } catch (e) { log(`[comprobante ${p.n}] ${e.message}`); res.status(410).json({ error: "Meta ya no tiene la foto" }); }
  });
  // the owner downloads the recent chats (what each customer wrote and what the bot answered) as a text file. Panel session only
  app.get("/api/conversaciones", (req, res) => {
    res.set("Cache-Control", "no-store");
    if (sinSesion(req, res)) return;
    bitacora.anotar("conversaciones", { correo: panel.usuarioDe(req).correo, ip: req.ip });
    const hora = t => new Date(t).toLocaleString("es-HN", { timeZone: "America/Tegucigalpa", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    const todo = req.query.todo === "1";
    const chats = todo ? store.todo() : store.conversaciones();
    const txt = `Conversaciones de ${negocio.nombre} (${todo ? "todo lo guardado desde que empezó el bot" : "últimas 48 horas, hasta 40 mensajes por chat"}). Descargado ${hora(now())}.\nLo que el dueño contestó a mano desde su app sale como «Dueño:» (desde el 7 de diciembre).\n\n`
      + (chats.map(c => `=== ${c.tel} · último mensaje ${hora(c.updated)} ===\n` + c.convo.map(([t, cliente]) => { t = String(t); const d = !cliente && t.startsWith("(Dueño) "); return `${cliente ? "Cliente" : d ? "Dueño" : "Bot"}: ${(d ? t.slice(8) : t).replace(/\n+/g, "\n    ")}`; }).join("\n")).join("\n\n") || "No hay conversaciones guardadas.") + "\n";
    res.set("Content-Disposition", `attachment; filename="conversaciones-${todo ? "todo-" : ""}${now().toISOString().slice(0, 10)}.txt"`).type("text/plain; charset=utf-8").send(txt);
  });
  // the business's logo (public: it is on the login page). Only an .svg or .png inside negocios/, served so it can't run anything
  const logoArchivo = negocio.logo && /^negocios\/[\w-]+\.(svg|png)$/.test(negocio.logo) ? path.join(__dirname, negocio.logo) : null;
  // tab icon of every page this server shows (panel, login, payment): the restaurant's own logo
  app.get("/favicon.ico", (req, res) => logoArchivo ? res.redirect(301, "/panel/logo") : res.status(404).end());
  // the panel's typefaces (OFL), served from here so the CSP stays "font-src 'self'"
  const FUENTES = { "hanken.woff2": "hanken-grotesk-latin.woff2", "plex-mono.woff2": "ibm-plex-mono-latin-400-normal.woff2" };
  app.get("/panel/fuentes/:f", (req, res) => {
    const f = FUENTES[req.params.f];
    if (!f) return res.status(404).end();
    res.set({ "Cache-Control": "public, max-age=604800, immutable", "X-Content-Type-Options": "nosniff" }).type("font/woff2").sendFile(path.join(__dirname, "panel", "fuentes", f));
  });
  app.get("/panel/logo", (req, res) => {
    if (!logoArchivo) return res.status(404).end();
    res.set({ "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'", "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=86400" }).sendFile(logoArchivo);
  });
  // installation fee (negocio.instalacion = { pendiente, monto, vence: "AAAA-MM-DD", graciaDias = 2 }): agreed with the owner;
  // with a due date, the panel shows it and after vence + graciaDias the bot stops answering customers, like the monthly fee.
  // Without "vence" it only informs. Paid: "pendiente": false in the file, or INSTALACION_PAGADA=si in Render (instant).
  const DIA_MS = 864e5;
  function instalacionEstado() {
    const i = negocio.instalacion;
    if (!i || !i.pendiente || !(+i.monto > 0) || cfg.instalacionPagada) return null;
    const v = /^\d{4}-\d{2}-\d{2}$/.test(String(i.vence || "")) ? Date.parse(i.vence + "T00:00:00-06:00") + DIA_MS : 0;   // due at the end of that day (Honduras)
    const gracia = i.graciaDias != null ? Math.max(0, +i.graciaDias || 0) : 2, corte = v ? v + gracia * DIA_MS : 0;
    const diaHN = ms => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);
    return { monto: +i.monto, ...(i.link ? { link: String(i.link) } : {}), ...(i.nota ? { nota: String(i.nota).slice(0, 200) } : {}),
      ...(v ? { vence: i.vence, corte: diaHN(corte), estado: now().getTime() >= corte ? "apagado" : now().getTime() >= v ? "vencido" : "pendiente" } : { estado: "pendiente" }) };
  }
  let instalacionAntes = false;
  function instalacionVencida() {
    const e = instalacionEstado(), ahora = !!(e && e.estado === "apagado");
    if (ahora !== instalacionAntes) log(ahora ? `[instalacion] no se recibió el pago de la instalación (vencía ${e.vence}): el bot ya no le contesta a los clientes` : "[instalacion] el bot vuelve a contestar");
    instalacionAntes = ahora;
    return ahora;
  }
  // free trial (negocio.pruebaHasta, AAAA-MM-DD, last free day) and this month's replies to customers vs the plan's (negocio.mensajesIncluidos)
  function pruebaYUso() {
    const hoyHN = new Date(now().getTime() - 6 * 3600e3).toISOString().slice(0, 10);
    const hasta = /^\d{4}-\d{2}-\d{2}$/.test(String(negocio.pruebaHasta || "")) ? negocio.pruebaHasta : null;
    const prueba = hasta ? { hasta, dias: Math.round((Date.parse(hasta) - Date.parse(hoyHN)) / 864e5) } : null;
    const u = uso.resumen(1);
    return { prueba, suscripcion: suscripcion.estado(), instalacion: instalacionEstado(), uso: { mes: u.mes, desde: u.desde, respuestas: u.enviadosCliente, incluidos: +negocio.mensajesIncluidos || 0 } };
  }
  app.get("/api/negocio", (req, res) => {
    if (sinSesion(req, res)) return;
    res.set("Cache-Control", "no-store").json({ ...pruebaYUso(), nombre: negocio.nombre, color: negocio.color, logo: logoArchivo ? "/panel/logo" : "", whatsapp: meta ? "meta" : client ? "twilio" : "", moneda: negocio.moneda, cobro: negocio.cobro.activo, reservaciones: !!negocio.reservaciones,
      cupos: negocio.cupos ? { tandas: negocio.cupos.tandas, porTanda: negocio.cupos.porTanda, porSucursal: negocio.cupos.porSucursal, cierre: negocio.cupos.cierre, topes: negocio.cupos.topes, cerrados: negocio.cupos.cerrados, dias: fechasCupos(negocio, now(), true).map(f => ({ ...f, abierto: fechasCupos(negocio, now()).some(x => x.fecha === f.fecha) })) } : null,
      sucursales: negocio.sucursales.map(({ id, nombre }) => ({ id, nombre })), menu: negocio.items.map(({ id, nombre, categoria, precio }) => ({ id, nombre, categoria, precio })), carta: cartaPanel(), repartidores: repartos.lista.map(({ id, nombre, sucursal, tel, activo }) => ({ id, nombre, sucursal, tel, activo: activo !== false })), ...(negocio.proveedores ? { proveedores: negocio.proveedores } : {}), domicilioPropio: !!(negocio.domicilio && negocio.domicilio.propio), modoIA: !!ia, finanzas: negocio.finanzas !== false, ajustes: ajustesDe(negocio), usuario: panel.usuarioDe(req).nombre });
  });
  app.post("/api/pedidos/:n/estado", express.json({ limit: "2kb" }), (req, res) => {
    if (sinSesion(req, res)) return;
    const origen = req.get("Origin");
    if (origen && origen !== `${req.protocol}://${req.get("host")}`) return res.status(403).json({ error: "origen no permitido" });
    const estado = String((req.body || {}).estado || "");
    if (!ESTADOS.includes(estado)) return res.status(400).json({ error: "estado inválido" });
    if (!store.getPedido(req.params.n)) return res.status(404).json({ error: "no existe" });
    // "Cerrar sin avisar": an old order is closed without a message to the customer
    const avisar = !(estado === "cancelado" && (req.body || {}).avisar === false);
    const p = cambiarEstado(req.params.n, estado, panel.usuarioDe(req).correo, req.ip, { avisar });
    res.json(p);
  });

  // the owner sends the order to another driver (or picks one) from the panel
  app.post("/api/pedidos/:n/repartidor", express.json({ limit: "2kb" }), (req, res) => {
    if (sinSesion(req, res)) return;
    const origen = req.get("Origin");
    if (origen && origen !== `${req.protocol}://${req.get("host")}`) return res.status(403).json({ error: "origen no permitido" });
    const p = store.getPedido(req.params.n);
    if (!p) return res.status(404).json({ error: "no existe" });
    if (!repartos.activo || p.entrega !== "domicilio") return res.status(409).json({ error: "este pedido no lleva repartidor" });
    if (!["listo", "cocina", "nuevo", "por_envio"].includes(p.estado)) return res.status(409).json({ error: "el pedido ya salió o se cerró" });
    const id = String((req.body || {}).id || "");
    const por = panel.usuarioDe(req).correo;
    const otros = id ? repartos.lista.filter(r => r.id !== id).map(r => r.id) : p.repartidor ? [...(p.rechazos || []), p.repartidor.id] : [];
    if (id && !repartos.lista.some(r => r.id === id)) return res.status(400).json({ error: "repartidor desconocido" });
    const q = repartos.asignar(p.n, { excluir: otros, por });
    bitacora.anotar("repartidor", { correo: por, pedido: p.n, como: q ? q.repartidor.nombre : "sin repartidor", ip: req.ip });
    res.json(q || store.getPedido(p.n));
  });

  // the owner changes prices, adds, removes or pauses products from the panel and taps "Guardar y aplicar"
  app.post("/api/menu", express.json({ limit: "60kb" }), (req, res) => {
    if (sinSesion(req, res)) return;
    const origen = req.get("Origin");
    if (origen && origen !== `${req.protocol}://${req.get("host")}`) return res.status(403).json({ error: "origen no permitido" });
    try { aplicarMenu(negocio, menuDesdePanel(negocio, (req.body || {}).productos)); }
    catch (e) { return res.status(400).json({ error: e.message.replace(/^Revise el archivo del negocio: /, "") }); }
    if (archivoMenu) escribirJSON(archivoMenu, { menu: negocio.menu, conocidos: idsArchivo }, cifra, 1);
    const correo = panel.usuarioDe(req).correo;
    bitacora.anotar("menu", { correo, como: `${negocio.items.length} ${negocio.items.length === 1 ? "producto disponible" : "productos disponibles"}`, ip: req.ip });
    log(`[panel] menú: ${negocio.items.map(i => `${i.nombre} ${negocio.L(i.precio)}`).join(", ")} (${correo})`);
    res.json({ menu: negocio.items.map(({ id, nombre, categoria, precio }) => ({ id, nombre, categoria, precio })), carta: cartaPanel() });
  });

  // chats the owner is answering himself; "Devolver al bot" lets the bot answer that customer again right away
  app.get("/api/atendiendo", (req, res) => {
    if (sinSesion(req, res)) return;
    res.set("Cache-Control", "no-store");
    const ahora = Date.now();
    res.json([...callados].filter(([, h]) => h > ahora).map(([tel, hasta]) => ({ tel: "+" + tel, nombre: store.nombre ? store.nombre(tel) || "" : "", hasta: new Date(hasta).toISOString() })));
  });
  // after an outage (e.g. Meta blocked sends over a payment issue) the bot's replies never arrived: send each chat
  // whose last word was the bot's, between two Honduras times today, that last reply again with an apology.
  // Only inside the customer's 24 h window; skips chats the owner answered by hand and business numbers
  const DISCULPA = "Disculpe la demora, tuvimos una falla con WhatsApp. ";
  const reenviados = new Map();   // chat -> its "updated" when the reply went again: never twice for the same message
  function reenviables(desde, hasta) {
    return store.conversaciones().filter(c => c.updated >= desde && c.updated <= hasta && now() - c.updated < 23 * 3600e3 && !esNegocio(c.tel) && !callados.has(digits(c.tel)) && reenviados.get(c.tel) !== c.updated)
      .map(c => { const u = c.convo[c.convo.length - 1]; return u && !u[1] && !String(u[0]).startsWith("(Dueño) ") ? { tel: c.tel, texto: String(u[0]), updated: c.updated } : null; }).filter(Boolean);
  }
  const horaHN = (hhmm, base) => { const [h, m] = String(hhmm || "").split(":").map(Number); if (!(h >= 0 && h < 24 && m >= 0 && m < 60)) return NaN;
    const d = new Date(base - 6 * 3600e3); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h + 6, m); };
  app.post("/api/reenviar", express.json({ limit: "2kb" }), async (req, res) => {
    if (sinSesion(req, res)) return;
    const origen = req.get("Origin");
    if (origen && origen !== `${req.protocol}://${req.get("host")}`) return res.status(403).json({ error: "origen no permitido" });
    if (!meta) return res.status(409).json({ error: "solo con WhatsApp de Meta" });
    const ahora = now(); let desde = horaHN(req.body && req.body.desde, ahora), hasta = horaHN(req.body && req.body.hasta, ahora);
    if (isNaN(desde) || isNaN(hasta)) return res.status(400).json({ error: "horas inválidas (HH:MM)" });
    if (desde > ahora) { desde -= 864e5; if (hasta > ahora) hasta -= 864e5; }   // e.g. 22:00-23:00 asked just after midnight
    if (desde > hasta) desde -= 864e5;
    hasta = Math.min(hasta, ahora);
    const lista = reenviables(desde, hasta);
    if (req.body && req.body.probar) return res.json({ cuantos: lista.length });
    let ok = 0;
    for (const c of lista) {
      try { await meta.responder(c.tel, DISCULPA + c.texto); reenviados.set(c.tel, c.updated); ok++; } catch (e) { log(`[reenviar] ${c.tel}: ${e.message}`); }
      await new Promise(r => setTimeout(r, 300));
    }
    bitacora.anotar("reenviar", { correo: panel.usuarioDe(req).correo, cuantos: ok, ip: req.ip });
    log(`[panel] reenviadas ${ok} de ${lista.length} respuestas (${panel.usuarioDe(req).correo})`);
    res.json({ cuantos: lista.length, enviados: ok });
  });
  app.post("/api/atendiendo/bot", express.json({ limit: "2kb" }), (req, res) => {
    if (sinSesion(req, res)) return;
    const origen = req.get("Origin");
    if (origen && origen !== `${req.protocol}://${req.get("host")}`) return res.status(403).json({ error: "origen no permitido" });
    const tel = digits((req.body || {}).tel);
    callados.delete(tel); calladosAlDisco();
    log(`[panel] el bot vuelve a atender a ${tel} (${panel.usuarioDe(req).correo})`);
    res.json({ ok: true });
  });

  // the owner changes the business settings from the panel (Configuración) and taps "Guardar"
  app.post("/api/ajustes", express.json({ limit: "20kb" }), (req, res) => {
    if (sinSesion(req, res)) return;
    const origen = req.get("Origin");
    if (origen && origen !== `${req.protocol}://${req.get("host")}`) return res.status(403).json({ error: "origen no permitido" });
    let ajustes;
    try { ajustes = aplicarAjustes(negocio, req.body || {}); }
    catch (e) { return res.status(400).json({ error: e.message.replace(/^Revise el archivo del negocio: /, "") }); }
    if (archivoAjustes) escribirJSON(archivoAjustes, ajustes, cifra, 1);
    const correo = panel.usuarioDe(req).correo;
    bitacora.anotar("ajustes", { correo, como: ajustes.pausa.activo ? "pedidos en pausa" : "pedidos abiertos", ip: req.ip });
    log(`[panel] configuración: bot ${ajustes.bot}, ${ajustes.pausa.activo ? "PAUSA" : "abierto"}${ajustes.cupos ? `, máximo ${ajustes.cupos.porTanda} por tanda` : ""} (${correo})`);
    res.json({ ajustes });
  });

  // the owner adds, edits, deactivates or removes his drivers from the panel and taps "Guardar y aplicar"
  app.post("/api/repartidores", express.json({ limit: "20kb" }), (req, res) => {
    if (sinSesion(req, res)) return;
    const origen = req.get("Origin");
    if (origen && origen !== `${req.protocol}://${req.get("host")}`) return res.status(403).json({ error: "origen no permitido" });
    const rs = (req.body || {}).repartidores;
    if (!Array.isArray(rs) || rs.length > 50) return res.status(400).json({ error: "lista inválida" });
    let nuevos;
    try { nuevos = prepararRepartidores(idsRepartidores(rs), negocio.sucursales); repartos.reemplazar(nuevos); }
    catch (e) { return res.status(400).json({ error: e.message.replace(/^repartidores: /, "") }); }
    if (archivoRepartidores) escribirJSON(archivoRepartidores, repartos.lista.map(({ id, nombre, tel, sucursal, activo }) => ({ id, nombre, whatsapp: "+" + tel, sucursal, ...(activo === false ? { activo: false } : {}) })), cifra, 1);
    const correo = panel.usuarioDe(req).correo;
    bitacora.anotar("repartidores", { correo, como: `${repartos.lista.length} ${repartos.lista.length === 1 ? "repartidor" : "repartidores"}`, ip: req.ip });
    log(`[panel] repartidores: ${repartos.lista.map(r => r.nombre + (r.activo === false ? " (inactivo)" : "")).join(", ")} (${correo})`);
    res.json({ repartidores: repartos.lista.map(({ id, nombre, sucursal, tel, activo }) => ({ id, nombre, sucursal, tel, activo: activo !== false })) });
  });

  // who has access, whether the data is encrypted, and the last logins and changes
  app.get("/api/seguridad", (req, res) => {
    if (sinSesion(req, res)) return;
    res.set("Cache-Control", "no-store").json({
      cifrado: !!cifra, disco: !!cfg.dataDir, dosPasos: !!enviarCodigo || !!deps.enviarCodigo, sesionHoras: 12,
      usuarios: usuarios.lista().map(u => ({ correo: u.correo, nombre: u.nombre, whatsapp: u.whatsapp ? "•••• " + u.whatsapp.slice(-4) : "" })),
      eventos: bitacora.ultimos(200).map(({ en, evento, correo, como, pedido, de, a, ip, equipo }) => ({ en, evento, correo, como, pedido, de, a, ip, equipo })),
    });
  });

  // ---- Pasarela de pago ----
  app.post("/pagos/aviso/:n", express.json({ limit: "20kb" }), express.urlencoded({ extended: false, limit: "20kb" }), (req, res) => {
    if (!firmaOk(req.params.n, req.query.t)) return res.status(403).send("no");
    res.status(200).send("ok");                       // answer at once; the check runs after
    revisarPago(req.params.n, { ...(req.body || {}), ...req.query });
  });
  app.get("/pagos/listo/:n", async (req, res) => {
    if (!firmaOk(req.params.n, req.query.t)) return res.status(403).send("Enlace no válido");
    const p = await revisarPago(req.params.n, req.query);
    const pagado = p && p.pagado;
    const wa = digits(cfg.from) ? `https://wa.me/${digits(cfg.from)}` : "";
    const esc = x => String(x).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    res.set("Cache-Control", "no-store").type("html").send(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(negocio.nombre)}</title>${logoArchivo ? '<link rel="icon" href="/panel/logo">' : ""}
<body style="margin:0;min-height:100svh;display:grid;place-items:center;background:#F5F5F7;font:16px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111">
<main style="max-width:420px;margin:24px;padding:32px 28px;background:#fff;border-radius:20px;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.08)">
<div style="font-size:44px">${pagado ? "✅" : "⏳"}</div>
<h1 style="font-size:22px;margin:8px 0">${pagado ? "Pago recibido" : "Estamos confirmando su pago"}</h1>
<p style="color:#555;margin:0 0 20px">${pagado ? `Su pedido <b>${esc(p.n)}</b> ya está en cocina. Le avisamos por WhatsApp cuando esté listo.` : "En cuanto se confirme, su pedido entra a cocina y le avisamos por WhatsApp."}</p>
${wa ? `<a href="${wa}" style="display:inline-block;background:${esc(negocio.color)};color:#fff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:12px">Volver a WhatsApp</a>` : ""}
</main></body></html>`);
  });

  if (cfg.demoIA && (cfg.demoKey || deps.demoClient)) {
    montarDemo(app, { negocio: cargarNegocio("negocios/ejemplo.json"), apiKey: cfg.demoKey, model: cfg.anthropicModel, client: deps.demoClient, origenes: cfg.demoOrigenes, porVisitante: cfg.demoPorVisitante, porDia: cfg.demoPorDia, log });
    log(`Demo con IA activa en /demo/chat para ${cfg.demoOrigenes.join(", ")}`);
  }

  suscripcion.montar(app, express);
  app.get("/", (req, res) => res.type("text/plain").send(`${negocio.nombre} · bot activo`));
  // public, no secrets: which version is running and whether voice notes work (Groq key checked at start, free call)
  let estadoAudios = transcribir ? "revisando" : "sin clave (GROQ_API_KEY)";
  if (transcribir && transcribir.revisar) transcribir.revisar().then(e => { estadoAudios = e; log(`[audios] Groq: ${e}`); });
  app.get("/estado", (req, res) => res.set("Cache-Control", "no-store").json({ version: String(process.env.RENDER_GIT_COMMIT || "").slice(0, 7) || null, audios: estadoAudios }));
  ubicacion.montar(app, express);
  // quick check of the AI demo, without secrets: is it on, is there a key
  app.get("/demo/estado", (req, res) => res.json({ demoIA: !!cfg.demoIA, clave: !!cfg.demoKey }));

  app.locals.store = store;
  app.locals.uso = uso;
  app.locals.negocio = negocio;
  app.locals.repartos = repartos;
  app.locals.idle = async () => { while (pending.size) await Promise.all([...pending]); };
  // a deploy stops this process: first finish the messages Meta already handed over (it won't send them again), then save it all
  app.locals.cerrar = async (ms = 20000) => {
    let t;
    await Promise.race([app.locals.idle().catch(() => {}), new Promise(r => { t = setTimeout(r, ms); })]);
    clearTimeout(t);
    try { store.flush(); } catch (e) { log(`[datos] no se pudo guardar: ${e.message}`); }
    try { uso.guardarYa(); } catch (e) { log(`[uso] no se pudo guardar: ${e.message}`); }
    escribirYa();
  };
  app.locals.revisarPendientes = revisarPendientes;
  app.locals.pasarela = pasarela;
  app.locals.suscripcion = suscripcion;
  return app;
}

function start() {
  try { process.loadEnvFile(path.join(__dirname, ".env")); } catch { /* no .env: use the host's variables */ }
  const cfg = loadConfig();
  const app = createApp(cfg);
  const server = app.listen(cfg.port, () => {
    const N = app.locals.negocio;
    console.log(`Bot de ${N.nombre} escuchando en :${cfg.port} (${N.items.length} productos, ${N.sucursales.length} sucursales, ${cfg.negocio})`);
    if (cfg.meta.token && cfg.meta.phoneId) console.log(`WhatsApp directo con Meta en /meta${cfg.meta.appSecret ? "" : " (falta META_APP_SECRET: se rechazan todos los mensajes)"}${cfg.meta.plantilla ? "" : "; sin META_PLANTILLA los avisos al dueño fuera de 24 h no llegan"}.`);
    else if (!cfg.sid || !cfg.token) console.log("Aviso: faltan META_TOKEN / META_PHONE_ID (o las claves de Twilio); los avisos solo van al log.");
    if (!cfg.owner) console.log("Aviso: falta OWNER_WHATSAPP; nadie recibe los pedidos por WhatsApp.");
    console.log(cfg.dataDir ? (cfg.dataKey ? `Datos cifrados en ${cfg.dataDir} (AES-256-GCM).` : `Aviso: falta DATA_KEY; los datos en ${cfg.dataDir} quedan sin cifrar.`) : "Sin DATA_DIR: los datos solo viven en memoria.");
    console.log(cfg.anthropicKey ? `Modo IA activo (${cfg.anthropicModel}); si falla, contesta el menú.` : "Modo IA apagado: contesta el menú (falta ANTHROPIC_API_KEY o BOT_IA=off).");
    const nu = createUsuarios({ env: cfg.panelUsuarios, file: cfg.dataDir ? path.join(cfg.dataDir, "usuarios.json") : null, cifra: createCifra(cfg.dataKey) }).lista().length;
    console.log(!cfg.panelSecret ? "Panel cerrado: falta PANEL_SECRET." : nu ? `Panel en /panel con ${nu} usuario(s) autorizado(s).` : "Panel en /panel, pero no hay usuarios: npm run usuario -- agregar correo \"Nombre\"");
    const su = app.locals.suscripcion.estado();
    console.log(su ? `Mensualidad por Stripe: al día hasta ${su.vence}, el bot se apaga el ${su.corte} si no se recibe el pago (${su.estado}).` : app.locals.suscripcion.activa ? "Mensualidad por Stripe: hay STRIPE_WEBHOOK_SECRET pero Stripe todavía no ha llegado a /stripe (¿falta crear el webhook en Stripe?). Mientras tanto el bot nunca se corta por pagos." : "Mensualidad por Stripe apagada (falta STRIPE_WEBHOOK_SECRET): el bot nunca se corta por pagos.");
    if (cfg.skipSignature) console.log("Aviso: SKIP_TWILIO_SIGNATURE está activo; no lo uses en producción.");
    if (app.locals.pasarela) console.log(`Pago con tarjeta por ${app.locals.pasarela.proveedor}: los pedidos pagados pasan solo a cocina.${cfg.publicUrl ? "" : " Falta PUBLIC_URL para los avisos de pago."}`);
    else if (cfg.pasarela.proveedor) console.log(`Aviso: PAGOS_PASARELA=${cfg.pasarela.proveedor} pero faltan sus claves; pago con tarjeta apagado.`);
  });
  if (app.locals.pasarela) setInterval(() => app.locals.revisarPendientes().catch(e => console.log("[pagos] " + e.message)), 120e3).unref();
  let cerrando = false;
  const bye = () => {
    if (cerrando) return; cerrando = true;
    server.close(); if (server.closeIdleConnections) server.closeIdleConnections();
    app.locals.cerrar().then(() => process.exit(0), () => process.exit(1));   // Render waits 30 s before killing it
  };
  process.on("SIGTERM", bye); process.on("SIGINT", bye);
}

if (require.main === module) start();
module.exports = { createApp, loadConfig, ESTADOS };
