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

// ---- the login page (12-29: same look as the Clientia app: blue splash once per visit, curved navy header, white form) ----
// The code step turns the header electric blue and reshapes its curve, like Log in -> Sign up in the app.
// Código en 6 casillas que se llena solo desde el WhatsApp/SMS (autocomplete one-time-code); el error sacude y pinta en rojo;
// el botón dice "Entrando…" mientras espera. Sin JavaScript queda el campo de siempre y no hay splash.
const SIMBOLO_CLIENTIA = "M112.0,440.1 L108.0,440.4 L104.0,439.2 L98.6,434.0 L97.2,430.0 L97.1,426.0 L100.5,419.0 L239.1,261.0 L329.0,160.2 L330.7,162.0 L331.0,171.0 L330.5,357.0 L329.0,357.7 L326.0,355.4 L273.0,301.9 L271.2,299.0 L272.6,296.0 L287.0,281.3 L290.0,282.6 L303.0,295.3 L305.1,295.0 L305.7,241.0 L305.3,229.0 L304.0,227.2 L293.0,238.0 L240.0,298.3 L238.7,301.0 L240.0,303.4 L261.0,324.7 L310.8,375.0 L320.0,383.3 L329.0,386.5 L339.0,386.3 L346.0,383.0 L352.0,375.9 L354.7,370.0 L355.6,363.0 L355.5,112.0 L355.3,97.0 L354.0,94.3 L351.0,96.3 L338.0,111.0 L81.1,404.0 L78.0,406.3 L74.0,407.7 L67.0,407.2 L61.3,403.0 L59.1,396.0 L59.8,391.0 L62.9,386.0 L347.4,62.0 L351.6,56.0 L350.0,55.0 L343.0,55.9 L62.0,99.4 L55.0,101.4 L50.0,105.0 L45.7,111.0 L44.0,117.0 L44.7,125.0 L47.9,131.0 L54.0,137.1 L100.0,175.6 L106.7,181.0 L109.0,181.5 L111.3,180.0 L122.0,167.8 L123.4,164.0 L78.5,126.0 L77.0,124.0 L78.0,122.4 L283.0,90.5 L287.0,90.5 L287.8,92.0 L46.0,368.0 L41.0,372.6 L35.0,374.2 L29.0,373.1 L23.7,368.0 L21.9,361.0 L22.8,357.0 L24.8,354.0 L217.0,135.0 L222.1,128.0 L220.0,126.7 L211.0,127.9 L154.0,136.7 L138.3,140.0 L137.9,141.0 L139.2,143.0 L158.7,160.0 L159.5,162.0 L158.7,164.0 L42.0,297.5 L36.0,301.5 L29.0,302.2 L24.0,299.9 L20.3,295.0 L19.1,289.0 L21.0,283.0 L84.1,211.0 L89.9,204.0 L90.5,202.0 L88.2,199.0 L34.2,154.0 L25.8,144.0 L20.6,133.0 L18.6,120.0 L20.9,105.0 L25.6,95.0 L31.0,88.1 L39.3,81.0 L47.0,76.8 L55.0,74.5 L363.0,26.7 L369.0,26.6 L374.0,28.5 L378.6,33.0 L380.5,40.0 L380.7,364.0 L378.4,380.0 L372.7,392.0 L368.0,398.2 L361.2,404.0 L354.0,408.4 L347.0,411.2 L339.0,412.4 L327.0,412.5 L320.0,411.2 L312.0,408.2 L306.0,404.8 L301.0,400.6 L224.0,323.2 L221.0,321.5 L213.9,328.0 L120.2,435.0 L116.0,438.5 L112.0,440.1Z";
const OLA_ENTRAR = "M0,56 C120,96 248,2 400,40 L400,80 L0,80 Z";
const OLA_PASO = "M0,16 C100,88 280,76 400,50 L400,80 L0,80 Z";
function paginaEntrar({ error = "", correo = "", aviso = "", marca = "el restaurante", color = "#C8102E", logo = "", paso = null, google = false } = {}) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const sello = logo ? `<img src="${esc(logo)}" alt="">` : `<i style="--m:${esc(color)}">${esc(String(marca).trim()[0] || "?").toUpperCase()}</i>`;
  const simbolo = (cls = "") => `<svg class="${cls}" viewBox="13 20 374 426" aria-hidden="true"><path fill-rule="evenodd" d="${SIMBOLO_CLIENTIA}"/></svg>`;
  const ic = d => `<svg class="ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const icCorreo = ic(`<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M4 7.5l8 5.5 8-5.5"/>`);
  const icCandado = ic(`<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>`);
  const alerta = error ? `<div class="err" role="alert"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/></svg><span>${esc(error)}</span></div>` : "";
  const ojo = `<button type="button" class="ver" aria-label="Mostrar contraseña" aria-pressed="false"><svg class="a" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17.6 17.6 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg><svg class="b" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button>`;
  const ola = paso
    ? `<path d="${OLA_PASO}"><animate attributeName="d" from="${OLA_ENTRAR}" to="${OLA_PASO}" dur=".65s" calcMode="spline" keyTimes="0;1" keySplines=".65 0 .35 1" fill="freeze"/></path>`
    : `<path d="${OLA_ENTRAR}"/>`;
  const titulo = paso
    ? `<h1>Revise su WhatsApp</h1><p>Le mandamos un código de 6 números al WhatsApp que termina en ${esc(paso.final)}.</p>`
    : `<h1>Bienvenido de nuevo</h1><p>Siga donde se quedó.</p>`;
  return `<!doctype html><html lang="es"${paso ? ' class="paso"' : ""}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex">
<title>Entrar · Panel ${esc(marca)}</title><meta name="theme-color" content="${paso ? "#4A5BFF" : "#111827"}">${logo ? `<link rel="icon" href="${esc(logo)}">` : ""}
<script>(function(h){h.className+=" js";${paso ? "" : `try{if(!sessionStorage.getItem("cd_splash")&&!matchMedia("(prefers-reduced-motion: reduce)").matches){h.className+=" sp";sessionStorage.setItem("cd_splash","1")}}catch(e){}`}})(document.documentElement)</script>
<style>
@font-face{font-family:"Hanken Grotesk";font-weight:400 800;font-display:swap;src:url(/panel/fuentes/hanken.woff2) format("woff2")}
@font-face{font-family:"Plex Mono";font-weight:400;font-display:swap;src:url(/panel/fuentes/plex-mono.woff2) format("woff2")}
:root{--navy:#111827;--azul:#4A5BFF;--azul-claro:#A9B4FF;--borde:#E2E8F0;--gris:#94A3B8;--tx:#0F172A;--tx2:#334155;--tx3:#64748B;--red:#E5484D;--red-tx:#B42318;--red-bg:#FEF3F2;--ok:#16A34A;--out:cubic-bezier(.23,1,.32,1);--io:cubic-bezier(.65,0,.35,1);color-scheme:light}
*{box-sizing:border-box}
body{margin:0;min-height:100svh;background:#fff;color:var(--tx);font:450 15px/1.5 "Hanken Grotesk",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;-webkit-tap-highlight-color:transparent}
.sr-l{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

.splash{display:none}
.sp .splash{display:grid;place-items:center;position:fixed;inset:0;z-index:20;background:var(--azul);cursor:pointer;animation:sp-fuera .55s var(--io) 1.6s forwards}
.splash.ya{animation:sp-fuera .35s var(--io) forwards}
.sp-in{display:flex;align-items:center}
.sp-logo{width:76px;height:76px;flex:none;border-radius:50%;background:rgba(255,255,255,.14);display:grid;place-items:center;animation:sp-logo .62s cubic-bezier(.34,1.56,.64,1) both}
.sp-logo svg{width:40px;height:46px;fill:#fff}
.sp-txt{max-width:0;overflow:hidden;animation:sp-abre .62s var(--io) .55s forwards}
.sp-txt b{display:block;padding-left:16px;font-size:46px;font-weight:750;letter-spacing:-.035em;color:#fff;white-space:nowrap;opacity:0;transform:translateX(-16px);animation:sp-b .5s var(--out) .78s forwards}
@keyframes sp-logo{from{opacity:0;transform:scale(.5)}}
@keyframes sp-abre{to{max-width:280px}}
@keyframes sp-b{to{opacity:1;transform:none}}
@keyframes sp-fuera{to{opacity:0;visibility:hidden;transform:scale(1.04)}}

.top{position:relative;background:var(--navy);color:#fff;min-height:clamp(270px,35svh,360px);padding:calc(env(safe-area-inset-top) + 20px) 24px 76px;display:flex;overflow:hidden}
.paso .top{background:var(--azul)}
.js.paso .top{animation:a-azul .65s var(--io) both}
@keyframes a-azul{from{background:var(--navy)}}
.anillos{position:absolute;top:-70px;right:-90px;width:330px;height:330px;pointer-events:none;color:rgba(255,255,255,.09)}
.top-in{position:relative;width:min(420px,100%);margin:0 auto;display:flex;flex-direction:column}
.marca{display:flex;align-items:center;gap:12px}
.sello{width:40px;height:40px;border-radius:12px;overflow:hidden;flex:none;background:#fff;display:grid;place-items:center;box-shadow:0 0 0 1px rgba(255,255,255,.18)}
.sello img{width:100%;height:100%;object-fit:cover}.sello i{font-style:normal;font-weight:800;font-size:18px;color:#fff;background:var(--m);width:100%;height:100%;display:grid;place-items:center}
.marca b{display:block;font-size:16px;font-weight:700;letter-spacing:-.01em;line-height:1.25}.marca small{display:block;color:var(--gris);font-size:12.5px}
.paso .marca small{color:#DDE1FF}
.titulo{margin-top:auto;padding-top:40px}
.titulo h1{margin:0 0 6px;font-size:32px;font-weight:750;letter-spacing:-.035em;line-height:1.1;text-wrap:balance}
.titulo p{margin:0;color:#CBD5E1;font-size:15px;text-wrap:pretty}.titulo p b{color:#fff;font-weight:600;font-variant-numeric:tabular-nums}
.paso .titulo p{color:#DDE1FF}
.js .titulo h1{animation:sube .5s var(--out) both}.js .titulo p{animation:sube .5s var(--out) .07s both}
.js.sp .titulo h1{animation-delay:1.75s}.js.sp .titulo p{animation-delay:1.82s}
@keyframes sube{from{opacity:0;transform:translateY(14px)}}
.ola{position:absolute;left:0;bottom:-1px;width:100%;height:64px;display:block;fill:#fff}

main{width:min(420px,100%);margin:0 auto;padding:6px 24px calc(env(safe-area-inset-bottom) + 28px)}
.js main{animation:entra .45s var(--out) .08s both}.js.sp main{animation-delay:1.8s}
@keyframes entra{from{opacity:0;transform:translateY(10px)}}
form{display:grid;gap:14px}
.fila{position:relative;display:block}
.fila .ic{position:absolute;left:16px;top:18px;color:var(--gris);pointer-events:none;transition:color .15s ease-out}
.fila:focus-within .ic{color:var(--azul)}
input{width:100%;min-width:0;height:56px;border-radius:15px;border:1.2px solid var(--borde);background:#fff;color:var(--tx);padding:0 16px 0 48px;font:inherit;font-size:16px;font-weight:500;transition:border-color .15s ease-out,box-shadow .15s ease-out}
input::placeholder{color:var(--gris);font-weight:400}
@media (hover:hover){input:hover{border-color:#CBD5E1}}
input:focus{outline:none;border-color:var(--azul);box-shadow:0 0 0 4px rgba(74,91,255,.14)}
form.mal .fila input{border-color:var(--red)}
.fila.clave label{display:block}.fila.clave input{padding-right:54px}
.ver{position:absolute;right:6px;top:6px;width:44px;height:44px;border:0;border-radius:11px;background:none;color:var(--gris);display:grid;place-items:center;cursor:pointer;transition:color .15s ease-out,transform .12s var(--out)}
.ver:active{transform:scale(.9)}.ver .b{display:none}.ver[aria-pressed=true] .a{display:none}.ver[aria-pressed=true] .b{display:block}
@media (hover:hover){.ver:hover{color:var(--tx2)}}
html:not(.js) .ver{display:none}
details.olvido{justify-self:end;text-align:right;margin:-4px 0 2px}
details.olvido summary{list-style:none;cursor:pointer;color:var(--azul);font-size:14px;font-weight:600;padding:4px 2px}
details.olvido summary::-webkit-details-marker{display:none}
details.olvido p{margin:4px 0 0;color:var(--tx3);font-size:13.5px;max-width:300px}
button.ir{position:relative;height:56px;border:0;border-radius:16px;background:var(--azul);color:#fff;font:inherit;font-size:16px;font-weight:700;cursor:pointer;transition:transform .16s var(--out),background-color .15s ease-out,opacity .2s ease-out}
@media (hover:hover){button.ir:hover{background:#3F50F5}}
button.ir:active{transform:scale(.97)}
button.ir[aria-disabled=true]{opacity:.45;cursor:default}button.ir[aria-disabled=true]:active{transform:none}
button.ir .giro{display:none;width:19px;height:19px;border-radius:50%;border:2.3px solid rgba(255,255,255,.35);border-top-color:#fff;animation:gira .6s linear infinite}
button.ir.va{pointer-events:none}button.ir.va .giro{display:inline-block}
button.ir span{display:inline-flex;align-items:center;justify-content:center;gap:10px}
@keyframes gira{to{transform:rotate(1turn)}}
.err{display:flex;gap:10px;align-items:flex-start;background:var(--red-bg);color:var(--red-tx);border-radius:14px;padding:12px 14px;font-size:14px;line-height:1.4}
.err svg{flex:none;margin-top:1px}
.js .err{animation:sacude .38s var(--out)}
@keyframes sacude{0%,100%{transform:none}20%{transform:translateX(-6px)}45%{transform:translateX(5px)}70%{transform:translateX(-3px)}88%{transform:translateX(1px)}}
.ok{background:#F0FDF4;color:#15803D;border-radius:14px;padding:12px 14px;font-size:14px}
.vence{margin:0;color:var(--tx3);font-size:14px}
small.pie{display:block;text-align:center;color:var(--tx3);margin-top:22px;font-size:14px}small.pie a{color:var(--azul);text-decoration:none;font-weight:700}small.pie a:hover{text-decoration:underline}
input.codigo{height:64px;padding:0 16px;font:400 28px "Plex Mono",ui-monospace,monospace;letter-spacing:.45em;text-align:center}
.otp{position:relative}
.cajas{display:none}
.js .cajas{display:flex;gap:8px;pointer-events:none}
.js .otp input.codigo{position:absolute;inset:0;width:100%;height:100%;opacity:0;font-size:16px;letter-spacing:0;color:transparent;caret-color:transparent;z-index:1}
.cajas i{position:relative;flex:1 1 0;min-width:0;height:62px;border-radius:14px;background:#fff;box-shadow:inset 0 0 0 1.2px var(--borde);display:grid;place-items:center;font:400 27px "Plex Mono",ui-monospace,monospace;font-style:normal;color:var(--tx);font-variant-numeric:tabular-nums;transition:box-shadow .15s ease-out}
.cajas i.mitad{margin-right:8px}
.cajas i.lleno{box-shadow:inset 0 0 0 1.2px #CBD5E1}
.cajas i b{display:block;font-weight:400;animation:pop .18s var(--out)}
@keyframes pop{from{opacity:0;transform:translateY(5px) scale(.85)}}
.otp.foco .cajas i.aqui{box-shadow:inset 0 0 0 1.6px var(--azul),0 0 0 4px rgba(74,91,255,.14)}
.otp.foco .cajas i.aqui:empty::after{content:"";width:2px;height:26px;border-radius:1px;background:var(--azul);animation:cursor 1s steps(1) infinite}
@keyframes cursor{50%{opacity:0}}
.otp.mal .cajas i{box-shadow:inset 0 0 0 1.6px var(--red)}
.js .otp.mal .cajas{animation:sacude .38s var(--out)}
.otp.bien .cajas i{box-shadow:inset 0 0 0 1.6px var(--ok);color:var(--ok);transition-delay:calc(var(--k)*30ms)}
label.si{display:flex;align-items:center;gap:10px;font-size:14px;font-weight:500;color:var(--tx2)}label.si input{flex:none;width:20px;height:20px;margin:0;padding:0;accent-color:var(--azul);box-shadow:none}
.o{display:flex;align-items:center;gap:14px;color:var(--tx3);font-size:13px;font-weight:500;margin:6px 0 2px}.o::before,.o::after{content:"";flex:1;height:1px;background:var(--borde)}
a.g{height:54px;display:flex;align-items:center;justify-content:center;gap:10px;border-radius:14px;border:1.2px solid var(--borde);color:var(--tx);text-decoration:none;font-weight:600;background:#fff;transition:background-color .15s ease-out,transform .16s var(--out)}
@media (hover:hover){a.g:hover{background:#F8FAFC}}a.g:active{transform:scale(.97)}
.hecho{display:flex;align-items:center;justify-content:center;gap:7px;margin-top:34px;color:var(--gris);font-size:12.5px}
.hecho svg{width:12px;height:14px;fill:currentColor}
:focus-visible{outline:2px solid var(--azul);outline-offset:2px}
@media (max-width:360px){.titulo h1{font-size:28px}.cajas{gap:6px}.cajas i{height:54px;font-size:23px}.cajas i.mitad{margin-right:4px}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition-duration:0s!important}}
</style></head><body>
${paso ? "" : `<div class="splash" aria-hidden="true"><div class="sp-in"><span class="sp-logo">${simbolo()}</span><span class="sp-txt"><b>Clientia</b></span></div></div>`}
<header class="top">
<svg class="anillos" viewBox="0 0 330 330" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><circle cx="165" cy="165" r="100"/><circle cx="125" cy="165" r="100"/><circle cx="165" cy="165" r="160" opacity=".6"/></svg>
<div class="top-in">
<div class="marca"><span class="sello">${sello}</span><div><b>${esc(marca)}</b><small>Panel del dueño</small></div></div>
<div class="titulo">${titulo}</div>
</div>
<svg class="ola" viewBox="0 0 400 80" preserveAspectRatio="none" aria-hidden="true">${ola}</svg>
</header>
<main>
${paso ? `<form method="post" action="/panel/codigo" autocomplete="off" id="f-cod">
${alerta}
<p class="vence">Escríbalo aquí. Vence en ${MIN_CODIGO} minutos.</p>
<label for="codigo" class="sr-l">Código</label>
<div class="otp${error ? " mal" : ""}"><input class="codigo" id="codigo" name="codigo" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required autofocus aria-describedby="cod-ayuda"><div class="cajas" aria-hidden="true">${[0, 1, 2, 3, 4, 5].map(k => `<i style="--k:${k}"></i>`).join("")}</div></div>
<label class="si"><input type="checkbox" name="recordar" value="1" checked>Recordar este teléfono ${DIAS_EQUIPO} días</label>
<button type="submit" class="ir" data-va="Confirmando…"><span><i class="giro"></i><em style="font-style:normal">Confirmar</em></span></button>
<span id="cod-ayuda" hidden>Escriba los 6 números del código</span>
</form>
<small class="pie">¿No le llegó? <a href="/panel/entrar">Volver a entrar</a></small>` : `<form method="post" action="/panel/entrar" autocomplete="on"${error ? ' class="mal"' : ""}>
${alerta}${aviso ? `<div class="ok" role="status">${esc(aviso)}</div>` : ""}
<label class="fila"><span class="sr-l">Correo</span>${icCorreo}<input name="correo" type="email" placeholder="Correo" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false" required${correo ? "" : " autofocus"} value="${esc(correo)}"></label>
<span class="fila clave"><label><span class="sr-l">Contraseña</span>${icCandado}<input name="clave" type="password" placeholder="Contraseña" autocomplete="current-password" required minlength="1"${correo ? " autofocus" : ""}></label>${ojo}</span>
<details class="olvido"><summary>¿Olvidó su contraseña?</summary><p>Pídale al dueño del panel que se la cambie.</p></details>
<button type="submit" class="ir" data-va="Entrando…"><span><i class="giro"></i><em style="font-style:normal">Entrar</em></span></button>
${google ? `<div class="o"><span>o siga con</span></div><a class="g" href="/panel/google"><svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>Entrar con Google</a>` : ""}
</form>`}
<div class="hecho">${simbolo()}<span>Hecho por Clientia</span></div>
</main>
<script>
(function(){
  var sp=document.querySelector(".splash");
  if(sp){ var quitar=function(){ if(sp.parentNode) sp.parentNode.removeChild(sp); }; sp.addEventListener("click",function(){ sp.classList.add("ya"); setTimeout(quitar,360); }); setTimeout(quitar,2300); }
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
  if(ver) ver.addEventListener("click",function(){ var i=ver.parentNode.querySelector("input"), s=i.type==="password"; i.type=s?"text":"password"; ver.setAttribute("aria-pressed",s); ver.setAttribute("aria-label",s?"Ocultar contraseña":"Mostrar contraseña"); i.focus(); });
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
