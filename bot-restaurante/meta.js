// WhatsApp directo con Meta (Cloud API), sin Twilio. Desde el 1 de octubre de 2026 Meta SÍ cobra las respuestas
// (mensajes de servicio) después de 1,000 gratis al mes por número; lo que el dueño escribe desde su app es gratis.
// Cada envío se cuenta en uso.js (alEnviar) y el precio que Meta pone a cada mensaje llega en statuses (cobros()).
//
//   GET  /meta    Meta comprueba el webhook (hub.verify_token = META_VERIFY_TOKEN)
//   POST /meta    mensajes que llegan; la firma X-Hub-Signature-256 se revisa con META_APP_SECRET
//                 (o, con un proveedor como Dualhook, la clave META_WEBHOOK_CLAVE en la dirección: /meta?k=...)
//
// Con un proveedor (Dualhook) el número sigue en la app WhatsApp Business del dueño (Coexistence):
// META_API_URL = https://api.dualhook.com/v25.0 y META_TOKEN = la clave dh_live_ de la conexión.
// Cuando el dueño contesta un chat desde su app, Meta manda un "eco" y el bot se calla en ese chat un rato.
//
// Los menús salen como botones de WhatsApp (hasta 3) o como lista (hasta 10); el id de cada opción es su número,
// así el motor lo entiende igual que si el cliente escribiera "2".
// Fuera de las 24 horas desde el último mensaje del cliente, WhatsApp solo deja mandar plantillas aprobadas:
// si un aviso no pasa por eso, sale con la plantilla META_PLANTILLA (categoría Utilidad, cuerpo "{{1}}" y "{{2}}").
// El código para entrar al panel sale con META_PLANTILLA_CODIGO (categoría Autenticación, botón "Copiar código"),
// que es la que Meta pide para códigos; sin ella sale como aviso normal.
const crypto = require("crypto");
const { toText } = require("./engine");

const VERSION = "v21.0";
const digits = n => String(n || "").replace(/\D/g, "");
// template parameters cannot carry line breaks, tabs or more than 4 spaces in a row
const param = s => String(s || "").replace(/[\n\t]+/g, " · ").replace(/ {4,}/g, "   ").trim().slice(0, 900) || "-";
const corta = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

