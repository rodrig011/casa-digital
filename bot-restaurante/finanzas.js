// Finanzas y facturas del panel del dueño: gastos, cierre de caja, costo de cada plato y facturas.
// Todo se guarda en DATA_DIR/finanzas.json (cifrado con DATA_KEY, como los pedidos) y entra en el respaldo.
//
//   GET  /api/finanzas                      lo guardado: gastos, cierres, costos, datos del SAR y facturas
//   POST /api/finanzas/gastos               { fecha, categoria, descripcion, monto }      -> { gastos }
//   POST /api/finanzas/gastos/:id/borrar                                                 -> { gastos }
//   POST /api/finanzas/cierre               { fecha, mostradorEfectivo, mostradorTarjeta, contado, nota } -> { cierres }
//   POST /api/finanzas/costos               { costos: { idProducto: lempiras }, isv18: [idProducto] }  -> { costos, isv18 }
//   POST /api/finanzas/fiscal               datos del SAR (CAI, RTN, rango, fecha límite)  -> { fiscal }
//   POST /api/facturas                      { cliente, rtn, direccion, lineas, descuento, metodo, pedido } -> la factura
//   POST /api/facturas/:num/anular          { motivo }                                    -> la factura
//
// Facturas de Honduras (SAR, Acuerdo 481-2017): una factura solo vale si lleva el CAI que dio el SAR, el RTN del
// negocio, el rango autorizado y la fecha límite de emisión, con el número dentro del rango y la fecha antes del límite.
// Si el negocio no llenó esos datos, o no marcó que el SAR autorizó su CAI para este sistema, el panel NO emite
// "factura": emite un "comprobante de venta" con su propia numeración y la leyenda "sin valor fiscal".
// Los precios del menú incluyen el ISV (15 %; 18 % en cerveza, licor y cigarrillos).
// La comida no va en gastos: se cuenta con el costo de cada plato (si no, se contaría dos veces).
const express = require("express");
const crypto = require("crypto");
const { leerJSON, escribirJSON } = require("./cifrado");

const CATEGORIAS = ["Planilla", "Alquiler", "Luz y agua", "Gas", "Publicidad", "Mantenimiento", "Internet y teléfono", "Otros"];
const METODOS = ["efectivo", "tarjeta", "transferencia"];
const TASAS = [0, 15, 18];
const MAX_GASTOS = 5000, MAX_FACTURAS = 20000;

const r2 = n => Math.round((+n || 0) * 100) / 100;
const fechaOk = f => /^\d{4}-\d{2}-\d{2}$/.test(String(f || "")) && !isNaN(Date.parse(f + "T12:00:00Z"));
const soloDigitos = s => String(s || "").replace(/\D/g, "");
const texto = (s, max = 120) => String(s == null ? "" : s).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const dinero = v => { const n = +String(v == null ? "" : v).replace(/[L\s,]/gi, ""); return Number.isFinite(n) ? r2(n) : NaN; };

// ---- número en letras, como lo piden las facturas: "Mil doscientos treinta lempiras con 50/100" ----
const UNI = ["", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve"];
const DEC = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const CEN = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];
// "uno" before a noun: "un", "veintiún"
const apocope = t => t.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");
function menosDeMil(n) {
  if (n === 100) return "cien";
  const c = Math.floor(n / 100), r = n % 100;
  const resto = r < 30 ? UNI[r] : DEC[Math.floor(r / 10)] + (r % 10 ? " y " + UNI[r % 10] : "");
  return [CEN[c], resto].filter(Boolean).join(" ");
}
function enLetras(n) {
  n = Math.floor(Math.abs(+n || 0));
  if (n === 0) return "cero";
  const mill = Math.floor(n / 1e6), miles = Math.floor((n % 1e6) / 1000), resto = n % 1000;
  const partes = [];
  if (mill) partes.push(mill === 1 ? "un millón" : apocope(enLetras(mill)) + " millones");
  if (miles) partes.push(miles === 1 ? "mil" : apocope(menosDeMil(miles)) + " mil");
  if (resto) partes.push(menosDeMil(resto));
  return partes.join(" ");
}
function lempirasEnLetras(total) {
  const t = r2(total), ent = Math.floor(t), cent = Math.round((t - ent) * 100);
  const p = apocope(enLetras(ent));
  return `${p.charAt(0).toUpperCase() + p.slice(1)} ${ent === 1 ? "lempira" : "lempiras"} con ${String(cent).padStart(2, "0")}/100`;
}

