// Saber si un correo de Casa Digital se abrió y en qué botón tocaron.
//
// Cada correo que mandamos está en correos.json con un id al azar, el asunto y sus enlaces:
//   { "id": "k3v9q2", "asunto": "...", "para": "Ricardo", "enlaces": { "pagar": "https://buy.stripe.com/...", "panel": "..." },
//     "imagen": "https://clientiatech.com/correos/.../encabezado.png" }
//
// En el correo, en vez del enlace directo va:
//   https://<bot>/c/<id>/ir/pagar      registra el clic y lleva a enlaces.pagar (solo a los enlaces del archivo, nunca a otro lado)
//   https://<bot>/c/<id>/imagen.png    registra la apertura y lleva a la imagen del encabezado (la imagen tiene que ser remota)
//
// Lo ve rodrigo en https://<bot>/correos con la clave CORREOS_CLAVE (o LEADS_TOKEN). Ricardo no lo ve en su panel.
// Ojo: Apple Mail y Gmail cargan las imágenes por su cuenta, así que "abierto" puede salir sin que lo haya leído.
// El clic sí es una persona.
// Se guarda en DATA_DIR/correos.json, cifrado con DATA_KEY: solo fechas, sin IP ni datos del teléfono.
const fs = require("fs");
const path = require("path");
const { leerJSON, escribirJSON } = require("./cifrado");

const MAX = 200;   // eventos que se guardan por correo

function cargarCorreos(archivo) {
  try {
    const lista = JSON.parse(fs.readFileSync(archivo, "utf8"));
    if (!Array.isArray(lista)) return [];
    return lista.filter(c => c && /^[a-z0-9]{6,32}$/.test(c.id) && c.enlaces && typeof c.enlaces === "object");
  } catch { return []; }
}

function createCorreos({ lista = [], file = null, cifra = null, now = () => new Date(), log = () => {} } = {}) {
  const porId = new Map(lista.map(c => [c.id, c]));
  let datos = {};
  if (file) { try { datos = leerJSON(file, {}, cifra) || {}; } catch (e) { log(`[correos] no se pudo leer: ${e.message}`); } }
  let timer = null;
  function guardar() {
    if (!file || timer) return;
    timer = setTimeout(() => {
      timer = null;
      try { fs.mkdirSync(path.dirname(file), { recursive: true }); escribirJSON(file, datos, cifra, 0); }
      catch (e) { log(`[correos] no se pudo guardar: ${e.message}`); }
    }, 1000);
  }
  function anotar(id, tipo, que) {
    const d = (datos[id] = datos[id] || { aperturas: [], clics: [] });
    const lista = tipo === "apertura" ? d.aperturas : d.clics;
    lista.push(que ? { fecha: now().toISOString(), que } : { fecha: now().toISOString() });
    if (lista.length > MAX) lista.splice(0, lista.length - MAX);
    guardar();
  }
  return {
    existe: id => porId.has(id),
    // where a click goes (only links listed for that email), or null
    destino(id, clave) {
      const c = porId.get(id);
      const url = c && Object.prototype.hasOwnProperty.call(c.enlaces, clave) ? c.enlaces[clave] : null;
      return typeof url === "string" && /^https:\/\//.test(url) ? url : null;
    },
    imagen(id) { const c = porId.get(id); return c && typeof c.imagen === "string" && /^https:\/\//.test(c.imagen) ? c.imagen : null; },
    abierto(id) { if (porId.has(id)) anotar(id, "apertura"); },
    clic(id, clave) { if (porId.has(id)) anotar(id, "clic", clave); },
    resumen() {
      return lista.map(c => {
        const d = datos[c.id] || { aperturas: [], clics: [] };
        return { id: c.id, asunto: c.asunto || "", para: c.para || "", enviado: c.enviado || "",
          aperturas: d.aperturas.length, primeraApertura: d.aperturas[0]?.fecha || null, ultimaApertura: d.aperturas.at(-1)?.fecha || null,
          clics: d.clics.slice().reverse() };
      });
    },
    guardarYa() { if (timer) { clearTimeout(timer); timer = null; } if (file) { fs.mkdirSync(path.dirname(file), { recursive: true }); escribirJSON(file, datos, cifra, 0); } },
  };
}

module.exports = { createCorreos, cargarCorreos };
