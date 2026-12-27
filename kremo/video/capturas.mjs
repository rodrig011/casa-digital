// Capturas del panel REAL (bot-restaurante/panel/panel.html) con el menú público de Kremó y pedidos de EJEMPLO.
//   node capturas.mjs   (antes: npm ci en bot-restaurante)
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const HERE = path.dirname(fileURLToPath(import.meta.url)), BOT = path.join(HERE, "../../bot-restaurante");
const { preparar, fechasCupos } = require(path.join(BOT, "negocio.js"));
const panel = readFileSync(path.join(BOT, "panel/panel.html"), "utf8");
const neg = preparar(JSON.parse(readFileSync(path.join(HERE, "negocio-kremo.json"), "utf8")));
const now = new Date("2027-01-13T14:06:00-06:00");              // miércoles 2:06 pm en Honduras, antes del cierre de las 3
const T = neg.cupos.tandas, dias = fechasCupos(neg, now, true).map(f => ({ ...f, abierto: fechasCupos(neg, now).some(x => x.fecha === f.fecha) }));
const N = { nombre: neg.nombre, color: neg.color, logo: "/logo.jpg", whatsapp: "meta", moneda: neg.moneda, cobro: true, reservaciones: false, modoIA: true, usuario: "Kremó", repartidores: [],
  proveedores: [], sucursales: [{ id: "palmira", nombre: "Col. Palmira" }], menu: neg.items.map(({ id, nombre, categoria, precio }) => ({ id, nombre, categoria, precio })),
  cupos: { tandas: T, porTanda: 6, porSucursal: false, cierre: "15:00", topes: {}, cerrados: [], dias } };
const man = dias.find(d => d.abierto), hoyF = "2027-01-13";
const NOM = ["Andrea M.", "Luis F.", "Karla Z.", "Sofía R.", "Mario C.", "Gabriela P.", "Óscar L.", "Daniela V.", "Jorge H.", "Paola S.", "Kevin A.", "Wendy B."];
const COL = ["Col. Palmira", "Lomas del Guijarro", "Col. Miraflores", "Col. Kennedy", "Res. El Trapiche", "Col. Las Colinas"];
let seq = 1040;
const ped = (id, cant, tanda, dia, min, extra = {}) => { const m = neg.items.find(i => i.id === id), k = seq++; const total = m.precio * cant;
  return { tipo: "pedido", n: "PED-" + k, nombre: NOM[k % 12], sucursal: "Col. Palmira", sucursalId: "palmira", lineas: [{ id, nombre: m.nombre, precio: m.precio, cantidad: cant, subtotal: total }], total,
    resumen: `${cant} × ${m.nombre}`, tel: "+5040000" + k, entrega: "domicilio", envio: 130, direccion: COL[k % 6], tanda: T[tanda], dia: dia.etiqueta, diaFecha: dia.fecha, cupos: 1, pagado: true, metodoPago: "transferencia",
    hora: `${dia.etiqueta}, ${T[tanda]}`, fecha: new Date(now - min * 60000).toISOString(), estado: "nuevo", ...extra }; };
