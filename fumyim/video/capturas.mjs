// Capturas del panel REAL (bot-restaurante/panel/panel.html) con platos y sucursales de FumYim y pedidos de EJEMPLO.
//   node capturas.mjs   (antes: npm ci en bot-restaurante)
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const HERE = path.dirname(fileURLToPath(import.meta.url)), BOT = path.join(HERE, "../../bot-restaurante");
const { preparar } = require(path.join(BOT, "negocio.js"));
const panel = readFileSync(path.join(BOT, "panel/panel.html"), "utf8");
const neg = preparar(JSON.parse(readFileSync(path.join(HERE, "negocio-fumyim.json"), "utf8")));
const now = new Date("2027-01-07T11:38:00-06:00");   // jueves 11:38 a. m. en Honduras
const N = { nombre: neg.nombre, color: neg.color, logo: "/logo.jpg", whatsapp: "meta", moneda: neg.moneda, cobro: false, reservaciones: false, cupos: null, modoIA: true, usuario: "Fum Yim",
  repartidores: [], proveedores: [], sucursales: neg.sucursales.map(({ id, nombre }) => ({ id, nombre })), menu: neg.items.map(({ id, nombre, categoria, precio }) => ({ id, nombre, categoria, precio })) };
// n, cliente, sucursal, platos, estado, minutos desde que entró, para recoger (hora) o domicilio (dirección)
const EJ = [
  [1060, "Luis F.", "calle33", [["caja", 1]], "cocina", 14, "12:00 p. m."],
  [1061, "Óscar L.", "centro", [["chop", 1], ["want", 1]], "cocina", 9, "12:00 p. m."],
  [1062, "Paola S.", "cortes", [["millo", 1], ["want", 1]], "cocina", 6, "12:10 p. m."],
  [1063, "Rosa T.", "calle33", [["pincho", 2]], "nuevo", 2, "12:15 p. m."],
  [1059, "Wendy B.", "centro", [["caja", 1]], "listo", 21, null, "Bo. Guamilito"],
  [1058, "Jorge H.", "cortes", [["arroz", 2]], "entregado", 41, "11:20 a. m."],
  [1057, "Daniela V.", "centro", [["millo", 1], ["chop", 1]], "entregado", 58, "11:15 a. m."],
  [1056, "Kevin A.", "calle33", [["caja", 1], ["want", 1]], "entregado", 74, "11:00 a. m."],
  [1055, "Andrea M.", "centro", [["camp", 2]], "entregado", 92, null, "Bo. Los Andes"],
  [1054, "Mario C.", "cortes", [["caja", 1]], "entregado", 108, "10:30 a. m."],
  [1053, "Gabriela P.", "centro", [["cosa", 1], ["arroz", 1]], "entregado", 126, "10:15 a. m."],
];
const pedidos = EJ.map(([n, nombre, sid, ls, estado, min, hora, dir]) => {
  const lineas = ls.map(([id, cantidad]) => { const m = neg.items.find(i => i.id === id); return { id, nombre: m.nombre, precio: m.precio, cantidad, subtotal: m.precio * cantidad }; });
  return { tipo: "pedido", n: "PED-" + n, nombre, sucursal: neg.sucursales.find(s => s.id === sid).nombre, sucursalId: sid, lineas, total: lineas.reduce((a, l) => a + l.subtotal, 0),
    resumen: lineas.map(l => `${l.cantidad} × ${l.nombre}`).join(" · "), tel: "+5040000" + n, ...(dir ? { entrega: "domicilio", direccion: dir, hora: "A domicilio" } : { hora }), fecha: new Date(now - min * 60000).toISOString(), estado };
});
const b = await chromium.launch();
async function abrir(vista, lista, { w = 390, h = 844, dsf = 3, suc = "" } = {}) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, locale: "es-HN", timezoneId: "America/Tegucigalpa" });
  const p = await c.newPage(); await p.clock.setFixedTime(now);
  await p.route("**/*", r => { const u = new URL(r.request().url());
    if (u.pathname === "/panel") return r.fulfill({ contentType: "text/html", body: panel });
    if (u.pathname === "/logo.jpg") return r.fulfill({ contentType: "image/jpeg", body: readFileSync(path.join(HERE, "src/fumyim-icono.jpg")) });
    if (u.pathname.startsWith("/panel/fuentes/")) { const f = { "hanken.woff2": "hanken-grotesk-latin.woff2", "plex-mono.woff2": "ibm-plex-mono-latin-400-normal.woff2" }[path.basename(u.pathname)]; return f ? r.fulfill({ contentType: "font/woff2", body: readFileSync(path.join(BOT, "panel/fuentes", f)) }) : r.fulfill({ status: 404, body: "" }); }
    if (u.pathname === "/api/negocio") return r.fulfill({ json: N });
    if (u.pathname === "/api/pedidos") return r.fulfill({ json: lista });
    if (u.pathname === "/api/seguridad") return r.fulfill({ json: { usuarios: [], eventos: [] } });
    return r.fulfill({ status: 404, body: "" }); });
  await p.addInitScript(([v, s]) => { try { localStorage.setItem("vista", v); localStorage.setItem("suc", s); localStorage.setItem("modoPedidos", "tablero"); } catch {} }, [vista, suc]);
  await p.goto("http://panel.local/panel"); await p.waitForTimeout(900);
  return p;
}
const out = n => path.join(HERE, "src", n);
// 1 · tres pedidos, tres sucursales (la tarjeta real de cada uno)
for (const [k, n] of [["centro", 1061], ["calle33", 1060], ["cortes", 1062]]) {
  const p = await abrir("pedidos", pedidos.filter(x => x.n === "PED-" + n));
  await p.locator("article.tk").first().screenshot({ path: out(`p-${k}.png`) });
  if (k === "calle33") console.log("botón", await p.evaluate(() => { const a = document.querySelector("article.tk").getBoundingClientRect(), x = document.querySelector("article.tk .btn.pri").getBoundingClientRect(); return [(x.left - a.left) / a.width, (x.top - a.top) / a.height, x.width / a.width, x.height / a.height, a.width, a.height]; }));
  await p.context().close();
}
// 2 · el mismo pedido, ya listo
let p = await abrir("pedidos", pedidos.filter(x => x.n === "PED-1060").map(x => ({ ...x, estado: "listo" })));
await p.locator("article.tk").first().screenshot({ path: out("p-listo.png") }); await p.context().close();
// 3 · Hoy: celular y computadora
p = await abrir("hoy", pedidos); await p.screenshot({ path: out("p-hoy.png") }); await p.context().close();
p = await abrir("hoy", pedidos, { w: 1240, h: 775, dsf: 2 }); await p.screenshot({ path: out("p-hoy-pc.png") }); await p.context().close();
await b.close();
