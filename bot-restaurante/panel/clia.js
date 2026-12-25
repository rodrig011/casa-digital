// Clia, la asistente del panel (servidor: clia.js). Pone un botón en la barra de arriba y abre una ventana
// de chat: a la derecha en la compu, desde abajo en el celular. Usa los colores del panel (variables CSS).
// La conversación vive en sessionStorage: se borra al cerrar la pestaña.
(() => {
  if (window.__clia) return; window.__clia = true;
  const NOMBRE = "Clia", KEY = "clia-chat-v1";
  const SUGERENCIAS = ["¿Cuánto vendí hoy?", "¿Qué fue lo más pedido esta semana?", "¿Cómo marco un producto agotado?", "¿Cómo pauso los pedidos por WhatsApp?"];
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // just enough formatting: **bold**, *bold*, line breaks (the text is escaped first)
  const fmt = s => esc(s).replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s.,;:!?)]|$)/g, "$1<b>$2</b>");

  const css = document.createElement("style");
  css.textContent = `
.clia-btn{display:inline-flex;align-items:center;gap:7px;height:38px;padding:0 14px 0 11px;border-radius:999px;border:0;background:var(--card);color:var(--tx);box-shadow:var(--sh);font:600 13.5px var(--sans);white-space:nowrap;transition:transform .16s ease-out,background-color .16s}
.clia-btn:active{transform:scale(.97)}
.clia-btn .clia-m{width:20px;height:20px;border-radius:7px;display:grid;place-items:center;background:var(--brand);color:#fff;font:800 11.5px var(--sans);letter-spacing:-.02em}
@media (hover:hover) and (pointer:fine){.clia-btn:hover{background:var(--card2)}}
.clia-velo{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.45);opacity:0;pointer-events:none;transition:opacity .2s ease-out}
.clia-velo.on{opacity:1;pointer-events:auto}
.clia{position:fixed;top:0;right:0;bottom:0;width:min(420px,100%);z-index:51;background:var(--bg);border-left:1px solid var(--line);box-shadow:-20px 0 60px rgba(0,0,0,.35);display:flex;flex-direction:column;transform:translateX(100%);visibility:hidden;transition:transform .26s cubic-bezier(.32,.72,0,1),visibility 0s .26s}
.clia.on{transform:none;visibility:visible;transition:transform .26s cubic-bezier(.32,.72,0,1)}
.clia-h{display:flex;align-items:center;gap:12px;padding:16px 16px 14px 20px;border-bottom:1px solid var(--line)}
.clia-h .clia-m{width:34px;height:34px;border-radius:11px;display:grid;place-items:center;background:var(--brand);color:#fff;font:800 16px var(--sans);flex:none}
.clia-h b{display:block;font-size:15px;line-height:1.2}.clia-h small{display:block;color:var(--tx3);font-size:12px;margin-top:2px}
.clia-x{margin-left:auto;width:36px;height:36px;border-radius:10px;border:0;background:none;color:var(--tx2);display:grid;place-items:center}
@media (hover:hover) and (pointer:fine){.clia-x:hover{background:var(--hover);color:var(--tx)}}
.clia-log{flex:1;overflow-y:auto;padding:18px 16px 8px;display:flex;flex-direction:column;gap:10px;overscroll-behavior:contain}
.clia-b{max-width:88%;padding:10px 13px;border-radius:14px;font-size:14px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
.clia-b.yo{align-self:flex-end;background:var(--brand);color:#fff;border-bottom-right-radius:5px}
.clia-b.ella{align-self:flex-start;background:var(--card);color:var(--tx);box-shadow:var(--sh);border-bottom-left-radius:5px}
.clia-b.err{align-self:flex-start;background:var(--red-bg);color:var(--red)}
.clia-b b{font-weight:700}
.clia-hola{padding:6px 4px 2px;color:var(--tx2);font-size:14px;line-height:1.55}
.clia-hola p{margin:0 0 12px}
.clia-sug{display:flex;flex-wrap:wrap;gap:8px}
.clia-sug button{border:0;background:var(--card);box-shadow:var(--sh);color:var(--tx);border-radius:999px;padding:8px 12px;font:500 13px var(--sans);text-align:left}
@media (hover:hover) and (pointer:fine){.clia-sug button:hover{background:var(--card2)}}
.clia-dots{display:inline-flex;gap:4px;align-items:center;height:20px}
.clia-dots i{width:6px;height:6px;border-radius:50%;background:var(--tx3);animation:clia-d 1.1s ease-in-out infinite}
.clia-dots i:nth-child(2){animation-delay:.15s}.clia-dots i:nth-child(3){animation-delay:.3s}
@keyframes clia-d{0%,80%,100%{opacity:.3;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}
.clia-f{display:flex;gap:8px;align-items:flex-end;padding:10px 12px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--line);background:var(--bg)}
.clia-f textarea{flex:1;resize:none;min-height:44px;max-height:132px;padding:11px 13px;border-radius:12px;border:1px solid var(--line2);background:var(--in);color:var(--tx);font:16px/1.4 var(--sans)}
.clia-f textarea:focus{outline:2px solid var(--brand);outline-offset:-1px;border-color:transparent}
.clia-f button{height:44px;padding:0 16px;border-radius:12px;border:0;background:var(--brand);color:#fff;font:600 14px var(--sans);flex:none}
.clia-f button:disabled{opacity:.5}
.clia-pie{padding:0 16px 6px;color:var(--tx3);font-size:11.5px;text-align:center}
@media (max-width:900px){
  .clia-btn{width:38px;padding:0;justify-content:center}.clia-btn .clia-t{display:none}.clia-btn .clia-m{width:24px;height:24px;font-size:13px}
  .clia{top:auto;left:0;width:100%;height:88svh;border-left:0;border-radius:22px 22px 0 0;box-shadow:0 -20px 60px rgba(0,0,0,.45),0 0 0 1px var(--line2);transform:translateY(100%)}
  .clia-h{padding-top:20px}
  .clia-h::before{content:"";position:absolute;top:8px;left:50%;width:38px;height:4px;margin-left:-19px;border-radius:4px;background:var(--line2)}
}
@media (prefers-reduced-motion:reduce){.clia,.clia.on,.clia-velo{transition:none}.clia-dots i{animation:none;opacity:.6}}`;
  document.head.appendChild(css);

  let chat = [];
  try { chat = JSON.parse(sessionStorage.getItem(KEY) || "[]"); } catch {}
  let quedan = null, enviando = false, activa = true;
  const guardar = () => { try { sessionStorage.setItem(KEY, JSON.stringify(chat.slice(-30))); } catch {} };

  const btn = document.createElement("button");
  btn.className = "clia-btn"; btn.type = "button";
  btn.setAttribute("aria-label", `Preguntarle a ${NOMBRE}, la asistente del panel`);
  btn.innerHTML = `<span class="clia-m" aria-hidden="true">C</span><span class="clia-t">Preguntar a ${NOMBRE}</span>`;
  const tema = document.getElementById("tema");
  if (tema && tema.parentNode) tema.parentNode.insertBefore(btn, tema); else document.body.appendChild(btn);

  const velo = document.createElement("div"); velo.className = "clia-velo";
  const caja = document.createElement("aside");
  caja.className = "clia"; caja.setAttribute("role", "dialog"); caja.setAttribute("aria-modal", "true"); caja.setAttribute("aria-label", NOMBRE);
  caja.innerHTML = `<div class="clia-h"><span class="clia-m" aria-hidden="true">C</span><div><b>${NOMBRE}</b><small>Solo consulta, no cambia nada</small></div><button class="clia-x" type="button" aria-label="Cerrar"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
<div class="clia-log" aria-live="polite"></div>
<div class="clia-pie"></div>
<form class="clia-f"><textarea rows="1" maxlength="1000" placeholder="Escriba su pregunta…" aria-label="Su pregunta"></textarea><button type="submit">Enviar</button></form>`;
  document.body.append(velo, caja);
  const log = caja.querySelector(".clia-log"), ta = caja.querySelector("textarea"), enviar = caja.querySelector(".clia-f button"), pie = caja.querySelector(".clia-pie");

  function pintar() {
    const hola = !chat.length ? `<div class="clia-hola"><p>Hola, soy ${NOMBRE}. Le explico cómo usar el panel y le busco datos de su negocio: ventas, pedidos, el menú o cómo está configurado el bot.</p><div class="clia-sug">${SUGERENCIAS.map(s => `<button type="button">${esc(s)}</button>`).join("")}</div></div>` : "";
    log.innerHTML = hola + chat.map(m => `<div class="clia-b ${m.rol === "yo" ? "yo" : m.error ? "err" : "ella"}">${m.rol === "yo" ? esc(m.texto) : fmt(m.texto)}</div>`).join("")
      + (enviando ? `<div class="clia-b ella" aria-label="${NOMBRE} está escribiendo"><span class="clia-dots"><i></i><i></i><i></i></span></div>` : "");
    log.querySelectorAll(".clia-sug button").forEach(b => b.onclick = () => preguntar(b.textContent));
    log.scrollTop = log.scrollHeight;
    pie.textContent = !activa ? `${NOMBRE} no está activa en este panel.` : quedan != null ? (quedan > 0 ? `Le quedan ${quedan} preguntas hoy.` : "Ya no le quedan preguntas hoy. Vuelve mañana.") : "";
    enviar.disabled = enviando || !activa || quedan === 0;
  }

  async function estado() {
    try { const r = await fetch("/api/clia", { cache: "no-store" }); if (!r.ok) return; const d = await r.json(); activa = !!d.activo; quedan = d.activo ? d.quedan : null; } catch {}
    pintar();
  }

  async function preguntar(texto) {
    texto = String(texto || "").trim();
    if (!texto || enviando || !activa) return;
    const historial = chat.filter(m => !m.error).slice(-10).map(({ rol, texto }) => ({ rol, texto }));
    chat.push({ rol: "yo", texto }); enviando = true; ta.value = ""; ajustar(); pintar();
    try {
      const r = await fetch("/api/clia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pregunta: texto, historial }) });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) { chat.push({ rol: "clia", texto: "Su sesión se cerró. Vuelva a entrar al panel.", error: true }); }
      else if (!r.ok || !d.respuesta) chat.push({ rol: "clia", texto: d.error || "No pude contestar ahora. Vuelva a intentar.", error: true });
      else chat.push({ rol: "clia", texto: d.respuesta });
      if (d.quedan != null) quedan = d.quedan;
    } catch { chat.push({ rol: "clia", texto: "Sin conexión. Revise el internet y vuelva a intentar.", error: true }); }
    enviando = false; guardar(); pintar();
  }

  const ajustar = () => { ta.style.height = "auto"; ta.style.height = Math.min(132, ta.scrollHeight) + "px"; };
  ta.addEventListener("input", ajustar);
  ta.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); preguntar(ta.value); } });
  caja.querySelector("form").onsubmit = e => { e.preventDefault(); preguntar(ta.value); };

  let antes = null;
  function abrir() {
    antes = document.activeElement;
    velo.classList.add("on"); caja.classList.add("on"); pintar(); estado();
    if (matchMedia("(min-width:901px)").matches) setTimeout(() => ta.focus(), 60);
  }
  function cerrar() { velo.classList.remove("on"); caja.classList.remove("on"); if (antes && antes.focus) antes.focus(); }
  btn.onclick = abrir;
  velo.onclick = cerrar;
  caja.querySelector(".clia-x").onclick = cerrar;
  document.addEventListener("keydown", e => { if (e.key === "Escape" && caja.classList.contains("on")) cerrar(); });
  window.abrirClia = abrir;
})();
