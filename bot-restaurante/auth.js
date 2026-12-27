// Bot de restaurante · acceso al panel del dueño con correo y contraseña.
//
// Solo entran los correos autorizados. Se cargan de dos lugares (se suman):
//   1. PANEL_USUARIOS (variable de entorno): una línea por persona, "correo|Nombre|hash|WhatsApp"
//   2. DATA_DIR/usuarios.json, que maneja `npm run usuario -- agregar correo "Nombre" 504XXXXXXXX`
// Las contraseñas nunca se guardan: solo su hash scrypt. La sesión es una cookie firmada con
// PANEL_SECRET (HttpOnly, SameSite=Strict, Secure en https) que dura 12 horas. Si se cambia la
// contraseña o se quita a la persona, su sesión deja de valer. Sin PANEL_SECRET el panel no abre.
//
// Segundo paso: si la persona tiene WhatsApp registrado, después de la contraseña le llega un código
// de 6 números que vence en 5 minutos. Con "Recordar este teléfono" no se lo vuelve a pedir en ese
// teléfono por 30 días (cambiar la contraseña también borra eso).
const crypto = require("crypto");
const express = require("express");
const fs = require("fs");
const path = require("path");
const { leerJSON, escribirJSON } = require("./cifrado");

const N = 16384, R = 8, P = 1, LEN = 64;     // scrypt: ~50 ms por intento, 16 MB de memoria
const HORAS = 12;
const COOKIE = "cd_panel";
const MIN_CLAVE = 10;
const PASO = "cd_paso", EQUIPO = "cd_equipo", GOOGLE = "cd_google";
const MIN_CODIGO = 5, DIAS_EQUIPO = 30, INTENTOS_CODIGO = 5;

const b64 = b => Buffer.from(b).toString("base64url");
const scrypt = (clave, sal, n = N, r = R, p = P) => new Promise((ok, mal) =>
  crypto.scrypt(String(clave).normalize("NFKC"), sal, LEN, { N: n, r, p, maxmem: 64 * 1024 * 1024 }, (e, k) => e ? mal(e) : ok(k)));

async function hashClave(clave) {
  if (String(clave || "").length < MIN_CLAVE) throw new Error(`La contraseña debe tener al menos ${MIN_CLAVE} caracteres.`);
  const sal = crypto.randomBytes(16);
  return `scrypt$${N}$${R}$${P}$${b64(sal)}$${b64(await scrypt(clave, sal))}`;
}
async function verificarClave(clave, hash) {
  const [alg, n, r, p, sal, h] = String(hash || "").split("$");
  if (alg !== "scrypt" || !sal || !h) return false;
  const esperado = Buffer.from(h, "base64url");
  const k = await scrypt(clave, Buffer.from(sal, "base64url"), +n, +r, +p);
  return k.length === esperado.length && crypto.timingSafeEqual(k, esperado);
}
// a hash with a random salt, so a wrong email takes as long as a wrong password
const FALSO = `scrypt$${N}$${R}$${P}$${b64(crypto.randomBytes(16))}$${b64(crypto.randomBytes(LEN))}`;

const normCorreo = c => String(c || "").trim().toLowerCase();
const valido = c => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c);
// a Honduran number may come without the country code
const normWa = n => { const d = String(n || "").replace(/\D/g, ""); return d.length === 8 ? "504" + d : d.length >= 10 ? d : ""; };

function parseEnv(txt) {
  return String(txt || "").split(/[\n;]+/).map(l => l.trim()).filter(Boolean).map(l => {
    const [correo, nombre, hash, whatsapp] = l.split("|").map(x => x.trim());
    return { correo: normCorreo(correo), nombre: nombre || correo, hash, whatsapp: normWa(whatsapp) };
  }).filter(u => valido(u.correo) && u.hash);
}

