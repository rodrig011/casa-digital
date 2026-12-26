// Arma el panel de demostración: una sola página que se publica en clientiatech.com/demos/panel.html.
//   cd bot-restaurante && DEMO_CLAVE=<clave> npm run demo-panel   ->  panel/demo/dist/panel.html (cifrada)
//   sin DEMO_CLAVE solo sale dist/panel-abierto.html, para probar en esta compu (no se sube a GitHub).
// El demo es solo para enseñarlo en llamadas (rodrigo 12-26): la página publicada no se abre sin la clave.
//
// Es el panel real (panel/panel.html) con un restaurante inventado: el servidor real arma /api/negocio con
// panel/demo/negocio-demo.json, y en la página simulador.js contesta las rutas con pedidos de ejemplo. Finanzas y
// facturas corren con la lógica de finanzas.js. Así la demo siempre es igual al panel que se vende.
const fs = require("fs"), os = require("os"), path = require("path"), crypto = require("crypto");
const RAIZ = path.join(__dirname, "..", "..");
process.chdir(RAIZ);
const { createApp, loadConfig } = require(path.join(RAIZ, "server"));
const { hashClave } = require(path.join(RAIZ, "auth"));

const b64 = f => fs.readFileSync(f).toString("base64");
const sinCierreScript = t => t.replace(/<\/script/gi, "<\\/script");

(async () => {
  // 1) /api/negocio from the real server, with the made-up restaurant
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-demo-"));
  const cfg = { ...loadConfig({ NEGOCIO: "panel/demo/negocio-demo.json", DATA_DIR: dir, PANEL_SECRET: "d".repeat(40), PANEL_USUARIOS: `andrea@ejemplo.hn|Andrea Martínez|${await hashClave("demo-solo-local-2026")}` }), skipSignature: true };
  const app = createApp(cfg, { client: null, meta: null, pasarela: null, transcribir: null, clia: null, log: () => {} });
  const srv = app.listen(0); await new Promise(r => srv.on("listening", r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const r = await fetch(base + "/panel/entrar", { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ correo: "andrea@ejemplo.hn", clave: "demo-solo-local-2026" }) });
  const cookie = (r.headers.get("set-cookie") || "").split(";")[0];
  const N = await (await fetch(base + "/api/negocio", { headers: { Cookie: cookie } })).json();
  srv.close(); fs.rmSync(dir, { recursive: true, force: true });
  if (!N.nombre) throw new Error("no se pudo leer /api/negocio");
  const logo = "data:image/svg+xml;base64," + b64(path.join(__dirname, "logo-demo.svg"));
  Object.assign(N, { demo: true, logo, whatsapp: "meta", modoIA: true, prueba: null, suscripcion: null, instalacion: null, uso: { mes: new Date().toISOString().slice(0, 7), desde: null, respuestas: 1840, incluidos: 3000 } });

  // 2) the real panel, with fonts inside, the simulator and finanzas.js running in the page
  let html = fs.readFileSync(path.join(RAIZ, "panel", "panel.html"), "utf8");
  html = html.replace("url(/panel/fuentes/hanken.woff2)", `url(data:font/woff2;base64,${b64(path.join(RAIZ, "panel/fuentes/hanken-grotesk-latin.woff2"))})`)
    .replace("url(/panel/fuentes/plex-mono.woff2)", `url(data:font/woff2;base64,${b64(path.join(RAIZ, "panel/fuentes/ibm-plex-mono-latin-400-normal.woff2"))})`)
    .replace(/href="\/panel\/salir"/g, 'href="https://clientiatech.com"')
    .replace(/href="\/api\/conversaciones(\?todo=1)?" download/g, 'href="data:text/plain;charset=utf-8,En%20el%20panel%20real%20aqu%C3%AD%20se%20descargan%20las%20conversaciones%20de%20WhatsApp." download="conversaciones-demo.txt"')
    .replace(/<meta name="robots" content="noindex">/, `<meta name="robots" content="noindex"><link rel="icon" href="${logo}">`)
    .replace("<title>Panel del restaurante</title>", "<title>Panel de demostración · Casa Digital</title>");
  // other panel scripts (for example Clia) go inside the page
  html = html.replace(/<script src="\/panel\/([a-z0-9-]+\.js)"( defer)?><\/script>/g, (m, f) => { const p = path.join(RAIZ, "panel", f); return fs.existsSync(p) ? `<script>${sinCierreScript(fs.readFileSync(p, "utf8"))}</script>` : ""; });
  const shim = `(function(){const module={exports:{}};function require(m){if(m==="crypto")return{randomBytes:n=>({toString:()=>Array.from(globalThis.crypto.getRandomValues(new Uint8Array(n)),b=>b.toString(16).padStart(2,"0")).join("")})};return{};}
${fs.readFileSync(path.join(RAIZ, "finanzas.js"), "utf8")}
window.__FIN__=module.exports;})();`;
  const inyectar = `<script>window.__DEMO_N__=${JSON.stringify(N).replace(/</g, "\\u003c")};</script>\n<script>${sinCierreScript(shim)}</script>\n<script>${sinCierreScript(fs.readFileSync(path.join(__dirname, "simulador.js"), "utf8"))}</script>\n<script>`;
  const i = html.indexOf("<script>");
  if (i < 0) throw new Error("panel.html sin <script>");
  html = html.slice(0, i) + inyectar + html.slice(i + "<script>".length);
  fs.mkdirSync(path.join(__dirname, "dist"), { recursive: true });
  // 3) the open page stays on this computer only (dist/panel-abierto.html is in .gitignore); what gets published is
  //    the same page encrypted with DEMO_CLAVE (AES-256-GCM, key from PBKDF2-SHA256 with 600,000 rounds).
  fs.writeFileSync(path.join(__dirname, "dist", "panel-abierto.html"), html);
  const clave = String(process.env.DEMO_CLAVE || "");
  if (clave.length < 12) { console.log("Listo: panel/demo/dist/panel-abierto.html (solo para probar aquí). Para publicar: DEMO_CLAVE=<clave> npm run demo-panel"); process.exit(0); }
  const sal = crypto.randomBytes(16), iv = crypto.randomBytes(12), vueltas = 600000;
  const llave = crypto.pbkdf2Sync(clave, sal, vueltas, 32, "sha256");
  const c = crypto.createCipheriv("aes-256-gcm", llave, iv), cifrado = Buffer.concat([c.update(html, "utf8"), c.final(), c.getAuthTag()]);
  const pagina = fs.readFileSync(path.join(__dirname, "candado.html"), "utf8")
    .split("{{ICONO}}").join(logo).replace("{{DATOS}}", JSON.stringify({ s: sal.toString("base64"), i: iv.toString("base64"), v: vueltas, d: cifrado.toString("base64") }));
  fs.writeFileSync(path.join(__dirname, "dist", "panel.html"), pagina);
  console.log(`Listo: panel/demo/dist/panel.html cifrado con la clave (${Math.round(pagina.length / 1024)} KB)`);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