// ---- cuentas de la factura: precios con ISV incluido; el descuento se reparte entre las líneas ----
function calcularFactura(lineas, descuento = 0) {
  const ls = lineas.map(l => ({ ...l, bruto: r2(l.cantidad * l.precio) }));
  const bruto = r2(ls.reduce((a, l) => a + l.bruto, 0));
  const desc = Math.min(Math.max(0, r2(descuento)), bruto);
  const out = { exento: 0, gravado15: 0, gravado18: 0, isv15: 0, isv18: 0, descuento: desc, subtotal: bruto };
  let repartido = 0;
  ls.forEach((l, i) => {
    const d = i === ls.length - 1 ? r2(desc - repartido) : r2(bruto ? desc * l.bruto / bruto : 0);
    repartido = r2(repartido + d);
    const neto = r2(l.bruto - d);
    if (!l.isv) { out.exento = r2(out.exento + neto); return; }
    const base = r2(neto / (1 + l.isv / 100)), isv = r2(neto - base);
    out["gravado" + l.isv] = r2(out["gravado" + l.isv] + base); out["isv" + l.isv] = r2(out["isv" + l.isv] + isv);
  });
  out.total = r2(bruto - desc);
  out.lineas = ls.map(({ bruto: b, ...l }) => ({ ...l, total: b }));
  return out;
}

// ---- datos del SAR ----
const CAI_RE = /^[0-9A-F]{6}(-[0-9A-F]{6}){4}-[0-9A-F]{2}$/i;
function limpiarFiscal(x = {}) {
  return {
    razonSocial: texto(x.razonSocial), nombreComercial: texto(x.nombreComercial), rtn: soloDigitos(x.rtn).slice(0, 14),
    direccion: texto(x.direccion, 200), telefono: texto(x.telefono, 40), correo: texto(x.correo, 80),
    cai: texto(x.cai, 40).toUpperCase(), establecimiento: soloDigitos(x.establecimiento).slice(0, 3), punto: soloDigitos(x.punto).slice(0, 3),
    tipo: soloDigitos(x.tipo || "01").slice(0, 2) || "01", desde: Math.max(0, parseInt(x.desde, 10) || 0), hasta: Math.max(0, parseInt(x.hasta, 10) || 0),
    fechaLimite: fechaOk(x.fechaLimite) ? x.fechaLimite : "", autorizado: x.autorizado === true,
  };
}
// what is missing for the panel to issue a real invoice (empty list = it can)
function faltaFiscal(f) {
  const m = [];
  if (!f.razonSocial) m.push("nombre o razón social");
  if (f.rtn.length !== 14) m.push("RTN de 14 números");
  if (!f.direccion) m.push("dirección");
  if (!CAI_RE.test(f.cai)) m.push("CAI (como lo da el SAR: 6-6-6-6-6-2 letras y números)");
  if (f.establecimiento.length !== 3 || f.punto.length !== 3 || f.tipo.length !== 2) m.push("establecimiento, punto de emisión y tipo (000-001-01)");
  if (!f.desde || !f.hasta || f.hasta < f.desde) m.push("rango autorizado");
  if (!f.fechaLimite) m.push("fecha límite de emisión");
  if (!f.autorizado) m.push("confirmar que el SAR autorizó este CAI para emitir desde un sistema");
  return m;
}
const numFiscal = (f, n) => `${f.establecimiento}-${f.punto}-${f.tipo}-${String(n).padStart(8, "0")}`;