function createUsuarios({ env = "", file = null, cifra = null } = {}) {
  const leerArchivo = () => { if (!file) return []; const us = leerJSON(file, [], cifra); return Array.isArray(us) ? us : []; };
  const guardar = us => { fs.mkdirSync(path.dirname(file), { recursive: true }); escribirJSON(file, us, cifra, 2); };
  const todos = () => {
    const m = new Map();
    for (const u of leerArchivo()) m.set(normCorreo(u.correo), { ...u, correo: normCorreo(u.correo), origen: "archivo" });
    for (const u of parseEnv(env)) if (!(m.get(u.correo) || {}).cambiada) m.set(u.correo, { ...u, origen: "entorno" });   // la variable manda, salvo que la persona ya cambió su contraseña en el panel
    return m;
  };
  return {
    get: correo => todos().get(normCorreo(correo)) || null,
    lista: () => [...todos().values()],
    async agregar(correo, nombre, clave, whatsapp = "") {
      correo = normCorreo(correo);
      if (!valido(correo)) throw new Error("Ese correo no es válido.");
      if (whatsapp && !normWa(whatsapp)) throw new Error("Ese número de WhatsApp no es válido.");
      if (!file) throw new Error("Falta DATA_DIR para guardar usuarios.json.");
      const hash = await hashClave(clave);
      const us = leerArchivo().filter(u => normCorreo(u.correo) !== correo);
      const u = { correo, nombre: nombre || correo, hash, whatsapp: normWa(whatsapp), creado: new Date().toISOString() };
      us.push(u);
      guardar(us);
      return u;
    },
    // the person changes their own password from the panel; it is kept in usuarios.json and wins over PANEL_USUARIOS
    async cambiarClave(correo, clave) {
      correo = normCorreo(correo);
      const antes = todos().get(correo);
      if (!antes) throw new Error("Usuario desconocido.");
      if (String(clave || "").length < MIN_CLAVE) throw new Error(`La contraseña nueva necesita al menos ${MIN_CLAVE} caracteres.`);
      if (!file) throw new Error("Falta DATA_DIR para guardar la contraseña.");
      const us = leerArchivo().filter(u => normCorreo(u.correo) !== correo);
      const u = { correo, nombre: antes.nombre, hash: await hashClave(clave), whatsapp: antes.whatsapp || "", creado: antes.creado || new Date().toISOString(), cambiada: new Date().toISOString() };
      us.push(u);
      guardar(us);
      return u;
    },
    quitar(correo) {
      correo = normCorreo(correo);
      if (!file) return false;
      const us = leerArchivo(), resto = us.filter(u => normCorreo(u.correo) !== correo);
      if (resto.length === us.length) return false;
      guardar(resto);
      return true;
    },
  };
}

// ---- signed tokens: one key per use, so a token made for one thing never opens another ----
function createSello(secret, uso) {
  const firmar = s => crypto.createHmac("sha256", secret + ":" + uso).update(s).digest("base64url");
  return {
    crear: d => { const s = b64(JSON.stringify(d)); return s + "." + firmar(s); },
    abrir(token, ahora = Date.now()) {
      const [s, f] = String(token || "").split(".");
      if (!s || !f) return null;
      const a = Buffer.from(f), b = Buffer.from(firmar(s));
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
      let d; try { d = JSON.parse(Buffer.from(s, "base64url").toString()); } catch { return null; }
      return d && d.x >= ahora ? d : null;
    },
  };
}
const huella = hash => crypto.createHash("sha256").update(String(hash)).digest("base64url").slice(0, 12);

// ---- sessions: signed cookie, tied to the current password hash ----
// "Salir" also ends the session on the server: its id goes on a closed list (kept in
// DATA_DIR/sesiones-cerradas.json until it would have expired anyway), so a copied cookie stops working too.
function createSesiones(secret, horas = HORAS, { file = null } = {}) {
  const firmar = s => crypto.createHmac("sha256", secret).update(s).digest("base64url");
  const cerradas = new Map();
  if (file) try { for (const [j, x] of Object.entries(JSON.parse(fs.readFileSync(file, "utf8")))) cerradas.set(j, x); } catch {}
  const abrir = (token, ahora) => {
    const [s, f] = String(token || "").split(".");
    if (!s || !f) return null;
    const a = Buffer.from(f), b = Buffer.from(firmar(s));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    let d; try { d = JSON.parse(Buffer.from(s, "base64url").toString()); } catch { return null; }
    return d && d.j && d.x >= ahora ? d : null;
  };
  return {
    crear(u, ahora = Date.now()) {
      const s = b64(JSON.stringify({ e: u.correo, h: huella(u.hash), j: b64(crypto.randomBytes(12)), x: ahora + horas * 36e5 }));
      return s + "." + firmar(s);
    },
    leer(token, usuarios, ahora = Date.now()) {
      const d = abrir(token, ahora);
      if (!d || cerradas.has(d.j)) return null;
      const u = usuarios.get(d.e);
      if (!u || huella(u.hash) !== d.h) return null;      // removed, or password changed
      return u;
    },
    cerrar(token, ahora = Date.now()) {
      const d = abrir(token, ahora);
      if (!d) return false;
      for (const [j, x] of cerradas) if (x < ahora) cerradas.delete(j);
      cerradas.set(d.j, d.x);
      if (file) try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(Object.fromEntries(cerradas)), { mode: 0o600 }); } catch {}
      return true;
    },
  };
}

// ---- brute force: 5 wrong tries per email and per IP lock that key for 15 minutes ----
function createFreno({ intentos = 5, minutos = 15 } = {}) {
  const m = new Map();
  const v = k => { const e = m.get(k); if (e && e.hasta < Date.now()) { m.delete(k); return null; } return e; };
  return {
    bloqueado: (...ks) => ks.some(k => { const e = v(k); return e && e.n >= intentos; }),
    fallo: (...ks) => {
      if (m.size > 5000) for (const k of [...m.keys()]) v(k);     // many random emails/IPs: drop the expired ones
      ks.forEach(k => { const e = v(k) || { n: 0, hasta: Date.now() + minutos * 6e4 }; e.n++; m.set(k, e); });
    },
    limpiar: (...ks) => ks.forEach(k => m.delete(k)),
  };
}

