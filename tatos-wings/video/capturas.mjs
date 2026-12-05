// Capturas del panel REAL (bot-restaurante/panel/panel.html) con el menú de Tato's Wings y pedidos de ejemplo.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const panel = readFileSync(path.join(HERE, "../../bot-restaurante/panel/panel.html"), "utf8");

// Nombres y precios tal como están en www.tatoswings.com/tgu (menú de Tegucigalpa, revisado el 2 dic 2026).
const MENU = [
  ["alas12", "Alitas 12 unidades", "Alitas", 345], ["alas6", "Alitas 6 unidades", "Alitas", 200],
  ["bon12", "Boneless 12 unidades", "Alitas", 365], ["bon6", "Boneless 6 unidades", "Alitas", 215],
  ["popcorn", "Popcorn Chicken", "Alitas", 215], ["loadedpop", "Loaded Popcorn", "Alitas", 375],
  ["loaded", "Loaded Fries", "Entradas", 280], ["mozza", "Mozzarella Sticks 6 unidades", "Entradas", 155],
  ["bufsand", "Buffalo Chicken Sandwich", "Sandwiches & Wraps", 270], ["cowboy", "Cowboy Burger", "Burgers", 360],
  ["superbox", "Super-Box", "Samplers", 815], ["sampler", "Sampler Tato's", "Samplers", 815],
  ["movie", "Movie Night Box", "Samplers", 835], ["tatospizza", "Tato's Pizza", "Pizzas", 345],
];
const SUC = [{ id: "sancarlos", nombre: "San Carlos" }, { id: "ciudadnueva", nombre: "Plaza Ciudad Nueva" }, { id: "terravista", nombre: "Terravista SPS" }, { id: "comayagua", nombre: "Comayagua" }];
// Pedidos de EJEMPLO: clientes, cantidades y horas inventados para mostrar el panel.
const EJ = [
  ["sancarlos", "Andrea R.", [["alas12", 1, "Buffalo Parmesan"]], "por_pagar", "recoger", "7:40 pm"],
  ["terravista", "Kevin M.", [["superbox", 1], ["loaded", 1]], "por_pagar", "recoger", "7:45 pm"],
  ["ciudadnueva", "Familia Zelaya", [["movie", 1]], "cocina", "recoger", "7:30 pm"],
  ["comayagua", "Josué P.", [["bon12", 1, "Honey Mustard"]], "cocina", "recoger", "7:30 pm"],
  ["sancarlos", "Mariela S.", [["alas6", 1, "Mango Habanero"], ["mozza", 1]], "entregado", "recoger", "7:20 pm"],
  ["terravista", "Óscar L.", [["cowboy", 1], ["loaded", 1]], "listo", "recoger", "7:15 pm"],
  ["ciudadnueva", "Denis A.", [["alas12", 1, "BBQ"], ["popcorn", 1, "Chipotle"]], "entregado", "recoger", "6:50 pm"],
  ["comayagua", "Karen V.", [["sampler", 1]], "entregado", "recoger", "6:40 pm"],
  ["sancarlos", "Luis F.", [["tatospizza", 1, "Buffalo"]], "entregado", "recoger", "6:30 pm"],
  ["terravista", "Paola G.", [["alas12", 1, "Buffalo Jalapeño"], ["bufsand", 1]], "entregado", "recoger", "6:20 pm"],
  ["ciudadnueva", "Ramón E.", [["loadedpop", 1, "Buffalo Parmesan"]], "entregado", "recoger", "6:05 pm"],
  ["sancarlos", "Sofía B.", [["bon6", 2, "Chipotle"]], "entregado", "recoger", "5:50 pm"],
];
const now = new Date("2026-12-05T19:42:00-06:00").getTime();   // sábado 7:42 pm en Honduras, para que las horas de ejemplo cuadren
const ped = EJ.map(([sid, nombre, ls, estado, entrega, donde], i) => {
  const lineas = ls.map(([id, cantidad, salsa]) => { const m = MENU.find(x => x[0] === id); return { id, nombre: m[1] + (salsa ? ` · salsa ${salsa}` : ""), precio: m[3], cantidad, subtotal: m[3] * cantidad }; });
  const total = lineas.reduce((a, l) => a + l.subtotal, 0);
  return { tipo: "pedido", n: "PED-" + (1012 - i), nombre, sucursal: SUC.find(s => s.id === sid).nombre, sucursalId: sid, lineas, total,
    resumen: lineas.map(l => `${l.cantidad} × ${l.nombre}`).join(" · "), tel: "+5049999" + String(1000 + i),
    ...(entrega === "domicilio" ? { entrega: "domicilio", direccion: donde, hora: "A domicilio, lo antes posible" } : { hora: donde }),
    ...(estado === "por_pagar" ? { pagaAntes: true } : { pagado: true }),
    fecha: new Date(now - (i * 11 + 2) * 60000).toISOString(), estado };
});
const N = { nombre: "Tato's Wings", color: "#EF463F", cobro: false, reservaciones: false, cupos: null, sucursales: SUC,
  menu: MENU.map(([id, nombre, categoria, precio]) => ({ id, nombre, categoria, precio })), modoIA: true, usuario: "Dueño" };

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, locale: "es-HN", timezoneId: "America/Tegucigalpa", colorScheme: "light" });
const page = await ctx.newPage();
await page.clock.setFixedTime(new Date(now));
await page.route("**/*", r => {
  const u = new URL(r.request().url());
  if (u.pathname === "/panel") return r.fulfill({ contentType: "text/html", body: panel });
  if (u.pathname === "/api/negocio") return r.fulfill({ json: N });
  if (u.pathname === "/api/pedidos") return r.fulfill({ json: ped });
  if (u.pathname === "/api/seguridad") return r.fulfill({ json: { usuarios: [], eventos: [] } });
  return r.fulfill({ status: 404, body: "" });
});
// Pantalla completa en tamaño tablet (1180 x 820) y, aparte, cada pieza a 3x para mostrarla grande sin agrandar pixeles.
const ir = async (vista, suc, dsf) => {
  const c = await b.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: dsf, locale: "es-HN", timezoneId: "America/Tegucigalpa", colorScheme: "light" });
  const p = await c.newPage(); await p.clock.setFixedTime(new Date(now));
  await p.route("**/*", r => { const u = new URL(r.request().url());
    if (u.pathname === "/panel") return r.fulfill({ contentType: "text/html", body: panel });
    if (u.pathname === "/api/negocio") return r.fulfill({ json: N });
    if (u.pathname === "/api/pedidos") return r.fulfill({ json: ped });
    if (u.pathname === "/api/seguridad") return r.fulfill({ json: { usuarios: [], eventos: [] } });
    return r.fulfill({ status: 404, body: "" }); });
  await p.addInitScript(([v, s]) => { try { localStorage.setItem("vista", v); localStorage.setItem("suc", s); localStorage.setItem("tema", "light"); localStorage.setItem("modoPedidos", "tablero"); } catch {} }, [vista, suc]);
  await p.goto("http://panel.local/panel"); await p.waitForTimeout(900);
  return p;
};
const out = n => path.join(HERE, "src", n);
let p = await ir("hoy", "", 2); await p.screenshot({ path: out("panel-hoy.jpg"), type: "jpeg", quality: 90 });
p = await ir("hoy", "", 3);
await p.locator(".grid2 > .card").nth(1).screenshot({ path: out("pieza-sucursal.png") });
// la tarjeta de Andrea en "Esperando pago" (tablero de pedidos), con su botón "Pago recibido"
p = await ir("pedidos", "", 3);
const tj = p.locator(".board .col").first().locator(".card");
for (let i = 0; i < await tj.count(); i++) if ((await tj.nth(i).innerText()).includes("Andrea")) {
  await tj.nth(i).screenshot({ path: out("pieza-pago.png") });
  console.log("boton Pago", JSON.stringify(await tj.nth(i).evaluate(c => { const r = c.getBoundingClientRect(), q = [...c.querySelectorAll("button")].find(x => /Pago recibido/.test(x.textContent)).getBoundingClientRect(); return [r.width, r.height, q.x - r.x, q.y - r.y, q.width, q.height]; })));
}
// después Andrea ya pagó: su pedido está en la cocina de San Carlos
Object.assign(ped[0], { estado: "cocina", pagado: true });
p = await ir("cocina", "sancarlos", 3);
const cartas = p.locator(".cocina > .card");
for (let i = 0; i < await cartas.count(); i++) if ((await cartas.nth(i).innerText()).includes("Andrea")) {
  await cartas.nth(i).screenshot({ path: out("pieza-pedido.png") });
  console.log("boton Listo", JSON.stringify(await cartas.nth(i).evaluate(c => { const r = c.getBoundingClientRect(), q = c.querySelector(".btn.pri").getBoundingClientRect(); return [r.width, r.height, q.x - r.x, q.y - r.y, q.width, q.height]; })));
}
await b.close();