function createFinanzas({ archivo, cifra, now = () => new Date(), log = () => {} }) {
  let D = { gastos: [], cierres: {}, costos: {}, isv18: [], fiscal: limpiarFiscal(), facturas: [], seqComprobante: 0 };
  if (archivo) { try { D = { ...D, ...(leerJSON(archivo, {}, cifra) || {}) }; D.fiscal = limpiarFiscal(D.fiscal); } catch (e) { log(`[finanzas] no se pudo leer: ${e.message}`); } }
  const guardar = () => { if (archivo) escribirJSON(archivo, D, cifra, 1); };
  const hoyHN = () => new Date(now()).toLocaleDateString("en-CA", { timeZone: "America/Tegucigalpa" });

  function agregarGasto(x = {}) {
    const monto = dinero(x.monto);
    if (!fechaOk(x.fecha)) throw new Error("Ponga la fecha del gasto.");
    if (!CATEGORIAS.includes(x.categoria)) throw new Error("Escoja una categoría.");
    if (!(monto > 0) || monto > 1e8) throw new Error("Revise el monto: solo números, por ejemplo 1500.");
    if (D.gastos.length >= MAX_GASTOS) D.gastos.shift();
    D.gastos.push({ id: crypto.randomBytes(5).toString("hex"), fecha: x.fecha, categoria: x.categoria, descripcion: texto(x.descripcion), monto, por: texto(x.por, 80), creado: new Date(now()).toISOString() });
    guardar(); return D.gastos;
  }
  function borrarGasto(id) {
    const i = D.gastos.findIndex(g => g.id === id);
    if (i < 0) throw new Error("Ese gasto ya no existe.");
    D.gastos.splice(i, 1); guardar(); return D.gastos;
  }
  function guardarCierre(x = {}) {
    if (!fechaOk(x.fecha)) throw new Error("Falta la fecha del cierre.");
    if (x.fecha > hoyHN()) throw new Error("No se puede cerrar un día que no ha pasado.");
    if (x.contado === "" || x.contado == null) throw new Error("Escriba cuánto efectivo contó en caja.");
    const c = { mostradorEfectivo: dinero(x.mostradorEfectivo || 0), mostradorTarjeta: dinero(x.mostradorTarjeta || 0), contado: dinero(x.contado) };
    if ([c.mostradorEfectivo, c.mostradorTarjeta].some(n => !(n >= 0))) throw new Error("Revise las ventas de mostrador: solo números.");
    if (!(c.contado >= 0)) throw new Error("Escriba cuánto efectivo contó en caja.");
    D.cierres[x.fecha] = { ...c, esperado: dinero(x.esperado || 0), nota: texto(x.nota, 200), por: texto(x.por, 80), hora: new Date(now()).toISOString() };
    guardar(); return D.cierres;
  }
  function guardarCostos(x = {}, idsMenu = []) {
    const costos = {};
    for (const [id, v] of Object.entries(x.costos || {})) {
      if (!idsMenu.includes(id) || v === "" || v == null) continue;
      const n = dinero(v); if (!(n >= 0)) throw new Error("Revise los costos: solo números, por ejemplo 65.");
      costos[id] = n;
    }
    D.costos = costos; D.isv18 = (Array.isArray(x.isv18) ? x.isv18 : []).filter(id => idsMenu.includes(id));
    guardar(); return { costos: D.costos, isv18: D.isv18 };
  }
  function guardarFiscal(x = {}) {
    const f = limpiarFiscal(x);
    if (f.rtn && f.rtn.length !== 14) throw new Error("El RTN lleva 14 números.");
    if (f.cai && !CAI_RE.test(f.cai)) throw new Error("Revise el CAI: son 6 grupos separados por guiones, como lo da el SAR.");
    // the next number must stay inside the new range: never reuse a number already issued
    const usados = D.facturas.filter(z => z.fiscal && z.emisor.cai === f.cai).map(z => z.seq);
    if (usados.length && f.hasta && f.hasta < Math.max(...usados)) throw new Error("El rango termina antes de las facturas que ya emitió con este CAI.");
    D.fiscal = f; guardar(); return { fiscal: D.fiscal, falta: faltaFiscal(D.fiscal) };
  }
  function siguienteFiscal() {
    const f = D.fiscal, usados = D.facturas.filter(z => z.fiscal && z.emisor.cai === f.cai).map(z => z.seq);
    return usados.length ? Math.max(...usados) + 1 : f.desde;
  }
  function emitir(x = {}, { por = "" } = {}) {
    const lineas = (Array.isArray(x.lineas) ? x.lineas : []).slice(0, 60).map(l => ({ nombre: texto(l.nombre, 90), cantidad: +l.cantidad, precio: dinero(l.precio), isv: +l.isv }))
      .filter(l => l.nombre || l.cantidad || l.precio);
    if (!lineas.length) throw new Error("Agregue al menos un producto.");
    const mala = lineas.find(l => !l.nombre || !(l.cantidad > 0) || l.cantidad > 9999 || !(l.precio >= 0) || !TASAS.includes(l.isv));
    if (mala) throw new Error(!mala.nombre ? "A un producto le falta el nombre." : `Revise la cantidad y el precio de ${mala.nombre}.`);
    const rtn = soloDigitos(x.rtn);
    if (rtn && rtn.length !== 14) throw new Error("El RTN del cliente lleva 14 números.");
    const cuentas = calcularFactura(lineas, dinero(x.descuento || 0) || 0);
    if (!(cuentas.total > 0)) throw new Error("El total tiene que ser mayor que cero.");
    if (D.facturas.length >= MAX_FACTURAS) throw new Error("Se llenó el registro de facturas. Pídanos que lo archivemos.");
    const f = D.fiscal, hoy = hoyHN(), fiscal = !faltaFiscal(f).length;
    let num, seq;
    if (fiscal) {
      seq = siguienteFiscal();
      if (hoy > f.fechaLimite) throw new Error(`Su CAI venció el ${f.fechaLimite}. Pida uno nuevo al SAR y cámbielo en Datos del SAR.`);
      if (seq > f.hasta) throw new Error("Se terminaron los números del rango autorizado. Pida un rango nuevo al SAR.");
      num = numFiscal(f, seq);
    } else { seq = ++D.seqComprobante; num = `CV-${String(seq).padStart(6, "0")}`; }
    const fac = {
      num, seq, fiscal, fecha: new Date(now()).toISOString(), cliente: texto(x.cliente, 120) || "Consumidor final", rtn, direccion: texto(x.direccion, 160),
      metodo: METODOS.includes(x.metodo) ? x.metodo : "efectivo", pedido: texto(x.pedido, 30), ...cuentas, letras: lempirasEnLetras(cuentas.total),
      emisor: { ...f, rango: f.desde ? `${numFiscal(f, f.desde)} al ${numFiscal(f, f.hasta)}` : "" }, por: texto(por, 80),
    };
    D.facturas.push(fac); guardar(); return fac;
  }
  function anular(num, motivo, por) {
    const fac = D.facturas.find(z => z.num === num);
    if (!fac) throw new Error("Esa factura no existe.");
    if (fac.anulada) throw new Error("Esa factura ya estaba anulada.");
    if (!texto(motivo)) throw new Error("Escriba por qué la anula.");
    fac.anulada = { fecha: new Date(now()).toISOString(), motivo: texto(motivo, 200), por: texto(por, 80) };
    guardar(); return fac;
  }
  const todo = () => ({ gastos: D.gastos, cierres: D.cierres, costos: D.costos, isv18: D.isv18, fiscal: D.fiscal, falta: faltaFiscal(D.fiscal), siguiente: faltaFiscal(D.fiscal).length ? null : numFiscal(D.fiscal, siguienteFiscal()), facturas: D.facturas.slice(-2000), categorias: CATEGORIAS });
  // a short summary for Clia (the panel's helper): this month and the last one, never the whole invoice list
  function resumen() {
    const hoy = hoyHN(), mes = hoy.slice(0, 7), mesAnt = new Date(Date.parse(mes + "-01T12:00:00Z") - 864e5).toISOString().slice(0, 7);
    const deMes = (m, xs, f) => xs.filter(x => f(x).slice(0, 7) === m);
    const porCat = gs => gs.reduce((a, g) => (a[g.categoria] = r2((a[g.categoria] || 0) + g.monto), a), {});
    const facs = m => deMes(m, D.facturas.filter(z => !z.anulada), z => new Date(z.fecha).toLocaleDateString("en-CA", { timeZone: "America/Tegucigalpa" }));
    const falta = faltaFiscal(D.fiscal);
    return {
      hoy, gastos: { [mes]: porCat(deMes(mes, D.gastos, g => g.fecha)), [mesAnt]: porCat(deMes(mesAnt, D.gastos, g => g.fecha)) },
      cierresUltimos7: Object.entries(D.cierres).sort((a, b) => a[0] < b[0] ? 1 : -1).slice(0, 7).map(([fecha, c]) => ({ fecha, mostrador: r2(c.mostradorEfectivo + c.mostradorTarjeta), debiaHaber: c.esperado, contado: c.contado, diferencia: r2(c.contado - c.esperado) })),
      platosConCosto: Object.keys(D.costos).length, productosIsv18: D.isv18,
      facturacion: { puedeEmitirFacturas: !falta.length, falta, proximoNumero: falta.length ? null : numFiscal(D.fiscal, siguienteFiscal()), fechaLimite: D.fiscal.fechaLimite || null, rangoHasta: D.fiscal.hasta || null },
      facturas: { [mes]: { cantidad: facs(mes).length, total: r2(facs(mes).reduce((a, z) => a + z.total, 0)) }, [mesAnt]: { cantidad: facs(mesAnt).length, total: r2(facs(mesAnt).reduce((a, z) => a + z.total, 0)) }, ultimas: D.facturas.slice(-5).map(z => ({ num: z.num, fecha: z.fecha, cliente: z.cliente, total: z.total, anulada: !!z.anulada })) },
    };
  }
  return { resumen, todo, agregarGasto, borrarGasto, guardarCierre, guardarCostos, guardarFiscal, emitir, anular, datos: () => D };
}

