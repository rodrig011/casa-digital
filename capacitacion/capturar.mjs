// Captura el panel REAL (bot-restaurante/server.js + panel.html) con datos FICTICIOS, escena por escena.
// Levanta el servidor en un puerto local con una carpeta de datos temporal (datos.mjs), entra por la página de
// login de verdad y hace los toques de cada guion. Nada sale a internet ni toca datos de un cliente.
//   node capturar.mjs            -> todos los videos
//   node capturar.mjs 3-pedidos  -> solo uno
// Deja build/<video>/escena-NN.jpg y build/<video>/escenas.json (rectángulos en px del celular de 390 x 844).
import { createRequire } from "node:module";
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync, mkdtempSync } from "node:fs";
import { fileURLToPath } from "node:url";
import os from "node:os";
import path from "node:path";
import { VIDEOS } from "./guiones.mjs";
import { AHORA, pedidos } from "./datos.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const BOT = path.join(HERE, "../bot-restaurante");
const W = 390, H = 844, DSF = 3;
const CORREO = "dueno@ejemplo.hn", CLAVE = "ejemplo2026";

// usuario de ejemplo: solo el hash, como en PANEL_USUARIOS
const linea = execFileSync("node", ["usuarios.js", "linea", CORREO, "Dueño"], { cwd: BOT, input: `${CLAVE}\n${CLAVE}\n` }).toString().split("\n").find(l => l.includes("|"));
const negocio = JSON.parse(execFileSync("cat", [path.join(BOT, "negocios/ejemplo.json")]).toString());
negocio.nombre = "Su Restaurante";

async function servidor(puerto) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "capacitacion-"));
  writeFileSync(path.join(dir, "pedidos.json"), JSON.stringify(pedidos()));
  writeFileSync(path.join(dir, "negocio.json"), JSON.stringify(negocio));
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(puerto), DATA_DIR: dir, NEGOCIO: path.join(dir, "negocio.json"), PANEL_USUARIOS: linea, PANEL_SECRET: "capacitacion-local" };
  const srv = spawn("node", ["server.js"], { cwd: BOT, env, stdio: ["ignore", "pipe", "pipe"] });
  await new Promise((ok, mal) => { const t = setTimeout(() => mal(new Error("el servidor no arrancó")), 15000);
    srv.stdout.on("data", d => { if (/Panel en \/panel/.test(d)) { clearTimeout(t); ok(); } }); });
  await new Promise(r => setTimeout(r, 400));
  return { srv, dir };
}

const browser = await chromium.launch();
const elegidos = process.argv.slice(2);
let puerto = 4100;
for (const video of VIDEOS.filter(v => !elegidos.length || elegidos.includes(v.id))) {
  const { srv, dir } = await servidor(puerto++);
  const base = `http://127.0.0.1:${puerto - 1}`;
  const out = path.join(HERE, "build", video.id);
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DSF, locale: "es-HN", timezoneId: "America/Tegucigalpa", hasTouch: true, isMobile: true });
  await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("ok")) { localStorage.clear(); sessionStorage.setItem("ok", 1); } localStorage.setItem("tema-v2", "dark"); } catch {} });
  // en un restaurante de verdad WhatsApp está conectado: el panel local no tiene número, ni IA, así que se le dice que sí
  await ctx.route("**/api/negocio", async r => { const res = await r.fetch(); const j = await res.json(); j.whatsapp = "meta"; j.modoIA = true; await r.fulfill({ response: res, json: j }); });
  const p = await ctx.newPage();
  p.on("dialog", d => d.dismiss());
  p.setDefaultTimeout(6000);
  process.once("exit", () => srv.kill());
  await p.clock.setFixedTime(new Date(AHORA));
  // los videos que no empiezan en el login entran antes de la primera captura
  if (!video.escenas.some(e => e.login)) {
    await p.goto(base + "/panel/entrar");
    await p.fill("input[name=correo]", CORREO); await p.fill("input[name=clave]", CLAVE);
    await Promise.all([p.waitForURL(/\/panel$/), p.click("button[type=submit]")]);
  } else await p.goto(base + "/panel/entrar");
  await p.waitForTimeout(900);

  const escenas = [];
  for (const [i, e] of video.escenas.entries()) {
    const x = { tipo: e.tipo || "panel", narra: e.narra };
    if (x.tipo === "panel") {
      if (e.antes) await e.antes(p);
      await p.waitForTimeout(500);
      const loc = sel => typeof sel === "function" ? sel(p) : p.locator(sel).first();
      const caja = async sel => { if (!sel) return null; const l = loc(sel);
        if (!(await l.count())) { await p.screenshot({ path: path.join(out, "error.jpg") }); throw new Error(`${video.id} escena ${i}: no encontré ${sel}`); }
        await l.scrollIntoViewIfNeeded(); await p.waitForTimeout(150);
        const b = await l.boundingBox(); return b && { x: b.x, y: b.y, w: b.width, h: b.height }; };
      x.foco = await caja(e.foco);
      x.toque = await caja(e.toque);
      if (x.foco && e.toque) x.foco = await caja(e.foco);   // el scroll del toque pudo moverlo
      x.img = `escena-${String(i).padStart(2, "0")}.jpg`;
      await p.screenshot({ path: path.join(out, x.img), type: "jpeg", quality: 92 });
      if (e.toque) {
        const l = loc(e.toque);
        await l.click();
        await p.waitForLoadState("networkidle").catch(() => {});
        await p.waitForTimeout(800);
      }
    }
    escenas.push(x);
  }
  writeFileSync(path.join(out, "escenas.json"), JSON.stringify({ id: video.id, numero: video.numero, de: VIDEOS.length, titulo: video.titulo, w: W, h: H, escenas }, null, 1));
  console.log(video.id, "listo:", escenas.filter(e => e.img).length, "capturas");
  await ctx.close();
  srv.kill(); await new Promise(r => srv.once("exit", r)); rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}
await browser.close();
