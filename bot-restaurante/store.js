// Memoria del bot: conversaciones en curso y pedidos, guardados en archivos JSON.
// dir = carpeta de datos (DATA_DIR). Sin dir todo queda solo en memoria (pruebas).
// pedidos.json se escribe al instante (es lo que el dueño no puede perder);
// sessions.json se escribe agrupado cada 300 ms (si se pierde, el cliente solo vuelve a empezar).
// Pedidos cerrados con más de archivoDias pasan a archivo/pedidos-AAAA-MM.json, así pedidos.json no crece
// para siempre; resumen.json guarda el último número y las faltas ("No vino") de lo archivado.
// Con DATA_KEY los archivos quedan cifrados (cifrado.js).
const fs = require("fs");
const path = require("path");
const { leerJSON, escribirJSON } = require("./cifrado");

const ABIERTOS = ["por_pagar", "nuevo", "cocina"];
const tel = t => String(t || "").replace(/\D/g, "");
// joins two windows of the same chat: the new one usually starts with the tail of the old one
const igual = (a, b) => a && b && a[0] === b[0] && !!a[1] === !!b[1];
function unir(viejo, nuevo) {
  viejo = viejo || []; nuevo = nuevo || [];
  for (let k = Math.min(viejo.length, nuevo.length); k > 0; k--) {
    let ok = true;
    for (let i = 0; i < k && ok; i++) ok = igual(viejo[viejo.length - k + i], nuevo[i]);
    if (ok) return viejo.concat(nuevo.slice(k));
  }
  return viejo.concat(nuevo);
}

