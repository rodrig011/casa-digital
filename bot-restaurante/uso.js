// Medidor: cuánto manda el bot por WhatsApp, cuánto de eso cobra Meta y cuánto gasta Claude, por día (hora de Honduras).
// Solo guarda números, nunca teléfonos ni textos. Archivo DATA_DIR/uso.json, cifrado con DATA_KEY como lo demás.
//
//   enviado(quien, tipo)        el bot mandó un mensaje (quien = cliente | dueno | repartidor; tipo = text, image, template...)
//   cobro({ quien, categoria, cobrado, tipo })   Meta avisó que lo entregó, con su precio (statuses[].pricing)
//   ia(usage, modelo)           tokens de un turno de Claude (todas sus llamadas sumadas)
//   audio(segundos, usd)        un audio pasado a texto (Groq Whisper)
//   resumen()                   lo del mes y los últimos días, para GET /api/uso
//
// El costo de Meta es una estimación: cobrados × META_PRECIO_USD (por defecto $0.0112, lo que muestra Insights
// de Con Sabor a Pueblo en diciembre de 2026). Lo exacto está en Meta Business > Insights.
const fs = require("fs");
const path = require("path");
const { leerJSON, escribirJSON } = require("./cifrado");

// USD por millón de tokens (lista de precios de Anthropic). Leer caché = 0.1×, escribir caché (5 min) = 1.25×.
const PRECIOS_IA = { "claude-haiku-5-5": { entrada: 0.10, salida: 0.50 } };
const DIAS = 120;   // días que se guardan
const vacio = () => ({ enviados: {}, meta: { cobrados: {}, gratis: {}, categorias: {}, tipos: {} }, ia: { turnos: 0, llamadas: 0, entrada: 0, cacheLeida: 0, cacheEscrita: 0, salida: 0, usd: 0 } });
const sumar = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };

function costoIA(u, modelo) {
  const p = PRECIOS_IA[modelo];
  if (!p) return null;
  return ((u.input_tokens || 0) * p.entrada + (u.cache_read_input_tokens || 0) * p.entrada * 0.1
    + (u.cache_creation_input_tokens || 0) * p.entrada * 1.25 + (u.output_tokens || 0) * p.salida) / 1e6;
}

function createUso({ file = null, cifra = null, now = () => new Date(), precioMetaUSD = 0.0112, log = () => {} } = {}) {
  let datos = {};
  if (file) { try { datos = leerJSON(file, {}, cifra) || {}; } catch (e) { log(`[uso] no se pudo leer: ${e.message}`); } }
  const dia = () => new Date(now().getTime() - 6 * 3600e3).toISOString().slice(0, 10);
  const hoy = () => { const d = dia(); const x = (datos[d] = datos[d] || vacio()); x.audio = x.audio || { n: 0, segundos: 0, usd: 0 }; return x; };

  let timer = null;
  function escribir() {
    const dias = Object.keys(datos).sort();
    for (const d of dias.slice(0, Math.max(0, dias.length - DIAS))) delete datos[d];
    fs.mkdirSync(path.dirname(file), { recursive: true });
    escribirJSON(file, datos, cifra, 0);
  }
  function guardar() {
    if (!file || timer) return;
    timer = setTimeout(() => { timer = null; try { escribir(); } catch (e) { log(`[uso] no se pudo guardar: ${e.message}`); } }, 2000);
    if (timer.unref) timer.unref();
  }
  function guardarYa() { if (timer) { clearTimeout(timer); timer = null; } if (file) escribir(); }

  function enviado(quien, tipo) { const e = hoy().enviados; e[quien] = e[quien] || {}; sumar(e[quien], tipo || "?"); guardar(); }
  function cobro({ quien, categoria, cobrado, tipo }) {
    const m = hoy().meta;
    sumar(m[cobrado ? "cobrados" : "gratis"], quien || "?");
    sumar(m.categorias, categoria || "?");
    if (tipo) sumar(m.tipos, tipo);
    guardar();
  }
  function ia(u, modelo) {
    if (!u) return;
    const x = hoy().ia;
    x.turnos++; x.llamadas += u.llamadas || 1;
    x.entrada += u.input_tokens || 0; x.cacheLeida += u.cache_read_input_tokens || 0;
    x.cacheEscrita += u.cache_creation_input_tokens || 0; x.salida += u.output_tokens || 0;
    const c = costoIA(u, modelo); if (c != null) x.usd = +(x.usd + c).toFixed(6);
    guardar();
  }

  function audio(segundos, usd) { const a = hoy().audio; a.n++; a.segundos += Math.round(segundos || 0); a.usd = +(a.usd + (usd || 0)).toFixed(6); guardar(); }
  const audioHoyUSD = () => hoy().audio.usd;
  const iaHoy = () => ({ usd: hoy().ia.usd, turnos: hoy().ia.turnos });
  const total = o => Object.values(o || {}).reduce((s, n) => s + (typeof n === "number" ? n : total(n)), 0);
  function resumenDia(d, x) {
    return { dia: d, enviados: x.enviados, enviadosTotal: total(x.enviados), cobrados: x.meta.cobrados, cobradosTotal: total(x.meta.cobrados),
      gratis: x.meta.gratis, gratisTotal: total(x.meta.gratis), categorias: x.meta.categorias, tipos: x.meta.tipos,
      metaUSDEstimado: +(total(x.meta.cobrados) * precioMetaUSD).toFixed(2), ia: x.ia, audio: x.audio || { n: 0, segundos: 0, usd: 0 } };
  }
  function resumen(dias = 31) {
    const mes = dia().slice(0, 7), lista = Object.keys(datos).sort().reverse();
    const delMes = lista.filter(d => d.startsWith(mes)).map(d => datos[d]);
    const acum = { enviados: 0, enviadosCliente: 0, cobrados: 0, gratis: 0, cobradosCliente: 0, iaUSD: 0, iaTurnos: 0, audios: 0, audioUSD: 0 };
    for (const x of delMes) {
      acum.enviados += total(x.enviados); acum.enviadosCliente += total(x.enviados.cliente); acum.cobrados += total(x.meta.cobrados); acum.gratis += total(x.meta.gratis);
      acum.cobradosCliente += x.meta.cobrados.cliente || 0; acum.iaUSD += x.ia.usd; acum.iaTurnos += x.ia.turnos; if (x.audio) { acum.audios += x.audio.n; acum.audioUSD += x.audio.usd; }
    }
    const desde = lista.filter(d => d.startsWith(mes)).slice(-1)[0] || null;   // first day of the month with data (the meter may start mid-month)
    return { mes, desde, precioMetaUSD, ...acum, iaUSD: +acum.iaUSD.toFixed(4), audioUSD: +acum.audioUSD.toFixed(4), metaUSDEstimado: +(acum.cobrados * precioMetaUSD).toFixed(2),
      dias: lista.slice(0, dias).map(d => resumenDia(d, datos[d])) };
  }
  return { enviado, cobro, ia, audio, audioHoyUSD, iaHoy, resumen, guardarYa };
}

module.exports = { createUso, costoIA, PRECIOS_IA };
