// Datos de cada restaurante: negocios/<cliente>.json (menú, precios, sucursales, horario, domicilio).
// El bot nunca inventa: todo lo que dice del negocio sale de este archivo.
// Lo que el cliente no ha confirmado (por ejemplo un horario) se deja vacío y el bot dice que una persona lo confirma.
const fs = require("fs");
const path = require("path");

const norm = s => (s || "").toString().trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
// "moneda" en negocios/<cliente>.json: HNL (lempiras, por defecto), GTQ (quetzales) o USD (dólares, El Salvador)
const MONEDAS = {
  HNL: { simbolo: "L ", locale: "es-HN", min: 0, pais: "Honduras" },
  GTQ: { simbolo: "Q", locale: "es-GT", min: 0, pais: "Guatemala" },
  USD: { simbolo: "$", locale: "en-US", min: 2, pais: "El Salvador" },
};
const dinero = (moneda = "HNL") => {
  const m = MONEDAS[moneda] || MONEDAS.HNL;
  return n => m.simbolo + (+n || 0).toLocaleString(m.locale, { minimumFractionDigits: m.min, maximumFractionDigits: 2 });
};
const L = dinero("HNL");

function preparar(n) {
  const errores = [];
  if (!n || typeof n !== "object") throw new Error("El archivo del negocio no es un objeto JSON.");
  if (!n.nombre) errores.push("falta nombre");
  if (!Array.isArray(n.sucursales) || !n.sucursales.length) errores.push("falta al menos una sucursal");
  if (!Array.isArray(n.menu) || !n.menu.length) errores.push("falta el menú");
  if (n.moneda && !MONEDAS[n.moneda]) errores.push(`moneda desconocida: ${n.moneda} (use ${Object.keys(MONEDAS).join(", ")})`);
  const items = [];
  const ids = new Set();
  for (const c of n.menu || []) for (const it of c.items || []) {
    // "pausaHasta": "2027-01-16" -> no se ofrece hasta ese día inclusive (Honduras) y vuelve solo al día siguiente
    if (it && (it.activo === false || (it.pausaHasta && hoyHN() <= String(it.pausaHasta)))) { if (it.id) { if (ids.has(it.id)) errores.push(`id repetido: ${it.id}`); ids.add(it.id); } continue; }   // agotado o pausado: el bot no lo ofrece
    if (!it.id || !it.nombre || !(+it.precio >= 0)) { errores.push(`producto incompleto en ${c.categoria}: ${JSON.stringify(it)}`); continue; }
    if (ids.has(it.id)) errores.push(`id repetido: ${it.id}`);
    ids.add(it.id);
    items.push({ ...it, precio: +it.precio, cupos: Math.max(0, Math.round(+it.cupos || 0)), categoria: c.categoria, num: items.length + 1,
      minimo: Math.max(1, Math.round(+it.minimo || 1)), sucursales: Array.isArray(it.sucursales) ? it.sucursales.map(String) : null,
      anticipo: it.anticipo === "" || it.anticipo == null ? null : Math.min(100, Math.max(0, +it.anticipo || 0)), encargo: prepararEncargo(it.encargo, it.id, errores) });
  }
  const sids = new Set();
  for (const s of n.sucursales || []) { if (!s.id || !s.nombre) errores.push("sucursal sin id o nombre"); if (sids.has(s.id)) errores.push(`sucursal repetida: ${s.id}`); sids.add(s.id); }
  for (const s of n.sucursales || []) try { horasDe(s); } catch (e) { errores.push(e.message); }
  for (const it of items) for (const x of it.sucursales || []) if (!sids.has(x)) errores.push(`${it.id}: la sucursal "${x}" no existe`);
  let cupos = null;
  try { cupos = prepararCupos(n.cupos); } catch (e) { errores.push(e.message); }
  if (cupos && !cupos.porPedido && !items.some(i => i.cupos)) errores.push("con cupos, al menos un producto necesita \"cupos\" (cuántas personas)");
  let repartidores = [];
  try { repartidores = require("./repartos").prepararRepartidores(n.repartidores, n.sucursales || []); } catch (e) { errores.push(e.message); }
  if (errores.length) throw new Error("Revise el archivo del negocio: " + errores.join("; "));

  const sucursal = q => {
    const t = norm(q);
    if (!t) return null;
    return n.sucursales.find(s => norm(s.id) === t || norm(s.nombre) === t) || n.sucursales.find(s => t.length > 2 && (norm(s.nombre).includes(t) || t.includes(norm(s.nombre)))) || sucursalEn(q);
  };
  // a branch named anywhere in a sentence, the way people say it: "a domicilio en San Pedro" -> San Pedro Sula, "tegus" -> Tegucigalpa
  // (the name, its id, its "alias" from the file, and a 3-word name without its last word)
  const claves = s => { const w = norm(s.nombre).split(/\s+/); return [norm(s.nombre), norm(s.id), ...(Array.isArray(s.alias) ? s.alias.map(norm) : []), ...(w.length >= 3 ? [w.slice(0, -1).join(" ")] : [])].filter(k => k.length >= 3); };
  function sucursalEn(q) {
    const x = ` ${norm(q).replace(/[^\w\s]/g, " ").replace(/\s+/g, " ")} `;
    const hay = n.sucursales.filter(s => claves(s).some(k => x.includes(` ${k} `)));
    return hay.length === 1 ? hay[0] : null;
  }
  // a product by its number in the list, its id, or its name in the customer's words.
  // "combo de 3 piezas" -> Combo 3 piezas (numbers in the name must match); "un combo" matches several equally -> null
  const STOP = new Set(["de", "del", "la", "el", "los", "las", "con", "y", "un", "una", "unas", "unos", "para", "por", "favor", "porfa", "quiero", "me", "da", "deme", "dame"]);
  // "x4" and "4px" (Marea x4 (4px), Duo de Mar (2px)) count as the number 4
  const tokens = s => norm(s).replace(/[^\w\s]/g, " ").split(/\s+/).filter(w => w && !STOP.has(w)).map(w => w.replace(/^x(\d+)$|^(\d+)px$/, "$1$2")).map(w => (w.length > 3 ? w.replace(/(es|s)$/, "") : w));
  const GENERICAS = new Set(["libra", "media", "medio", "extra", "orden", "porcion", "unidad"]);
  // suc: only products sold at that branch (a name shared by two branches is not ambiguous once the branch is known)
  const item = (q, suc) => {
    const t = norm(q).replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim();
    if (!t) return null;
    if (/^#?\d+$/.test(t)) return items[+t.replace("#", "") - 1] || null;
    const pool = suc ? items.filter(i => vendeEn(i, suc)) : items;
    const exacto = pool.find(i => norm(i.id) === t || norm(i.nombre) === t);
    if (exacto) return exacto;
    const qt = new Set(tokens(t)), qn = [...qt].filter(w => /^\d+$/.test(w));
    let mejor = [], max = 0;
    for (const i of pool) {
      const nt = tokens(i.nombre), alfa = nt.filter(w => !/^\d+$/.test(w)), nums = nt.filter(w => /^\d+$/.test(w));
      if (qn.length && nums.length && !nums.every(x => qt.has(x))) continue;
      const hits = alfa.filter(w => qt.has(w)).length;
      if (!hits) continue;
      // a unit word alone ("libra", "media", "extra") is not a product: "2 libras de chicharrón" must not become
      // "Pierna (libra)" just because chicharrón is paused or not on the menu
      if (alfa.some(w => !GENERICAS.has(w)) && !alfa.some(w => qt.has(w) && !GENERICAS.has(w))) continue;
      const sc = hits / alfa.length + (nums.length && nums.every(x => qt.has(x)) ? 0.5 : 0);
      if (sc > max + 1e-9) { max = sc; mejor = [i]; } else if (Math.abs(sc - max) < 1e-9) mejor.push(i);
    }
    return mejor.length === 1 ? mejor[0] : null;
  };
  const listo = {
    ...n,
    color: n.color || "#C8102E",
    ...(Array.isArray(n.proveedores) ? { proveedores: n.proveedores.filter(x => x && x.nombre).map((x, i) => { const d = String(x.whatsapp || "").replace(/\D/g, ""); return { id: String(x.id || `p${i + 1}`), nombre: String(x.nombre), producto: String(x.producto || ""), whatsapp: d.length === 8 ? "504" + d : d, sucursal: String(x.sucursal || ""), nota: String(x.nota || "") }; }) } : {}),
    moneda: n.moneda || "HNL",
    pais: n.pais || (MONEDAS[n.moneda] || MONEDAS.HNL).pais,
    L: dinero(n.moneda),
    pago: n.pago || "",
    domicilio: n.domicilio || { propio: false, apps: [] },
    cobro: prepararCobro(n.cobro),
    reservaciones: prepararReservaciones(n.reservaciones),
    cupos,
    repartidores,
    items, sucursal, sucursalEn, item, tokens,
    variasSucursales: n.sucursales.length > 1,
  };
  Object.defineProperty(listo, "_crudo", { value: n, writable: true });   // el archivo tal cual, para volver a revisar un menú nuevo
  return listo;
}

// Reservaciones (opcional): el bot toma día, hora, personas y ocasión, y el restaurante confirma desde el panel.
//   ocasiones: lo que el cliente puede elegir (cumpleaños, aniversario...)
//   maxPersonas: más que esto pasa a una persona; grupoDesde: desde cuántas personas se marca como grupo grande
//   nota: lo que el bot dice al cerrar (por ejemplo "la mesa se guarda 15 minutos")
function prepararReservaciones(r) {
  if (!r || r.activo === false) return null;
  const num = (v, d) => (+v > 0 ? Math.round(+v) : d);
  const ocasiones = (Array.isArray(r.ocasiones) ? r.ocasiones : []).map(o => String(o).trim()).filter(Boolean).slice(0, 8);
  return { ocasiones, maxPersonas: num(r.maxPersonas, 20), grupoDesde: num(r.grupoDesde, Infinity), nota: String(r.nota || "").trim() };
}

// Cupos por tanda (opcional), para negocios que venden por adelantado y cocinan por tandas (Gambos).
// Cada producto dice cuántos cupos usa ("cupos": 2 = para dos personas; 0 = adicional). Cada tanda tiene porTanda cupos:
// cuando se llena, el bot ofrece otra tanda, otro día o la lista de espera.
//   dias: días que entregan ("jueves", "viernes"...); tandas: horas de cada tanda ("2:00 p. m.")
//   anticipacion: días antes que hay que pedir (1 = a más tardar el día anterior); cierre: hora (24 h, Honduras) en que se cierra
//   verDias: cuántos días hacia adelante se ofrecen; salsas: si hay, se pregunta la salsa de cada producto con cupos
//   porPedido: cada pedido usa 1 cupo (tope de apartados), sin importar los productos; porSucursal: cada sucursal tiene sus propios cupos
//   Con una sola tanda, el bot no la pregunta: solo el día.
const DIAS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS_TXT = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
function prepararCupos(c) {
  if (!c || c.activo === false) return null;
  const dias = (Array.isArray(c.dias) ? c.dias : []).map(d => DIAS.indexOf(norm(d)));
  if (!dias.length || dias.some(d => d < 0)) throw new Error("cupos.dias: use días como \"jueves\", \"sabado\"");
  const tandas = (Array.isArray(c.tandas) ? c.tandas : []).map(t => String(t).trim()).filter(Boolean);
  if (!tandas.length) throw new Error("cupos.tandas: falta al menos una tanda");
  const porTanda = Math.round(+c.porTanda || 0);
  if (!(porTanda >= 1)) throw new Error("cupos.porTanda: cuántos cupos caben en cada tanda");
  const cierre = /^\d{1,2}:\d{2}$/.test(String(c.cierre || "").trim()) ? String(c.cierre).trim() : "21:00";
  const num = (v, d) => (v === "" || v == null || !(+v >= 0) ? d : Math.round(+v));
  const salsas = (Array.isArray(c.salsas) ? c.salsas : []).map(s => String(s).trim()).filter(Boolean).slice(0, 6);
  // topes: un máximo distinto por sucursal ({ "sps": 30 }); cerrados: fechas en que no se abre ("2026-12-26")
  const topes = {};
  for (const [k, v] of Object.entries(c.topes && typeof c.topes === "object" ? c.topes : {})) if (+v >= 1) topes[String(k)] = Math.round(+v);
  const cerrados = [...new Set((Array.isArray(c.cerrados) ? c.cerrados : []).map(String).filter(f => /^\d{4}-\d{2}-\d{2}$/.test(f)))].sort().slice(0, 60);
  // sinVenta: { "desde": "2026-12-23", "hasta": "2027-01-17" } -> no se ofrece ningún día en ese rango (vacaciones del negocio).
  // Va en el archivo y no lo toca el panel, así que se queda aunque el dueño guarde la configuración.
  const f = /^\d{4}-\d{2}-\d{2}$/, sv = c.sinVenta && f.test(String(c.sinVenta.hasta || "")) ? { desde: f.test(String(c.sinVenta.desde || "")) ? String(c.sinVenta.desde) : "0000-00-00", hasta: String(c.sinVenta.hasta) } : null;
  return { dias, tandas, porTanda, anticipacion: num(c.anticipacion, 1), cierre, verDias: num(c.verDias, 7) || 7, salsas, nota: String(c.nota || "").trim(),
    porPedido: !!c.porPedido, porSucursal: !!c.porSucursal, topes, cerrados, ...(sv ? { sinVenta: sv } : {}) };
}
// the days a customer can still order for, from now (Honduras time, UTC-6 all year): [{ fecha: "2026-10-30", etiqueta: "viernes 30 de octubre" }]
// todos: also days already closed (for the panel)
function fechasCupos(negocio, now, todos = false) {
  const C = negocio.cupos;
  if (!C) return [];
  const local = new Date(new Date(now || Date.now()).getTime() - 6 * 3600e3);
  const hoy = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const [hh, mm] = C.cierre.split(":").map(Number);
  const out = [];
  for (let k = 0; k <= C.verDias; k++) {
    const d = new Date(hoy + k * 864e5);
    const iso = d.toISOString().slice(0, 10);
    if (!C.dias.includes(d.getUTCDay()) || (C.cerrados || []).includes(iso) || (C.sinVenta && iso >= C.sinVenta.desde && iso <= C.sinVenta.hasta)) continue;
    const cierra = hoy + (k - C.anticipacion) * 864e5 + (hh * 60 + mm) * 6e4;
    if (!todos && (k < C.anticipacion || local.getTime() >= cierra)) continue;
    out.push({ fecha: d.toISOString().slice(0, 10), etiqueta: `${DIAS_TXT[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}` });
  }
  return out;
}
// el máximo de una tanda: el de esa sucursal si el dueño le puso uno, o el general
const topeDe = (C, suc) => (C.porSucursal && suc && C.topes && C.topes[suc]) || C.porTanda;
// how many cupos an order needs: [{ id, cantidad }]
const cuposDe = (negocio, lineas) => negocio.cupos && negocio.cupos.porPedido ? ((lineas || []).length ? 1 : 0) : (lineas || []).reduce((a, l) => { const it = negocio.items.find(i => i.id === l.id); return a + (it ? it.cupos * Math.max(1, Math.round(+l.cantidad || 1)) : 0); }, 0);

// Cobro antes de cocinar (opcional): para que un pedido grande o de alguien que ya dejó un pedido botado
// no se cocine hasta que esté pagado. Solo se activa si el restaurante dio cómo cobrar (transferencia o enlace).
//   desde: total (en la moneda del negocio) desde el que se cobra antes (0 = todos; vacío = ninguno por monto)
//   faltas: cuántas veces "No vino" a recoger para que ese número tenga que pagar antes (0 = nunca)
//   transferencia: banco, tipo y número de cuenta, a nombre de quién (lo da el dueño)
//   tarjeta: enlace de pago fijo de la pasarela del restaurante; {n} y {total} se cambian por el pedido y el total
//   domicilio: false = los pedidos a domicilio no pagan antes (se le paga al repartidor al recibir)
//   anticipo: qué porcentaje del total se paga antes (100 = todo). Un producto puede tener el suyo ("anticipo": 50).
// Con una pasarela conectada (pagos.js, claves en Render) server.js pone pasarela: true: cada pedido lleva su propio
// link y, cuando el pago sale bien, pasa solo a cocina.
const LINK = "[[LINK_DE_PAGO]]";   // server.js lo cambia por el link de ese pedido
function prepararCobro(c) {
  c = c || {};
  const num = (v, d) => (v === "" || v == null || !(+v >= 0) ? d : +v);
  const transferencia = String(c.transferencia || "").trim(), tarjeta = String(c.tarjeta || "").trim();
  return { activo: !!(transferencia || tarjeta), desde: num(c.desde, Infinity), faltas: num(c.faltas, 0), transferencia, tarjeta, pasarela: false,
    domicilio: c.domicilio !== false, anticipo: Math.min(100, Math.max(1, num(c.anticipo, 100))) };
}
// faltas = pedidos de este número que quedaron en "No vino"
function requiereCobro(negocio, total, faltas = 0, { domicilio = false, lineas = null } = {}) {
  const c = negocio.cobro;
  if (!c || !c.activo) return false;
  // an order for a set date (encargo) with a deposit always pays first
  if (lineas && lineas.some(l => { const it = negocio.items.find(i => i.id === l.id); return it && it.encargo && it.anticipo; })) return true;
  if (domicilio && !c.domicilio) return false;
  return total >= c.desde || (c.faltas > 0 && faltas >= c.faltas);
}
// how much is paid before: each line's share by its product's anticipo (or the business's), whole lempiras
function montoCobro(negocio, lineas) {
  const c = negocio.cobro;
  return Math.ceil((lineas || []).reduce((a, l) => { const it = negocio.items.find(i => i.id === l.id); const pct = it && it.anticipo != null ? it.anticipo : c.anticipo; return a + l.subtotal * pct / 100; }, 0));
}
function textoCobro(negocio, n, total, monto = total) {
  const c = negocio.cobro;
  const link = c.tarjeta.replace(/\{n\}/g, encodeURIComponent(n)).replace(/\{total\}/g, String(monto));
  const parcial = monto < total;
  return [
    c.pasarela ? `💳 *Con tarjeta:* ${LINK}\nAl pagar con tarjeta, el pedido entra solo a cocina.` : c.tarjeta ? `💳 *Con tarjeta:* ${link}` : null,
    negocio.cuentaPorDueno ? `🏦 *Por transferencia:* ${negocio.dueno || "el dueño"} le pasa la cuenta por aquí.` : c.transferencia ? `🏦 *Por transferencia:* ${c.transferencia}` : null,
    parcial ? `Anticipo: *${negocio.L(monto)}* de ${negocio.L(total)} · Referencia: *${n}*\nEl resto (${negocio.L(total - monto)}) se paga al recibir.` : `Monto: *${negocio.L(total)}* · Referencia: *${n}*`,
    c.transferencia ? `${c.pasarela ? "Si paga por transferencia, mándenos" : "Al pagar, mándenos"} aquí la foto del comprobante.` : null,
  ].filter(Boolean).join("\n");
}

// Encargos (opcional, por producto): se piden con tiempo para una fecha fija, por ejemplo la pierna del 24 de diciembre.
//   "encargo": { "fecha": "2026-12-24", "hasta": "2026-12-15" }  -> se entrega ese día; se reciben pedidos hasta "hasta" (inclusive)
//   "soloRecoger": true -> ese día no hay envíos: el bot no ofrece domicilio para el encargo
// No usan los cupos de los días normales y van en un pedido aparte.
function prepararEncargo(e, id, errores) {
  if (!e) return null;
  const f = /^\d{4}-\d{2}-\d{2}$/;
  if (!f.test(String(e.fecha || "")) || (e.hasta && !f.test(String(e.hasta)))) { errores.push(`${id}: encargo necesita "fecha" (y "hasta") como AAAA-MM-DD`); return null; }
  const d = new Date(e.fecha + "T12:00:00Z");
  return { fecha: e.fecha, hasta: e.hasta || e.fecha, etiqueta: `${DIAS_TXT[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`, ...(e.soloRecoger ? { soloRecoger: true } : {}) };
}
const hoyHN = now => new Date(new Date(now || Date.now()).getTime() - 6 * 3600e3).toISOString().slice(0, 10);
const vendeEn = (it, sucursalId) => !it.sucursales || !sucursalId || it.sucursales.includes(sucursalId);
// the encargo of an order whose products are all encargos (null for a normal order)
function encargoDe(negocio, lineas) {
  const its = (lineas || []).map(l => negocio.items.find(i => i.id === l.id)).filter(Boolean);
  return its.length && its.every(i => i.encargo) ? its[0].encargo : null;
}
// an encargo past its last order day ("hasta"): not offered any more. "pasado" = the delivery day itself is gone too
const encargoCerrado = (it, now) => !!(it && it.encargo && hoyHN(now) > it.encargo.hasta);
const encargoPasado = (it, now) => !!(it && it.encargo && hoyHN(now) > it.encargo.fecha);
// what is wrong with an order before it is saved, in words for the customer (null = fine)
function revisarPedido(negocio, lineas, sucursalId, now) {
  const its = (lineas || []).map(l => [l, negocio.items.find(i => i.id === l.id)]).filter(([, it]) => it);
  const b = negocio.sucursales.find(s => s.id === sucursalId);
  const fuera = its.filter(([, it]) => !vendeEn(it, sucursalId)).map(([, it]) => it.nombre);
  if (fuera.length) return `En ${b ? b.nombre : "esa sucursal"} no tenemos: ${[...new Set(fuera)].join(", ")}.`;
  const cant = id => its.filter(([l]) => l.id === id).reduce((a, [l]) => a + Math.round(+l.cantidad || 1), 0);
  const corto = its.find(([l, it]) => it.minimo > 1 && cant(it.id) < it.minimo);
  if (corto) return `El pedido mínimo de ${corto[1].nombre} es de ${corto[1].minimo}.`;
  const enc = its.filter(([, it]) => it.encargo);
  if (enc.length && enc.length < its.length) return `${enc[0][1].nombre} es por encargo para el ${enc[0][1].encargo.etiqueta}: se pide en un pedido aparte.`;
  if (enc.length && new Set(enc.map(([, it]) => it.encargo.fecha)).size > 1) return "Esos encargos son para fechas distintas: se piden por separado.";
  const vencido = enc.find(([, it]) => hoyHN(now) > it.encargo.hasta);
  if (vencido) return `Ya se cerraron los pedidos de ${vencido[1].nombre}.`;
  // fuera del horario de esa sucursal no se toman pedidos para ahora (los apartados por cupos y los encargos son para otro día)
  if (b && !negocio.cupos && !enc.length && !abierta(b, now)) { const t = abre(b, now); return `*${b.nombre}* está cerrada en este momento.${t ? ` Abre ${t}.` : ""}`; }
  return null;
}

// Horario que el bot hace cumplir, por sucursal (hora de Honduras, UTC-6 todo el año). Es opcional: sin "horas" la sucursal
// atiende a cualquier hora, como antes ("horario" sigue siendo solo el texto que se le muestra al cliente).
//   "horas": { "todos": "10:00-22:00", "viernes": "10:00-02:00", "domingo": "cerrado" }
// "todos" vale para los días que no se escriben; un día sin horas (y sin "todos") está cerrado; "10:00-02:00" cierra de madrugada.
const DIAS_KEY = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
function horasDe(s) {
  if (!s || !s.horas || typeof s.horas !== "object") return null;
  const H = Array(7).fill(null), mal = k => new Error(`${s.nombre || s.id}: horas de "${k}" mal escritas (ejemplo: "10:00-22:00" o "cerrado")`);
  const leer = (k, v) => {
    if (v == null || /^\s*(cerrado)?\s*$/i.test(String(v))) return null;
    const m = String(v).match(/^\s*(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s*$/);
    if (!m || +m[1] > 24 || +m[3] > 24 || +m[2] > 59 || +m[4] > 59) throw mal(k);
    return [+m[1] * 60 + +m[2], +m[3] * 60 + +m[4]];
  };
  const todos = Object.keys(s.horas).find(k => norm(k) === "todos");
  if (todos) H.fill(leer(todos, s.horas[todos]));
  for (const k of Object.keys(s.horas)) {
    if (k === todos) continue;
    const i = DIAS_KEY.indexOf(norm(k));
    if (i < 0) throw mal(k);
    H[i] = leer(k, s.horas[k]);
  }
  return H;
}
const relojHN = now => { const l = new Date(new Date(now || Date.now()).getTime() - 6 * 3600e3); return { dia: l.getUTCDay(), m: l.getUTCHours() * 60 + l.getUTCMinutes() }; };
const horaTxt = m => { const h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "a. m." : "p. m."}`; };
// ¿está abierta ahora? (sin "horas": siempre)
function abierta(s, now) {
  const H = horasDe(s);
  if (!H) return true;
  const { dia, m } = relojHN(now), hoy = H[dia], ayer = H[(dia + 6) % 7];
  return !!((hoy && (hoy[1] > hoy[0] ? m >= hoy[0] && m < hoy[1] : m >= hoy[0])) || (ayer && ayer[1] <= ayer[0] && m < ayer[1]));
}
// "hoy a las 10:00 a. m.", "mañana a las…", "el sábado a las…" (null si no abre ningún día)
function abre(s, now) {
  const H = horasDe(s);
  if (!H) return null;
  const { dia, m } = relojHN(now);
  for (let k = 0; k <= 7; k++) {
    const d = (dia + k) % 7, h = H[d];
    if (h && (k > 0 || m < h[0])) return `${k === 0 ? "hoy" : k === 1 ? "mañana" : "el " + DIAS_TXT[d]} a las ${horaTxt(h[0])}`;
  }
  return null;
}
// lo que contesta el bot fuera de horario: solo si TODAS las sucursales tienen "horas" y están cerradas (null = hay alguna abierta)
function textoCerrado(N, now) {
  if (!N.sucursales.every(s => horasDe(s) && !abierta(s, now))) return null;
  const a = N.sucursales.map(s => [s, abre(s, now)]);
  const cola = "Escríbanos a esa hora y con gusto le tomamos su pedido.";
  if (a.length === 1) return `Gracias por escribirle a *${N.nombre}*. En este momento estamos cerrados.${a[0][1] ? ` Abrimos ${a[0][1]}. ${cola}` : ""}`;
  const iguales = a.every(x => x[1] === a[0][1]);
  if (iguales) return `Gracias por escribirle a *${N.nombre}*. En este momento estamos cerrados.${a[0][1] ? ` Abrimos ${a[0][1]}. ${cola}` : ""}`;
  return `Gracias por escribirle a *${N.nombre}*. En este momento estamos cerrados. Abrimos:\n${a.map(([s, t]) => `• ${s.nombre}: ${t || "por confirmar"}`).join("\n")}\n\n${cola}`;
}

// extra: datos que no van en el repositorio público (NEGOCIO_PRIVADO en Render, JSON):
//   { "sucursales": { "<id>": { "whatsapp": "+504 ..." } }, "repartidores": [...], "cobro": { "transferencia": "..." } }
function cargarNegocio(archivo, extra) {
  const f = path.resolve(__dirname, archivo || "negocios/ejemplo.json");
  return preparar(mezclarPrivado(JSON.parse(fs.readFileSync(f, "utf8")), extra));
}
function mezclarPrivado(n, extra) {
  if (!extra) return n;
  const x = typeof extra === "string" ? JSON.parse(extra) : extra;
  return {
    ...n,
    sucursales: (n.sucursales || []).map(s => ({ ...s, ...((x.sucursales || {})[s.id] || {}) })),
    // a driver of a branch that was removed (San Pedro Sula, 16-nov-2026) stays, for every branch, instead of stopping the bot
    ...(x.repartidores ? { repartidores: x.repartidores.map(r => r && r.sucursal && !(n.sucursales || []).some(s => s.id === r.sucursal) ? { ...r, sucursal: "" } : r) } : {}),
    ...(x.cobro ? { cobro: { ...(n.cobro || {}), ...x.cobro } } : {}),
    ...(x.proveedores ? { proveedores: x.proveedores } : {}),
  };
}

// "2 × Combo 2 piezas (sin picante)" lines and the total, from [{ id, cantidad, nota }]
function cuenta(negocio, lineas) {
  const out = [];
  for (const l of lineas || []) {
    const it = negocio.items.find(i => i.id === l.id);
    if (!it) continue;
    const cantidad = Math.max(1, Math.min(99, Math.round(+l.cantidad || 1)));
    const prev = out.find(o => o.id === it.id && (o.nota || "") === (l.nota || ""));
    if (prev) { prev.cantidad += cantidad; prev.subtotal = prev.cantidad * it.precio; continue; }
    out.push({ id: it.id, nombre: it.nombre, precio: it.precio, cantidad, subtotal: cantidad * it.precio, ...(l.nota ? { nota: String(l.nota).slice(0, 120) } : {}) });
  }
  return { lineas: out, total: out.reduce((a, l) => a + l.subtotal, 0) };
}
const lineaTexto = (l, fmt = L) => `${l.cantidad} × ${l.nombre}${l.nota ? ` (${l.nota})` : ""} · ${fmt(l.subtotal)}`;

// El dueño cambia el menú desde el panel: se revisa con las mismas reglas que el archivo y se cambia en el
// mismo objeto, así el bot, la IA y el panel ven el menú nuevo al instante sin reiniciar.
// menu.json (saved from the panel) only owns what the panel edits: name, price, category, branches, available.
// Everything else (description, minimum, deposit, Christmas order dates) comes from the business file, so a fix there
// reaches the bot even after the owner saved the menu once from the panel.
// Saved as { menu, conocidos }: conocidos = the file's product ids when the panel saved, so a product added to
// the file later (e.g. a new dish) still shows up, while one the owner removed in the panel stays removed.
// An old save (a bare list) gets every file product it lacks.
function menuGuardadoCon(N, guardado) {
  let conocidos = null;
  if (guardado && !Array.isArray(guardado) && Array.isArray(guardado.menu)) {
    conocidos = Array.isArray(guardado.conocidos) ? new Set(guardado.conocidos) : null;
    guardado = guardado.menu;
  }
  if (!Array.isArray(guardado)) return guardado;
  const delArchivo = new Map(((N._crudo || N).menu || []).flatMap(c => (c.items || []).map(it => [it.id, it])));
  const menu = guardado.map(c => ({ ...c, items: (c.items || []).map(it => {
    const f = it && delArchivo.get(it.id);
    if (!f) return it;
    const r = { ...f, id: it.id, nombre: it.nombre, precio: it.precio };
    if (it.sucursales) r.sucursales = it.sucursales; else delete r.sucursales;
    if (it.activo === false) r.activo = false; else delete r.activo;
    return r;
  }) }));
  // products added to the file after the panel saved its menu (e.g. a new dish) still show up
  const enGuardado = new Set(menu.flatMap(c => c.items.map(it => it && it.id)));
  for (const c of ((N._crudo || N).menu || [])) {
    const nuevos = (c.items || []).filter(it => !enGuardado.has(it.id) && !(conocidos && conocidos.has(it.id)));
    if (!nuevos.length) continue;
    const dest = menu.find(m => m.categoria === c.categoria);
    if (dest) dest.items.push(...nuevos); else menu.push({ ...c, items: nuevos });
  }
  return menu;
}
function aplicarMenu(N, menu) {
  const p = preparar({ ...(N._crudo || N), menu });
  N._crudo = p._crudo;
  N.menu = p.menu; N.items = p.items; N.item = p.item; N.tokens = p.tokens;
  return N;
}

// Lo que manda el panel (una lista plana) -> el menú por categorías. Solo cambia nombre, precio, categoría,
// dónde se vende y si está disponible; lo demás de cada producto (mínimo, anticipo, encargo...) se conserva.
function menuDesdePanel(N, productos) {
  if (!Array.isArray(productos) || productos.length > 200) throw new Error("lista inválida");
  const viejos = new Map(N.menu.flatMap(c => (c.items || []).map(it => [it.id, it])));
  const sids = new Set(N.sucursales.map(s => s.id)), usados = new Set();
  const slug = t => norm(t).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "producto";
  const cats = new Map();
  for (const x of productos) {
    const nombre = String((x && x.nombre) || "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (!nombre) throw new Error("A un producto le falta el nombre.");
    const limpio = typeof x.precio === "string" ? x.precio.replace(/[L\s,]/gi, "") : x.precio;   // "L 1,500" -> 1500
    const precio = limpio === "" || limpio == null || !/^\d+(\.\d+)?$/.test(String(limpio)) ? NaN : +limpio;
    if (!(precio >= 0) || precio > 1000000) throw new Error(`Revise el precio de ${nombre}.`);
    const categoria = String(x.categoria || "").replace(/\s+/g, " ").trim().slice(0, 40) || "Menú";
    const suc = (Array.isArray(x.sucursales) ? x.sucursales : x.sucursal ? [x.sucursal] : []).map(String).filter(Boolean);
    if (suc.some(v => !sids.has(v))) throw new Error(`Sucursal desconocida en ${nombre}.`);
    const viejo = x.id && viejos.get(String(x.id));
    let id = viejo ? viejo.id : slug(nombre);
    if (!viejo) { const base = id; let k = 2; while (usados.has(id) || viejos.has(id)) id = `${base}-${k++}`; }
    if (usados.has(id)) throw new Error(`${nombre} está repetido.`);
    usados.add(id);
    const it = { ...(viejo || {}), id, nombre, precio: Math.round(precio * 100) / 100 };
    if (suc.length && suc.length < sids.size) it.sucursales = suc; else delete it.sucursales;
    if (x.activo === false) it.activo = false; else delete it.activo;
    if (!cats.has(categoria)) cats.set(categoria, []);
    cats.get(categoria).push(it);
  }
  if (![...cats.values()].some(its => its.some(it => it.activo !== false))) throw new Error("Deje al menos un producto disponible.");
  return [...cats].map(([categoria, items]) => ({ categoria, items }));
}

// Configuración que el dueño cambia desde el panel (DATA_DIR/ajustes.json, gana al archivo). Se cambia en los
// mismos objetos que ya usan el bot, la IA y el panel, así todo toma el valor nuevo al instante sin reiniciar.
const DIAS_PANEL = ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"];
const texto = (v, max) => String(v == null ? "" : v).replace(/\r/g, "").trim().slice(0, max);
const MODOS_BOT = ["ia", "menu", "apagado"];
// does the bot answer today? (negocio.diasBot, Honduras time, UTC-6)
function botHoy(N, t = Date.now()) {
  if (!Array.isArray(N.diasBot) || !N.diasBot.length) return true;
  return N.diasBot.includes(DIAS[new Date(+t - 6 * 3600e3).getUTCDay()]);
}
function ajustesDe(N) {
  const C = N.cupos, B = N.cobro;
  return {
    pausa: { activo: !!(N.pausa && N.pausa.activo), mensaje: (N.pausa && N.pausa.mensaje) || "" },
    saturado: { activo: !!(N.saturado && N.saturado.activo), mensaje: (N.saturado && N.saturado.mensaje) || "" },   // too many messages: the bot takes nothing and sends people to the local
    bot: MODOS_BOT.includes(N.modoBot) ? N.modoBot : "ia",
    bienvenida: N.bienvenida || "",
    diasBot: Array.isArray(N.diasBot) ? N.diasBot.filter(d => DIAS.includes(d)) : DIAS.slice(),   // days the bot answers (other days: silent, the owner answers from his app for free)
    topeRespuestas: N.topeRespuestas != null ? N.topeRespuestas : "",   // most bot answers per customer per day ("" or 0 = no limit); then it goes to the owner
    duenoMin: N.duenoMin != null ? N.duenoMin : "",   // minutes the bot stays quiet in a chat after the owner writes there from his app ("" = the server default)   // the owner's notice sent before the first answer to each customer (every 12 h)   // ia = conversa con IA · menu = solo el menú de opciones · apagado = no contesta
    cupos: C ? { porTanda: C.porTanda, porSucursal: C.porSucursal, topes: { ...C.topes }, dias: C.dias.map(d => DIAS[d]), cierre: C.cierre, anticipacion: C.anticipacion, verDias: C.verDias, cerrados: [...C.cerrados], nota: C.nota, tandas: C.tandas.length } : null,
    cobro: { anticipo: B.anticipo, desde: B.desde === Infinity ? "" : B.desde, domicilio: B.domicilio, faltas: B.faltas, transferencia: B.transferencia },
    sucursales: N.sucursales.map(s => ({ id: s.id, nombre: s.nombre, direccion: s.direccion || "", horario: s.horario || "" })),
    zona: (N.domicilio && N.domicilio.zona) || "", tiempoPreparacion: N.tiempoPreparacion || "", domicilioPropio: !!(N.domicilio && (N.domicilio.original != null ? N.domicilio.original : N.domicilio.propio)),
    envios: !(N.domicilio && N.domicilio.hoyNo),   // off = "hoy no hay envíos": the bot only takes pickup orders until it is turned back on
  };
}
function aplicarAjustes(N, a) {
  if (!a || typeof a !== "object") throw new Error("ajustes inválidos");
  const crudo = N._crudo || N;
  const cambios = {};
  if (a.bot != null && !MODOS_BOT.includes(a.bot)) throw new Error("Revise cómo contesta el bot.");
  if (a.pausa) cambios.pausa = { activo: !!a.pausa.activo, mensaje: texto(a.pausa.mensaje, 300) };
  if (a.saturado) cambios.saturado = { activo: !!a.saturado.activo, mensaje: texto(a.saturado.mensaje, 300) };
  if (a.cupos && N.cupos) {
    const x = a.cupos, num = (v, min, max, nombre) => { const n = Math.round(+v); if (v === "" || !(n >= min && n <= max)) throw new Error(`Revise ${nombre}.`); return n; };
    const dias = (Array.isArray(x.dias) ? x.dias : []).map(d => norm(d)).filter(d => DIAS.includes(d));
    if (!dias.length) throw new Error("Escoja al menos un día para los apartados.");
    if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(String(x.cierre || ""))) throw new Error("Revise la hora de cierre de los apartados.");
    const topes = {};
    for (const [k, v] of Object.entries(x.topes && typeof x.topes === "object" ? x.topes : {})) {
      if (!N.sucursales.some(s => s.id === k)) throw new Error("Sucursal desconocida en los topes.");
      if (v !== "" && v != null) topes[k] = num(v, 1, 100000, "el máximo de apartados de " + N.sucursales.find(s => s.id === k).nombre);
    }
    const cerrados = (Array.isArray(x.cerrados) ? x.cerrados : []).map(String);
    if (cerrados.some(f => !/^\d{4}-\d{2}-\d{2}$/.test(f))) throw new Error("Revise las fechas cerradas.");
    cambios.cupos = { ...(crudo.cupos || {}), dias, porTanda: num(x.porTanda, 1, 100000, "el máximo de apartados"), topes, cierre: String(x.cierre),
      anticipacion: num(x.anticipacion, 0, 30, "los días de anticipación"), verDias: num(x.verDias, 1, 90, "cuántos días se ofrecen"), cerrados, nota: texto(x.nota, 300) };
  }
  if (a.cobro) {
    const x = a.cobro, desde = String(x.desde == null ? "" : x.desde).replace(/[L\s,]/gi, "");
    if (desde !== "" && !/^\d+(\.\d+)?$/.test(desde)) throw new Error("Revise desde qué monto se paga antes.");
    const anticipo = Math.round(+x.anticipo);
    if (!(anticipo >= 1 && anticipo <= 100)) throw new Error("El porcentaje que se paga antes va de 1 a 100.");
    const faltas = Math.round(+x.faltas || 0);
    if (!(faltas >= 0 && faltas <= 20)) throw new Error("Revise las veces que no vino.");
    cambios.cobro = { ...(crudo.cobro || {}), ...(N.cobro.transferencia && !crudo.cobro?.transferencia ? { transferencia: N.cobro.transferencia } : {}), ...(N.cobro.tarjeta && !crudo.cobro?.tarjeta ? { tarjeta: N.cobro.tarjeta } : {}),
      desde: desde === "" ? "" : +desde, anticipo, domicilio: !!x.domicilio, faltas, ...(x.transferencia != null ? { transferencia: texto(x.transferencia, 400) } : {}) };
  }
  if (Array.isArray(a.sucursales)) for (const x of a.sucursales) if (!N.sucursales.some(s => s.id === x.id)) throw new Error("Sucursal desconocida.");
  // todo revisado con las mismas reglas que el archivo antes de tocar nada
  const p = preparar({ ...crudo, ...(cambios.cupos ? { cupos: cambios.cupos } : {}), ...(cambios.cobro ? { cobro: cambios.cobro } : {}) });
  if (cambios.pausa) { N.pausa = cambios.pausa; crudo.pausa = cambios.pausa; }
  if (cambios.saturado) { N.saturado = cambios.saturado; crudo.saturado = cambios.saturado; }
  if (a.bot != null) N.modoBot = crudo.modoBot = a.bot;
  if (a.bienvenida != null) N.bienvenida = crudo.bienvenida = texto(a.bienvenida, 1500);
  if (Array.isArray(a.diasBot)) {
    const d = a.diasBot.map(x => norm(x)).filter(x => DIAS.includes(x));
    if (!d.length) throw new Error("Escoja al menos un día para el bot (o póngalo en Apagado).");
    N.diasBot = crudo.diasBot = DIAS.filter(x => d.includes(x));
  }
  if (a.topeRespuestas != null) {
    if (a.topeRespuestas === "" || +a.topeRespuestas === 0) { N.topeRespuestas = crudo.topeRespuestas = 0; }
    else { const m = Math.round(+a.topeRespuestas); if (!(m >= 1 && m <= 50)) throw new Error("Revise el máximo de respuestas por cliente (1 a 50, o 0 sin límite)."); N.topeRespuestas = crudo.topeRespuestas = m; }
  }
  if (a.duenoMin != null) {
    if (a.duenoMin === "") { delete N.duenoMin; delete crudo.duenoMin; }
    else { const m = Math.round(+a.duenoMin); if (!(m >= 0 && m <= 1440)) throw new Error("Revise los minutos que el bot se calla (0 a 1440)."); N.duenoMin = crudo.duenoMin = m; }
  }
  if (cambios.cupos) { for (const k of Object.keys(N.cupos)) delete N.cupos[k]; Object.assign(N.cupos, p.cupos); crudo.cupos = cambios.cupos; }
  if (cambios.cobro) { const pasarela = N.cobro.pasarela; Object.assign(N.cobro, p.cobro, { pasarela }); if (pasarela) N.cobro.activo = true; crudo.cobro = cambios.cobro; }
  if (Array.isArray(a.sucursales)) for (const x of a.sucursales) {
    const s = N.sucursales.find(y => y.id === x.id), c = (crudo.sucursales || []).find(y => y.id === x.id);
    for (const k of ["direccion", "horario"]) if (x[k] != null) { s[k] = texto(x[k], 200); if (c && c !== s) c[k] = s[k]; }
  }
  if (a.envios != null && N.domicilio) {
    if (N.domicilio.original == null) N.domicilio.original = !!N.domicilio.propio;
    N.domicilio.hoyNo = !a.envios;
    N.domicilio.propio = N.domicilio.original && !N.domicilio.hoyNo;
  }
  if (a.zona != null && N.domicilio) N.domicilio.zona = texto(a.zona, 200);
  if (a.tiempoPreparacion != null) N.tiempoPreparacion = crudo.tiempoPreparacion = texto(a.tiempoPreparacion, 120);
  return ajustesDe(N);
}
// Fotos del menú (opcional, "menuImagenes": ["https://..."]): se mandan cuando el cliente pide el menú
const menuImagenesDe = N => (Array.isArray(N.menuImagenes) ? N.menuImagenes : []).filter(u => /^https:\/\//.test(String(u))).slice(0, 4);
// el mensaje con las fotos del menú y el link del menú en línea ("menuLink"), o null si el negocio no tiene
const menuFotos = N => { const imagenes = menuImagenesDe(N), link = /^https:\/\//.test(String(N.menuLink || "")) ? N.menuLink : "";
  return imagenes.length || link ? { imagenes, text: `📖 Este es el menú de *${N.nombre}*.${link ? `\nTambién lo puede ver aquí: ${link}` : ""}` } : null; };
const pideMenu = text => /\b(menu|carta)\b|que tienen|que venden|que hay/.test(norm(text || ""));

// lo que contesta el bot mientras el dueño tiene los pedidos en pausa (null = abierto)
// derivar: temas que el dueño contesta en persona (por ejemplo, otra ciudad). El bot no contesta nada del tema:
// avisa al dueño con el mensaje del cliente y le dice al cliente que el dueño le escribe.
//   { "palabras": ["san pedro", "sps"], "motivo": "Pregunta por San Pedro Sula", "mensaje": "..." }
const MSG_DERIVAR = "Ya le pasamos su mensaje al dueño y él le escribe en persona en un momento.";
function derivarPor(N, text, now) {
  const d = N.derivar;
  if (!d || !Array.isArray(d.palabras) || !d.palabras.length) return null;
  const x = ` ${norm(text).replace(/[^\w\s]/g, " ").replace(/\s+/g, " ")} `;
  if (!d.palabras.some(w => { const k = norm(w).replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim(); return k && x.includes(` ${k} `); })) return null;
  const dicho = String(text).replace(/\s+/g, " ").trim().slice(0, 200);
  // "extra": a fixed answer added in front when the question also names a date or topic (e.g. the 31st, only Tegucigalpa)
  const tiene = ws => ws.some(w => { const k = norm(w).replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim(); return k && x.includes(` ${k} `); });
  const extra = (Array.isArray(d.extra) ? d.extra : []).filter(e => Array.isArray(e.palabras) && e.texto && (!e.hasta || hoyHN(now) <= String(e.hasta)) && tiene(e.palabras)).map(e => e.texto).join(" ");
  return { motivo: `${d.motivo || "Tema que contesta el dueño"}: «${dicho}»`, mensaje: (extra ? extra + " " : "") + (d.mensaje || MSG_DERIVAR), extra, avisar: d.avisar !== false,   // avisar:false = just answer (e.g. give the other branch's number), no notice to the owner
 sucursal: N.sucursales[0].nombre };
}
// "modo saturado": too many messages for the owner. The bot takes no orders, passes nothing to him and says so plainly
const MSG_SATURADO = "Ahorita estamos saturados y no podemos tomar pedidos por aquí, pero tenemos de todo hasta las 4 de la tarde. Puede llegar directamente al local.";
const textoSaturado = N => N.saturado && N.saturado.activo ? (N.saturado.mensaje || MSG_SATURADO) : null;
const textoPausa = N => N.pausa && N.pausa.activo ? (N.pausa.mensaje || `En este momento ${N.nombre} no está tomando pedidos por WhatsApp. Por favor escríbanos más tarde.`) : null;

function idsDelMenu(menu) { return (menu || []).flatMap(c => (c.items || []).map(it => it.id)); }
// products paused until a date ("pausaHasta"): [{ nombre, vuelve: "AAAA-MM-DD" }] so the bot can say when they come back
// instead of acting as if they never existed (the owner's welcome text or an old TikTok may still show them)
function enPausa(N, now) {
  const hoy = hoyHN(now), vistos = new Set();
  return ((N._crudo || N).menu || []).flatMap(c => c.items || []).filter(it => it && it.nombre && it.activo !== false && it.pausaHasta && hoy <= String(it.pausaHasta))
    .map(it => ({ nombre: String(it.nombre).replace(/\s*\([^)]*\)\s*$/, ""), vuelve: new Date(Date.parse(String(it.pausaHasta) + "T12:00:00Z") + 864e5).toISOString().slice(0, 10) }))
    .filter(x => !vistos.has(x.nombre) && vistos.add(x.nombre));
}
const fechaCorta = f => { const d = new Date(f + "T12:00:00Z"); return `${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`; };
module.exports = { encargoCerrado, encargoPasado, enPausa, fechaCorta, botHoy, idsDelMenu, horasDe, abierta, abre, textoCerrado, menuImagenesDe, menuFotos, pideMenu, derivarPor, aplicarMenu, ajustesDe, aplicarAjustes, menuGuardadoCon, textoPausa, textoSaturado, MSG_SATURADO, topeDe, menuDesdePanel, cargarNegocio, preparar, cuenta, fechasCupos, cuposDe, lineaTexto, requiereCobro, textoCobro, montoCobro, revisarPedido, encargoDe, vendeEn, mezclarPrivado, LINK, norm, L, dinero, MONEDAS };
