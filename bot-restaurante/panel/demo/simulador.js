// Simulador del panel de demostración: reemplaza al servidor dentro de la página.
// Contesta las mismas rutas que server.js con un restaurante inventado (Fogón del Valle) y pedidos generados
// alrededor de la hora del que mira, así la demo siempre se ve "en vivo". Finanzas y facturas usan la lógica real
// de finanzas.js (build.js la mete en la página). Nada sale de la página y nada se guarda: al recargar vuelve a empezar.
(function () {
  const N = window.__DEMO_N__, FIN = window.__FIN__;
  const TZ = "America/Tegucigalpa";
  const ahora = () => Date.now();
  const diaHN = t => new Date(t).toLocaleDateString("en-CA", { timeZone: TZ });
  const horaHN = t => +new Date(t).toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: TZ }) % 24;
  // the same "random" numbers all day, so the demo looks the same on every refresh of that day
  let semilla = [...diaHN(ahora())].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => { semilla |= 0; semilla = (semilla + 0x6D2B79F5) | 0; let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const de = xs => xs[Math.floor(rnd() * xs.length)];
  const entre = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const NOMBRES = ["María José", "Carlos", "Daniela", "José Luis", "Karla", "Andrés", "Gabriela", "Luis Fernando", "Sofía", "Kevin", "Paola", "Mario", "Fernanda", "Jorge", "Alejandra", "Óscar", "Wendy", "Héctor", "Lourdes", "Ricardo", "Nancy", "Edwin", "Isabel", "Marvin", "Rosa", "Allan", "Cindy", "Roberto", "Ana Lucía", "Fredy"];
  const APELLIDOS = ["Martínez", "López", "Hernández", "Rodríguez", "Mejía", "Zelaya", "Castro", "Flores", "Reyes", "Sánchez", "Aguilar", "Bonilla", "Cruz", "Lagos", "Matute", "Ordóñez", "Pineda", "Rivera", "Suazo", "Velásquez"];
  const COLONIAS = ["Col. Kennedy, bloque 12", "Res. Plaza, casa 8", "Col. Las Colinas, frente a la iglesia", "Col. Miraflores, 3a calle", "Barrio La Granja, casa azul", "Col. Lomas del Guijarro", "Res. El Trapiche, etapa 2", "Col. Palmira, edificio de 3 pisos", "Col. San Ángel", "Col. Hato de Enmedio, sector 4"];
  const M = id => N.menu.find(i => i.id === id);
  const DESAYUNO = ["tipico", "tipico", "baltodo", "baltodo", "balsen", "cafe", "licuado"], FUERTE = ["asada", "asada", "pollo", "pollo", "pinchos", "tajadas", "anafre", "sopa", "baltodo"], BEBIDA = ["natural", "natural", "gaseosa", "licuado", "cerveza", "cafe"];
  const COSTOS = { tipico: 52, balsen: 11, baltodo: 24, asada: 98, pollo: 70, pinchos: 82, tajadas: 52, sopa: 58, anafre: 54, licuado: 17, natural: 7, gaseosa: 15, cafe: 5, cerveza: 31, tresleches: 24 };
  const REP = N.repartidores;
  let seq = 2400;

  function pedido(t, estadoPasado) {
    const h = horaHN(t), suc = rnd() < .58 ? N.sucursales[0] : N.sucursales[1], lineas = [];
    const platos = h < 10 ? DESAYUNO : FUERTE, n = rnd() < .45 ? 1 : rnd() < .7 ? 2 : entre(3, 5);
    for (let k = 0; k < n; k++) { const id = de(platos), l = lineas.find(x => x.id === id); l ? l.cantidad++ : lineas.push({ id, cantidad: 1 }); }
    if (rnd() < .7) { const id = h < 10 ? de(["cafe", "natural", "licuado"]) : de(BEBIDA); lineas.push({ id, cantidad: Math.max(1, n - (rnd() < .5 ? 1 : 0)) }); }
    if (rnd() < .15) lineas.push({ id: "tresleches", cantidad: 1 });
    const ls = lineas.map(l => { const i = M(l.id); return { id: i.id, nombre: i.nombre, cantidad: l.cantidad, precio: i.precio, subtotal: i.precio * l.cantidad }; });
    const total = ls.reduce((a, l) => a + l.subtotal, 0), dom = rnd() < .45, nombre = `${de(NOMBRES)} ${de(APELLIDOS)}`;
    const metodo = rnd() < .55 ? "efectivo" : rnd() < .45 ? "tarjeta" : "transferencia", reps = REP.filter(r => r.sucursal === suc.id);
    const p = { n: "PED-" + (++seq), tipo: "pedido", estado: estadoPasado, nombre, tel: "+5049" + String(entre(1000000, 9999999)), fecha: new Date(t).toISOString(), sucursal: suc.nombre, sucursalId: suc.id,
      lineas: ls, total, resumen: ls.map(l => `${l.cantidad} × ${l.nombre}`).join(" · "), metodoPago: metodo, pagado: metodo !== "efectivo", ...(metodo !== "efectivo" ? { t_pagado: new Date(t + 60e3).toISOString() } : {}) };
    if (dom) Object.assign(p, { entrega: "domicilio", direccion: de(COLONIAS), envio: de([50, 60, 60, 70, 80]), repartidor: (r => ({ id: r.id, nombre: r.nombre }))(de(reps.length ? reps : REP)) });
    else p.hora = "Lo antes posible";
    return p;
  }
  function conHoras(p, estado) {
    const t0 = Date.parse(p.fecha), paso = { nuevo: 2, cocina: 6, listo: 22, en_camino: 26, entregado: p.entrega ? 48 : 30 };
    p.estado = estado;
    for (const e of ["nuevo", "cocina", "listo", "en_camino", "entregado"]) { if (e === "en_camino" && !p.entrega) continue; p["t_" + e] = new Date(t0 + paso[e] * 60e3).toISOString(); if (e === estado) break; }
    if (estado === "cancelado") p.t_cancelado = new Date(t0 + 9 * 60e3).toISOString();
    if (estado === "no_vino") p.t_no_vino = new Date(t0 + 90 * 60e3).toISOString();
    return p;
  }
  const CURVA = [0, 0, 0, 0, 0, 0, 0, 3, 5, 4, 2, 4, 9, 10, 6, 3, 3, 4, 8, 9, 7, 4, 1, 0];
  function horasDelDia(diaStr, n, hasta) {
    const out = [], tot = CURVA.reduce((a, x) => a + x, 0);
    for (let h = 0; h < 24; h++) for (let k = 0; k < Math.round(n * CURVA[h] / tot); k++) {
      const t = Date.parse(`${diaStr}T${String(h).padStart(2, "0")}:00:00-06:00`) + rnd() * 3600e3;
      if (!hasta || t < hasta) out.push(t);
    }
    return out.sort((a, b) => a - b);
  }
  // 75 days of history, today until now, a few live ones
  const P = [], hoy = diaHN(ahora());
  for (let d = 75; d >= 1; d--) {
    const t = ahora() - d * 864e5, ds = diaHN(t), wd = new Date(ds + "T12:00:00-06:00").getDay(), base = 30 + (wd === 5 || wd === 6 ? 12 : wd === 0 ? 8 : 0) + Math.round((75 - d) / 12);
    for (const x of horasDelDia(ds, base + entre(-5, 5))) { const r = rnd(); P.push(conHoras(pedido(x, "entregado"), r < .03 ? "cancelado" : r < .045 && !0 ? "no_vino" : "entregado")); }
  }
  // today: from the usual opening, or the last 8 hours if it's very early, so there's always a day in progress
  const hHN = horaHN(ahora()), desde = hHN < 10 ? ahora() - 8 * 3600e3 : Date.parse(hoy + "T07:00:00-06:00");
  const hoyHoras = hHN < 10 ? Array.from({ length: 26 }, () => desde + rnd() * (ahora() - desde - 5 * 60e3)).sort((a, b) => a - b) : horasDelDia(hoy, 44, ahora() - 3 * 60e3);
  for (const x of hoyHoras) {
    const min = (ahora() - x) / 6e4, p = pedido(x, "entregado");
    const est = min < 9 ? "nuevo" : min < 22 ? "cocina" : min < 34 ? (p.entrega ? "en_camino" : "listo") : "entregado";
    P.push(conHoras(p, est));
  }
  // one waiting for the transfer to be checked, and two people who asked for a person
  const espera = pedido(ahora() - 6 * 60e3, "por_pagar"); Object.assign(espera, { metodoPago: "transferencia", pagado: false, comprobante: true, t_comprobante: new Date(ahora() - 3 * 60e3).toISOString() }); delete espera.t_pagado; P.push(espera);
  P.push({ n: "PER-" + (++seq), tipo: "persona", estado: "nuevo", tel: "+50498765432", fecha: new Date(ahora() - 11 * 60e3).toISOString(), sucursal: N.sucursales[0].nombre, sucursalId: N.sucursales[0].id, motivo: "Quiere cotizar comida para 40 personas el sábado" });
  P.push({ n: "PER-" + (++seq), tipo: "persona", estado: "nuevo", tel: "+50497001122", fecha: new Date(ahora() - 26 * 60e3).toISOString(), sucursal: N.sucursales[1].nombre, sucursalId: N.sucursales[1].id, motivo: "Pregunta si tienen parqueo y si aceptan mascotas" });
  const ultimo = P.filter(p => p.tipo === "pedido" && p.estado === "nuevo").pop();
  if (ultimo) ultimo.convo = [["Buenas, quiero pedir", true], [`¡Con gusto! ¿Para cuál sucursal: ${N.sucursales.map(s => s.nombre).join(" o ")}?`, false], [ultimo.sucursal, true], [ultimo.resumen.replace(/ · /g, ", "), true], [`Listo, ${ultimo.nombre.split(" ")[0]}: ${ultimo.resumen}. Total L ${ultimo.total}. ¿Lo recoge o se lo llevamos?`, false], [ultimo.entrega ? "A domicilio" : "Paso a recoger", true]];

  // a new order now and then, so the screen moves while someone watches
  let vivos = 0;
  setInterval(() => { if (document.hidden || vivos >= 25) return; vivos++; const p = conHoras(pedido(ahora() - 20e3, "nuevo"), "nuevo"); P.push(p); }, 75e3);

  // ---- finanzas: la lógica real, con gastos, cierres, costos y facturas de ejemplo ----
  let relojFin = ahora();
  const fz = FIN.createFinanzas({ archivo: null, now: () => new Date(relojFin) });
  const D = fz.datos();
  D.costos = { ...COSTOS }; D.isv18 = ["cerveza"];
  const vence = new Date(ahora() + 160 * 864e5).toLocaleDateString("en-CA", { timeZone: TZ });
  D.fiscal = FIN.limpiarFiscal({ razonSocial: "Fogón del Valle, S. de R.L. (ejemplo)", nombreComercial: "Fogón del Valle", rtn: "00000000000000", direccion: "Dirección de ejemplo, Tegucigalpa, Francisco Morazán", telefono: "+504 0000-0101", correo: "facturas@ejemplo.hn", cai: "000000-000000-000000-000000-000000-00", establecimiento: "000", punto: "001", tipo: "01", desde: 1, hasta: 500, fechaLimite: vence, autorizado: true });
  const sumaD = (f, n) => new Date(Date.parse(f + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const mesIni = hoy.slice(0, 8) + "01";
  const meses = [sumaD(sumaD(mesIni, -1).slice(0, 8) + "01", -1).slice(0, 8) + "01", sumaD(mesIni, -1).slice(0, 8) + "01", mesIni];
  let gid = 0; const gasto = (fecha, categoria, descripcion, monto) => { if (fecha <= hoy) D.gastos.push({ id: "g" + (++gid), fecha, categoria, descripcion, monto, por: "Andrea Martínez", creado: fecha + "T18:00:00.000Z" }); };
  for (const m of meses) {
    const fin = sumaD(sumaD(m.slice(0, 8) + "28", 4).slice(0, 8) + "01", -1);
    gasto(m.slice(0, 8) + "01", "Alquiler", "Local Col. Kennedy", 26000); gasto(m.slice(0, 8) + "01", "Alquiler", "Local Blvd. Morazán", 19000);
    gasto(m.slice(0, 8) + "03", "Publicidad", "Anuncios en Facebook e Instagram", 3500); gasto(m.slice(0, 8) + "05", "Internet y teléfono", "Internet de los dos locales", 1450);
    gasto(m.slice(0, 8) + "10", "Luz y agua", "Recibo de luz", 9800); gasto(m.slice(0, 8) + "12", "Luz y agua", "Recibo de agua", 1600);
    gasto(m.slice(0, 8) + "15", "Planilla", "Primera quincena (14 personas)", 55000); gasto(fin, "Planilla", "Segunda quincena (14 personas)", 55000);
    for (let d = m; d <= fin; d = sumaD(d, 1)) if (new Date(d + "T12:00:00Z").getUTCDay() === 1) gasto(d, "Gas", "Tambos de gas", 3600);
    gasto(m.slice(0, 8) + "18", "Mantenimiento", "Revisión de la plancha", 1200);
  }
  // counter sales and cash count of the last 45 days (today is left open, for whoever tries the demo)
  for (let d = 45; d >= 1; d--) {
    const f = sumaD(hoy, -d), ef = entre(18, 45) * 100, tj = entre(8, 25) * 100;
    const wa = P.filter(p => p.tipo === "pedido" && p.estado === "entregado" && diaHN(p.fecha) === f && p.metodoPago === "efectivo").reduce((a, p) => a + p.total, 0);
    const r = rnd(), dif = r < .8 ? 0 : r < .92 ? -entre(1, 6) * 10 : entre(1, 3) * 10;
    D.cierres[f] = { mostradorEfectivo: ef, mostradorTarjeta: tj, contado: wa + ef + dif, esperado: wa + ef, nota: dif < 0 ? "Se dio mal un vuelto" : "", por: de(["Andrea Martínez", "Encargado Kennedy", "Encargado Morazán"]), hora: f + "T03:30:00.000Z" };
  }
  // 24 invoices of the last 3 weeks, one voided
  const EMPRESAS = [["Inversiones del Valle (ejemplo)", "08011999000011"], ["Constructora Ejemplo", "08011999000022"], ["Consultores Asociados (ejemplo)", "08011999000033"]];
  const base = P.filter(p => p.tipo === "pedido" && p.estado === "entregado" && p.fecha < new Date(ahora() - 864e5).toISOString() && p.fecha > new Date(ahora() - 21 * 864e5).toISOString());
  const elegidos = []; for (let k = 0; k < 24 && base.length; k++) elegidos.push(base.splice(Math.floor(rnd() * base.length), 1)[0]);
  elegidos.sort((a, b) => a.fecha < b.fecha ? -1 : 1).forEach((p, k) => {
    relojFin = Date.parse(p.fecha) + 40 * 60e3; const emp = k % 3 === 0 ? de(EMPRESAS) : null;
    const f = fz.emitir({ cliente: emp ? emp[0] : p.nombre, rtn: emp ? emp[1] : "", metodo: p.metodoPago, pedido: p.n, lineas: p.lineas.map(l => ({ nombre: l.nombre, cantidad: l.cantidad, precio: l.precio, isv: l.id === "cerveza" ? 18 : 15 })) }, { por: "Andrea Martínez" });
    if (k === 9) fz.anular(f.num, "El cliente pidió la factura a nombre de su empresa", "Andrea Martínez");
  });
  relojFin = ahora();

  // ---- las rutas, como server.js ----
  const json = (x, status = 200) => Promise.resolve(new Response(JSON.stringify(x), { status, headers: { "Content-Type": "application/json" } }));
  const usar = fn => { try { relojFin = ahora(); return json(fn()); } catch (e) { return json({ error: e.message }, 400); } };
  const QUIEN = "Andrea Martínez";
  const orig = window.fetch.bind(window);
  window.fetch = function (url, op = {}) {
    const u = new URL(String(url), location.href), ruta = u.pathname, metodo = (op.method || "GET").toUpperCase();
    const body = (() => { try { return JSON.parse(op.body || "{}"); } catch { return {}; } })();
    if (!/^\/(api|panel)\//.test(ruta) || u.origin !== location.origin) return orig(url, op);
    let m;
    if (ruta === "/api/negocio") return json(N);
    if (ruta === "/api/pedidos") return json(P);
    if (ruta === "/api/atendiendo") return json([]);
    if (ruta === "/api/seguridad") return json({ cifrado: true, disco: true, dosPasos: true, sesionHoras: 12, usuarios: [{ correo: "andrea@ejemplo.hn", nombre: QUIEN, whatsapp: "+504 0000-0001" }, { correo: "kennedy@ejemplo.hn", nombre: "Encargado Kennedy", whatsapp: "+504 0000-0002" }], eventos: [{ en: new Date(ahora() - 4 * 60e3).toISOString(), evento: "entro", correo: "andrea@ejemplo.hn", como: "contraseña y código", ip: "Demostración", equipo: navigator.userAgent }, { en: new Date(ahora() - 52 * 60e3).toISOString(), evento: "factura", correo: "andrea@ejemplo.hn", como: "emitió una factura", ip: "Demostración", equipo: "iPhone" }] });
    if ((m = ruta.match(/^\/api\/pedidos\/([^/]+)\/estado$/))) { const p = P.find(x => x.n === decodeURIComponent(m[1])); if (!p) return json({ error: "no existe" }, 404); p.estado = body.estado; p["t_" + body.estado] = new Date().toISOString(); if (body.estado === "nuevo" && p.comprobante) { p.pagado = true; p.t_pagado = new Date().toISOString(); } return json(p); }
    if ((m = ruta.match(/^\/api\/pedidos\/([^/]+)\/repartidor$/))) { const p = P.find(x => x.n === decodeURIComponent(m[1])); const otros = REP.filter(r => r.sucursal === p.sucursalId && (!p.repartidor || r.id !== p.repartidor.id)); if (otros.length) p.repartidor = { id: otros[0].id, nombre: otros[0].nombre }; return json(p); }
    if (ruta === "/api/menu") { const ps = (body.productos || []).map((x, i) => ({ id: x.id || "nuevo" + i, nombre: x.nombre, categoria: x.categoria, precio: +String(x.precio).replace(/[^\d.]/g, ""), sucursales: x.sucursales, activo: x.activo })); N.carta = ps; N.menu = ps.filter(x => x.activo).map(({ id, nombre, categoria, precio }) => ({ id, nombre, categoria, precio })); return json({ menu: N.menu, carta: N.carta }); }
    if (ruta === "/api/repartidores") { N.repartidores = (body.repartidores || []).map((r, i) => ({ id: r.id || "r" + i, nombre: r.nombre, sucursal: r.sucursal, tel: "504" + String(r.whatsapp).replace(/\D/g, "").slice(-8), activo: r.activo !== false })); return json({ repartidores: N.repartidores }); }
    if (ruta === "/api/ajustes") { N.ajustes = { ...N.ajustes, ...body }; return json({ ajustes: N.ajustes }); }
    if (ruta === "/api/reenviar") return json({ cuantos: 0, enviados: 0 });
    if (ruta === "/api/atendiendo/bot") return json({ ok: true });
    if (ruta === "/panel/clave") return json({ error: "En la demostración no se cambia la contraseña." }, 400);
    if (ruta === "/api/clia") return metodo === "GET" ? json({ activo: true, nombre: "Clia", quedan: 20, limite: 20 }) : json({ respuesta: "Esta es la demostración: aquí Clia le contesta dudas del panel con sus propios datos, por ejemplo cómo hacer el cierre de caja o emitir una factura.", quedan: 19 });
    // finanzas
    if (ruta === "/api/finanzas") return usar(() => fz.todo());
    if (ruta === "/api/finanzas/gastos") return usar(() => ({ gastos: fz.agregarGasto({ ...body, por: QUIEN }) }));
    if ((m = ruta.match(/^\/api\/finanzas\/gastos\/([^/]+)\/borrar$/))) return usar(() => ({ gastos: fz.borrarGasto(decodeURIComponent(m[1])) }));
    if (ruta === "/api/finanzas/cierre") return usar(() => ({ cierres: fz.guardarCierre({ ...body, por: QUIEN }) }));
    if (ruta === "/api/finanzas/costos") return usar(() => fz.guardarCostos(body, N.menu.map(i => i.id)));
    if (ruta === "/api/finanzas/fiscal") return usar(() => fz.guardarFiscal({ ...body, cai: body.cai }));
    if (ruta === "/api/facturas") return usar(() => fz.emitir(body, { por: QUIEN }));
    if ((m = ruta.match(/^\/api\/facturas\/([^/]+)\/anular$/))) return usar(() => fz.anular(decodeURIComponent(m[1]), body.motivo, QUIEN));
    return json({ error: "no existe en la demostración" }, 404);
  };
})();