function cookies(req) {
  return Object.fromEntries(String(req.get("Cookie") || "").split(";").map(c => c.trim().split("=")).filter(p => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join("="))]));
}

// ---- the login page (same look as the panel: dark service screen, one ember accent) ----
// 12-27 pulido: código en 6 casillas que se llena solo desde el WhatsApp/SMS (autocomplete one-time-code),
// cada número entra con una animación corta, el error sacude y pinta en rojo, el botón dice "Entrando…" mientras espera.
// Sin JavaScript queda el campo de siempre.
function paginaEntrar({ error = "", correo = "", aviso = "", marca = "el restaurante", color = "#C8102E", logo = "", paso = null, google = false } = {}) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const sello = logo ? `<img src="${esc(logo)}" alt="">` : `<i style="--m:${esc(color)}">${esc(String(marca).trim()[0] || "?").toUpperCase()}</i>`;
  const alerta = error ? `<div class="err" role="alert"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/></svg><span>${esc(error)}</span></div>` : "";
  const ojo = `<button type="button" class="ver" aria-label="Mostrar contraseña" aria-pressed="false"><svg class="a" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg><svg class="b" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17.6 17.6 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg></button>`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex">
<title>Entrar · Panel ${esc(marca)}</title><meta name="theme-color" content="#0B0C0F">${logo ? `<link rel="icon" href="${esc(logo)}">` : ""}
<script>document.documentElement.className="js"</script>
<style>
@font-face{font-family:"Hanken Grotesk";font-weight:400 800;font-display:swap;src:url(/panel/fuentes/hanken.woff2) format("woff2")}
@font-face{font-family:"Plex Mono";font-weight:400;font-display:swap;src:url(/panel/fuentes/plex-mono.woff2) format("woff2")}
:root{--bg:#0B0C0F;--card:#14161B;--in:#101217;--line:rgba(255,255,255,.08);--line2:rgba(255,255,255,.12);--line3:rgba(255,255,255,.22);--tx:#F4F1EC;--tx2:#C4BFB7;--tx3:#938E86;--brand:#FF5B1F;--brand2:#FF8A3D;--red:#FF7C70;--red-bg:rgba(255,92,76,.1);--ok:#5BE38F;--out:cubic-bezier(.23,1,.32,1);color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;min-height:100svh;background:var(--bg);color:var(--tx);font:450 15px/1.5 "Hanken Grotesk",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;-webkit-tap-highlight-color:transparent;display:grid;place-items:center}
.marca{display:flex;align-items:center;gap:14px;margin-bottom:40px}
.sello{width:52px;height:52px;border-radius:15px;overflow:hidden;flex:none;box-shadow:0 0 0 1px var(--line2);background:#fff;display:grid;place-items:center}
.sello img{width:100%;height:100%;object-fit:cover}.sello i{font-style:normal;font-weight:800;font-size:22px;color:#fff;background:var(--m);width:100%;height:100%;display:grid;place-items:center}
.marca b{display:block;font-size:16.5px;font-weight:700;letter-spacing:-.01em}.marca small{display:block;color:var(--tx3);font-size:13px}
.lado{width:100%;display:grid;place-items:center;padding:32px 22px}
main{width:min(380px,100%)}
.js main{animation:entra .32s var(--out) both}
@keyframes entra{from{opacity:0;transform:translateY(8px)}}
form{display:grid;gap:18px}
.cab h2{margin:0 0 6px;font-size:26px;font-weight:750;letter-spacing:-.03em;line-height:1.15}.cab p{margin:0;color:var(--tx3);font-size:14px;text-wrap:pretty}.cab p b{color:var(--tx2);font-weight:600;font-variant-numeric:tabular-nums}
label{display:grid;gap:7px;font-size:13.5px;font-weight:600;color:var(--tx2)}
input{width:100%;min-width:0;height:52px;border-radius:12px;border:0;box-shadow:inset 0 0 0 1px var(--line2);background:var(--in);color:var(--tx);padding:0 16px;font:inherit;font-size:16px;transition:box-shadow .15s ease-out,background-color .15s ease-out}
@media (hover:hover){input:hover{box-shadow:inset 0 0 0 1px var(--line3)}}
input:focus{outline:none;background:#12141A;box-shadow:inset 0 0 0 1.5px var(--brand),0 0 0 4px rgba(255,91,31,.16)}
form.mal input:not([type=checkbox]){box-shadow:inset 0 0 0 1.5px var(--red)}
.campo{position:relative}.campo input{padding-right:52px}
.ver{position:absolute;right:4px;top:4px;width:44px;height:44px;border:0;border-radius:10px;background:none;color:var(--tx3);display:grid;place-items:center;cursor:pointer;transition:color .15s ease-out,transform .12s var(--out)}
.ver:active{transform:scale(.92)}.ver .b{display:none}.ver[aria-pressed=true] .a{display:none}.ver[aria-pressed=true] .b{display:block}
@media (hover:hover){.ver:hover{color:var(--tx)}}
.no-js .ver,html:not(.js) .ver{display:none}
button.ir{position:relative;height:52px;border:0;border-radius:12px;background:var(--brand);color:#170A04;font:inherit;font-size:16px;font-weight:700;cursor:pointer;transition:transform .16s var(--out),filter .15s ease-out,opacity .2s ease-out}
@media (hover:hover){button.ir:hover{filter:brightness(1.07)}}
button.ir:active{transform:scale(.97)}
button.ir[aria-disabled=true]{opacity:.42;cursor:default}button.ir[aria-disabled=true]:active{transform:none}
button.ir .giro{display:none;width:18px;height:18px;border-radius:50%;border:2.2px solid rgba(23,10,4,.25);border-top-color:#170A04;animation:gira .6s linear infinite}
button.ir.va{pointer-events:none}button.ir.va .giro{display:inline-block}
button.ir span{display:inline-flex;align-items:center;justify-content:center;gap:10px}
@keyframes gira{to{transform:rotate(1turn)}}
.err{display:flex;gap:10px;align-items:flex-start;background:var(--red-bg);color:var(--red);border-radius:12px;padding:12px 14px;font-size:14px;line-height:1.4}
.err svg{flex:none;margin-top:1px}
.js .err{animation:sacude .38s var(--out)}
@keyframes sacude{0%,100%{transform:none}20%{transform:translateX(-6px)}45%{transform:translateX(5px)}70%{transform:translateX(-3px)}88%{transform:translateX(1px)}}
.ok{background:rgba(91,227,143,.08);color:var(--ok);border-radius:12px;padding:12px 14px;font-size:14px}
small.pie{display:block;text-align:center;color:var(--tx3);margin-top:20px;font-size:13px}small.pie a{color:var(--brand2);text-decoration:none;font-weight:600}small.pie a:hover{text-decoration:underline}
input.codigo{height:64px;font:400 28px "Plex Mono",ui-monospace,monospace;letter-spacing:.45em;text-align:center}
.otp{position:relative}.sr-l{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.cajas{display:none}
.js .cajas{display:flex;gap:8px;pointer-events:none}
.js .otp input.codigo{position:absolute;inset:0;width:100%;height:100%;opacity:0;font-size:16px;letter-spacing:0;color:transparent;caret-color:transparent;z-index:1}
.cajas i{position:relative;flex:1 1 0;min-width:0;height:62px;border-radius:12px;background:var(--in);box-shadow:inset 0 0 0 1px var(--line2);display:grid;place-items:center;font:400 27px "Plex Mono",ui-monospace,monospace;font-style:normal;color:var(--tx);font-variant-numeric:tabular-nums;transition:box-shadow .15s ease-out,background-color .15s ease-out}
.cajas i.mitad{margin-right:8px}
.cajas i.lleno{box-shadow:inset 0 0 0 1px var(--line3)}
.cajas i b{display:block;font-weight:400;animation:pop .18s var(--out)}
@keyframes pop{from{opacity:0;transform:translateY(5px) scale(.85)}}
.otp.foco .cajas i.aqui{background:#12141A;box-shadow:inset 0 0 0 1.5px var(--brand),0 0 0 4px rgba(255,91,31,.14)}
.otp.foco .cajas i.aqui:empty::after{content:"";width:2px;height:26px;border-radius:1px;background:var(--brand);animation:cursor 1s steps(1) infinite}
@keyframes cursor{50%{opacity:0}}
.otp.mal .cajas i{box-shadow:inset 0 0 0 1.5px var(--red)}
.js .otp.mal .cajas{animation:sacude .38s var(--out)}
.otp.bien .cajas i{box-shadow:inset 0 0 0 1.5px var(--ok);color:var(--ok);transition-delay:calc(var(--k)*30ms)}
label.si{display:flex;align-items:center;gap:10px;font-size:14px;font-weight:500;color:var(--tx2)}label.si input{flex:none;width:20px;height:20px;margin:0;accent-color:var(--brand);box-shadow:none}
.o{display:flex;align-items:center;gap:12px;color:var(--tx3);font-size:12px}.o::before,.o::after{content:"";flex:1;height:1px;background:var(--line)}
a.g{height:52px;display:flex;align-items:center;justify-content:center;gap:10px;border-radius:12px;color:var(--tx);text-decoration:none;font-weight:600;background:var(--card);transition:background-color .15s ease-out,transform .16s var(--out)}
@media (hover:hover){a.g:hover{background:#1A1D23}}a.g:active{transform:scale(.97)}
:focus-visible{outline:2px solid var(--brand2);outline-offset:2px}
@media (max-width:860px){body{align-content:start}.lado{padding:48px 22px 40px;place-items:start center}}
@media (max-width:360px){.cajas{gap:6px}.cajas i{height:54px;font-size:23px}.cajas i.mitad{margin-right:4px}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition-duration:0s!important}}
</style></head><body>
<div class="lado"><main>
<div class="marca"><span class="sello">${sello}</span><div><b>${esc(marca)}</b><small>Panel del dueño</small></div></div>
${paso ? `<form method="post" action="/panel/codigo" autocomplete="off" id="f-cod">
<div class="cab"><h2>Revise su WhatsApp</h2><p>Le mandamos un código de 6 números al WhatsApp que termina en ${esc(paso.final)}. Vence en ${MIN_CODIGO} minutos.</p></div>
${alerta}
<label for="codigo" class="sr-l">Código</label>
<div class="otp${error ? " mal" : ""}"><input class="codigo" id="codigo" name="codigo" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required autofocus aria-describedby="cod-ayuda"><div class="cajas" aria-hidden="true">${[0, 1, 2, 3, 4, 5].map(k => `<i style="--k:${k}"></i>`).join("")}</div></div>
<label class="si"><input type="checkbox" name="recordar" value="1" checked>Recordar este teléfono ${DIAS_EQUIPO} días</label>
<button type="submit" class="ir" data-va="Confirmando…"><span><i class="giro"></i><em style="font-style:normal">Confirmar</em></span></button>
<span id="cod-ayuda" hidden>Escriba los 6 números del código</span>
</form>
<small class="pie">¿No le llegó? <a href="/panel/entrar">Volver a entrar</a> y le mandamos otro.</small>` : `<form method="post" action="/panel/entrar" autocomplete="on"${error ? ' class="mal"' : ""}>
<div class="cab"><h2>Entrar al panel</h2><p>Solo para personas autorizadas por ${esc(marca)}.</p></div>
${alerta}${aviso ? `<div class="ok" role="status">${esc(aviso)}</div>` : ""}
<label>Correo<input name="correo" type="email" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false" required${correo ? "" : " autofocus"} value="${esc(correo)}"></label>
<label>Contraseña<span class="campo"><input name="clave" type="password" autocomplete="current-password" required minlength="1"${correo ? " autofocus" : ""}>${ojo}</span></label>
<button type="submit" class="ir" data-va="Entrando…"><span><i class="giro"></i><em style="font-style:normal">Entrar</em></span></button>
${google ? `<div class="o"><span>o</span></div><a class="g" href="/panel/google"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>Entrar con Google</a>` : ""}
</form>
<small class="pie">¿Olvidó su contraseña? Pídale al dueño que se la cambie.</small>`}
</main></div>
<script>
(function(){
  var f=document.querySelector("form"); if(!f) return;
  var boton=f.querySelector("button.ir"), texto=boton.querySelector("em"), original=texto.textContent;
  // the code: 6 boxes, filled from the message by the phone (one-time-code) or typed/pasted; the form never sends itself
  var cod=f.querySelector("input.codigo"), otp=f.querySelector(".otp"), cajas=otp?[].slice.call(otp.querySelectorAll(".cajas i")):[];
  function pintar(){
    var v=cod.value.replace(/\\D/g,"").slice(0,6), antes=cod.dataset.v||"";
    if(cod.value!==v) cod.value=v;
    cajas.forEach(function(c,k){
      var d=v[k]||"";
      if(d!==(antes[k]||"")) c.innerHTML=d?"<b>"+d+"</b>":"";
      c.classList.toggle("lleno",!!d); c.classList.toggle("aqui",k===Math.min(v.length,5));
    });
    cod.dataset.v=v; boton.setAttribute("aria-disabled",v.length<6?"true":"false");
  }
  if(cod){
    cod.addEventListener("input",function(){ otp.classList.remove("mal"); var e=f.querySelector(".err"); if(e) e.remove(); pintar(); });
    cod.addEventListener("focus",function(){ otp.classList.add("foco"); try{ var n=cod.value.length; cod.setSelectionRange(n,n); }catch(e){} });
    cod.addEventListener("blur",function(){ otp.classList.remove("foco"); });
    if(document.activeElement===cod) otp.classList.add("foco");
    pintar();
  }
  // show/hide the password
  var ver=f.querySelector(".ver");
  if(ver) ver.addEventListener("click",function(){ var i=ver.previousElementSibling, s=i.type==="password"; i.type=s?"text":"password"; ver.setAttribute("aria-pressed",s); ver.setAttribute("aria-label",s?"Ocultar contraseña":"Mostrar contraseña"); i.focus(); });
  // typing again clears the red
  f.addEventListener("input",function(e){ if(e.target!==cod){ f.classList.remove("mal"); } });
  f.addEventListener("submit",function(e){
    if(cod && cod.value.replace(/\\D/g,"").length<6){ e.preventDefault(); otp.classList.remove("mal"); void otp.offsetWidth; otp.classList.add("mal"); cod.focus(); return; }
    if(boton.classList.contains("va")){ e.preventDefault(); return; }
    if(otp) otp.classList.add("bien");
    boton.classList.add("va"); texto.textContent=boton.dataset.va;
  });
  // back button (page restored from cache): the button works again
  addEventListener("pageshow",function(e){ if(e.persisted){ boton.classList.remove("va"); texto.textContent=original; if(otp) otp.classList.remove("bien"); } });
})();
</script>
</body></html>`;
}

// mounts /panel, /panel/entrar, /panel/codigo, /panel/salir and /panel/yo on an express app
// (the brand color can be dark red; it is only used for the button and the focus ring)
// enviarCodigo(whatsapp, codigo) -> true if it went out; without it nobody gets the second step.
// bitacora(evento, datos) writes down every login, failed try and logout.
function montarPanel(app, { secret, usuarios, archivoPanel, archivoSesiones = null, marca, color, logo = "", log = console.log, freno = createFreno(), enviarCodigo = null, bitacora = () => {}, google = null, fetch: f = globalThis.fetch }) {
  const conGoogle = !!(google && google.id && google.secreto);
  const pagina = o => paginaEntrar({ marca, color, logo, google: conGoogle, ...o });
  const ses = secret ? createSesiones(secret, HORAS, { file: archivoSesiones }) : null;
  const sGoogle = secret ? createSello(secret, "google") : null;
  const sPaso = secret ? createSello(secret, "paso") : null, sEquipo = secret ? createSello(secret, "equipo") : null;
  const codigos = new Map();          // pending second steps: id -> { hash of the code, wrong tries }
  const seguro = res => res.set({ "Cache-Control": "no-store", "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin" });
  const usuarioDe = req => ses ? ses.leer(cookies(req)[COOKIE], usuarios) : null;
  // the Google return is a cross-site navigation: its one-use state cookie must be Lax so the browser sends it back
  const galleta = (req, res, nombre, v, maxAge) => res.append("Set-Cookie", `${nombre}=${v}; Path=/; HttpOnly; SameSite=${nombre === GOOGLE ? "Lax" : "Strict"}; Max-Age=${maxAge}${req.secure ? "; Secure" : ""}`);
  const ponerCookie = (req, res, v, maxAge) => galleta(req, res, COOKIE, v, maxAge);
  const sinConfig = (req, res) => { if (ses) return false; seguro(res).status(503).type("text/plain").send("El panel está cerrado: falta PANEL_SECRET en la configuración."); return true; };
  const mismoSitio = req => { const o = req.get("Origin"); return !o || o === `${req.protocol}://${req.get("host")}`; };
  const quien = req => ({ ip: req.ip, equipo: String(req.get("User-Agent") || "").slice(0, 120) });
  const resumenCodigo = c => crypto.createHash("sha256").update(c).digest("base64url");
  const equipoDe = (req, u) => { const d = sEquipo.abrir(cookies(req)[EQUIPO]); return !!d && d.e === u.correo && d.h === huella(u.hash); };
  const pasoDe = req => {
    const d = sPaso.abrir(cookies(req)[PASO]);
    const u = d && codigos.has(d.j) ? usuarios.get(d.e) : null;
    return u && huella(u.hash) === d.h ? { d, u } : null;
  };
  function abrirSesion(req, res, u, como) {
    ponerCookie(req, res, ses.crear(u), HORAS * 3600);
    log(`[panel] entró ${u.correo}`);
    bitacora("entro", { correo: u.correo, como, ...quien(req) });
    // after Google, a redirect would still count as cross-site and the Strict cookie would not go: this page moves on from our own site
    if (como === "Google") return res.type("html").send(`<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/panel"><title>Entrando…</title><p style="font:14px system-ui;text-align:center;margin-top:40vh">Entrando al panel…</p>`);
    res.redirect(303, "/panel");
  }

  app.get("/panel", (req, res) => {
    if (sinConfig(req, res)) return;
    const u = usuarioDe(req);
    if (!u) return seguro(res).redirect(303, "/panel/entrar");
    seguro(res).type("html").sendFile(archivoPanel);
  });
  app.get("/panel/entrar", (req, res) => {
    if (sinConfig(req, res)) return;
    if (usuarioDe(req)) return seguro(res).redirect(303, "/panel");
    seguro(res).type("html").send(pagina({ aviso: req.query.salio ? "Salió del panel." : "" }));
  });
  app.post("/panel/entrar", async (req, res) => {
    if (sinConfig(req, res)) return;
    seguro(res);
    // login form must come from this same site
    if (!mismoSitio(req)) return res.status(403).type("text/plain").send("Origen no permitido");
    const correo = normCorreo((req.body || {}).correo), clave = String((req.body || {}).clave || "");
    const kc = "c:" + correo, ki = "i:" + req.ip;
    if (freno.bloqueado(kc, ki)) { log(`[panel] bloqueado ${correo} ${req.ip}`); bitacora("bloqueado", { correo, ...quien(req) }); return res.status(429).type("html").send(pagina({ correo, error: "Demasiados intentos. Espere 15 minutos y vuelva a probar." })); }
    const u = usuarios.get(correo);
    const ok = await verificarClave(clave, u ? u.hash : FALSO) && !!u;
    if (!ok) { freno.fallo(kc, ki); log(`[panel] intento fallido ${correo} ${req.ip}`); bitacora("fallo", { correo, ...quien(req) }); return res.status(401).type("html").send(pagina({ correo, error: "Correo o contraseña incorrectos." })); }
    freno.limpiar(kc);
    if (!u.whatsapp || !enviarCodigo || equipoDe(req, u)) return abrirSesion(req, res, u, u.whatsapp && enviarCodigo ? "equipo recordado" : "contraseña");
    // second step: a 6-digit code to the person's WhatsApp
    const codigo = String(crypto.randomInt(0, 1e6)).padStart(6, "0");
    const j = b64(crypto.randomBytes(12));
    for (const [k, c] of codigos) if (c.x < Date.now()) codigos.delete(k);
    codigos.set(j, { h: resumenCodigo(codigo), n: 0, x: Date.now() + MIN_CODIGO * 6e4 });
    const salio = await Promise.resolve(enviarCodigo(u.whatsapp, codigo)).catch(e => { log(`[panel] código no salió: ${e.message}`); return false; });
    if (!salio) { codigos.delete(j); bitacora("codigo_no_salio", { correo, ...quien(req) }); return res.status(503).type("html").send(pagina({ correo, error: "No pudimos mandarle el código por WhatsApp. Pruebe otra vez en un momento." })); }
    galleta(req, res, PASO, sPaso.crear({ e: u.correo, h: huella(u.hash), j, x: Date.now() + MIN_CODIGO * 6e4 }), MIN_CODIGO * 60);
    bitacora("codigo_enviado", { correo, ...quien(req) });
    res.type("html").send(pagina({ paso: { final: u.whatsapp.slice(-4) } }));
  });
  app.post("/panel/codigo", (req, res) => {
    if (sinConfig(req, res)) return;
    seguro(res);
    if (!mismoSitio(req)) return res.status(403).type("text/plain").send("Origen no permitido");
    const p = pasoDe(req);
    if (!p) return res.status(401).type("html").send(pagina({ error: "El código venció. Entre otra vez y le mandamos uno nuevo." }));
    const { d, u } = p, c = codigos.get(d.j);
    const dado = Buffer.from(resumenCodigo(String((req.body || {}).codigo || "").replace(/\D/g, ""))), bueno = Buffer.from(c.h);
    if (!crypto.timingSafeEqual(dado, bueno)) {
      c.n++;
      freno.fallo("i:" + req.ip);
      bitacora("codigo_malo", { correo: u.correo, ...quien(req) });
      if (c.n >= INTENTOS_CODIGO) { codigos.delete(d.j); galleta(req, res, PASO, "", 0); return res.status(401).type("html").send(pagina({ correo: u.correo, error: "Demasiados códigos equivocados. Entre otra vez y le mandamos uno nuevo." })); }
      return res.status(401).type("html").send(pagina({ paso: { final: u.whatsapp.slice(-4) }, error: "Ese código no es. Revise el último mensaje de WhatsApp." }));
    }
    codigos.delete(d.j);
    galleta(req, res, PASO, "", 0);
    if ((req.body || {}).recordar) galleta(req, res, EQUIPO, sEquipo.crear({ e: u.correo, h: huella(u.hash), x: Date.now() + DIAS_EQUIPO * 864e5 }), DIAS_EQUIPO * 86400);
    abrirSesion(req, res, u, "código de WhatsApp");
  });
  // Entrar con Google: solo los correos que ya son usuarios del panel. Google ya pide su propia verificación,
  // así que no se manda el código de WhatsApp. Necesita GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET.
  const vuelta = req => `${google && google.base || `${req.protocol}://${req.get("host")}`}/panel/google/vuelta`;
  app.get("/panel/google", (req, res) => {
    if (sinConfig(req, res)) return;
    seguro(res);
    if (!conGoogle) return res.redirect(303, "/panel/entrar");
    const n = b64(crypto.randomBytes(16));
    galleta(req, res, GOOGLE, sGoogle.crear({ n, x: Date.now() + 10 * 6e4 }), 600);
    const q = new URLSearchParams({ client_id: google.id, redirect_uri: vuelta(req), response_type: "code", scope: "openid email", state: n, prompt: "select_account" });
    res.redirect(303, "https://accounts.google.com/o/oauth2/v2/auth?" + q);
  });
  app.get("/panel/google/vuelta", async (req, res) => {
    if (sinConfig(req, res)) return;
    seguro(res);
    const mal = (error, correo = "") => res.status(401).type("html").send(pagina({ error, correo }));
    if (!conGoogle) return res.redirect(303, "/panel/entrar");
    const d = sGoogle.abrir(cookies(req)[GOOGLE]);
    galleta(req, res, GOOGLE, "", 0);
    if (!d || !req.query.state || req.query.state !== d.n || !req.query.code) return mal("No se pudo entrar con Google. Vuelva a intentar.");
    if (freno.bloqueado("i:" + req.ip)) return res.status(429).type("html").send(pagina({ error: "Demasiados intentos. Espere 15 minutos y vuelva a probar." }));
    let datos;
    try {
      const r = await f("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ code: String(req.query.code), client_id: google.id, client_secret: google.secreto, redirect_uri: vuelta(req), grant_type: "authorization_code" }) });
      const j = await r.json();
      if (!r.ok || !j.id_token) throw new Error(j.error_description || j.error || `Google ${r.status}`);
      // the token comes straight from Google over HTTPS, so its content can be read without checking the signature
      datos = JSON.parse(Buffer.from(String(j.id_token).split(".")[1], "base64url").toString("utf8"));
    } catch (e) { log(`[panel] Google: ${e.message}`); return mal("Google no respondió. Vuelva a intentar."); }
    const correo = normCorreo(datos.email);
    const valido = datos.aud === google.id && ["https://accounts.google.com", "accounts.google.com"].includes(datos.iss) && datos.email_verified === true && +datos.exp * 1000 > Date.now();
    const u = valido ? usuarios.get(correo) : null;
    if (!u) { freno.fallo("i:" + req.ip); log(`[panel] Google sin acceso ${correo} ${req.ip}`); bitacora("fallo", { correo, como: "Google", ...quien(req) }); return mal(`El correo ${correo || "de Google"} no tiene acceso a este panel. Pídale al dueño que lo agregue.`, correo); }
    abrirSesion(req, res, u, "Google");
  });
  // change my own password (asks the current one); the session is renewed so the person stays in
  app.post("/panel/clave", express.json({ limit: "2kb" }), async (req, res) => {
    if (sinConfig(req, res)) return;
    seguro(res);
    if (!mismoSitio(req)) return res.status(403).json({ error: "Origen no permitido" });
    const u = usuarioDe(req);
    if (!u) return res.status(401).json({ error: "sin sesión" });
    const { actual = "", nueva = "" } = req.body || {};
    const ki = "i:" + req.ip, kc = "c:" + u.correo;
    if (freno.bloqueado(kc, ki)) return res.status(429).json({ error: "Demasiados intentos. Espere 15 minutos." });
    if (!(await verificarClave(String(actual), u.hash))) { freno.fallo(kc, ki); bitacora("fallo", { correo: u.correo, como: "cambio de contraseña", ...quien(req) }); return res.status(401).json({ error: "La contraseña actual no es esa." }); }
    if (String(nueva) === String(actual)) return res.status(400).json({ error: "La contraseña nueva tiene que ser distinta." });
    let n;
    try { n = await usuarios.cambiarClave(u.correo, String(nueva)); } catch (e) { return res.status(400).json({ error: e.message }); }
    ponerCookie(req, res, ses.crear(n), HORAS * 3600);
    log(`[panel] ${u.correo} cambió su contraseña`);
    bitacora("clave", { correo: u.correo, ...quien(req) });
    res.json({ ok: true });
  });
  app.all("/panel/salir", (req, res) => {
    const u = usuarioDe(req);
    if (ses) ses.cerrar(cookies(req)[COOKIE]);
    if (u) bitacora("salio", { correo: u.correo, ...quien(req) });
    ponerCookie(req, res, "", 0);
    seguro(res).redirect(303, "/panel/entrar?salio=1");
  });
  app.get("/panel/yo", (req, res) => {
    const u = usuarioDe(req);
    if (!u) return seguro(res).status(401).json({ error: "sin sesión" });
    seguro(res).json({ correo: u.correo, nombre: u.nombre });
  });
  return { usuarioDe };
}

module.exports = { normWa, createSello, hashClave, verificarClave, createUsuarios, createSesiones, createFreno, montarPanel, paginaEntrar, MIN_CLAVE, COOKIE };