// the routes, behind the panel session; every change goes to the security log
function montarFinanzas(app, { finanzas, sinSesion, usuarioDe, bitacora, idsMenu, log = () => {} }) {
  const mismoOrigen = (req, res) => { const o = req.get("Origin"); if (o && o !== `${req.protocol}://${req.get("host")}`) { res.status(403).json({ error: "origen no permitido" }); return false; } return true; };
  const ruta = (metodo, camino, fn, limite = "16kb") => app[metodo](camino, express.json({ limit: limite }), (req, res) => {
    if (sinSesion(req, res)) return;
    if (metodo === "post" && !mismoOrigen(req, res)) return;
    const u = usuarioDe(req) || {};
    try { res.json(fn(req, u)); } catch (e) { res.status(400).json({ error: e.message }); }
  });
  ruta("get", "/api/finanzas", () => finanzas.todo());
  ruta("post", "/api/finanzas/gastos", (req, u) => { const g = finanzas.agregarGasto({ ...req.body, por: u.nombre }); bitacora.anotar("gasto", { correo: u.correo, como: `${req.body.categoria} L ${req.body.monto}`, ip: req.ip }); return { gastos: g }; });
  ruta("post", "/api/finanzas/gastos/:id/borrar", (req, u) => { const g = finanzas.borrarGasto(req.params.id); bitacora.anotar("gasto", { correo: u.correo, como: "borró un gasto", ip: req.ip }); return { gastos: g }; });
  ruta("post", "/api/finanzas/cierre", (req, u) => { const c = finanzas.guardarCierre({ ...req.body, por: u.nombre }); bitacora.anotar("cierre", { correo: u.correo, como: `cierre del ${req.body.fecha}`, ip: req.ip }); return { cierres: c }; });
  ruta("post", "/api/finanzas/costos", (req, u) => { const c = finanzas.guardarCostos(req.body, idsMenu()); bitacora.anotar("costos", { correo: u.correo, como: `${Object.keys(c.costos).length} costos`, ip: req.ip }); return c; }, "60kb");
  ruta("post", "/api/finanzas/fiscal", (req, u) => { const f = finanzas.guardarFiscal(req.body); bitacora.anotar("fiscal", { correo: u.correo, como: "datos del SAR", ip: req.ip }); return f; });
  ruta("post", "/api/facturas", (req, u) => { const f = finanzas.emitir(req.body, { por: u.nombre }); bitacora.anotar("factura", { correo: u.correo, como: `${f.num} L ${f.total}`, ip: req.ip }); log(`[facturas] ${f.num} · L ${f.total} (${u.correo})`); return f; }, "60kb");
  ruta("post", "/api/facturas/:num/anular", (req, u) => { const f = finanzas.anular(req.params.num, (req.body || {}).motivo, u.nombre); bitacora.anotar("factura", { correo: u.correo, como: `anuló ${f.num}`, ip: req.ip }); return f; });
}

module.exports = { createFinanzas, montarFinanzas, calcularFactura, lempirasEnLetras, enLetras, faltaFiscal, limpiarFiscal, numFiscal, CATEGORIAS, CAI_RE };