const b = await chromium.launch();
async function abrir(vista, pedidos, { w = 390, h = 844, dsf = 3 } = {}) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, locale: "es-HN", timezoneId: "America/Tegucigalpa" });
  const p = await c.newPage(); await p.clock.setFixedTime(now);
  await p.route("**/*", r => { const u = new URL(r.request().url());
    if (u.pathname === "/panel") return r.fulfill({ contentType: "text/html", body: panel });
    if (u.pathname === "/logo.jpg") return r.fulfill({ contentType: "image/jpeg", body: readFileSync(path.join(HERE, "src/kremo-icono.jpg")) });
    if (u.pathname.startsWith("/panel/fuentes/")) { const f = { "hanken.woff2": "hanken-grotesk-latin.woff2", "plex-mono.woff2": "ibm-plex-mono-latin-400-normal.woff2" }[path.basename(u.pathname)]; return f ? r.fulfill({ contentType: "font/woff2", body: readFileSync(path.join(BOT, "panel/fuentes", f)) }) : r.fulfill({ status: 404, body: "" }); }
    if (u.pathname === "/api/negocio") return r.fulfill({ json: N });
    if (u.pathname === "/api/pedidos") return r.fulfill({ json: pedidos });
    if (u.pathname === "/api/seguridad") return r.fulfill({ json: { usuarios: [], eventos: [] } });
    return r.fulfill({ status: 404, body: "" }); });
  await p.addInitScript(v => { try { localStorage.setItem("vista", v); localStorage.setItem("suc", ""); localStorage.setItem("modoPedidos", "tablero"); } catch {} }, vista);
  await p.goto("http://panel.local/panel"); await p.waitForTimeout(900);
  return p;
}
const out = n => path.join(HERE, "src", n);
// 1 · el pedido: con comprobante y ya pagado
const base = { nombre: "Andrea M.", direccion: "Col. Palmira", n: "PED-1052" };
let p = await abrir("pedidos", [ped("lonf", 1, 0, man, 3, { ...base, estado: "por_pagar", pagado: false, comprobante: true, t_comprobante: new Date(now - 60000).toISOString() })]);
await p.locator("article.tk").first().screenshot({ path: out("p-pedido-a.png") });
const bb = await p.evaluate(() => { const a = document.querySelector("article.tk").getBoundingClientRect(), x = document.querySelector("article.tk .btn.pri").getBoundingClientRect(); return [(x.left + x.width / 2 - a.left) / a.width, (x.top + x.height / 2 - a.top) / a.height, a.width, a.height]; });
console.log("botón", bb); await p.context().close();
p = await abrir("pedidos", [ped("lonf", 1, 0, man, 3, { ...base })]);
await p.locator("article.tk").first().screenshot({ path: out("p-pedido-b.png") }); await p.context().close();
// 2 · las ventanas de mañana se van llenando
const orden = [0, 2, 0, 1, 0, 2, 3, 0, 1, 2, 0, 1, 2, 3, 0];
const ids = ["vasm", "lonm", "vasf", "frum", "lonf", "vasm", "tirm", "redm", "vasm", "lonm", "carm", "vasf", "vasm", "frum", "lonf"];
const lista = orden.map((t, i) => ped(ids[i], 1, t, man, 200 - i * 12));
for (let k = 0; k <= 8; k++) {
  p = await abrir("cupos", lista.slice(0, 7 + k), { h: 1500 });
  await p.locator(".cup-dia", { hasText: man.etiqueta.slice(1) }).first().screenshot({ path: out(`p-cupos-${k}.png`) }); await p.context().close();
}
// 3 · lo que ya está pedido (Compras)
p = await abrir("proveedores", lista, { h: 1500 });
console.log("filas", JSON.stringify(await p.evaluate(() => { const c = document.querySelector(".grid2 .card"), t = c.getBoundingClientRect().top; return [...c.querySelectorAll("tr")].map(r => +(r.getBoundingClientRect().bottom - t).toFixed(1)); })));
await p.locator(".grid2 .card").first().screenshot({ path: out("p-hornear.png") }); await p.context().close();
// 4 · Hoy, en el celular
const HOY = { etiqueta: "miércoles 13 de enero", fecha: hoyF };
const deHoy = [["lonm", 0, 330, "entregado"], ["vasm", 0, 290, "entregado"], ["frum", 0, 250, "entregado"], ["vasf", 1, 215, "entregado"], ["tirm", 2, 150, "listo"], ["lonf", 2, 96, "cocina"], ["redm", 3, 40, "cocina"], ["vasm", 3, 12, "nuevo"]].map(([id, t, m, estado]) => ped(id, 1, t, HOY, m, { estado }));
p = await abrir("hoy", deHoy);
await p.screenshot({ path: out("p-hoy.png") });
// 5 · el mismo día, en la computadora
p = await abrir("hoy", deHoy, { w: 1240, h: 775, dsf: 2 });
await p.screenshot({ path: out("p-hoy-pc.png") });
await b.close();
