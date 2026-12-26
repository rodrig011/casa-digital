// Capturas del panel REAL (bot-restaurante/panel/panel.html) con un negocio neutro ("Su Restaurante"),
// tres sucursales de ejemplo y pedidos de EJEMPLO. Nada es de un restaurante real:
// el menú y los precios salen de bot-restaurante/negocios/ejemplo.json.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const panel = readFileSync(path.join(HERE, "../../bot-restaurante/panel/panel.html"), "utf8");
const ej = JSON.parse(readFileSync(path.join(HERE, "../../bot-restaurante/negocios/ejemplo.json"), "utf8"));
const MENU = ej.menu.flatMap(c => c.items.map(i => ({ id: i.id, nombre: i.nombre, categoria: c.categoria, precio: i.precio })));
const SUC = [{ id: "centro", nombre: "Centro" }, { id: "norte", nombre: "Zona Norte" }, { id: "sur", nombre: "Zona Sur" }];
// [sucursal, cliente, líneas, estado, entrega, hora o dirección]
const EJ = [
  ["centro", "Carlos M.", [["c3", 2], ["ref", 1]], "cocina", "recoger", "7:40 pm"],
  ["norte", "Andrea R.", [["fam", 1]], "nuevo", "domicilio", "Col. Kennedy, bloque 3, casa 12"],
  ["centro", "Familia Zelaya", [["fam", 1], ["papas", 2]], "cocina", "recoger", "7:30 pm"],
  ["sur", "Josué P.", [["c2", 2]], "cocina", "recoger", "7:30 pm"],
  ["norte", "Mariela S.", [["c2", 1], ["papas", 1]], "cocina", "recoger", "7:20 pm"],
  ["centro", "Óscar L.", [["c3", 1], ["ref", 1]], "listo", "recoger", "7:15 pm"],
  ["norte", "Denis A.", [["fam", 1], ["ref", 1]], "entregado", "recoger", "6:50 pm"],
  ["sur", "Karen V.", [["c2", 3]], "entregado", "recoger", "6:40 pm"],
  ["norte", "Luis F.", [["c3", 1], ["papas", 1]], "entregado", "domicilio", "Res. El Trapiche, bloque B"],
  ["centro", "Paola G.", [["fam", 1]], "entregado", "recoger", "6:20 pm"],
  ["sur", "Ramón E.", [["c3", 2], ["ref", 1]], "entregado", "recoger", "6:05 pm"],
  ["centro", "Sofía B.", [["c2", 2], ["papas", 1]], "entregado", "recoger", "5:50 pm"],
];
const now = new Date("2026-12-04T19:42:00-06:00").getTime();   // viernes 7:42 pm en Honduras
const ped = EJ.map(([sid, nombre, ls, estado, entrega, donde], i) => {
  const lineas = ls.map(([id, cantidad]) => { const m = MENU.find(x => x.id === id); return { id, nombre: m.nombre, precio: m.precio, cantidad, subtotal: m.precio * cantidad }; });
  const total = lineas.reduce((a, l) => a + l.subtotal, 0);
  return { tipo: "pedido", n: "PED-" + (1012 - i), nombre, sucursal: SUC.find(s => s.id === sid).nombre, sucursalId: sid, lineas, total,
    resumen: lineas.map(l => `${l.cantidad} × ${l.nombre}`).join(" · "), tel: "+5040000" + String(1000 + i),
    ...(entrega === "domicilio" ? { entrega: "domicilio", direccion: donde, hora: "A domicilio, lo antes posible" } : { hora: donde }),
    fecha: new Date(now - (i * 11 + 2) * 60000).toISOString(), estado };
});
const N = { nombre: "Su Restaurante", color: "#FB4903", cobro: false, reservaciones: false, cupos: null, sucursales: SUC,
  menu: MENU, modoIA: true, usuario: "Dueño" };

const b = await chromium.launch();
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
p = await ir("cocina", "centro", 3);
const cartas = p.locator(".cocina > .card");
for (let i = 0; i < await cartas.count(); i++) if ((await cartas.nth(i).innerText()).includes("Carlos")) {
  await cartas.nth(i).screenshot({ path: out("pieza-pedido.png") });
  console.log("boton Listo", JSON.stringify(await cartas.nth(i).evaluate(c => { const r = c.getBoundingClientRect(), q = c.querySelector(".btn.pri").getBoundingClientRect(); return [r.width, r.height, q.x - r.x, q.y - r.y, q.width, q.height]; })));
}
await b.close();