function createStore(dir, { ttlHours = 24, archivoDias = 30, now = () => Date.now(), cifra = null } = {}) {
  const f = dir ? { pedidos: path.join(dir, "pedidos.json"), sessions: path.join(dir, "sessions.json"), resumen: path.join(dir, "resumen.json"), historial: path.join(dir, "historial.json"), archivo: path.join(dir, "archivo") } : null;
  const read = (file, empty) => leerJSON(file, empty, cifra);
  const write = (file, data) => escribirJSON(file, data, cifra, 1);

  const pedidos = f ? read(f.pedidos, []) : [];
  const sessions = new Map(Object.entries(f ? read(f.sessions, {}) : {}));
  // every chat since the bot started (sessions are dropped after 48 h): tel -> { updated, convo } (last 400 messages per chat)
  const historial = f ? read(f.historial, {}) : {};
  const alHistorial = (key, s) => { const k = tel(key) || key, h = historial[k] || { convo: [] };
    h.convo = unir(h.convo, s.convo).slice(-400); h.updated = s.updated; historial[k] = h; };
  // next order number: global, so two customers never get the same PED number
  const resumen = { seq: 0, faltas: {}, nombres: {}, ...(f ? read(f.resumen, {}) : {}) };
  let seq = pedidos.reduce((m, l) => Math.max(m, +String(l.n || "").replace(/\D/g, "") || 0), Math.max(1000, resumen.seq));
  let timer = null, archivadoEl = 0;

  // move closed orders older than archivoDias to one file per month (at most once an hour)
  function archivar() {
    if (!f || now() - archivadoEl < 3600e3) return;
    archivadoEl = now();
    const limite = now() - archivoDias * 86400e3;
    const hoy = new Date(now() - 6 * 3600e3).toISOString().slice(0, 10);   // Honduras; an order for a coming day stays
    const viejos = pedidos.filter(p => !ABIERTOS.includes(p.estado) && !(p.diaFecha && p.diaFecha >= hoy) && new Date(p.fecha).getTime() < limite);
    if (!viejos.length) return;
    fs.mkdirSync(f.archivo, { recursive: true });
    const porMes = {};
    for (const p of viejos) (porMes[String(p.fecha).slice(0, 7)] ||= []).push(p);
    for (const [mes, ls] of Object.entries(porMes)) {
      const file = path.join(f.archivo, `pedidos-${mes}.json`);
      write(file, read(file, []).concat(ls));
    }
    for (const p of viejos) if (p.nombre && p.tipo !== "persona") resumen.nombres[tel(p.tel)] = p.nombre;   // returning customers keep their name
    for (const p of viejos) if (p.estado === "no_vino") resumen.faltas[tel(p.tel)] = (resumen.faltas[tel(p.tel)] || 0) + 1;
    resumen.seq = seq;
    write(f.resumen, resumen);
    const quedan = pedidos.filter(p => !viejos.includes(p));
    pedidos.length = 0; pedidos.push(...quedan);
  }

  function flush() {
    clearTimeout(timer); timer = null;
    if (!f) return;
    fs.mkdirSync(dir, { recursive: true });
    const old = Date.now() - ttlHours * 2 * 3600e3;          // drop conversations idle for two TTLs
    for (const [k, v] of sessions) if ((v.updated || 0) < old) sessions.delete(k);
    write(f.sessions, Object.fromEntries(sessions));
    write(f.historial, historial);
    archivar();
    write(f.pedidos, pedidos);
  }
  const later = () => { if (f && !timer) timer = setTimeout(() => { try { flush(); } catch (e) { console.log(`[datos] no se pudo guardar: ${e.message}`); } }, 300); };   // a full disk must not stop the bot

  return {
    pedidos,
    get seq() { return seq; },
    set seq(n) { seq = Math.max(seq, n); },
    // a conversation idle longer than the TTL starts over with a greeting
    getSession(key) {
      const s = sessions.get(key);
      if (s && Date.now() - (s.updated || 0) > ttlHours * 3600e3) { sessions.delete(key); return null; }
      return s || null;
    },
    setSession(key, s) { s.updated = Date.now(); sessions.set(key, s); alHistorial(key, s); later(); },
    deleteSession(key) { sessions.delete(key); later(); },
    // every chat still kept (up to two TTLs), newest first: for the panel's "Descargar conversaciones"
    // everything kept since the start: the history file, plus the chat copies saved with each order/alert (also archived months)
    todo() {
      const t = {};
      const meter = (k, upd, convo) => { k = tel(k) || k; if (!convo || !convo.length) return; const x = t[k] || { tel: k, updated: 0, convo: [] }; x.convo = unir(x.convo, convo); x.updated = Math.max(x.updated, upd || 0); t[k] = x; };
      const viejos = [];
      if (f && fs.existsSync(f.archivo)) for (const a of fs.readdirSync(f.archivo).filter(n => /^pedidos-.*\.json$/.test(n)).sort()) viejos.push(...read(path.join(f.archivo, a), []));
      for (const p of viejos.concat(pedidos).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))) meter(p.tel, new Date(p.fecha).getTime(), p.convo);
      for (const [k, h] of Object.entries(historial)) meter(k, h.updated, h.convo);
      for (const [k, s] of sessions) meter(k, s.updated, s.convo);
      return Object.values(t).sort((a, b) => b.updated - a.updated);
    },
    conversaciones: () => [...sessions.entries()].filter(([, s]) => (s.convo || []).length).map(([tel, s]) => ({ tel, updated: s.updated || 0, convo: s.convo })).sort((a, b) => b.updated - a.updated),
    addPedido(p) { pedidos.push(p); flush(); return p; },
    getPedido: n => pedidos.find(p => p.n === n) || null,
    // "No vino" of this number, counting the archived months too
    faltas: t => (resumen.faltas[tel(t)] || 0) + pedidos.filter(p => p.estado === "no_vino" && tel(p.tel) === tel(t)).length,
    // the name this number last ordered with (archived months too); null = new customer
    nombre: t => (pedidos.findLast(p => p.nombre && p.tipo !== "persona" && tel(p.tel) === tel(t)) || {}).nombre || resumen.nombres[tel(t)] || null,
    updatePedido(n, cambios) { const p = pedidos.find(x => x.n === n); if (!p) return null; Object.assign(p, cambios); flush(); return p; },
    flush,
  };
}

module.exports = { createStore };
