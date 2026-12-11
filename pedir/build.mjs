// Arma las páginas de pedidos: node pedir/build.mjs
// Por cada pedir/clientes/<cliente>/config.json escribe pedir/dist/<cliente>/index.html (+ img/).
// El menú y los precios salen del archivo del bot (bot-restaurante/negocios/...), nunca se copian a mano.
// "demo": true -> el pedido va al WhatsApp de Clientia Tech, sin conectarse al bot, y la página no sale en Google.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const { preparar } = require(path.join(raiz, "bot-restaurante/negocio.js"));
const plantilla = fs.readFileSync(path.join(raiz, "pedir/plantilla.html"), "utf8");
const DIAS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];

for (const slug of fs.readdirSync(path.join(raiz, "pedir/clientes"))) {
  const dir = path.join(raiz, "pedir/clientes", slug);
  const C = JSON.parse(fs.readFileSync(path.join(dir, "config.json"), "utf8"));
  const crudo = JSON.parse(fs.readFileSync(path.join(raiz, C.negocio), "utf8"));
  const N = preparar(crudo);
  const fechaTxt = f => new Date(f + "T12:00:00Z").toLocaleDateString("es-HN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).replace(",", "");
  const respaldo = {
    nombre: N.nombre,
    pedidos: { abierto: true },
    domicilio: C.domicilio != null ? !!C.domicilio : !!(N.domicilio.propio && !N.domicilio.hoyNo),
    sucursales: N.sucursales.map(s => ({ id: s.id, nombre: s.nombre, direccion: s.direccion || "", horario: s.horario || "", mapa: s.mapa || "" })),
    menu: N.menu.map(c => ({ categoria: c.categoria, items: (c.items || []).map(i => N.items.find(x => x.id === i.id)).filter(Boolean).map(i => ({
      id: i.id, nombre: i.nombre, precio: i.precio, ...(i.minimo > 1 ? { minimo: i.minimo } : {}), ...(i.anticipo ? { anticipo: i.anticipo } : {}),
      ...(i.encargo ? { encargo: { fechas: [i.encargo.fecha, ...((C.encargoOtras || {})[i.id] || [])].map(f => ({ fecha: f, etiqueta: fechaTxt(f) })), hasta: i.encargo.hasta, soloRecoger: !!i.encargo.soloRecoger } } : {}),
    })) })).filter(c => c.items.length),
    dias: [],
    cobroAntes: C.cobroAntes != null ? !!C.cobroAntes : !!(N.cobro && N.cobro.activo),
  };
  const cupos = crudo.cupos;
  const conf = {
    ...C, respaldo,
    api: C.demo ? null : C.api,
    whatsapp: C.demo ? C.whatsappDemo : C.whatsapp,
    dias: cupos ? { semana: C.diasSemana || cupos.dias.map(d => DIAS.indexOf(d)), anticipacion: cupos.anticipacion ?? 1 } : null,
  };
  delete conf.negocio; delete conf.whatsappDemo; delete conf._nota;
  const html = plantilla
    .replaceAll("__NOMBRE__", N.nombre.replace(/[<&"]/g, ""))
    .replaceAll("__COLOR__", C.color).replaceAll("__TINTA__", C.tinta || "#1c1b19").replaceAll("__LOGO__", C.logo)
    .replace("__ROBOTS__", C.demo ? '<meta name="robots" content="noindex, nofollow">' : "")
    .replace("__PIE__", C.demo ? "Demostración de Clientia Tech con el menú real de " + N.nombre + "." : "Su pedido se manda por WhatsApp a " + N.nombre + " y le contestan con su número de pedido.")
    .replace("__CONFIG__", JSON.stringify(conf).replace(/</g, "\\u003c"));
  const out = path.join(raiz, "pedir/dist", slug);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, "img"), { recursive: true });
  fs.writeFileSync(path.join(out, "index.html"), html);
  for (const f of fs.readdirSync(path.join(dir, "img"))) fs.copyFileSync(path.join(dir, "img", f), path.join(out, "img", f));
  console.log("pedir/dist/" + slug + "/index.html");
}