function createMeta({ token, phoneId, appSecret = "", plantilla = "", plantillaListo = "", plantillaPago = "", plantillaCodigo = "", idioma = "es", version = VERSION, apiUrl = "", fetch: f = globalThis.fetch, log = console.log, alEnviar = null } = {}) {
  const api = String(apiUrl || `https://graph.facebook.com/${version}`).replace(/\/+$/, "");
  async function llamar(ruta, cuerpo) {
    const r = await f(`${api}/${ruta}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error((j.error && j.error.message) || `Meta ${r.status}`); e.code = j.error && j.error.code; throw e; }
    return j;
  }
  // when each number last wrote to the bot: inside 24 h a notice goes as a normal message (readable, with line breaks);
  // outside, or after a restart (this lives in memory), it goes as the approved template
  const escribio = new Map();
  const vio = n => { escribio.set(digits(n), Date.now()); if (escribio.size > 5000) escribio.delete(escribio.keys().next().value); };
  const abierta = n => Date.now() - (escribio.get(digits(n)) || 0) < 23 * 3600e3;
  // the window survives a deploy: the server saves when the owner/branch last wrote and loads it back here
  const cargar = o => { for (const [k, t] of Object.entries(o || {})) if (+t > (escribio.get(k) || 0)) escribio.set(k, +t); };
  const cuando = n => escribio.get(digits(n)) || 0;
  // every message the bot sends goes through here: alEnviar(to, type, wamid) feeds the meter (uso.js)
  const mandar = async (to, m) => {
    const j = await llamar(`${phoneId}/messages`, { messaging_product: "whatsapp", to: digits(to), ...m });
    if (alEnviar) { try { alEnviar(digits(to), m.type, ((j.messages || [])[0] || {}).id || null); } catch (e) { log(`[uso] ${e.message}`); } }
    return j;
  };

  // one bot message: buttons when they fit, a list up to 10 options, plain text otherwise
  function formato(m) {
    const text = m.text || "", bs = m.buttons || [];
    // a button can be { id, title }: the id comes back as the text, e.g. "LISTO 1030" for the owner
    if (bs.length && bs.every(b => typeof b === "object") && bs.length <= 3 && text.length <= 1024)
      return { type: "interactive", interactive: { type: "button", body: { text }, action: { buttons: bs.map(b => ({ type: "reply", reply: { id: String(b.id).slice(0, 256), title: corta(b.title, 20) } })) } } };
    if (bs.length && bs.length <= 3 && bs.every(b => b.length <= 20) && text.length <= 1024)
      return { type: "interactive", interactive: { type: "button", body: { text }, action: { buttons: bs.map((b, i) => ({ type: "reply", reply: { id: String(i + 1), title: b } })) } } };
    if (bs.length && bs.length <= 10 && text.length <= 1024)
      return { type: "interactive", interactive: { type: "list", body: { text }, action: { button: "Ver opciones", sections: [{ title: "Opciones", rows: bs.map((b, i) => ({ id: String(i + 1), title: corta(b, 24), ...(b.length > 24 ? { description: corta(b, 72) } : {}) })) }] } } };
    return { type: "text", text: { body: corta(toText(m), 4096), preview_url: false } };
  }
  // outside the 24 h the buttons ride on a template that has them: aviso_listo ([✅ Listo] [📋 Pendientes]) or aviso_pago ([✅ Pago recibido]);
  // each quick reply carries its command as payload. Without that template, the plain one (no buttons).
  const conBotones = (to, uno, dos, botones) => {
    const nombre = /^LISTO /.test(botones[0].id) ? plantillaListo : /^OK /.test(botones[0].id) ? plantillaPago : "";
    if (!nombre) return null;
    return mandar(to, { type: "template", template: { name: nombre, language: { code: idioma }, components: [{ type: "body", parameters: [{ type: "text", text: param(uno) }, { type: "text", text: param(dos) }] },
      ...botones.map((b, i) => ({ type: "button", sub_type: "quick_reply", index: String(i), parameters: [{ type: "payload", payload: String(b.id).slice(0, 256) }] }))] } });
  };
  const conPlantilla = (to, uno, dos) => mandar(to, { type: "template", template: { name: plantilla, language: { code: idioma }, components: [{ type: "body", parameters: [{ type: "text", text: param(uno) }, { type: "text", text: param(dos) }] }] } });

  // a bot reply (just after the customer wrote: always inside the 24 h)
  // with m.imagenes (https links, e.g. the menu photos) the photos go first, then the text
  async function responder(to, m) {
    m = typeof m === "string" ? { text: m } : m;
    for (const link of m.imagenes || []) await mandar(to, { type: "image", image: { link } }).catch(e => log(`[meta] la imagen no salió a ${to}: ${e.message}`));
    return mandar(to, formato(m));
  }

  // a notice (owner, branch, or a customer whose last message may be old). aviso = { titulo, lineas } for the template
  // botones: [{ id, title }] for one-tap answers; only inside the 24 h (a template carries none)
  async function enviar(to, body, aviso, media, botones) {
    try {
      if (aviso && plantilla && !abierta(to)) {
        const b = botones && botones.length ? conBotones(to, aviso.titulo, aviso.lineas.join(" · "), botones) : null;
        return await (b || conPlantilla(to, aviso.titulo, aviso.lineas.join(" · ")));
      }
      const r = await mandar(to, botones && botones.length && body.length <= 1024 ? formato({ text: body, buttons: botones }) : { type: "text", text: { body: corta(body, 4096), preview_url: false } });
      const foto = typeof media === "function" ? await media() : media;
      if (foto) await mandar(to, { type: "image", image: { id: foto } }).catch(e => log(`[meta] la foto no salió a ${to}: ${e.message}`));
      return r;
    } catch (e) {
      // 131047: more than 24 h since the person last wrote; only a template gets through
      if (e.code === 131047 && plantilla && !aviso) {
        const [uno, ...resto] = body.split("\n").filter(Boolean);
        try { return await conPlantilla(to, uno, resto.join(" · ")); } catch (e2) { e = e2; }
      }
      log(`[mensaje falló a ${to}] ${e.message}${e.code === 131047 && !plantilla ? " (pasaron más de 24 h: falta META_PLANTILLA)" : ""}`);
      return null;
    }
  }

  // a photo the customer sent (media id) -> a new media id the bot can forward to the owner
  async function reenviable(id) {
    const auth = { headers: { Authorization: `Bearer ${token}` } };
    const info = await (await f(`${api}/${id}`, auth)).json();
    if (!info.url) throw new Error("Meta no dio la foto");
    const foto = await f(info.url, auth);
    if (!foto.ok) throw new Error(`no se pudo bajar la foto (${foto.status})`);
    const form = new FormData();
    form.append("messaging_product", "whatsapp");
    form.append("file", new Blob([await foto.arrayBuffer()], { type: info.mime_type || "image/jpeg" }), "comprobante.jpg");
    const r = await f(`${api}/${phoneId}/media`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
    const j = await r.json();
    if (!j.id) throw new Error((j.error && j.error.message) || "Meta no guardó la foto");
    return j.id;
  }

  // a photo the customer sent (media id) -> { data: base64, mime } so the AI can look at it (jpeg/png/webp/gif up to 4 MB)
  async function bajar(id) {
    const auth = { headers: { Authorization: `Bearer ${token}` } };
    const info = await (await f(`${api}/${id}`, auth)).json();
    if (!info.url) throw new Error("Meta no dio la foto");
    const mime = String(info.mime_type || "image/jpeg").split(";")[0].trim();
    if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) throw new Error(`foto de tipo ${mime}`);
    if (info.file_size && info.file_size > 4e6) throw new Error("foto muy grande");
    const r = await f(info.url, auth);
    if (!r.ok) throw new Error(`no se pudo bajar la foto (${r.status})`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 4e6) throw new Error("foto muy grande");
    return { data: buf.toString("base64"), mime };
  }

  // a voice note / audio (media id) -> { buf, mime } to transcribe; never stored
  async function bajarAudio(id) {
    const auth = { headers: { Authorization: `Bearer ${token}` } };
    const info = await (await f(`${api}/${id}`, auth)).json();
    if (!info.url) throw new Error("Meta no dio el audio");
    const mime = String(info.mime_type || "audio/ogg").split(";")[0].trim();
    if (!/^audio\//.test(mime)) throw new Error(`audio de tipo ${mime}`);
    if (info.file_size && info.file_size > 8e6) throw new Error("audio muy largo");
    const r = await f(info.url, auth);
    if (!r.ok) throw new Error(`no se pudo bajar el audio (${r.status})`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 8e6) throw new Error("audio muy largo");
    return { buf, mime };
  }

  // X-Hub-Signature-256 = "sha256=" + HMAC of the raw body with the app secret
  function firmaOk(raw, header) {
    if (!appSecret) return false;
    const esperado = "sha256=" + crypto.createHmac("sha256", appSecret).update(raw || "").digest("hex");
    const a = Buffer.from(String(header || "")), b = Buffer.from(esperado);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  // login code for the owner panel: true when WhatsApp took it
  async function codigo(to, c, texto) {
    if (!plantillaCodigo) return !!(await enviar(to, texto, { titulo: `Código para entrar al panel: ${c}`, lineas: ["Vence en 5 minutos. No se lo dé a nadie."] }));
    try {
      await mandar(to, { type: "template", template: { name: plantillaCodigo, language: { code: idioma }, components: [{ type: "body", parameters: [{ type: "text", text: c }] }, { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: c }] }] } });
      return true;
    } catch (e) { log(`[meta] el código no salió a ${to}: ${e.message}`); return false; }
  }

  // the customer's pin, forwarded to the driver as a real WhatsApp location
  const ubicacion = (to, u) => mandar(to, { type: "location", location: { latitude: u.lat, longitude: u.lng, ...(u.nombre ? { name: u.nombre } : {}), ...(u.direccion ? { address: u.direccion } : {}) } }).catch(e => { log(`[meta] la ubicación no salió a ${to}: ${e.message}`); return null; });
  return { responder, enviar, reenviable, bajar, bajarAudio, firmaOk, formato, codigo, ubicacion, vio, abierta, cargar, cuando };
}

// the messages inside one webhook post: [{ id, from, nombre, text, foto, ubic }]; ubic = the customer's location pin
// a tapped button or list row comes back as its number; a photo comes with its media id
function mensajes(body) {
  const out = [];
  for (const e of (body && body.entry) || []) for (const c of e.changes || []) {
    const v = c.value || {};
    const nombres = Object.fromEntries((v.contacts || []).map(x => [x.wa_id, x.profile && x.profile.name]));
    for (const m of v.messages || []) {
      const i = m.interactive || {};
      const text = m.type === "text" ? m.text.body
        : m.type === "interactive" ? (i.button_reply || i.list_reply || {}).id || ""
        : m.type === "button" ? (m.button || {}).payload || (m.button || {}).text || ""   // a template's quick reply: its payload is the command
        : m.type === "image" ? (m.image && m.image.caption) || ""
        : "";
      const l = m.type === "location" && m.location;
      const ubic = l && Number.isFinite(+l.latitude) && Number.isFinite(+l.longitude) ? { lat: +(+l.latitude).toFixed(6), lng: +(+l.longitude).toFixed(6), ...(l.name ? { nombre: String(l.name).slice(0, 80) } : {}), ...(l.address ? { direccion: String(l.address).slice(0, 160) } : {}) } : null;
      out.push({ id: m.id, from: m.from, nombre: nombres[m.from] || "", text: String(text).slice(0, 1000), foto: m.type === "image" ? m.image.id : null, audio: m.type === "audio" && m.audio ? m.audio.id : null, ubic, tipo: m.type, contexto: (m.context && m.context.id) || null });
    }
  }
  return out;
}

// delivery failures Meta reports later (statuses with status "failed"): [{ to, error }]
function fallidos(body) {
  const out = [];
  for (const e of (body && body.entry) || []) for (const c of e.changes || []) for (const st of (c.value || {}).statuses || [])
    if (st && st.status === "failed") out.push({ to: digits(st.recipient_id || ""), error: ((st.errors || [])[0] || {}).code + " " + (((st.errors || [])[0] || {}).title || ((st.errors || [])[0] || {}).message || "") });
  return out;
}

// what Meta charged for each delivered message (statuses with a "pricing" object): [{ id, to, categoria, cobrado, tipo }]
// counted once, on "delivered" (Meta bills delivered messages); the 1,000 free a month come as type/subtype free_*
function cobros(body) {
  const out = [];
  for (const e of (body && body.entry) || []) for (const c of e.changes || []) for (const st of (c.value || {}).statuses || []) {
    if (!st || st.status !== "delivered" || !st.pricing) continue;
    const p = st.pricing, tipo = [p.type, p.subtype].filter(Boolean).join("/");
    out.push({ id: st.id || null, to: digits(st.recipient_id || ""), categoria: String(p.category || ""), cobrado: p.billable !== false && !/free/i.test(tipo), tipo });
  }
  return out;
}

// chats the owner answered from his own WhatsApp Business app (Coexistence "smb_message_echoes"): [{ to, texto }]
function ecos(body) {
  const out = [];
  for (const e of (body && body.entry) || []) for (const c of e.changes || []) {
    const v = c.value || {};
    for (const m of v.message_echoes || []) if (m && m.to) out.push({ to: digits(m.to), texto: String((m.text && m.text.body) || (m[m.type] && m[m.type].caption) || "").trim() });
  }
  return out;
}

module.exports = { createMeta, mensajes, ecos, fallidos, cobros, VERSION };
