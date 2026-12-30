// Pruebas sin Twilio ni internet: npm test   (VERBOSE=1 npm test imprime las conversaciones)
// 1) el motor recorre los flujos principales, 2) el webhook de WhatsApp con un Twilio simulado,
// 3) el panel (entrar, cambiar estado, aviso de "listo" al cliente), 4) el modo IA con un Claude simulado.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const twilio = require("twilio");
const { cargarNegocio, preparar, cuenta } = require("./negocio");
const { createEngine, toText } = require("./engine");
const { createApp } = require("./server");
const { createStore } = require("./store");
const { createIA, MODELO } = require("./ia");
const { hashClave } = require("./auth");

const NOW = new Date("2026-10-17T12:00:00-06:00");
const VERBOSE = !!process.env.VERBOSE;
const N = cargarNegocio("negocios/ejemplo.json");
// Con Sabor a Pueblo's file as the tests know it: products paused until a date ("pausaHasta") are back on
const leerCSP = () => { const c = JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/con-sabor-a-pueblo.json"), "utf8")); for (const m of c.menu) for (const it of m.items) delete it.pausaHasta; if (c.cupos) delete c.cupos.sinVenta; return c; };
const E = createEngine(N);

function run(titulo, ...xs) {
  if (VERBOSE) console.log(`\n===== ${titulo} =====`);
  let st = null;
  for (const x of xs) {
    const r = E.handle(st, x, NOW); st = r.state;
    if (VERBOSE) { console.log(">> " + x); r.messages.forEach(m => console.log(toText(m))); }
  }
  return st;
}

test("moneda: quetzales en Guatemala, dólares en El Salvador, lempiras si no dice", () => {
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/ejemplo.json"), "utf8"));
  assert.equal(N.L(1250), "L 1,250"); assert.equal(N.pais, "Honduras");
  const gt = preparar({ ...base, moneda: "GTQ" });
  assert.equal(gt.L(45), "Q45"); assert.equal(gt.pais, "Guatemala");
  const sv = preparar({ ...base, moneda: "USD" });
  assert.equal(sv.L(3.5), "$3.50"); assert.equal(sv.pais, "El Salvador");
  const E2 = createEngine(sv), hola = E2.handle(null, "hola", NOW);
  const menu = E2.handle(hola.state, "1", NOW).messages.map(toText).join("\n");
  assert.match(menu, /\$\d+\.\d\d/);
  assert.doesNotMatch(menu, /L \d/);
  assert.throws(() => preparar({ ...base, moneda: "EUR" }), /moneda desconocida/);
});

test("sucursal dicha como la dice la gente: «en San Pedro» es San Pedro Sula y «tegus» es Tegucigalpa", () => {
  const c = leerCSP();
  const C = preparar({ ...c, sucursales: [...c.sucursales, { id: "sps", nombre: "San Pedro Sula" }] });
  assert.equal(C.sucursalEn("quiero 2 cerditos a domicilio en San Pedro").id, "sps");
  assert.equal(C.sucursalEn("para Tegus porfa").id, "tegucigalpa");
  assert.equal(C.sucursalEn("en SPS").id, "sps");
  assert.equal(C.sucursalEn("hola, buenas"), null);
  assert.equal(C.sucursal("san pedro").id, "sps");
});

test("negocio: el archivo de ejemplo es válido y un archivo incompleto se rechaza", () => {
  assert.equal(N.items.length, 5);
  assert.equal(N.item("combo de 3 piezas").id, "c3");
  assert.equal(N.item("el familiar").id, "fam");
  assert.equal(N.item("un combo"), null, "ambiguo: no adivina");
  assert.equal(N.item("pizza"), null);
  assert.throws(() => preparar({ nombre: "X", sucursales: [], menu: [] }), /sucursal/);
  // every file in negocios/ must load
  for (const f of fs.readdirSync(path.join(__dirname, "negocios")).filter(f => f.endsWith(".json"))) assert.ok(cargarNegocio("negocios/" + f).items.length, f);
});

test("motor: pedido, sucursales, domicilio y persona", () => {
  const a = run("Pedido paso a paso", "hola", "2", "1", "1 x2, 4", "1", "2", "María López");
  assert.equal(a.lead.n, "PED-1001");
  assert.equal(a.lead.total, 275);
  assert.equal(a.lead.sucursal, "Centro");
  assert.equal(a.lead.hora, "En 30 minutos");
  assert.deepEqual(a.lead.lineas.map(l => [l.id, l.cantidad]), [["c2", 2], ["papas", 1]]);

  const b = run("Con sus palabras", "buenas", "quiero 2 combos de 3 piezas y unas papas grandes", "Zona Norte", "confirmar", "Otra hora", "6:30 pm", "soy Carlos");
  assert.equal(b.lead.total, 345); assert.equal(b.lead.sucursal, "Zona Norte"); assert.equal(b.lead.nombre, "Carlos"); assert.equal(b.lead.hora, "6:30 pm");

  // several products and quantities in one sentence, without commas
  const carrito = (...xs) => cuenta(N, run("Una frase", "hola", "Ver el menú y precios", ...xs, "Centro").data.carrito).lineas.map(l => [l.id, l.cantidad]);
  assert.deepEqual(carrito("quiero el combo 1 con 4 papas"), [["c2", 1], ["papas", 4]]);
  assert.deepEqual(carrito("el familiar con 2 refrescos"), [["fam", 1], ["ref", 2]]);
  assert.deepEqual(carrito("quiero 2 combo 1 y 1 refresco"), [["c2", 2], ["ref", 1]]);
  assert.deepEqual(carrito("quiero un combo 3 piezas con 2 refrescos de 2 litros"), [["c3", 1], ["ref", 2]]);
  assert.deepEqual(carrito("dos combos de 3 piezas"), [["c3", 2]]);
  assert.deepEqual(carrito("1 x2, 4"), [["c2", 2], ["papas", 1]]);
  assert.deepEqual(carrito("quiero 3 combos de numero 1 quiero 3 papas y 2 refrescos"), [["c2", 3], ["papas", 3], ["ref", 2]]);
  assert.deepEqual(carrito("dame 3 combos del 1 dame 1 refresco"), [["c2", 3], ["ref", 1]]);

  const c = run("Agregar y empezar de nuevo", "hola", "pedir para recoger", "centro", "5", "Agregar algo más", "papas x3", "Empezar de nuevo", "3", "1", "1", "Ana");
  assert.deepEqual(c.lead.lineas.map(l => [l.id, l.cantidad]), [["fam", 1]]);

  const d = run("Menú y luego pedido", "hola", "cuánto cuesta el combo familiar", "1", "2", "fam", "1", "1", "Luis");
  assert.equal(d.lead.sucursal, "Zona Norte"); assert.equal(d.lead.total, 420);

  let st = E.handle(null, "hola", NOW).state;
  let r = E.handle(st, "dónde quedan?", NOW);
  assert.match(toText(r.messages[0]), /Dirección de ejemplo, Barrio Centro/);
  assert.match(toText(r.messages[0]), /se lo confirma una persona/, "horario vacío: no se inventa");
  r = E.handle(st, "hacen delivery?", NOW);
  assert.match(toText(r.messages[0]), /no tenemos envío propio[\s\S]*PedidosYa[\s\S]*Bip Bip/);

  const h = run("Persona", "hola", "quiero hablar con el encargado", "zona norte");
  assert.equal(h.handoff, "Zona Norte");

  const x = run("No entiende", "hola", "asdf qwer");
  assert.equal(x.step, "inicio"); assert.equal(x.lead, undefined);
});

// ---------- webhook con Twilio simulado ----------
const TOKEN = "token-de-prueba";
const PUBLIC = "https://bot.restaurante.test";
const CLAVE = "pollo-frito-2026";
async function montar(dir, extra = {}, deps = {}) {
  const sent = [];
  const client = { messages: { create: async m => { sent.push(m); return { sid: "SM" + sent.length }; } } };
  const cfg = {
    port: 0, negocio: "negocios/ejemplo.json", sid: "AC_test", token: TOKEN, sandbox: false, from: "whatsapp:+14155238886", contentSid: "",
    owner: "+504 9999-0000", publicUrl: PUBLIC, skipSignature: false, leadsToken: "secreto", dataDir: dir, ttlHours: 12,
    panelSecret: "s".repeat(40), panelUsuarios: `dueno@restaurante.hn|Dueño|${await hashClave(CLAVE)}`, ...extra,
  };
  const negocio = deps.negocio || preparar({ ...JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/ejemplo.json"), "utf8")) });
  if (negocio.sucursales[1]) negocio.sucursales[1].whatsapp = "+504 8888-1111";
  const app = createApp(cfg, { client, now: () => NOW, log: () => {}, negocio, ...deps });
  return new Promise(ok => { const srv = app.listen(0, () => ok({ app, srv, sent, base: `http://127.0.0.1:${srv.address().port}` })); });
}
async function post(ctx, ruta, params, { firmar = true } = {}) {
  const body = new URLSearchParams(params).toString();
  const headers = { "Content-Type": "application/x-www-form-urlencoded" };
  if (firmar) headers["X-Twilio-Signature"] = twilio.getExpectedTwilioSignature(TOKEN, PUBLIC + ruta, params);
  const r = await fetch(ctx.base + ruta, { method: "POST", headers, body });
  return { status: r.status, xml: await r.text() };
}
const textoDe = xml => xml.replace(/<[^>]+>/g, "\n").replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
async function entrar(ctx) {
  const r = await fetch(ctx.base + "/panel/entrar", { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ correo: "dueno@restaurante.hn", clave: CLAVE }) });
  assert.equal(r.status, 303);
  return r.headers.get("set-cookie").split(";")[0];
}

test("webhook: pedido completo por WhatsApp, aviso al dueño y a la sucursal, cocina lo marca listo y el cliente recibe el aviso", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const ctx = await montar(dir);
  try {
    const cliente = "whatsapp:+50498765432";
    let ultimo;
    for (const Body of ["Hola, buenas tardes", "2", "Zona Norte", "2 x2, 5", "Confirmar pedido", "Lo antes posible", "María López"]) {
      ultimo = await post(ctx, "/whatsapp", { From: cliente, Body, NumMedia: "0" });
      assert.equal(ultimo.status, 200);
      assert.equal((ultimo.xml.match(/<Message>/g) || []).length, 1, "un solo mensaje por turno");
      if (VERBOSE) console.log(">> " + Body + "\n" + textoDe(ultimo.xml).trim());
    }
    assert.match(textoDe(ultimo.xml), /Listo, María/);
    assert.match(textoDe(ultimo.xml), /PED-1001/);
    assert.match(textoDe(ultimo.xml), /Total: L 355/);
    await ctx.app.locals.idle();

    // owner + the branch's own WhatsApp
    assert.deepEqual(ctx.sent.map(m => m.to).sort(), ["whatsapp:+50488881111", "whatsapp:+50499990000"]);
    assert.match(ctx.sent[0].body, /Nuevo pedido PED-1001 · Zona Norte/);
    assert.match(ctx.sent[0].body, /María López · \+50498765432/);
    assert.match(ctx.sent[0].body, /2 × Combo 3 piezas · L 300/);
    assert.match(ctx.sent[0].body, /Total L 355/);

    const disco = JSON.parse(fs.readFileSync(path.join(dir, "pedidos.json"), "utf8"));
    assert.equal(disco.length, 1); assert.equal(disco[0].estado, "nuevo"); assert.equal(disco[0].tel, "+50498765432");

    // the API needs a session or the token
    assert.equal((await fetch(ctx.base + "/api/pedidos")).status, 401);
    assert.equal((await fetch(ctx.base + "/api/negocio")).status, 401);
    assert.equal((await fetch(ctx.base + "/api/pedidos", { headers: { Authorization: "Bearer secreto" } })).status, 200);
    assert.equal((await fetch(ctx.base + "/api/pedidos/PED-1001/estado", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"estado":"listo"}' })).status, 401);

    const cookie = await entrar(ctx);
    const neg = await (await fetch(ctx.base + "/api/negocio", { headers: { Cookie: cookie } })).json();
    assert.equal(neg.nombre, "Pollo de Ejemplo"); assert.equal(neg.menu.length, 5); assert.equal(neg.usuario, "Dueño");
    const pan = await fetch(ctx.base + "/panel", { headers: { Cookie: cookie } });
    assert.equal(pan.status, 200); assert.match(await pan.text(), /Pantalla para la cocina/);

    const estado = (e, extra = {}) => fetch(ctx.base + "/api/pedidos/PED-1001/estado", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie, ...extra }, body: JSON.stringify({ estado: e }) });
    assert.equal((await estado("volando")).status, 400);
    assert.equal((await estado("listo", { Origin: "https://malo.example" })).status, 403);
    assert.equal((await estado("cocina")).status, 200);
    await ctx.app.locals.idle();
    assert.equal(ctx.sent.length, 2, "pasar a cocina no le escribe al cliente");
    assert.equal((await estado("listo")).status, 200);
    await ctx.app.locals.idle();
    assert.equal(ctx.sent.length, 3);
    assert.equal(ctx.sent[2].to, cliente);
    assert.match(ctx.sent[2].body, /María, su pedido \*PED-1001\* ya está listo/);
    assert.match(ctx.sent[2].body, /Zona Norte/);
    // marking it ready twice does not message the customer twice
    await estado("cocina"); await estado("listo"); await ctx.app.locals.idle();
    assert.equal(ctx.sent.length, 3);
    const p = (await (await fetch(ctx.base + "/api/pedidos", { headers: { Cookie: cookie } })).json())[0];
    assert.equal(p.estado, "listo"); assert.equal(p.por, "dueno@restaurante.hn");

    // another customer asks for a person: owner is told, the order number keeps counting
    for (const Body of ["hola", "5", "Centro"]) await post(ctx, "/whatsapp", { From: "whatsapp:+50433331111", Body });
    await ctx.app.locals.idle();
    assert.equal(ctx.sent.at(-1).to, "whatsapp:+50499990000");
    assert.match(ctx.sent.at(-1).body, /pidió hablar con una persona · Centro/);

    // the owner asks for what is pending
    const pend = await post(ctx, "/whatsapp", { From: "whatsapp:+50499990000", Body: "pedidos" });
    assert.match(textoDe(pend.xml), /Pendientes/); assert.match(textoDe(pend.xml), /\+50433331111/);
    assert.equal(ctx.app.locals.store.pedidos[1].n, "AS-1002");

    // the owner runs the order from WhatsApp, without the panel
    const dueno = async Body => { const r = textoDe((await post(ctx, "/whatsapp", { From: "whatsapp:+50499990000", Body })).xml); await ctx.app.locals.idle(); return r; };
    assert.match(await dueno("Entregado 1001"), /PED-1001 entregado/);
    assert.equal(ctx.app.locals.store.getPedido("PED-1001").estado, "entregado");
    assert.match(await dueno("listo 1001"), /ya está entregado/);
    assert.match(await dueno("listo 9999"), /No encuentro el pedido 9999/);
    assert.match(await dueno("Listo"), /No tiene pedidos para marcar listos/);
    assert.match(await dueno("cancelar"), /¿Cuál pedido cancela\?/);
  } finally { ctx.srv.close(); }

  // after a restart the orders are still there and numbering continues
  const ctx2 = await montar(dir);
  try {
    const st = ctx2.app.locals.store;
    assert.equal(st.pedidos.length, 2); assert.equal(st.seq, 1002);
  } finally { ctx2.srv.close(); }
});

test("webhook: rechaza peticiones sin firma de Twilio", async () => {
  const ctx = await montar(null);
  try { assert.equal((await post(ctx, "/whatsapp", { From: "whatsapp:+50411112222", Body: "hola" }, { firmar: false })).status, 403); }
  finally { ctx.srv.close(); }
});

test("panel: sin sesión manda a entrar; contraseña mala no entra", async () => {
  const ctx = await montar(null);
  try {
    const sin = await fetch(ctx.base + "/panel", { redirect: "manual" });
    assert.equal(sin.status, 303); assert.equal(sin.headers.get("location"), "/panel/entrar");
    const pag = await (await fetch(ctx.base + "/panel/entrar")).text();
    assert.match(pag, /Pollo de Ejemplo/); assert.ok(!/Steel Works/.test(pag));
    const mal = await fetch(ctx.base + "/panel/entrar", { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ correo: "dueno@restaurante.hn", clave: "otra-clave-mala" }) });
    assert.equal(mal.status, 401);
  } finally { ctx.srv.close(); }
});

test("panel: un correo que no existe recibe el mismo mensaje que una contraseña mala", async () => {
  const ctx = await montar(null);
  const intento = (correo, clave) => fetch(ctx.base + "/panel/entrar", { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ correo, clave }) });
  try {
    const a = await intento("dueno@restaurante.hn", "otra-clave-mala"), b = await intento("nadie@gmail.com", "otra-clave-mala");
    assert.equal(a.status, b.status);
    const err = async r => (await r.text()).match(/class="err"[^>]*>([^<]*)/)[1];
    assert.equal(await err(a), await err(b));
  } finally { ctx.srv.close(); }
});

test("panel: Salir cierra la sesión en el servidor, también después de reiniciar", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-salir-"));
  const ctx = await montar(dir);
  let cookie;
  try {
    cookie = await entrar(ctx);
    assert.equal((await fetch(ctx.base + "/api/pedidos", { headers: { Cookie: cookie } })).status, 200);
    const out = await fetch(ctx.base + "/panel/salir", { redirect: "manual", headers: { Cookie: cookie } });
    assert.equal(out.status, 303); assert.match(out.headers.get("set-cookie"), /Max-Age=0/);
    // someone who kept a copy of the cookie is out too
    assert.equal((await fetch(ctx.base + "/api/pedidos", { headers: { Cookie: cookie } })).status, 401);
    assert.equal((await fetch(ctx.base + "/panel", { redirect: "manual", headers: { Cookie: cookie } })).status, 303);
    // a new login still works
    assert.equal((await fetch(ctx.base + "/panel/yo", { headers: { Cookie: await entrar(ctx) } })).status, 200);
  } finally { ctx.srv.close(); }
  const ctx2 = await montar(dir);
  try { assert.equal((await fetch(ctx2.base + "/panel/yo", { headers: { Cookie: cookie } })).status, 401); } finally { ctx2.srv.close(); }
});

// ---------- modo IA con un cliente de Anthropic simulado ----------
function claudeFalso(guion) {
  const llamadas = [];
  return {
    llamadas, guion,
    messages: {
      create: async (body, opts) => {
        llamadas.push({ body: JSON.parse(JSON.stringify(body)), opts });
        const r = guion.shift();
        if (!r) throw new Error("guion agotado");
        if (r instanceof Error) throw r;
        return { id: "msg_" + llamadas.length, type: "message", role: "assistant", model: body.model, usage: { input_tokens: 10, output_tokens: 10 }, ...r };
      },
    },
  };
}
const usar = (id, name, input) => ({ stop_reason: "tool_use", content: [{ type: "tool_use", id, name, input }] });
const decir = text => ({ stop_reason: "end_turn", content: [{ type: "text", text }] });
const resultado = (llamada, id) => JSON.parse(llamada.body.messages.at(-1).content.find(b => b.type === "tool_result" && b.tool_use_id === id).content);

test("ia: toma el pedido con precios del archivo del negocio, lo guarda y avisa", async () => {
  const claude = claudeFalso([
    usar("t1", "ver_menu", {}),
    decir("Claro. El *Combo 3 piezas* cuesta L 150. ¿Cuántos y en qué sucursal lo recoge?"),
    usar("t2", "crear_pedido", { nombre: "ana Pérez", sucursal: "centro", productos: [{ id: "c3", cantidad: 2, nota: "sin chile" }, { id: "ref", cantidad: 1 }], hora: "7:00 p. m." }),
    decir("✅ Listo, Ana. Su pedido es el *PED-1001*, total L 355. Le avisamos por aquí cuando esté listo."),
  ]);
  const ctx = await montar(null, {}, { ia: createIA({ negocio: N, client: claude }) });
  try {
    const cliente = "whatsapp:+50497776666";
    let r = await post(ctx, "/whatsapp", { From: cliente, Body: "cuánto el combo de 3 piezas?" });
    assert.match(textoDe(r.xml), /L 150/);
    const menu = resultado(claude.llamadas[1], "t1").menu;
    assert.deepEqual(menu.find(m => m.id === "c3"), { id: "c3", nombre: "Combo 3 piezas", categoria: "Combos", descripcion: "3 piezas, papas y refresco", precio: "L 150" });
    r = await post(ctx, "/whatsapp", { From: cliente, Body: "2 sin chile y un refresco, centro, a las 7, Ana Pérez" });
    assert.match(textoDe(r.xml), /PED-1001/);
    const tr = resultado(claude.llamadas[3], "t2");
    assert.equal(tr.numero, "PED-1001"); assert.equal(tr.total, "L 355");
    assert.equal(claude.llamadas[0].body.model, MODELO);
    assert.deepEqual(claude.llamadas[0].body.tools.map(t => t.name), ["ver_menu", "sucursales", "crear_pedido", "comprobante_recibido", "pasar_a_persona"]);
    assert.match(claude.llamadas[0].body.system[0].text, /Pollo de Ejemplo/);
    assert.match(claude.llamadas[0].body.system[0].text, /No tiene envío propio. A domicilio se pide por PedidosYa, Bip Bip/);
    await ctx.app.locals.idle();
    assert.equal(ctx.sent.length, 1);
    assert.match(ctx.sent[0].body, /Nuevo pedido PED-1001 · Centro/);
    assert.match(ctx.sent[0].body, /Ana Pérez/);
    assert.match(ctx.sent[0].body, /2 × Combo 3 piezas \(sin chile\) · L 300/);
    const p = ctx.app.locals.store.pedidos[0];
    assert.equal(p.total, 355); assert.equal(p.hora, "7:00 p. m.");

    // a product id that is not on the menu is refused, never priced
    const c2 = claudeFalso([usar("t3", "crear_pedido", { nombre: "X", sucursal: "centro", productos: [{ id: "pizza", cantidad: 1 }], hora: "ya" }), decir("Ese producto no lo tenemos.")]);
    const r2 = await createIA({ negocio: N, client: c2 }).turn([], "una pizza", NOW, { numero: () => "PED-9" });
    assert.equal(r2.pedido, null); assert.match(resultado(c2.llamadas[1], "t3").error, /pizza/);
  } finally { ctx.srv.close(); }
});

test("ia: si la API falla, contesta el menú de opciones", async () => {
  const logs = [];
  const claude = claudeFalso([new Error("529 overloaded")]);
  const ctx = await montar(null, {}, { ia: createIA({ negocio: N, client: claude }), log: (...a) => logs.push(a.join(" ")) });
  try {
    const r = await post(ctx, "/whatsapp", { From: "whatsapp:+50455556666", Body: "hola" });
    assert.match(textoDe(r.xml), /Gracias por escribirle a \*Pollo de Ejemplo\*/);
    assert.equal(logs.filter(l => /^\[ia\] error/.test(l)).length, 1);
  } finally { ctx.srv.close(); }
});

test("demo de la página: contesta con IA solo a clientiatech.com, no guarda el pedido y frena el abuso", async () => {
  const claude = claudeFalso([usar("d1", "crear_pedido", { nombre: "Ana", sucursal: "centro", productos: [{ id: "c2", cantidad: 3 }], hora: "ya" }), decir("Listo, Ana: pedido *DEMO-1001*.")]);
  const ctx = await montar(null, { demoIA: true, demoOrigenes: ["https://clientiatech.com"], demoPorVisitante: 2, demoPorDia: 10 }, { demoClient: claude });
  const chat = (body, origin = "https://clientiatech.com") => fetch(ctx.base + "/demo/chat", { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body) });
  try {
    assert.equal((await chat({ sesion: "abcdefgh12", texto: "hola" }, "https://otro.com")).status, 403);
    const r = await chat({ sesion: "abcdefgh12", texto: "3 combos del 1 a nombre de Ana" });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("access-control-allow-origin"), "https://clientiatech.com");
    const j = await r.json();
    assert.match(j.reply, /DEMO-1001/);
    assert.equal(j.pedido.total, 345); assert.equal(j.pedido.n, "DEMO-1001");
    assert.equal(ctx.app.locals.store.pedidos.length, 0);
    assert.equal(ctx.sent.length, 0);
    assert.equal((await chat({ sesion: "abcdefgh12", texto: "otra" })).status, 502);   // guion agotado: la página usa el menú
    assert.equal((await chat({ sesion: "abcdefgh12", texto: "otra" })).status, 429);
  } finally { ctx.srv.close(); }
});

// ---------- cobro antes de cocinar y "No vino" ----------
const conCobro = () => preparar({ ...JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/ejemplo.json"), "utf8")), cobro: { desde: 400, faltas: 1, transferencia: "Banco de ejemplo · Cuenta 0000 · A nombre de Pollo de Ejemplo", tarjeta: "https://pagos.example/link?ref={n}&monto={total}" } });

test("motor: pedido grande o de un número que no vino se paga antes; el cliente puede cancelar", () => {
  const NC = conCobro(), EC = createEngine(NC);
  const correr = (ctx, ...xs) => { let st = null, r; for (const x of xs) { r = EC.handle(st, x, NOW, ctx); st = r.state; } return { st, txt: r.messages.map(toText).join("\n") }; };
  const grande = correr({}, "hola", "2", "Centro", "3", "Confirmar pedido", "1", "Ana");
  assert.equal(grande.st.lead.estado, "por_pagar"); assert.equal(grande.st.step, "pago");
  assert.match(grande.txt, /https:\/\/pagos\.example\/link\?ref=PED-1001&monto=420/);
  assert.match(grande.txt, /Banco de ejemplo/); assert.match(grande.txt, /foto del comprobante/);
  assert.ok(!/Listo, Ana/.test(grande.txt));
  let r = EC.handle(grande.st, "ya pagué", NOW);
  assert.match(toText(r.messages[0]), /foto del comprobante/);
  r = EC.handle(r.state, "Cancelar pedido", NOW);
  assert.equal(r.state.cancelar, "PED-1001");

  const chico = correr({}, "hola", "2", "Centro", "1", "Confirmar pedido", "1", "Ana");
  assert.equal(chico.st.lead.estado, undefined); assert.match(chico.txt, /Listo, Ana/);
  const fallo = correr({ faltas: 1 }, "hola", "2", "Centro", "1", "Confirmar pedido", "1", "Ana");
  assert.equal(fallo.st.lead.estado, "por_pagar");
  // without payment details the bot never asks for payment
  const sinDatos = run("Sin cobro", "hola", "2", "Centro", "3", "Confirmar pedido", "1", "Ana");
  assert.equal(sinDatos.lead.estado, undefined);
});

test("webhook: pedido por pagar, comprobante al dueño, pago recibido a cocina, No vino y la próxima vez paga antes", async () => {
  const ctx = await montar(null, {}, { negocio: conCobro() });
  try {
    const cliente = "whatsapp:+50492223333";
    let r;
    for (const Body of ["hola", "2", "Centro", "3", "Confirmar pedido", "Lo antes posible", "Ana"]) r = await post(ctx, "/whatsapp", { From: cliente, Body, NumMedia: "0" });
    assert.match(textoDe(r.xml), /Pedido PED-1001 apartado/);
    await ctx.app.locals.idle();
    const st = ctx.app.locals.store;
    assert.equal(st.pedidos[0].estado, "por_pagar");
    assert.match(ctx.sent[0].body, /Pedido por pagar PED-1001 · Centro/); assert.match(ctx.sent[0].body, /no va a cocina/);

    r = await post(ctx, "/whatsapp", { From: cliente, Body: "", NumMedia: "1", MediaUrl0: "https://api.twilio.com/media/ME1" });
    assert.match(textoDe(r.xml), /Recibimos su comprobante del pedido \*PED-1001\*/);
    await ctx.app.locals.idle();
    assert.match(ctx.sent.at(-1).body, /Comprobante de pago PED-1001/); assert.deepEqual(ctx.sent.at(-1).mediaUrl, ["https://api.twilio.com/media/ME1"]);
    assert.equal(st.pedidos[0].comprobante, true);

    const cookie = await entrar(ctx);
    const estado = (n, e) => fetch(ctx.base + `/api/pedidos/${n}/estado`, { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ estado: e }) });
    assert.equal((await (await fetch(ctx.base + "/api/negocio", { headers: { Cookie: cookie } })).json()).cobro, true);
    const antes = ctx.sent.length;
    assert.equal((await estado("PED-1001", "nuevo")).status, 200);
    await ctx.app.locals.idle();
    assert.equal(ctx.sent.length, antes + 1); assert.equal(ctx.sent.at(-1).to, cliente);
    assert.match(ctx.sent.at(-1).body, /Recibimos su pago del pedido \*PED-1001\*/);
    assert.equal(st.pedidos[0].pagado, true);
    await estado("PED-1001", "listo"); await estado("PED-1001", "no_vino"); await ctx.app.locals.idle();
    assert.equal(st.pedidos[0].estado, "no_vino");

    // the same number orders something small: now it pays first, and the owner is warned
    for (const Body of ["hola", "2", "Centro", "1", "Confirmar pedido", "Lo antes posible"]) r = await post(ctx, "/whatsapp", { From: cliente, Body, NumMedia: "0" });
    await ctx.app.locals.idle();
    assert.equal(st.pedidos[1].estado, "por_pagar"); assert.equal(st.pedidos[1].faltas, 1);
    assert.match(ctx.sent.at(-1).body, /no vino a recoger 1 vez/);
    r = await post(ctx, "/whatsapp", { From: cliente, Body: "1", NumMedia: "0" });   // "1. Cancelar pedido"
    assert.match(textoDe(r.xml), /cancelamos ese pedido/);
    assert.equal(st.pedidos[1].estado, "cancelado"); assert.equal(st.pedidos[1].por, "cliente");

    // a photo with nothing to pay is not taken as a receipt: the bot says it got it and the owner gets a notice (once)
    r = await post(ctx, "/whatsapp", { From: "whatsapp:+50411110000", Body: "", NumMedia: "1", MediaUrl0: "https://api.twilio.com/media/ME2" });
    assert.ok(!/comprobante del pedido/.test(textoDe(r.xml))); assert.match(textoDe(r.xml), /Recibimos su foto/);
    const avisosFoto = st.pedidos.filter(p => p.tipo === "persona" && /foto/.test(p.motivo)).length;
    await post(ctx, "/whatsapp", { From: "whatsapp:+50411110000", Body: "", NumMedia: "1", MediaUrl0: "https://api.twilio.com/media/ME3" });
    assert.equal(avisosFoto, 1); assert.equal(st.pedidos.filter(p => p.tipo === "persona" && /foto/.test(p.motivo)).length, 1);
  } finally { ctx.srv.close(); }
});

test("ia: con cobro, crear_pedido deja el pedido por pagar y devuelve los datos de pago", () => {
  const { ejecutar } = require("./ia");
  const NC = conCobro(), ctx = { numero: () => "PED-7", faltas: 0 };
  const r = ejecutar(NC, "crear_pedido", { nombre: "Ana", sucursal: "centro", productos: [{ id: "fam", cantidad: 1 }], hora: "ya" }, ctx);
  assert.equal(ctx.pedido.estado, "por_pagar"); assert.match(r.cobro, /ref=PED-7&monto=420/); assert.match(r.nota, /NO va a cocina/);
  const ctx2 = { numero: () => "PED-8", faltas: 0 };
  assert.equal(ejecutar(NC, "crear_pedido", { nombre: "Ana", sucursal: "centro", productos: [{ id: "c2", cantidad: 1 }], hora: "ya" }, ctx2).cobro, undefined);
  assert.equal(ctx2.pedido.estado, undefined);
});

// ---------- pago con tarjeta por pasarela (Tilopay simulado) ----------
test("pagos: cliente de Tilopay entra con token, crea un link de un solo uso por pedido y consulta si se pagó", async () => {
  const { createTilopay } = require("./pagos");
  const llamadas = [];
  let pagos = [];
  const fetchFalso = async (url, o = {}) => {
    llamadas.push({ url, ...o, body: o.body ? JSON.parse(o.body) : null });
    const r = url.endsWith("/login") ? { access_token: "jwt1", token_type: "bearer", expires_in: 86400 }
      : url.endsWith("/createLinkPayment") ? { type: "200", message: "Success", url: "https://app.tilopay.com/link/MjMw", id: 77 }
      : { type: "200", message: "Success", detail: { id: 77 }, payments: pagos };
    return { ok: true, status: 200, text: async () => JSON.stringify(r) };
  };
  const t = createTilopay({ usuario: "u", clave: "c", key: "k-1", fetch: fetchFalso });
  const l = await t.crearLink({ n: "PED-1001", total: 420, nombre: "Ana", webhookUrl: "https://bot/pagos/aviso/PED-1001?t=x", volverUrl: "https://bot/pagos/listo/PED-1001?t=x" });
  assert.deepEqual(l, { id: "77", url: "https://app.tilopay.com/link/MjMw" });
  assert.deepEqual(llamadas[0].body, { apiuser: "u", password: "c" });
  const crear = llamadas[1];
  assert.equal(crear.headers.Authorization, "bearer jwt1");
  assert.equal(crear.body.amount, "420.00"); assert.equal(crear.body.currency, "HNL"); assert.equal(crear.body.type, 1);
  assert.equal(crear.body.reference, "PED-1001"); assert.equal(crear.body.key, "k-1"); assert.match(crear.body.webhook_url, /pagos\/aviso\/PED-1001/);
  assert.deepEqual(await t.verificar("77", 420), { pagado: false, monto: 0, pagos: 0 });
  pagos = [{ code: "0", amount: "420.00" }];
  assert.equal((await t.verificar("77", 420)).pagado, false, "rechazado no cuenta");
  pagos = [{ code: "1", amount: "420.00" }];
  assert.equal((await t.verificar("77", 420)).pagado, true);
  assert.match(llamadas.at(-1).url, /getDetailLinkPayment\/77\/k-1$/);
  assert.equal(llamadas.filter(c => c.url.endsWith("/login")).length, 1, "el token se reutiliza");
});

test("webhook: con pasarela cada pedido lleva su link; si el pago sale bien pasa solo a cocina y avisa", async () => {
  let pagado = false, creados = [];
  const pasarela = {
    proveedor: "tilopay",
    crearLink: async a => { creados.push(a); return { id: "L" + creados.length, url: `https://app.tilopay.com/link/${a.n}` }; },
    verificar: async () => ({ pagado, monto: pagado ? 420 : 0 }),
  };
  const ctx = await montar(null, { pagosSecret: "p".repeat(40) }, { negocio: conCobro(), pasarela });
  try {
    const cliente = "whatsapp:+50496665555";
    let r;
    for (const Body of ["hola", "2", "Centro", "3", "Confirmar pedido", "Lo antes posible", "Ana"]) r = await post(ctx, "/whatsapp", { From: cliente, Body, NumMedia: "0" });
    const txt = textoDe(r.xml);
    assert.match(txt, /Con tarjeta:\* https:\/\/app\.tilopay\.com\/link\/PED-1001/);
    assert.match(txt, /entra solo a cocina/); assert.ok(!/LINK_DE_PAGO/.test(txt));
    assert.equal(creados.length, 1); assert.equal(creados[0].total, 420);
    assert.match(creados[0].webhookUrl, /^https:\/\/bot\.restaurante\.test\/pagos\/aviso\/PED-1001\?t=/);
    const st = ctx.app.locals.store;
    assert.equal(st.pedidos[0].pagoLink.id, "L1");
    await ctx.app.locals.idle();
    const ruta = creados[0].webhookUrl.replace(PUBLIC, "");
    const aviso = body => fetch(ctx.base + ruta, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

    // a fake notice without the order's signature is refused; a notice alone never marks it paid
    assert.equal((await fetch(ctx.base + "/pagos/aviso/PED-1001?t=falso", { method: "POST" })).status, 403);
    const antes = ctx.sent.length;
    assert.equal((await aviso({ code: "0", codeDescription: "Fondos insuficientes" })).status, 200);
    await ctx.app.locals.idle();
    assert.equal(st.pedidos[0].estado, "por_pagar");
    assert.equal(ctx.sent.length, antes + 1); assert.equal(ctx.sent.at(-1).to, cliente);
    assert.match(ctx.sent.at(-1).body, /no pasó \(Fondos insuficientes\)/);

    pagado = true;
    await aviso({ code: "1" }); await aviso({ code: "1" });
    await ctx.app.locals.idle();
    const p = st.pedidos[0];
    assert.equal(p.estado, "nuevo"); assert.equal(p.pagado, true); assert.equal(p.metodoPago, "tarjeta"); assert.equal(p.por, "tilopay");
    const nuevos = ctx.sent.slice(antes + 1);
    assert.equal(nuevos.filter(m => m.to === cliente && /Recibimos su pago del pedido \*PED-1001\*/.test(m.body)).length, 1, "un solo aviso aunque lleguen dos");
    assert.ok(nuevos.some(m => m.to === "whatsapp:+50499990000" && /Nuevo pedido PED-1001 · Centro/.test(m.body) && /Pagado con tarjeta/.test(m.body)));

    const vuelta = await fetch(ctx.base + creados[0].volverUrl.replace(PUBLIC, ""));
    assert.equal(vuelta.status, 200); assert.match(await vuelta.text(), /Pago recibido/);
    assert.equal((await fetch(ctx.base + "/pagos/listo/PED-1001?t=malo")).status, 403);
  } finally { ctx.srv.close(); }
});

test("store: los pedidos cerrados de más de 30 días pasan al archivo del mes, sin perder faltas ni numeración", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  let ahora = Date.parse("2026-11-20T15:00:00Z");
  fs.writeFileSync(path.join(dir, "pedidos.json"), JSON.stringify([
    { n: "PED-1001", tel: "+50498765432", fecha: "2026-09-05T18:00:00Z", estado: "entregado" },
    { n: "PED-1002", tel: "+50498765432", fecha: "2026-09-20T18:00:00Z", estado: "no_vino" },
    { n: "PED-1003", tel: "+50411112222", fecha: "2026-10-02T18:00:00Z", estado: "nuevo" },
    { n: "PED-1004", tel: "+50498765432", fecha: "2026-10-03T18:00:00Z", estado: "cancelado" },
    { n: "PED-1005", tel: "+50498765432", fecha: "2026-11-15T18:00:00Z", estado: "no_vino" },
  ]));
  const st2 = createStore(dir, { now: () => ahora });
  assert.equal(st2.faltas("+504 9876-5432"), 2);
  st2.seq = 1006; st2.addPedido({ n: "PED-1006", tel: "+50433334444", fecha: new Date(ahora).toISOString(), estado: "nuevo" });

  const leer = f => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  // still-open order stays even if old; recent ones stay
  assert.deepEqual(leer("pedidos.json").map(p => p.n), ["PED-1003", "PED-1005", "PED-1006"]);
  assert.deepEqual(leer("archivo/pedidos-2026-09.json").map(p => p.n), ["PED-1001", "PED-1002"]);
  assert.deepEqual(leer("archivo/pedidos-2026-10.json").map(p => p.n), ["PED-1004"]);
  assert.equal(st2.faltas("+50498765432"), 2, "la falta archivada sigue contando");

  // a month later everything closed is archived; after a restart numbering and faltas continue
  st2.updatePedido("PED-1003", { estado: "entregado" }); st2.updatePedido("PED-1006", { estado: "entregado" });
  ahora += 40 * 86400e3;
  st2.updatePedido("PED-1005", { visto: true });
  assert.equal(leer("pedidos.json").length, 0);
  assert.deepEqual(leer("archivo/pedidos-2026-10.json").map(p => p.n), ["PED-1004", "PED-1003"]);
  const st3 = createStore(dir, { now: () => ahora });
  assert.equal(st3.seq, 1006);
  assert.equal(st3.faltas("+50498765432"), 2);
});

test("seguridad: cabeceras, https y freno de mensajes por número", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const ctx = await montar(dir, { limiteMensajes: 3 });
  try {
    const r = await fetch(ctx.base + "/panel/entrar");
    assert.match(r.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.equal(r.headers.get("x-powered-by"), null);
    const h = await fetch(ctx.base + "/panel", { redirect: "manual", headers: { "X-Forwarded-Proto": "http" } });
    assert.equal(h.status, 301); assert.match(h.headers.get("location"), /^https:\/\//);
    const s = await fetch(ctx.base + "/", { headers: { "X-Forwarded-Proto": "https" } });
    assert.match(s.headers.get("strict-transport-security"), /max-age=31536000/);

    const de = Body => post(ctx, "/whatsapp", { From: "whatsapp:+50490001111", Body, NumMedia: "0" });
    for (let i = 0; i < 3; i++) assert.match(textoDe((await de("hola")).xml), /\S/);
    assert.match(textoDe((await de("hola")).xml), /muchos mensajes seguidos/);
    assert.doesNotMatch((await de("hola")).xml, /<Message>/, "después del aviso, silencio");
    assert.match(textoDe((await post(ctx, "/whatsapp", { From: "whatsapp:+50490002222", Body: "hola", NumMedia: "0" })).xml), /\S/, "otro número sigue normal");
    assert.match(textoDe((await post(ctx, "/whatsapp", { From: "whatsapp:+50499990000", Body: "pedidos", NumMedia: "0" })).xml), /Pendientes|No hay pedidos/);
  } finally { ctx.srv.close(); }
});

const LC = cargarNegocio("negocios/libbys-cajun.json");
test("motor (Libby's Cajun): a domicilio con dirección, y reservación de mesa con ocasión", () => {
  const E3 = createEngine(LC);
  const correr = xs => { let st = null, ult; for (const x of xs) { const r = E3.handle(st, x, NOW); st = r.state; ult = r.messages.map(toText).join("\n"); if (VERBOSE) console.log(">> " + x + "\n" + ult); } return { st, ult }; };
  const hola = E3.handle(null, "hola", NOW);
  assert.deepEqual(hola.messages.at(-1).buttons, ["Ver el menú y precios", "Hacer un pedido", "Reservar una mesa", "Ubicación y horario", "Pedir a domicilio", "Hablar con una persona"]);

  // delivery: asks pickup or delivery, then the address
  let { st, ult } = correr(["hola", "quiero una mariscada catracha y 2 bebidas", "Confirmar pedido", "A domicilio", "Rio", "Col. Trejo, 5 calle, casa blanca frente a la pulpería", "Carla Mejía"]);
  assert.equal(st.lead.tipo, "pedido"); assert.equal(st.lead.entrega, "domicilio");
  assert.match(st.lead.direccion, /Col. Trejo/); assert.equal(st.lead.total, 1570);
  assert.match(ult, /A domicilio: Col. Trejo/); assert.match(ult, /costo del envío/);
  // pickup keeps asking the hour
  ({ st } = correr(["hola", "2", "1 x1", "Confirmar pedido", "Para recoger", "Lo antes posible", "Ana"]));
  assert.equal(st.lead.entrega, undefined); assert.equal(st.lead.hora, "Lo antes posible");

  // reservation: day, hour, people (in words), occasion, name -> waits for the restaurant
  ({ st, ult } = correr(["hola", "quiero reservar para un cumpleaños", "Otro día", "sábado 14 de noviembre", "7:30 p. m.", "somos seis", "Cumpleaños", "me llamo daniela r."]));
  assert.deepEqual({ tipo: st.lead.tipo, dia: st.lead.dia, hora: st.lead.hora, personas: st.lead.personas, ocasion: st.lead.ocasion, estado: st.lead.estado },
    { tipo: "reservacion", dia: "Sábado 14 de noviembre", hora: "7:30 p. m.", personas: 6, ocasion: "Cumpleaños", estado: "por_confirmar" });
  assert.match(ult, /Reservación RES-1001 recibida, Daniela/); assert.match(ult, /le confirmamos/);
  // a big group is flagged; over the limit goes to a person
  ({ st } = correr(["hola", "3", "Hoy", "8 pm", "15", "Ninguna", "Empresa X"]));
  assert.equal(st.lead.grupo, true); assert.equal(st.lead.ocasion, "");
  ({ st } = correr(["hola", "3", "Mañana", "1 pm", "45"]));
  assert.equal(st.lead, undefined); assert.equal(st.handoff, "San Pedro Sula");
});

test("webhook (Libby's Cajun): la reservación llega al dueño, el panel la confirma y al cliente le llega el aviso", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const ctx = await montar(dir, { negocio: "negocios/libbys-cajun.json" }, { negocio: cargarNegocio("negocios/libbys-cajun.json") });
  try {
    const cliente = "whatsapp:+50495554444";
    for (const Body of ["hola", "3", "Mañana", "8:00 p. m.", "2", "Cena romántica", "Luis Andino"]) await post(ctx, "/whatsapp", { From: cliente, Body });
    await ctx.app.locals.idle();
    assert.equal(ctx.sent.length, 1);
    assert.match(ctx.sent[0].body, /Nueva reservación RES-1001 · San Pedro Sula/);
    assert.match(ctx.sent[0].body, /Mañana, 8:00 p. m./); assert.match(ctx.sent[0].body, /Cena romántica/);
    const pend = await post(ctx, "/whatsapp", { From: "whatsapp:+50499990000", Body: "pendientes" });
    assert.match(textoDe(pend.xml), /RES-1001/);

    const cookie = await entrar(ctx);
    assert.equal((await (await fetch(ctx.base + "/api/negocio", { headers: { Cookie: cookie } })).json()).reservaciones, true);
    const estado = e => fetch(ctx.base + "/api/pedidos/RES-1001/estado", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ estado: e }) });
    assert.equal((await estado("confirmada")).status, 200);
    await ctx.app.locals.idle();
    assert.equal(ctx.sent.length, 2); assert.equal(ctx.sent[1].to, cliente);
    assert.match(ctx.sent[1].body, /Luis, su mesa en \*San Pedro Sula\* queda apartada: Mañana, 8:00 p. m., 2 personas/);
    await estado("confirmada"); await ctx.app.locals.idle();
    assert.equal(ctx.sent.length, 2, "confirmar dos veces no le escribe dos veces");

    // delivery order: the owner sees the address; "listo" tells the customer it is on its way
    for (const Body of ["hola", "2", "1 x1", "Confirmar pedido", "A domicilio", "Col. Jardines del Valle, 3 calle, portón negro", "Marta"]) await post(ctx, "/whatsapp", { From: "whatsapp:+50491112222", Body });
    await ctx.app.locals.idle();
    assert.match(ctx.sent.at(-1).body, /Nuevo pedido PED-1002/); assert.match(ctx.sent.at(-1).body, /A domicilio: Col. Jardines del Valle/);
    await fetch(ctx.base + "/api/pedidos/PED-1002/estado", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: '{"estado":"listo"}' });
    await ctx.app.locals.idle();
    assert.match(ctx.sent.at(-1).body, /Marta, su pedido \*PED-1002\* ya va en camino/);
  } finally { ctx.srv.close(); }
});

test("ia (Libby's Cajun): crear_reservacion pide la mesa sin darla por confirmada; domicilio lleva dirección", () => {
  const { ejecutar, tools, system } = require("./ia");
  assert.ok(tools(LC).some(t => t.name === "crear_reservacion"));
  assert.ok(!tools(N).some(t => t.name === "crear_reservacion"));
  assert.match(system(LC), /Cómo toma una reservación/); assert.doesNotMatch(system(LC), /No prometa envíos/);
  assert.match(system(N), /No prometa envíos, ni reservaciones/);
  const ctx = { numero: (pre = "PED") => pre + "-7" };
  const r = ejecutar(LC, "crear_reservacion", { nombre: "sofía", dia: "viernes", hora: "7 pm", personas: 4, ocasion: "Aniversario" }, ctx);
  assert.equal(r.numero, "RES-7"); assert.match(r.nota, /no está confirmada/);
  assert.equal(ctx.reservacion.estado, "por_confirmar"); assert.equal(ctx.reservacion.nombre, "Sofía");
  assert.match(ejecutar(LC, "crear_reservacion", { nombre: "x", dia: "hoy", hora: "1", personas: 80 }, {}).error, /pasar_a_persona/);
  const c2 = {};
  ejecutar(LC, "crear_pedido", { nombre: "Ana", productos: [{ id: "sopa", cantidad: 1 }], hora: "ya", direccion: "Col. Trejo, casa 5" }, c2);
  assert.equal(c2.pedido.entrega, "domicilio"); assert.equal(c2.pedido.hora, "A domicilio");
});

// ---------- Gambos: cupos por día y tanda ----------
const GB = cargarNegocio("negocios/gambos.json");
GB.avisos = { ...(GB.avisos || {}), noche: { desde: null } };   // the "no paid notices at night" rule has its own test; here the clock must not matter
const GBCUP = JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/gambos.json"), "utf8")).cupos;
const gambosCon = cambios => preparar({ ...JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/gambos.json"), "utf8")), ...cambios });

test("negocio (Gambos): nombres del catálogo, cupos por producto y días que todavía se pueden pedir", () => {
  const { fechasCupos } = require("./negocio");
  assert.equal(GB.item("marea x4").id, "marea4"); assert.equal(GB.item("marea x6").id, "marea6");
  assert.equal(GB.item("la marea de 4").id, "marea4"); assert.equal(GB.item("duo de mar").id, "duo");
  assert.equal(GB.item("marea"), null, "ambiguo: no adivina");
  assert.deepEqual(GB.items.filter(i => i.cupos).map(i => i.cupos), [1, 2, 4, 6]);
  const E4 = createEngine(GB);
  assert.deepEqual(E4.leerPedido("marea x6 x2, una libra de camarones").encontrados, [{ id: "marea6", cantidad: 2 }, { id: "camarones", cantidad: 1 }]);
  // NOW = sábado 17 de octubre al mediodía: el domingo todavía se puede (cierra hoy a las 9 pm), el sábado de hoy no
  assert.deepEqual(fechasCupos(GB, NOW).map(f => f.etiqueta), ["domingo 18 de octubre", "jueves 22 de octubre", "viernes 23 de octubre", "sábado 24 de octubre"]);
  assert.equal(fechasCupos(GB, new Date("2026-10-17T21:30:00-06:00"))[0].etiqueta, "jueves 22 de octubre", "después del cierre ya no entra el domingo");
  assert.throws(() => gambosCon({ cupos: { dias: ["lunes"], tandas: [], porTanda: 5 } }), /cupos.tandas/);
  assert.throws(() => gambosCon({ cupos: { dias: ["feriado"], tandas: ["1"], porTanda: 5 } }), /cupos.dias/);
});

test("motor (Gambos): salsa por combo, día, tanda con cupos, lista de espera y adicionales solos", () => {
  const ocup = {};
  const E4 = createEngine(gambosCon({ cupos: { ...GBCUP, dias: ["domingo", "jueves"], porTanda: 4 } }));
  const correr = xs => { let st = null, ult = ""; for (const x of xs) { const r = E4.handle(st, x, NOW, { ocupados: (f, t) => ocup[f + " " + t] || 0 }); st = r.state; ult = r.messages.map(toText).join("\n"); if (VERBOSE) console.log(">> " + x + "\n" + ult); } return { st, ult }; };

  let { st, ult } = correr(["hola", "quiero un duo de mar y 2 elotes", "Confirmar pedido"]);
  assert.match(ult, /Qué salsa para el \*Duo de Mar \(2px\)\*/); assert.match(ult, /Honey Cajún/);
  ({ st, ult } = correr(["hola", "quiero un duo de mar y 2 elotes", "Confirmar pedido", "honey", "Para recoger"]));
  assert.match(ult, /Para qué día\? Su pedido usa 2 cupos/);
  assert.deepEqual(st.offer, ["Domingo 18 de octubre", "Jueves 22 de octubre", "Lista de espera"]);
  ocup["2026-10-18 12:00 p. m."] = 4; ocup["2026-10-18 2:00 p. m."] = 3;   // 12:00 llena, 2:00 con 1 libre
  ({ st, ult } = correr(["hola", "quiero un duo de mar y 2 elotes", "Confirmar pedido", "honey", "Para recoger", "domingo"]));
  assert.deepEqual(st.offer, ["4:30 p. m. · quedan 4", "6:30 p. m. · quedan 4"]);
  ({ st, ult } = correr(["hola", "quiero un duo de mar y 2 elotes", "Confirmar pedido", "honey", "Para recoger", "domingo", "6:30", "daniela paz"]));
  assert.deepEqual({ cupos: st.lead.cupos, diaFecha: st.lead.diaFecha, tanda: st.lead.tanda, hora: st.lead.hora, estado: st.lead.estado },
    { cupos: 2, diaFecha: "2026-10-18", tanda: "6:30 p. m.", hora: "Domingo 18 de octubre, 6:30 p. m.", estado: undefined });
  assert.equal(st.lead.lineas[0].nota, "Salsa Honey Cajún"); assert.equal(st.lead.total, 1070);
  assert.match(ult, /Domingo 18 de octubre, tanda de 6:30 p\. m\. · 2 cupos apartados/); assert.match(ult, /Recoge en \*Pickup en Colonia Florencia Norte\*/);

  // the batch fills while the customer types the name: it offers the others again
  const a = correr(["hola", "1 x2", "si", "clasica", "Para recoger", "domingo", "4:30"]);
  ocup["2026-10-18 4:30 p. m."] = 3;
  const r = E4.handle(a.st, "Ana", NOW, { ocupados: (f, t) => ocup[f + " " + t] || 0 });
  assert.equal(r.state.lead, undefined); assert.match(toText(r.messages[0]), /se llenó esa tanda/); assert.equal(r.state.step, "tanda");

  // a Marea x6 does not fit anywhere: full days are named, the waiting list takes it, with nothing to pay yet
  ({ st, ult } = correr(["hola", "una marea x6", "si", "lemon", "A domicilio", "Col. Palmira, casa 12 portón negro", "domingo"]));
  assert.match(ult, /ya no tiene 6 cupos libres/); assert.ok(st.offer.includes("Lista de espera"));
  ({ st, ult } = correr(["hola", "una marea x6", "si", "lemon", "A domicilio", "Col. Palmira, casa 12 portón negro", "domingo", "Lista de espera", "Carlos"]));
  assert.equal(st.lead.estado, "en_espera"); assert.equal(st.lead.cupos, 6); assert.equal(st.lead.tanda, undefined);
  assert.match(ult, /lista de espera/); assert.match(ult, /Todavía no tiene que pagar nada/);

  // extras alone go with a combo
  ({ ult } = correr(["hola", "2 elotes", "si"]));
  assert.match(ult, /Los adicionales van con un combo/);
});

test("webhook (Gambos): los pedidos llenan la tanda, el panel ve los cupos y al cancelar avisa a quién está en espera", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const G = gambosCon({ cupos: { ...GBCUP, porTanda: 4 } });
  const ctx = await montar(dir, { negocio: "negocios/gambos.json" }, { negocio: G });
  try {
    const pedir = async (From, xs) => { let r; for (const Body of xs) r = await post(ctx, "/whatsapp", { From, Body }); return textoDe(r.xml); };
    await pedir("whatsapp:+50491110001", ["hola", "marea x4", "si", "honey", "Para recoger", "domingo", "12", "Rosa"]);
    await ctx.app.locals.idle();
    assert.match(ctx.sent.at(-1).body, /Nuevo pedido PED-1001/);
    assert.match(ctx.sent.at(-1).body, /Domingo 18 de octubre · tanda de 12:00 p\. m\. · 4 cupos/);
    assert.match(ctx.sent.at(-1).body, /Marea x4 \(4px\) \(Salsa Honey Cajún\)/);
    // the next customer no longer sees the 12:00 batch
    const t = await pedir("whatsapp:+50491110002", ["hola", "duo de mar", "si", "clasica", "Para recoger", "domingo"]);
    assert.doesNotMatch(t, /12:00/); assert.match(t, /2:00 p\. m\. · quedan 4/);
    // a full weekend for a Marea x6 (6 > 4 per batch) goes to the waiting list
    await pedir("whatsapp:+50491110003", ["hola", "marea x6", "si", "lemon", "Para recoger", "Lista de espera", "Carlos"]);
    await ctx.app.locals.idle();
    assert.match(ctx.sent.at(-1).body, /Lista de espera PED-1002/);

    const cookie = await entrar(ctx);
    const n = await (await fetch(ctx.base + "/api/negocio", { headers: { Cookie: cookie } })).json();
    assert.deepEqual(n.cupos.tandas, G.cupos.tandas); assert.equal(n.cupos.porTanda, 4);
    assert.equal(n.cupos.dias[0].fecha, "2026-10-17"); assert.equal(n.cupos.dias[0].abierto, false); assert.equal(n.cupos.dias[1].abierto, true);
    const antes = ctx.sent.length;
    const r = await fetch(ctx.base + "/api/pedidos/PED-1001/estado", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: '{"estado":"cancelado"}' });
    assert.equal(r.status, 200); await ctx.app.locals.idle();
    assert.equal(ctx.sent.length, antes + 3, "al dueño y al WhatsApp de Gambos, y al cliente");
    const libres = ctx.sent.slice(antes).filter(m => /Se liberaron/.test(m.body));
    assert.equal(libres.length, 2);
    assert.match(libres[0].body, /Se liberaron 4 cupos · domingo 18 de octubre, 12:00 p\. m\./); assert.match(libres[0].body, /Carlos · 6 cupos/);
    const alCliente = ctx.sent.slice(antes).find(m => /canceló su pedido/.test(m.body));
    assert.match(alCliente.body, /canceló su pedido \*PED-1001\*/);
    const t2 = await pedir("whatsapp:+50491110004", ["hola", "duo de mar", "si", "clasica", "Para recoger", "domingo"]);
    assert.match(t2, /12:00 p\. m\. · quedan 4/, "el cupo cancelado vuelve a estar libre");
  } finally { ctx.srv.close(); }
});

test("ia (Gambos): ver_cupos y crear_pedido con día, tanda, salsa en la nota y lista de espera", () => {
  const { ejecutar, tools, system } = require("./ia");
  assert.ok(tools(GB).some(t => t.name === "ver_cupos")); assert.ok(!tools(N).some(t => t.name === "ver_cupos"));
  const crear = tools(GB).find(t => t.name === "crear_pedido").input_schema;
  assert.ok(crear.required.includes("fecha")); assert.deepEqual(crear.properties.tanda.enum, GB.cupos.tandas);
  assert.match(system(GB), /Cómo funcionan los cupos/); assert.match(system(GB), /Clásica Cajún, Honey Cajún, Lemon Pepper/);
  const ocupados = (f, t) => (f === "2026-10-18" && t === "6:30 p. m." ? 11 : 0);
  const base = { numero: () => "PED-9", now: NOW, ocupados };
  const v = ejecutar(GB, "ver_cupos", {}, base);
  assert.equal(v.dias[0].fecha, "2026-10-18"); assert.equal(v.dias[0].tandas.find(x => x.tanda === "6:30 p. m.").libres, 1);
  const prod = [{ id: "duo", cantidad: 1, nota: "Salsa Honey Cajún" }];
  assert.match(ejecutar(GB, "crear_pedido", { nombre: "a", productos: prod, fecha: "2026-10-18", tanda: "6:30 p. m." }, { ...base }).error, /1 cupos libres y el pedido usa 2/);
  assert.match(ejecutar(GB, "crear_pedido", { nombre: "a", productos: prod, fecha: "2026-10-17", tanda: "6:30 p. m." }, { ...base }).error, /ya no se puede pedir/);
  assert.match(ejecutar(GB, "crear_pedido", { nombre: "a", productos: [{ id: "elotes", cantidad: 2 }], fecha: "2026-10-18", tanda: "2:00 p. m." }, { ...base }).error, /adicionales van con un combo/);
  const c = { ...base };
  const ok = ejecutar(GB, "crear_pedido", { nombre: "ana", productos: prod, fecha: "2026-10-18", tanda: "2:00 p. m.", direccion: "Col. Kennedy, casa 4" }, c);
  assert.equal(ok.tanda, "2:00 p. m."); assert.equal(ok.cupos, 2);
  assert.deepEqual({ diaFecha: c.pedido.diaFecha, tanda: c.pedido.tanda, cupos: c.pedido.cupos, hora: c.pedido.hora, entrega: c.pedido.entrega },
    { diaFecha: "2026-10-18", tanda: "2:00 p. m.", cupos: 2, hora: "Domingo 18 de octubre, 2:00 p. m.", entrega: "domicilio" });
  const c2 = { ...base };
  const e = ejecutar(GB, "crear_pedido", { nombre: "luis", productos: [{ id: "marea6", cantidad: 1 }], fecha: "2026-10-18", lista_espera: true }, c2);
  assert.equal(c2.pedido.estado, "en_espera"); assert.match(e.nota, /lista de espera/); assert.equal(c2.pedido.tanda, undefined);
});

// ---------- WhatsApp directo con Meta (Cloud API simulada) ----------
function metaFalsa({ fallaTexto = false } = {}) {
  const calls = [];
  const fetch = async (url, op = {}) => {
    const body = op.body && typeof op.body === "string" ? JSON.parse(op.body) : op.body;
    calls.push({ url, body });
    const ok = j => ({ ok: true, status: 200, json: async () => j, arrayBuffer: async () => new ArrayBuffer(4) });
    if (/\/media$/.test(url)) return ok({ id: "MEDIA-NUEVA" });
    if (/\/MEDIA-CLIENTE$/.test(url)) return ok({ url: "https://lookaside.fbsbx.com/foto", mime_type: "image/jpeg" });
    if (/\/AUDIO-CLIENTE$/.test(url)) return ok({ url: "https://lookaside.fbsbx.com/audio", mime_type: "audio/ogg; codecs=opus" });
    if (/lookaside/.test(url)) return ok({});
    if (fallaTexto && body && body.type === "text") return { ok: false, status: 400, json: async () => ({ error: { message: "Re-engagement message", code: 131047 } }) };
    return ok({ messages: [{ id: "wamid.out" + calls.length }] });
  };
  return { calls, fetch, enviados: () => calls.filter(c => /\/messages$/.test(c.url)).map(c => c.body) };
}
const SECRETO = "app-secret-de-prueba";
test("meta: el dueño desliza el aviso de «hablar con una persona» y contesta; al cliente le llega desde el número del negocio", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M = metaFalsa();
  const ctx = await montar(dir, { owner: "whatsapp:+50499990000", meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v", pausaDuenoMin: 60 } }, { metaFetch: M.fetch, negocio: GB });
  try {
    const CLI = "50495557777";
    await postMeta(ctx, [texto("quiero hablar con una persona", CLI)]);
    const per = ctx.app.locals.store.pedidos.find(p => p.tipo === "persona");
    assert.ok(per, "se creó el aviso"); assert.ok(per.avisoIds && per.avisoIds.length, "se guardó el id del aviso");
    const aviso = M.enviados().find(m => m.to === "50499990000" && JSON.stringify(m).includes("hablar con una persona"));
    assert.match(JSON.stringify(aviso), /Opcional: deslice este aviso/); assert.match(JSON.stringify(aviso), /wa\.me\/50495557777/);
    await postMeta(ctx, [{ ...texto("Hola, soy Ricardo, ¿cuántas libras quiere?", "50499990000"), context: { id: per.avisoIds[0] } }]);
    const al = M.enviados().filter(m => m.to === CLI).at(-1);
    assert.equal(al.text.body, "Hola, soy Ricardo, ¿cuántas libras quiere?");
    assert.match(M.enviados().filter(m => m.to === "50499990000").at(-1).text.body, /Se lo mandamos a \+50495557777/);
    assert.equal(ctx.app.locals.store.getPedido(per.n).estado, "atendido");
    // the bot steps back in that chat for a while
    const antes = M.enviados().filter(m => m.to === CLI).length;
    await postMeta(ctx, [texto("5 libras", CLI)]);
    assert.equal(M.enviados().filter(m => m.to === CLI).length, antes, "el bot no se mete");
  } finally { ctx.srv.close(); }
});

test("ia ve fotos: un comprobante llega a la IA como imagen, el dueño recibe los datos y la sesión no guarda la foto", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M = metaFalsa();
  const N = cargarNegocio("negocios/libbys-cajun.json");
  const claude = claudeFalso([usar("f1", "comprobante_recibido", { monto: "L 800", banco: "BAC", nombre: "Ana López", referencia: "123456" }), decir("Recibimos su comprobante 👍 El dueño lo revisa y le confirma por aquí.")]);
  const ctx = await montar(dir, { meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v" } }, { metaFetch: M.fetch, ia: createIA({ negocio: N, client: claude }), negocio: N });
  try {
    await postMeta(ctx, [{ id: "wamid.foto1", from: "50495550000", type: "image", image: { id: "MEDIA-CLIENTE" } }]);
    const img = claude.llamadas[0].body.messages.at(-1).content.find(b => b.type === "image");
    assert.ok(img, "la foto va a la IA"); assert.equal(img.source.media_type, "image/jpeg");
    assert.match(M.enviados().map(m => m.text && m.text.body).join(" "), /Recibimos su comprobante/);
    const per = ctx.app.locals.store.pedidos.filter(p => p.tipo === "persona");
    assert.equal(per.length, 1); assert.match(per[0].motivo, /comprobante de pago: monto L 800, BAC, a nombre de Ana López, ref\. 123456/);
    assert.ok(M.enviados().some(m => m.type === "image" && m.image && m.image.id), "la foto del comprobante le llega al dueño con el aviso");
    const aviso = M.enviados().find(m => m.type === "interactive" && /Comprobante de pago/.test(JSON.stringify(m)));
    assert.ok(aviso, "el aviso del comprobante trae el botón");
    const num = per[0].n.replace(/\D/g, "");
    assert.match(JSON.stringify(aviso), new RegExp(`OK ${num}`));
    assert.equal(per[0].pago.monto, "L 800");
    // the panel shows the receipt: fetched from Meta on demand, only with a panel session
    assert.equal(per[0].comprobanteFoto, "MEDIA-CLIENTE");
    assert.equal((await fetch(ctx.base + "/api/comprobante/" + per[0].n)).status, 401);
    const foto = await fetch(ctx.base + "/api/comprobante/" + per[0].n, { headers: { Cookie: await entrar(ctx) } });
    assert.equal(foto.status, 200); assert.equal(foto.headers.get("content-type"), "image/jpeg");
    // the owner checked the bank and taps the button: the customer hears the payment arrived, once
    await postMeta(ctx, [boton(`OK ${num}`, "50499990000")]);
    assert.match(M.enviados().map(m => m.text && m.text.body).join(" "), /recibió su pago de L 800\. ¡Muchas gracias!/);
    assert.equal(ctx.app.locals.store.getPedido(per[0].n).pagado, true);
    await postMeta(ctx, [boton(`OK ${num}`, "50499990000")]);
    assert.equal(M.enviados().filter(m => m.text && /recibió su pago/.test(m.text.body)).length, 1);
    const sess = ctx.app.locals.store.getSession("50495550000") || ctx.app.locals.store.getSession("whatsapp:+50495550000");
    assert.ok(!JSON.stringify(sess || {}).includes('"type":"image"'), "la foto no queda en la sesión");
  } finally { ctx.srv.close(); }
});


async function postMeta(ctx, msgs, { firma = true } = {}) {
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { contacts: [{ wa_id: "50495550000", profile: { name: "Rosa" } }], messages: msgs } }] }] });
  const sig = "sha256=" + require("crypto").createHmac("sha256", SECRETO).update(body).digest("hex");
  const r = await fetch(ctx.base + "/meta", { method: "POST", headers: { "Content-Type": "application/json", ...(firma ? { "X-Hub-Signature-256": sig } : {}) }, body });
  await ctx.app.locals.idle();
  return r.status;
}
let wid = 0;
const texto = (body, from = "50495550000") => ({ id: "wamid." + ++wid, from, type: "text", text: { body } });
const boton = (id, from = "50495550000") => ({ id: "wamid." + ++wid, from, type: "interactive", interactive: { type: "list_reply", list_reply: { id, title: "x" } } });

test("meta: verifica el webhook, rechaza firmas malas, contesta con botones y lista, y no repite un mensaje", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M = metaFalsa();
  const ctx = await montar(dir, { meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "verifica-esto", plantilla: "aviso_pedido", idioma: "es" } }, { metaFetch: M.fetch, negocio: GB });
  try {
    assert.equal(await (await fetch(ctx.base + "/meta?hub.mode=subscribe&hub.verify_token=verifica-esto&hub.challenge=777")).text(), "777");
    assert.equal((await fetch(ctx.base + "/meta?hub.mode=subscribe&hub.verify_token=otro&hub.challenge=777")).status, 403);
    assert.equal(await postMeta(ctx, [texto("hola")], { firma: false }), 403);
    assert.equal(M.calls.length, 0);

    const m1 = texto("hola");
    assert.equal(await postMeta(ctx, [m1]), 200);
    let out = M.enviados();
    assert.equal(out.length, 1, "saludo y opciones en UN mensaje (Meta cobra cada uno)"); assert.equal(out[0].to, "50495550000");
    assert.match(out[0].interactive.body.text, /Gambos/);
    assert.equal(out[0].interactive.type, "list", "6 opciones van en lista");
    assert.equal(out[0].interactive.action.sections[0].rows[1].id, "2");
    await postMeta(ctx, [m1]);
    assert.equal(M.enviados().length, 1, "el mismo mensaje dos veces se contesta una vez");
    await postMeta(ctx, [{ id: "wamid.reac", from: "50495550000", type: "reaction", reaction: { message_id: "wamid.x", emoji: "👍" } }]);
    assert.equal(M.enviados().length, 1, "una reacción no se contesta");

    // a full order with taps and words; 3 short options go as real buttons
    for (const m of [boton("2"), texto("un duo de mar")]) await postMeta(ctx, [m]);
    out = M.enviados();
    assert.equal(out.at(-1).interactive.type, "button");
    assert.deepEqual(out.at(-1).interactive.action.buttons.map(b => b.reply.title), ["Confirmar pedido", "Agregar algo más", "Empezar de nuevo"]);
    for (const m of [boton("1"), boton("2"), boton("1"), boton("1"), boton("1"), texto("Rosa Díaz")]) await postMeta(ctx, [m]);
    const p = ctx.app.locals.store.pedidos.at(-1);
    assert.equal(p.n, "PED-1001"); assert.equal(p.tel, "+50495550000"); assert.equal(p.lineas[0].nota, "Salsa Honey Cajún"); assert.equal(p.tanda, "12:00 p. m.");
    // the owner gets the approved template (outside the 24 h a plain text would not arrive)
    const avisos = M.enviados().filter(b => b.type === "template");
    assert.ok(avisos.length >= 1);
    assert.equal(avisos[0].to, "50499990000"); assert.equal(avisos[0].template.name, "aviso_pedido");
    assert.match(avisos[0].template.components[0].parameters[0].text, /Nuevo pedido PED-1001/);
    assert.doesNotMatch(avisos[0].template.components[0].parameters[1].text, /\n/);

    // once the owner wrote to the bot (inside 24 h), the next notice is a normal, readable message
    await postMeta(ctx, [texto("pedidos", "50499990000")]);
    const B = "50495551111";
    for (const m of [texto("hola", B), boton("2", B), texto("un duo de mar", B), boton("1", B), boton("2", B), boton("1", B), boton("1", B), boton("1", B), texto("Luis Paz", B)]) await postMeta(ctx, [m]);
    await ctx.app.locals.idle();
    const alDueno = M.enviados().filter(b => b.to === "50499990000").at(-1);
    assert.equal(alDueno.type, "interactive"); assert.match(alDueno.interactive.body.text, /Nuevo pedido PED-1002/); assert.match(alDueno.interactive.body.text, /\n/);
    assert.deepEqual(alDueno.interactive.action.buttons.map(b => b.reply.id), ["LISTO 1002", "pedidos"], "un toque en vez de escribir");
    // tapping "✅ Listo" comes back with the button's id as the text: the order is marked ready
    await postMeta(ctx, [{ id: "wamid.btn1", from: "50499990000", type: "interactive", interactive: { type: "button_reply", button_reply: { id: "LISTO 1002", title: "✅ Listo" } } }]);
    await ctx.app.locals.idle();
    assert.equal(ctx.app.locals.store.getPedido("PED-1002").estado, "listo");
    assert.match(M.enviados().filter(b => b.to === "50499990000").at(-1).text.body, /PED-1002 listo/);
  } finally { ctx.srv.close(); }
});

test("bienvenida: el aviso del dueño sale antes de la primera respuesta, una vez cada 12 horas, y se cambia desde Configuración", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M = metaFalsa();
  const N = preparar({ ...JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/ejemplo.json"), "utf8")), bienvenida: "HOY no vendemos hasta el SÁBADO" });
  const ctx = await montar(dir, { meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v" } }, { metaFetch: M.fetch, negocio: N });
  try {
    await postMeta(ctx, [texto("hola")]);
    let out = M.enviados();
    assert.equal(out[0].text.body, "HOY no vendemos hasta el SÁBADO");
    assert.equal(out.length, 1, "a un hola solo le llega la bienvenida, sin otro saludo");
    const n = out.length;
    await postMeta(ctx, [texto("hola")]);
    assert.ok(M.enviados().length > n, "después contesta normal");
    assert.ok(M.enviados().slice(n).every(b => !(b.text && /HOY no vendemos/.test(b.text.body))), "no se repite en el mismo día");
    const { aplicarAjustes } = require("./negocio");
    assert.equal(aplicarAjustes(N, { bienvenida: "  Este sábado sí  " }).bienvenida, "Este sábado sí");
  } finally { ctx.srv.close(); }
});

test("bienvenida aparte: primero la respuesta corta y el aviso del dueño como 2.º mensaje; con cuentaPorDueno no sale la cuenta", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M = metaFalsa();
  const N = preparar({ ...JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/ejemplo.json"), "utf8")), bienvenida: "MENÚ LARGO DEL DUEÑO", bienvenidaAparte: true, presentacion: "🤖 Soy el asistente." });
  const ctx = await montar(dir, { meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v" } }, { metaFetch: M.fetch, negocio: N });
  try {
    await postMeta(ctx, [texto("hola")]);
    assert.deepEqual(M.enviados().map(b => b.text && b.text.body), ["🤖 Soy el asistente.\n\nMENÚ LARGO DEL DUEÑO"], "a un hola solo la bienvenida");
    const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
    const M2 = metaFalsa();
    const ctx2 = await montar(dir2, { meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v" } }, { metaFetch: M2.fetch, negocio: N });
    try {
      await postMeta(ctx2, [texto("menu")]);
      const out = M2.enviados();
      assert.ok(out.length >= 2, "dos mensajes");
      assert.match(out[0].text ? out[0].text.body : out[0].interactive.body.text, /^🤖 Soy el asistente\./, "la respuesta (con la presentación) va primero");
      assert.ok(!/MENÚ LARGO/.test(JSON.stringify(out[0])), "el aviso no va pegado a la respuesta");
      assert.equal(out.at(-1).text.body, "MENÚ LARGO DEL DUEÑO", "el aviso va aparte, después");
      const n = out.length;
      await postMeta(ctx2, [texto("menu")]);
      assert.ok(M2.enviados().slice(n).every(b => !/MENÚ LARGO/.test(JSON.stringify(b))), "no se repite en 12 horas");
    } finally { ctx2.srv.close(); }
  } finally { ctx.srv.close(); }
  const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M3 = metaFalsa();
  const ctx3 = await montar(dir3, { meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v" } }, { metaFetch: M3.fetch, negocio: { ...N, bienvenidaAparte: "abajo" } });
  try {
    await postMeta(ctx3, [texto("menu")]);
    const cuerpos = M3.enviados().map(b => JSON.stringify(b));
    assert.equal(cuerpos.filter(c => /MENÚ LARGO/.test(c)).length, 1);
    assert.equal(cuerpos.length, 1, "abajo: nunca un mensaje de más");
    assert.match(cuerpos[0], /Soy el asistente/);
  } finally { ctx3.srv.close(); }
  const { textoCobro } = require("./negocio");
  const C = preparar({ ...JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/ejemplo.json"), "utf8")), dueno: "Ricardo", cuentaPorDueno: true, cobro: { transferencia: "BAC 123456" } });
  const t = textoCobro(C, "PED-1", 500);
  assert.ok(!/123456/.test(t), "no da el número de cuenta");
  assert.match(t, /Ricardo le pasa la cuenta por aquí/);
});

test("bienvenida con IA: aparte = respuesta y luego el aviso (2 mensajes); abajo = un solo mensaje con la respuesta arriba", async () => {
  for (const modo of [true, "abajo"]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
    const M = metaFalsa();
    const N = preparar({ ...JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/ejemplo.json"), "utf8")), bienvenida: "MENÚ LARGO DEL DUEÑO", bienvenidaAparte: modo });
    const claude = claudeFalso([decir("*El Combo 3 piezas vale L 150.*")]);
    const ctx = await montar(dir, { meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v" } }, { metaFetch: M.fetch, ia: createIA({ negocio: N, client: claude }), negocio: N });
    try {
      await postMeta(ctx, [texto("cuanto vale el combo 3")]);
      const t = M.enviados().map(b => b.text.body);
      if (modo === true) assert.deepEqual(t, ["*El Combo 3 piezas vale L 150.*", "MENÚ LARGO DEL DUEÑO"]);
      else assert.deepEqual(t, ["*El Combo 3 piezas vale L 150.*\n\n— — —\nMENÚ LARGO DEL DUEÑO"]);
    } finally { ctx.srv.close(); }
  }
});

test("meta con Dualhook: clave en la dirección, API del proveedor, y el bot se calla cuando el dueño contesta desde su app", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M = metaFalsa();
  const CLAVE = "clave-larga-del-webhook-123";
  const ctx = await montar(dir, { meta: { token: "dh_live_x", phoneId: "1234", appSecret: SECRETO, verifyToken: "v", apiUrl: "https://api.dualhook.com/v25.0/", claveWebhook: CLAVE, pausaDuenoMin: 60 } }, { metaFetch: M.fetch, negocio: GB });
  const post = async (value, q = "") => { const r = await fetch(ctx.base + "/meta" + q, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "x", value }] }] }) }); await ctx.app.locals.idle(); return r.status; };
  try {
    assert.equal(await post({ messages: [texto("hola")] }), 403, "sin firma ni clave no entra");
    assert.equal(await post({ messages: [texto("hola")] }, "?k=otra-clave-que-no-es-la-buena"), 403);
    assert.equal(await post({ messages: [texto("hola")] }, "?k=" + CLAVE), 200);
    assert.ok(M.calls.length > 0 && M.calls.every(c => c.url.startsWith("https://api.dualhook.com/v25.0/1234/")), "manda por la API del proveedor");
    const antes = M.enviados().length;
    // the owner answers Rosa from his WhatsApp Business app
    assert.equal(await post({ message_echoes: [{ from: "50431699031", to: "50495550000", id: "wamid.eco", type: "text", text: { body: "Hola Rosa, ya le atiendo" } }] }, "?k=" + CLAVE), 200);
    await post({ messages: [texto("gracias")] }, "?k=" + CLAVE);
    assert.equal(M.enviados().length, antes, "el bot no se mete en un chat que el dueño está atendiendo");
    await post({ messages: [texto("hola", "50493334444")] }, "?k=" + CLAVE);
    assert.ok(M.enviados().length > antes, "a otros clientes les sigue contestando");
    // the panel shows the chat the owner is answering, and "Devolver al bot" gives it back right away
    const cookie = await entrar(ctx);
    let at = await (await fetch(ctx.base + "/api/atendiendo", { headers: { Cookie: cookie } })).json();
    assert.deepEqual(at.map(a => a.tel), ["+50495550000"]);
    const txt = await (await fetch(ctx.base + "/api/conversaciones", { headers: { Cookie: cookie } })).text();
    assert.match(txt, /Dueño: Hola Rosa, ya le atiendo/); assert.match(txt, /Cliente: gracias/);
    assert.equal((await fetch(ctx.base + "/api/atendiendo", {})).status, 401);
    assert.equal((await fetch(ctx.base + "/api/atendiendo/bot", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: JSON.stringify({ tel: "+50495550000" }) })).status, 200);
    at = await (await fetch(ctx.base + "/api/atendiendo", { headers: { Cookie: cookie } })).json();
    assert.equal(at.length, 0);
    const n2 = M.enviados().length;
    await post({ messages: [texto("quiero un pedido")] }, "?k=" + CLAVE);
    assert.ok(M.enviados().length > n2, "el bot vuelve a contestarle");
    // 0 minutes in Configuración: the bot never steps aside
    const { aplicarAjustes } = require("./negocio");
    assert.equal(aplicarAjustes(ctx.app.locals.negocio || GB, { duenoMin: 0 }).duenoMin, 0);
    assert.throws(() => aplicarAjustes(GB, { duenoMin: 5000 }), /0 a 1440/);
    aplicarAjustes(GB, { duenoMin: "" });
  } finally { ctx.srv.close(); }
});

test("meta: el comprobante se reenvía al dueño como foto, y un aviso viejo de más de 24 h sale con plantilla", async () => {
  const { createMeta } = require("./meta");
  const M = metaFalsa({ fallaTexto: true });
  const meta = createMeta({ token: "t", phoneId: "1234", appSecret: SECRETO, plantilla: "aviso_pedido", fetch: M.fetch, log: () => {} });
  await meta.enviar("whatsapp:+50495550000", "✅ ¡Rosa, su pedido *PED-1* ya está listo!\n\nTotal: L 970.");
  const [t1, t2] = M.enviados();
  assert.equal(t1.type, "text"); assert.equal(t2.type, "template");
  assert.equal(t2.template.components[0].parameters[0].text, "✅ ¡Rosa, su pedido *PED-1* ya está listo!");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M2 = metaFalsa();
  const ctx = await montar(dir, { meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v", plantilla: "", idioma: "es" } }, { metaFetch: M2.fetch, negocio: preparar({ ...JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/ejemplo.json"), "utf8")), cobro: { desde: 0, transferencia: "BAC 123" } }) });
  try {
    for (const m of [texto("hola"), texto("2"), texto("1"), texto("1 x1"), texto("Confirmar pedido"), texto("Lo antes posible"), texto("Rosa")]) await postMeta(ctx, [m]);
    assert.equal(ctx.app.locals.store.pedidos.at(-1).estado, "por_pagar");
    await postMeta(ctx, [{ id: "wamid.foto", from: "50495550000", type: "image", image: { id: "MEDIA-CLIENTE", mime_type: "image/jpeg" } }]);
    const fotos = M2.enviados().filter(b => b.type === "image");
    assert.ok(fotos.length >= 1); assert.equal(fotos[0].image.id, "MEDIA-NUEVA"); assert.equal(fotos[0].to, "50499990000");
    assert.match(M2.enviados().find(b => b.to === "50495550000" && b.type === "text" && /comprobante/.test(b.text.body)).text.body, /Recibimos su comprobante/);
    assert.equal(ctx.app.locals.store.pedidos.at(-1).comprobante, true);
  } finally { ctx.srv.close(); }
});

// ---------- seguridad del panel oficial: datos cifrados, código por WhatsApp y bitácora ----------
// llave de prueba armada aquí para que la revisión de secretos no la confunda con una real
const LLAVE = ["llave", "de", "prueba"].join("-");
test("cifrado: pedidos, conversaciones y usuarios quedan ilegibles en el disco; sin la llave correcta no arranca", async () => {
  const { createCifra } = require("./cifrado");
  const { createUsuarios } = require("./auth");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-cifra-"));
  // a plain file from before encryption is still read, and comes out encrypted on the next write
  fs.writeFileSync(path.join(dir, "pedidos.json"), JSON.stringify([{ n: "PED-1001", estado: "entregado", tipo: "pedido", nombre: "Cliente Viejo", tel: "50433334444", fecha: NOW.toISOString(), total: 100 }]));
  const ctx = await montar(dir, { dataKey: LLAVE });
  try {
    const de = "whatsapp:+50499990001";
    for (const t of ["hola", "1", "1", "1", "2", "1", "1", "María López"]) await post(ctx, "/whatsapp", { From: de, Body: t });
    await ctx.app.locals.idle();
    ctx.app.locals.store.flush();
  } finally { ctx.srv.close(); }
  for (const f of ["pedidos.json", "sessions.json"]) {
    const t = fs.readFileSync(path.join(dir, f), "utf8");
    assert.ok(t.startsWith("cd1:"), f);
    assert.ok(!/María|Cliente Viejo|50499990001/.test(t), f);
  }
  // same key: everything is there
  const ctx2 = await montar(dir, { dataKey: LLAVE });
  try {
    const ps = ctx2.app.locals.store.pedidos;
    assert.ok(ps.some(p => p.nombre === "Cliente Viejo")); assert.ok(ps.some(p => p.nombre === "María López"));
  } finally { ctx2.srv.close(); }
  // wrong key or no key: stops instead of starting with empty data
  await assert.rejects(() => montar(dir, { dataKey: "otra-llave" }), /DATA_KEY no es la correcta/);
  await assert.rejects(() => montar(dir, { dataKey: "" }), /falta DATA_KEY/);
  // on Render, a server with a disk and no key does not start
  await assert.rejects(() => montar(fs.mkdtempSync(path.join(os.tmpdir(), "rest-sin-")), { dataKey: "", exigirCifrado: true }), /Falta DATA_KEY/);
  // usuarios.json too
  const cifra = createCifra(LLAVE), file = path.join(dir, "usuarios.json");
  await createUsuarios({ file, cifra }).agregar("duena@gambos.hn", "Dueña", "camarones-2026", "8932-4789");
  assert.ok(!/duena|scrypt/.test(fs.readFileSync(file, "utf8")));
  assert.equal(createUsuarios({ file, cifra }).get("duena@gambos.hn").whatsapp, "50489324789");
  // a tampered file is refused
  const t = fs.readFileSync(file, "utf8");
  fs.writeFileSync(file, t.slice(0, -6) + (t.at(-6) === "A" ? "B" : "A") + t.slice(-5));
  assert.throws(() => createUsuarios({ file, cifra }).lista(), /alterado/);
});

test("panel: con WhatsApp registrado pide el código, frena códigos malos, recuerda el teléfono y la bitácora lo anota", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-2p-"));
  const codigos = [];
  const ctx = await montar(dir, { dataKey: "llave-2p", panelUsuarios: `duena@gambos.hn|Dueña|${await hashClave(CLAVE)}|89324789` }, { enviarCodigo: async (wa, c) => { codigos.push({ wa, c }); return true; } });
  const form = (ruta, datos, cookie = "") => fetch(ctx.base + ruta, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", ...(cookie ? { Cookie: cookie } : {}) }, body: new URLSearchParams(datos) });
  const galletas = r => r.headers.getSetCookie().map(c => c.split(";")[0]).filter(c => !/=$/.test(c));
  try {
    // password alone is not enough
    const r1 = await form("/panel/entrar", { correo: "duena@gambos.hn", clave: CLAVE });
    assert.equal(r1.status, 200);
    assert.match(await r1.text(), /termina en 4789/);
    assert.equal(codigos.length, 1); assert.equal(codigos[0].wa, "50489324789"); assert.match(codigos[0].c, /^\d{6}$/);
    const paso = galletas(r1).find(c => c.startsWith("cd_paso="));
    assert.ok(paso); assert.ok(!galletas(r1).some(c => c.startsWith("cd_panel=")));
    // the step cookie is not a session
    assert.equal((await fetch(ctx.base + "/api/pedidos", { headers: { Cookie: paso.replace("cd_paso", "cd_panel") } })).status, 401);
    // a wrong code
    const malo = codigos[0].c === "000000" ? "111111" : "000000";
    const r2 = await form("/panel/codigo", { codigo: malo }, paso);
    assert.equal(r2.status, 401); assert.match(await r2.text(), /Ese código no es/);
    // the right one, remembering this phone
    const r3 = await form("/panel/codigo", { codigo: codigos[0].c, recordar: "1" }, paso);
    assert.equal(r3.status, 303); assert.equal(r3.headers.get("location"), "/panel");
    const sesion = galletas(r3).find(c => c.startsWith("cd_panel=")), equipo = galletas(r3).find(c => c.startsWith("cd_equipo="));
    assert.ok(sesion && equipo);
    assert.equal((await fetch(ctx.base + "/panel/yo", { headers: { Cookie: sesion } })).status, 200);
    // the code works once
    assert.equal((await form("/panel/codigo", { codigo: codigos[0].c }, paso)).status, 401);
    // on the remembered phone, the password is enough; on another phone, a new code
    const r4 = await form("/panel/entrar", { correo: "duena@gambos.hn", clave: CLAVE }, equipo);
    assert.equal(r4.status, 303); assert.equal(codigos.length, 1);
    const r5 = await form("/panel/entrar", { correo: "duena@gambos.hn", clave: CLAVE });
    assert.equal(r5.status, 200); assert.equal(codigos.length, 2);
    // five wrong codes end that step
    const paso5 = galletas(r5).find(c => c.startsWith("cd_paso="));
    const otro = codigos[1].c === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) assert.match(await (await form("/panel/codigo", { codigo: otro }, paso5)).text(), /Ese código no es/);
    assert.match(await (await form("/panel/codigo", { codigo: otro }, paso5)).text(), /Demasiados códigos/);
    assert.equal((await form("/panel/codigo", { codigo: codigos[1].c }, paso5)).status, 401);
    // after that many wrong codes this connection is locked for 15 minutes, even with the right password
    const r6 = await form("/panel/entrar", { correo: "duena@gambos.hn", clave: CLAVE });
    assert.equal(r6.status, 429); assert.equal(codigos.length, 2);
    // what the owner sees in Seguridad
    const s = await (await fetch(ctx.base + "/api/seguridad", { headers: { Cookie: sesion } })).json();
    assert.equal(s.cifrado, true); assert.equal(s.dosPasos, true);
    assert.deepEqual(s.usuarios, [{ correo: "duena@gambos.hn", nombre: "Dueña", whatsapp: "•••• 4789" }]);
    const ev = s.eventos.map(e => e.evento);
    for (const e of ["bloqueado", "codigo_malo", "entro", "codigo_enviado"]) assert.ok(ev.includes(e), e);
    assert.equal(s.eventos[0].evento, "bloqueado");
    assert.equal(s.eventos.find(e => e.evento === "entro").como, "equipo recordado");
    assert.equal((await fetch(ctx.base + "/api/seguridad")).status, 401);
    assert.ok(!/duena/.test(fs.readFileSync(path.join(dir, "bitacora.log"), "utf8")));
  } finally { ctx.srv.close(); }
});

// ---------- prueba de punta a punta (1-nov): cancelaciones y mensajes repetidos ----------
test("punta a punta: pedir cancelar avisa a la sucursal del pedido, el panel que cancela le avisa al cliente", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const ctx = await montar(dir);
  try {
    const cliente = "whatsapp:+50496660000";
    for (const Body of ["hola", "2", "Zona Norte", "1", "Confirmar pedido", "Lo antes posible", "Ana"]) await post(ctx, "/whatsapp", { From: cliente, Body });
    // "cancelar mi pedido" used to start a new order (it says "pedido"); now the branch of the order hears it
    const r = await post(ctx, "/whatsapp", { From: cliente, Body: "cancelar mi pedido porfa" });
    assert.match(textoDe(r.xml), /Le avisé a \*Zona Norte\* que quiere cancelar el pedido \*PED-1001\*/);
    await ctx.app.locals.idle();
    const aviso = ctx.sent.filter(m => /Quiere cancelar el pedido PED-1001/.test(m.body));
    assert.deepEqual(aviso.map(m => m.to).sort(), ["whatsapp:+50488881111", "whatsapp:+50499990000"]);
    assert.equal(ctx.app.locals.store.getPedido("PED-1001").estado, "nuevo", "el bot nunca cancela solo");
    // the restaurant cancels in the panel: the customer is told once
    const cookie = await entrar(ctx);
    const cancelar = () => fetch(ctx.base + "/api/pedidos/PED-1001/estado", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: '{"estado":"cancelado"}' });
    await cancelar(); await cancelar(); await ctx.app.locals.idle();
    const alCliente = ctx.sent.filter(m => m.to === cliente && /canceló su pedido/.test(m.body));
    assert.equal(alCliente.length, 1);
    assert.match(alCliente[0].body, /Ana, \*Zona Norte\* canceló su pedido \*PED-1001\*/);
  } finally { ctx.srv.close(); }
});

test("punta a punta: dos mensajes seguidos del mismo cliente se contestan en orden y un «sí» repetido no duplica el pedido", async () => {
  const pedido = { nombre: "Ana", sucursal: "centro", productos: [{ id: "c3", cantidad: 2 }], hora: "7:00 p. m." };
  const lento = claudeFalso([decir("¿Para qué hora?"), decir("Anotado."), usar("a", "crear_pedido", pedido), decir("Listo, PED-1001."), usar("b", "crear_pedido", pedido), decir("Listo.")]);
  const create = lento.messages.create;
  lento.messages.create = async (...a) => { await new Promise(r => setTimeout(r, 40)); return create(...a); };
  const M = metaFalsa();
  const ctx = await montar(null, { meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v" } }, { metaFetch: M.fetch, ia: createIA({ negocio: N, client: lento }) });
  try {
    const firmado = msgs => { const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { messages: msgs } }] }] }); return { body, sig: "sha256=" + require("crypto").createHmac("sha256", SECRETO).update(body).digest("hex") }; };
    const mandar = t => { const { body, sig } = firmado([texto(t, "50496661111")]); return fetch(ctx.base + "/meta", { method: "POST", headers: { "Content-Type": "application/json", "X-Hub-Signature-256": sig }, body }); };
    // Meta gets its 200 at once and the bot answers afterwards: the second message arrives while Claude still answers the first
    await mandar("quiero 2 combos de 3 piezas"); await mandar("en centro");
    await ctx.app.locals.idle();
    // the second call to Claude already sees the first message
    assert.match(JSON.stringify(lento.llamadas[1].body.messages), /quiero 2 combos de 3 piezas/);
    assert.deepEqual(M.enviados().map(m => m.text.body), ["¿Para qué hora?", "Anotado."]);
    await mandar("sí, a las 7, Ana"); await ctx.app.locals.idle();
    await mandar("sí confirmo"); await ctx.app.locals.idle();
    const pedidos = ctx.app.locals.store.pedidos.filter(p => p.tipo === "pedido");
    assert.equal(pedidos.length, 1, "un solo pedido");
    const r = resultado(lento.llamadas[5], "b");
    assert.equal(r.numero, "PED-1001"); assert.equal(r.ya_existia, true);
  } finally { ctx.srv.close(); }
});

test("respaldo: se baja cifrado, se restaura en una carpeta nueva y el bot sigue con los mismos pedidos y numeración", async () => {
  const { comprobar, restaurar } = require("./respaldo");
  const KEY = LLAVE + "-respaldo";
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const ctx = await montar(dir, { dataKey: KEY });
  let r;
  try {
    for (const tel of ["whatsapp:+50497770001", "whatsapp:+50497770002"])
      for (const Body of ["hola", "2", "Centro", "1", "Confirmar pedido", "Lo antes posible", "Ana"]) await post(ctx, "/whatsapp", { From: tel, Body });
    assert.equal((await fetch(ctx.base + "/api/respaldo")).status, 401);
    assert.equal((await fetch(ctx.base + "/api/respaldo", { headers: { Authorization: "Bearer otro" } })).status, 401);
    const res = await fetch(ctx.base + "/api/respaldo", { headers: { Authorization: "Bearer secreto" } });
    assert.equal(res.status, 200);
    const texto = await res.text();
    assert.doesNotMatch(texto, /"Ana\\?"|50497770001/, "los datos van cifrados");   // base64 can spell Ana by chance; the plain JSON would have "Ana" in quotes
    r = JSON.parse(texto);
  } finally { ctx.srv.close(); }
  assert.throws(() => comprobar(r, "otra-llave"), /DATA_KEY no es la correcta/);
  assert.deepEqual(comprobar(r, KEY), { creado: r.creado, pedidos: 2, abiertos: 2, archivados: 0, ultimoNumero: 1002, usuarios: 0 });
  assert.throws(() => restaurar(r, dir, KEY), /no está vacía/, "nunca encima de datos vivos");
  const nuevo = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-")), "datos");
  assert.equal(restaurar(r, nuevo, KEY).pedidos, 2);
  const ctx2 = await montar(nuevo, { dataKey: KEY });
  try {
    const st = ctx2.app.locals.store;
    assert.deepEqual(st.pedidos.map(p => p.n), ["PED-1001", "PED-1002"]); assert.equal(st.pedidos[0].nombre, "Ana");
    for (const Body of ["hola", "2", "Centro", "1", "Confirmar pedido", "Lo antes posible", "Luis"]) await post(ctx2, "/whatsapp", { From: "whatsapp:+50497770003", Body });
    assert.equal(st.pedidos.at(-1).n, "PED-1003", "la numeración sigue");
  } finally { ctx2.srv.close(); }
});

test("panel: el dueño agrega, pausa y quita repartidores con «Guardar y aplicar»; queda guardado y el bot lo usa al instante", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/libbys-cajun.json"), "utf8"));
  const negocio = () => preparar({ ...base, repartidores: [{ id: "carlos", nombre: "Carlos", whatsapp: "9111-0001", sucursal: "sps" }] });
  let ctx = await montar(dir, { negocio: "negocios/libbys-cajun.json" }, { negocio: negocio() });
  const di = async (From, Body) => { const r = textoDe((await post(ctx, "/whatsapp", { From, Body })).xml); await ctx.app.locals.idle(); return r; };
  const guardar = (cookie, repartidores, extra = {}) => fetch(ctx.base + "/api/repartidores", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie, ...extra }, body: JSON.stringify({ repartidores }) });
  try {
    assert.equal((await guardar("", [])).status, 401, "sin sesión no se puede");
    let cookie = await entrar(ctx);
    assert.equal((await guardar(cookie, [], { Origin: "https://otro.sitio" })).status, 403);
    let r = await guardar(cookie, [{ id: "carlos", nombre: "Carlos", whatsapp: "9111-0001", sucursal: "sps" }, { nombre: "María José", whatsapp: "9111-0009" }]);
    assert.equal(r.status, 200);
    let d = await r.json();
    assert.deepEqual(d.repartidores.map(x => [x.id, x.nombre, x.tel, x.activo]), [["carlos", "Carlos", "50491110001", true], ["maria-jose", "María José", "50491110009", true]]);
    assert.equal((await guardar(cookie, [{ nombre: "Sin número", whatsapp: "12" }])).status, 400);
    assert.equal((await guardar(cookie, [{ nombre: "A", whatsapp: "9111-0001" }, { nombre: "B", whatsapp: "+504 9111-0001" }])).status, 400, "mismo WhatsApp dos veces");
    // Carlos paused: the next delivery goes to María José; she can't be removed while she has it
    await guardar(cookie, [{ id: "carlos", nombre: "Carlos", whatsapp: "9111-0001", sucursal: "sps", activo: false }, { id: "maria-jose", nombre: "María José", whatsapp: "9111-0009" }]);
    for (const Body of ["hola", "2", "1 x1", "Confirmar pedido", "A domicilio", "Col. Trejo, casa 2", "Marta"]) await di("whatsapp:+50491112222", Body);
    const p = (await (await fetch(ctx.base + "/api/pedidos", { headers: { Cookie: cookie } })).json()).find(y => y.n === "PED-1001");
    assert.equal(p.repartidor.nombre, "María José");
    assert.ok(ctx.sent.some(m => m.to === "whatsapp:+50491110009" && /nuevo envío: PED-1001/.test(m.body)), "a la nueva le llega el envío");
    r = await guardar(cookie, [{ id: "carlos", nombre: "Carlos", whatsapp: "9111-0001", sucursal: "sps" }]);
    assert.equal(r.status, 400); assert.match((await r.json()).error, /María José tiene 1 entrega/);
    // saved encrypted-or-not on disk: a restart keeps the panel's team, not the file's
    await new Promise(ok => ctx.srv.close(ok));
    ctx = await montar(dir, { negocio: "negocios/libbys-cajun.json" }, { negocio: negocio() });
    cookie = await entrar(ctx);
    const neg = await (await fetch(ctx.base + "/api/negocio", { headers: { Cookie: cookie } })).json();
    assert.deepEqual(neg.repartidores.map(x => [x.nombre, x.activo]), [["Carlos", false], ["María José", true]]);
  } finally { await new Promise(ok => ctx.srv.close(ok)); }
});

test("panel: el dueño cambia precios, agrega, pausa y quita productos con «Guardar y aplicar»; el bot lo usa al instante y queda guardado", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const negocio = () => cargarNegocio("negocios/libbys-cajun.json");
  let ctx = await montar(dir, { negocio: "negocios/libbys-cajun.json" }, { negocio: negocio() });
  const di = async (From, Body) => { const r = textoDe((await post(ctx, "/whatsapp", { From, Body })).xml); await ctx.app.locals.idle(); return r; };
  const guardar = (cookie, productos, extra = {}) => fetch(ctx.base + "/api/menu", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie, ...extra }, body: JSON.stringify({ productos }) });
  try {
    assert.equal((await guardar("", [])).status, 401, "sin sesión no se puede");
    let cookie = await entrar(ctx);
    assert.equal((await guardar(cookie, [], { Origin: "https://otro.sitio" })).status, 403);
    let neg = await (await fetch(ctx.base + "/api/negocio", { headers: { Cookie: cookie } })).json();
    assert.equal(neg.carta.length, 5);
    const lista = neg.carta.map(({ id, nombre, categoria, precio, sucursales, activo }) => ({ id, nombre, categoria, precio, sucursales, activo }));
    lista[0].precio = 1500;                                   // new price
    lista[1].activo = false;                                  // sold out today
    lista.splice(2, 1);                                       // removed
    lista.push({ nombre: "Camarones al ajillo", categoria: "Platos", precio: "390" });   // new product
    let r = await guardar(cookie, lista);
    assert.equal(r.status, 200);
    let d = await r.json();
    assert.deepEqual(d.menu[0], { id: "catracha", nombre: "Mariscada Catracha Louisiana", categoria: "Mariscadas", precio: 1500 });
    assert.deepEqual(d.menu.find(x => x.id === "camarones-al-ajillo"), { id: "camarones-al-ajillo", nombre: "Camarones al ajillo", categoria: "Platos", precio: 390 });
    assert.ok(!d.menu.some(x => x.id === "cajun" || x.id === "sopa"), "pausado y quitado no se ofrecen");
    assert.ok(d.carta.some(x => x.id === "cajun" && x.activo === false), "el pausado sigue en la carta para volver a prenderlo");
    assert.equal((await guardar(cookie, [{ nombre: "", precio: 5 }])).status, 400);
    assert.equal((await guardar(cookie, [{ nombre: "X", precio: "abc" }])).status, 400);
    assert.equal((await guardar(cookie, [{ nombre: "X", precio: 5, activo: false }])).status, 400, "al menos uno disponible");
    // the bot shows the new menu right away
    const menu = await di("whatsapp:+50491115555", "menu");
    assert.match(menu, /1,500/); assert.match(menu, /Camarones al ajillo/); assert.doesNotMatch(menu, /Mariscos Cajun|Sopa marinera/);
    // a restart keeps the panel's menu, not the file's
    await new Promise(ok => ctx.srv.close(ok));
    ctx = await montar(dir, { negocio: "negocios/libbys-cajun.json" }, { negocio: negocio() });
    cookie = await entrar(ctx);
    neg = await (await fetch(ctx.base + "/api/negocio", { headers: { Cookie: cookie } })).json();
    assert.deepEqual(neg.menu.map(x => x.id), d.menu.map(x => x.id));
    assert.equal(neg.menu[0].precio, 1500);
  } finally { await new Promise(ok => ctx.srv.close(ok)); }
});

test("ubicación: el cliente manda su pin de WhatsApp y le llega al repartidor con el mapa exacto; en la dirección también sirve", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/libbys-cajun.json"), "utf8"));
  const negocio = preparar({ ...base, repartidores: [{ id: "carlos", nombre: "Carlos", whatsapp: "9111-0001", sucursal: "sps" }] });
  const ctx = await montar(dir, { negocio: "negocios/libbys-cajun.json" }, { negocio });
  const CARLOS = "whatsapp:+50491110001", MARTA = "whatsapp:+50491112222", ANA = "whatsapp:+50491114444";
  const a = to => ctx.sent.filter(m => m.to === to).map(m => m.body);
  const di = async (From, Body, extra = {}) => { const r = textoDe((await post(ctx, "/whatsapp", { From, Body, ...extra })).xml); await ctx.app.locals.idle(); return r; };
  try {
    const cookie = await entrar(ctx);
    const pedido = async n => (await (await fetch(ctx.base + "/api/pedidos", { headers: { Cookie: cookie } })).json()).find(y => y.n === n);
    // a pin with no delivery order open: nothing breaks, the menu answers
    assert.ok(await di(ANA, "", { Latitude: "15.5", Longitude: "-88.02" }));
    let fin;
    for (const Body of ["hola", "2", "1 x1", "Confirmar pedido", "A domicilio", "Col. Trejo, 5 calle, casa blanca", "Marta López"]) fin = await di(MARTA, Body);
    assert.match(fin, /mándenos su ubicación: toque el clip/, "después del pedido pide el pin");
    assert.equal((await pedido("PED-1001")).ubicacion, undefined);
    const r = await di(MARTA, "", { Latitude: "15.504700", Longitude: "-88.025000", Address: "Col. Trejo, San Pedro Sula" });
    assert.match(r, /Ya tenemos su ubicación para el pedido \*PED-1001\*; se la pasamos a Carlos/);
    const p = await pedido("PED-1001");
    assert.deepEqual(p.ubicacion, { lat: 15.5047, lng: -88.025, direccion: "Col. Trejo, San Pedro Sula" });
    assert.match(a(CARLOS).at(-1), /mandó su ubicación exacta: https:\/\/maps\.google\.com\/\?q=15\.5047,-88\.025/);
    // the pin instead of writing the address
    for (const Body of ["hola", "2", "1 x1", "Confirmar pedido", "A domicilio"]) fin = await di(ANA, Body);
    assert.match(fin, /¿A qué dirección/);
    fin = await di(ANA, "", { Latitude: "15.51", Longitude: "-88.03", Label: "Casa de Ana" });
    assert.match(fin, /Recibimos su ubicación/); assert.match(fin, /nombre de quién/);
    fin = await di(ANA, "Ana");
    assert.doesNotMatch(fin, /toque el clip/, "ya mandó el pin: no se lo vuelve a pedir");
    const q = await pedido("PED-1002");
    assert.equal(q.direccion, "Casa de Ana"); assert.deepEqual(q.ubicacion, { lat: 15.51, lng: -88.03, nombre: "Casa de Ana" });
    assert.match(a(CARLOS).at(-1), /maps\.google\.com\/\?q=15\.51,-88\.03/, "la ficha del repartidor lleva el mapa exacto");
    // Meta: a location message is parsed and the pin goes out to the driver as a real location
    const { mensajes } = require("./meta");
    const [m] = mensajes({ entry: [{ changes: [{ value: { messages: [{ id: "wamid.1", from: "50491112222", type: "location", location: { latitude: 15.5, longitude: -88.02, name: "Mi casa" } }] } }] }] });
    assert.deepEqual(m.ubic, { lat: 15.5, lng: -88.02, nombre: "Mi casa" }); assert.equal(m.text, "");
  } finally { await new Promise(ok => ctx.srv.close(ok)); }
});

test("ajustes: apagar los envíos por un día deja solo pedidos para recoger, y se vuelven a prender", () => {
  const { ajustesDe, aplicarAjustes } = require("./negocio"), { system } = require("./ia"), { createEngine } = require("./engine");
  const N = preparar(leerCSP());
  assert.equal(ajustesDe(N).envios, true);
  const a = aplicarAjustes(N, { envios: false });
  assert.equal(a.envios, false); assert.equal(a.domicilioPropio, true, "el panel sigue mostrando el interruptor");
  assert.equal(N.domicilio.propio, false);
  assert.match(system(N), /HOY NO HAY ENVÍOS/); assert.doesNotMatch(system(N), /Hace envíos a domicilio/);
  const r = createEngine(N).handle(null, "hacen envíos a domicilio?", new Date("2026-11-28T16:00:00Z"));
  assert.match(r.messages.map(m => m.text).join(" "), /no tenemos envíos/);
  aplicarAjustes(N, { envios: true });
  assert.equal(N.domicilio.propio, true);
});

test("pausa con IA: el bot sigue dando información pero no crea pedidos ni apartados", () => {
  const { aplicarAjustes } = require("./negocio"), { system, ejecutar } = require("./ia");
  const N = preparar(leerCSP());
  assert.doesNotMatch(system(N), /no use crear_pedido/);
  aplicarAjustes(N, { pausa: { activo: true, mensaje: "Hoy no estamos haciendo apartados." } });
  assert.match(system(N), /no use crear_pedido/); assert.match(system(N), /pasar_a_persona/); assert.match(system(N), /Hoy no estamos haciendo apartados/);
  const r = ejecutar(N, "crear_pedido", { productos: [{ id: N.items[0].id, cantidad: 1 }], nombre: "Ana", sucursal: N.sucursales[0].id }, {});
  assert.match(r.error, /pasar_a_persona/); assert.equal(r.aviso, "Hoy no estamos haciendo apartados.");
});

test("menú guardado del panel: la fecha de la pierna y la descripción salen del archivo; nombre y precio del panel", () => {
  const { menuGuardadoCon, aplicarMenu } = require("./negocio");
  const N = preparar(leerCSP());
  const g = JSON.parse(JSON.stringify(N._crudo.menu)), viejo = g.flatMap(c => c.items).find(i => i.id === "pierna");
  Object.assign(viejo, { precio: 330, desc: "vieja", encargo: { fecha: "2026-12-24", hasta: "2026-12-15" } });
  aplicarMenu(N, menuGuardadoCon(N, g));
  const p = N.items.find(i => i.id === "pierna");
  assert.equal(p.encargo.hasta, "2026-12-28"); assert.equal(p.precio, 330); assert.match(p.desc, /HORNEADA/);
});

test("menú guardado en el panel: un producto nuevo del archivo (chiles rellenos) igual aparece", () => {
  const { menuGuardadoCon, aplicarMenu } = require("./negocio");
  const N = preparar(leerCSP());
  const g = JSON.parse(JSON.stringify(N._crudo.menu)).map(c => ({ ...c, items: c.items.filter(i => i.id !== "chiles-rellenos") }));
  aplicarMenu(N, menuGuardadoCon(N, g));
  const ch = N.items.find(i => i.id === "chiles-rellenos");
  assert.ok(ch, "falta el producto nuevo"); assert.equal(ch.precio, 60);
  assert.equal(N.items.filter(i => i.id === "chiles-rellenos").length, 1);
});

test("menú guardado con «conocidos»: lo que el dueño quitó en el panel no vuelve, lo nuevo del archivo sí", () => {
  const { menuGuardadoCon, aplicarMenu } = require("./negocio");
  const N = preparar(leerCSP());
  const sin = id => JSON.parse(JSON.stringify(N._crudo.menu)).map(c => ({ ...c, items: c.items.filter(i => i.id !== id && i.id !== "chiles-rellenos") }));
  aplicarMenu(N, menuGuardadoCon(N, { menu: sin("tortillas"), conocidos: ["cerdito", "chicharron-libra", "chicharron-media", "guacamole", "tortillas", "pierna"] }));
  assert.ok(N.items.find(i => i.id === "chiles-rellenos"), "el nuevo aparece");
  assert.ok(!N.items.find(i => i.id === "tortillas"), "el quitado no vuelve");
});

test("notas con fechas: el aviso de que se canceló la Villa Navideña se quita solo después del 14", () => {
  const { notasVigentes } = require("./ia");
  const N = preparar(leerCSP());
  const en = f => notasVigentes(N, new Date(f + "T18:00:00Z").getTime()).some(t => /Villa Navideña se CANCELÓ/.test(t));
  assert.equal(en("2026-12-09"), true); assert.equal(en("2026-12-14"), true); assert.equal(en("2026-12-15"), false);
  assert.ok(notasVigentes(N, new Date("2026-12-20T18:00:00Z").getTime()).some(t => /31 de diciembre/.test(t)), "las notas sin fecha siguen");
});

test("modo saturado: el bot no anota ni pasa pedidos y manda a la gente al local; nunca dice que el pedido quedó", async () => {
  const { aplicarAjustes, ajustesDe } = require("./negocio"), { system, ejecutar } = require("./ia");
  const N = preparar(leerCSP());
  assert.doesNotMatch(system(N), /SATURADOS/); assert.match(system(N), /Nunca diga ni dé a entender que un pedido quedó anotado/);
  aplicarAjustes(N, { saturado: { activo: true, mensaje: ajustesDe(N).saturado.mensaje } });
  assert.equal(ajustesDe(N).saturado.activo, true);
  assert.match(system(N), /SATURADOS/); assert.match(system(N), /San Pedro Sula o en Tegucigalpa/);
  const r = ejecutar(N, "crear_pedido", { productos: [{ id: N.items[0].id, cantidad: 1 }], nombre: "Ana", sucursal: N.sucursales[0].id }, {});
  assert.match(r.aviso, /^Ahorita estamos saturados/);
  const ctx0 = {}, p = ejecutar(N, "pasar_a_persona", { motivo: "Quiere pedir 2 libras de chicharrón" }, ctx0);
  assert.match(p.aviso, /saturados/); assert.equal(ctx0.persona, undefined);
  // la pierna del 24 y las quejas sí le llegan al dueño aunque esté saturado
  for (const motivo of ["Quiere pedir 5 libras de pierna para el 24", "Queja: el chicharrón llegó frío"]) { const c = {}; assert.equal(ejecutar(N, "pasar_a_persona", { motivo }, c).ok, true); assert.ok(c.persona); }
  assert.match(system(N), /Gracias por decirnos/); assert.match(system(N), /El dueño se llama Ricardo/);
  // pausa: el mensaje por defecto deja claro que no está anotado
  aplicarAjustes(N, { saturado: { activo: false, mensaje: "" }, pausa: { activo: true, mensaje: "" } });
  assert.match(system(N), /todavía no está anotado/); assert.doesNotMatch(system(N), /SATURADOS/);
  // por WhatsApp (sin IA): cualquier pedido recibe el mensaje de saturado y nada se anota; San Pedro tampoco avisa al dueño
  const neg = preparar(leerCSP());
  neg.saturado = { activo: true, mensaje: "Ahorita estamos saturados, llegue al local." };
  const ctx = await montar(null, {}, { negocio: neg });
  try {
    const de = { From: "whatsapp:+50499990011" };
    assert.match(textoDe((await post(ctx, "/whatsapp", { ...de, Body: "quiero 2 libras de chicharrón" })).xml), /Ahorita estamos saturados, llegue al local\./);
    assert.match(textoDe((await post(ctx, "/whatsapp", { ...de, Body: "el 24 están en san pedro?" })).xml), /El 24 de diciembre ya se cerró, también en San Pedro Sula.*8773-1971/s);
    assert.equal(ctx.app.locals.store.pedidos.length, 0);
  } finally { ctx.srv.close(); }
});

test("derivar con extra: si preguntan por San Pedro el 31 o el 24, el bot dice lo que hay ese día y da el número de San Pedro", () => {
  const { derivarPor } = require("./negocio");
  const N = preparar(leerCSP());
  assert.match(derivarPor(N, "el 31 van a estar en SPS?", NOW).mensaje, /^El 31 de diciembre sí hay pierna por encargo en San Pedro Sula también.*Este número es de Tegucigalpa.*8773-1971/);
  assert.doesNotMatch(derivarPor(N, "están en san pedro este sábado?", NOW).mensaje, /31|24/);
  assert.match(derivarPor(N, "la pierna del 24 la venden en SPS?", NOW).mensaje, /^El 24 de diciembre ya se cerró, también en San Pedro Sula/);
  assert.doesNotMatch(derivarPor(N, "la pierna del 24 la venden en SPS?", NOW).mensaje, /sí hay pierna por encargo/);
});

test("panel: Descargar conversaciones baja lo que escribió cada cliente y lo que contestó el bot; sin sesión no", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const ctx = await montar(dir, { negocio: "negocios/libbys-cajun.json" });
  try {
    await post(ctx, "/whatsapp", { From: "whatsapp:+50491115555", Body: "hola" });
    assert.equal((await fetch(ctx.base + "/api/conversaciones")).status, 401);
    const cookie = await entrar(ctx);
    const r = await fetch(ctx.base + "/api/conversaciones", { headers: { Cookie: cookie } });
    assert.match(r.headers.get("content-disposition"), /conversaciones-.*\.txt/);
    const t = await r.text();
    assert.match(t, /=== whatsapp:\+50491115555|=== \+?50491115555/); assert.match(t, /Cliente: hola/); assert.match(t, /Bot: /);
  } finally { ctx.srv.close(); }
});

test("store: el historial guarda cada chat completo aunque la conversación se borre a las 48 h", () => {
  const { createStore } = require("./store");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const st = createStore(dir);
  const s = { convo: [["hola", 1], ["¡Hola!", 0]] }; st.setSession("50491112222", s);
  s.convo = s.convo.concat([["precio pierna", 1], ["L 320 la libra", 0]]); st.setSession("50491112222", s);
  st.addPedido({ n: "AS-1", tipo: "persona", tel: "+50493334444", fecha: "2026-11-21T16:00:00Z", estado: "atendido", convo: [["quiero 5 libras", 1], ["Una persona le escribe", 0]] });
  st.deleteSession("50491112222"); st.flush();
  const st2 = createStore(dir), todo = st2.todo();
  const a = todo.find(c => c.tel === "50491112222"), b = todo.find(c => c.tel === "50493334444");
  assert.deepEqual(a.convo.map(m => m[0]), ["hola", "¡Hola!", "precio pierna", "L 320 la libra"], "sin repetir mensajes");
  assert.equal(b.convo[0][0], "quiero 5 libras");
});

test("panel: Cerrar sin avisar cancela un pedido viejo sin escribirle al cliente", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const ctx = await montar(dir, { negocio: "negocios/libbys-cajun.json" });
  const ANA = "whatsapp:+50491114444";
  try {
    ctx.app.locals.store.addPedido({ n: "PED-1001", tipo: "pedido", estado: "nuevo", tel: "+50491114444", nombre: "Ana", sucursal: "Centro", total: 220, lineas: [], fecha: "2026-11-21T16:00:00Z" });
    const cookie = await entrar(ctx);
    const cerrar = (n, avisar) => fetch(ctx.base + `/api/pedidos/${n}/estado`, { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ estado: "cancelado", avisar }) }).then(x => x.json());
    const r = await cerrar("PED-1001", false); await ctx.app.locals.idle();
    assert.equal(r.estado, "cancelado");
    assert.equal(ctx.sent.filter(m => m.to === ANA).length, 0, "al cliente no le llega nada");
    ctx.app.locals.store.addPedido({ n: "PED-1002", tipo: "pedido", estado: "nuevo", tel: "+50491114444", nombre: "Ana", sucursal: "Centro", total: 220, lineas: [], fecha: "2026-11-21T16:00:00Z" });
    await cerrar("PED-1002"); await ctx.app.locals.idle();
    assert.match(ctx.sent.filter(m => m.to === ANA).map(m => m.body).join(), /canceló su pedido \*PED-1002\*/, "el Cancelar normal sí avisa");
  } finally { ctx.srv.close(); }
});

test("meta: el repartidor recibe botones (Salgo, No puedo, Entregado) y un toque trae el número del pedido", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M = metaFalsa();
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/libbys-cajun.json"), "utf8"));
  const negocio = preparar({ ...base, repartidores: [{ id: "carlos", nombre: "Carlos", whatsapp: "9111-0001", sucursal: "sps" }] });
  const ctx = await montar(dir, { negocio: "negocios/libbys-cajun.json", meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v", plantilla: "", idioma: "es" } }, { metaFetch: M.fetch, negocio });
  const CARLOS = "50491110001";
  const ids = () => { const m = M.enviados().filter(x => x.to === CARLOS).at(-1); return m.type === "interactive" ? m.interactive.action.buttons.map(b => b.reply.id) : null; };
  const toca = id => postMeta(ctx, [{ id: "wamid." + id.replace(/\W/g, ""), from: CARLOS, type: "interactive", interactive: { type: "button_reply", button_reply: { id, title: "x" } } }]);
  try {
    await postMeta(ctx, [texto("hola", CARLOS)]);
    for (const b of ["hola", "2", "1 x1", "Confirmar pedido", "A domicilio", "Col. Trejo, 5 calle, casa blanca", "Marta López"]) await postMeta(ctx, [texto(b, "50491112222")]);
    assert.deepEqual(ids(), ["NO PUEDO 1001"], "al cotizar solo el botón de no puedo; el precio lo escribe");
    await postMeta(ctx, [texto("60", CARLOS)]);
    await postMeta(ctx, [texto("si", "50491112222")]);
    const cookie = await entrar(ctx);
    for (const e of ["cocina", "listo"]) await fetch(ctx.base + "/api/pedidos/PED-1001/estado", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ estado: e }) });
    await ctx.app.locals.idle();
    assert.deepEqual(ids(), ["SALGO 1001", "NO PUEDO 1001"]);
    await toca("SALGO 1001");
    assert.deepEqual(ids(), ["ENTREGADO 1001"], "el botón de entregado lleva el número, no un 1 que se lee como salgo");
    await toca("ENTREGADO 1001");
    assert.match(JSON.stringify(M.enviados().filter(x => x.to === CARLOS).at(-1)), /PED-1001\* quedó entregado/);
  } finally { await new Promise(ok => ctx.srv.close(ok)); }
});

test("meta: el pin del cliente le llega al repartidor como ubicación de WhatsApp", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M = metaFalsa();
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/libbys-cajun.json"), "utf8"));
  const negocio = preparar({ ...base, repartidores: [{ id: "carlos", nombre: "Carlos", whatsapp: "9111-0001", sucursal: "sps" }] });
  const ctx = await montar(dir, { negocio: "negocios/libbys-cajun.json", meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v", plantilla: "", idioma: "es" } }, { metaFetch: M.fetch, negocio });
  try {
    for (const b of ["hola", "2", "1 x1", "Confirmar pedido", "A domicilio", "Col. Trejo, 5 calle, casa blanca", "Marta López"]) await postMeta(ctx, [texto(b, "50491112222")]);
    await postMeta(ctx, [{ id: "wamid.loc", from: "50491112222", type: "location", location: { latitude: 15.5047, longitude: -88.025, address: "Col. Trejo" } }]);
    const aCarlos = M.enviados().filter(x => x.to === "50491110001");
    const loc = aCarlos.find(x => x.type === "location");
    assert.ok(loc, "le llega la ubicación de WhatsApp"); assert.deepEqual(loc.location, { latitude: 15.5047, longitude: -88.025, address: "Col. Trejo" });
    assert.ok(aCarlos.some(x => x.type === "text" && /maps\.google\.com\/\?q=15\.5047,-88\.025/.test(x.text.body)));
    const aMarta = M.enviados().filter(x => x.to === "50491112222");
    assert.match(JSON.stringify(aMarta.at(-1)), /Ya tenemos su ubicación/);
  } finally { await new Promise(ok => ctx.srv.close(ok)); }
});

test("repartidores (Libby's Cajun): el repartidor cotiza el envío, el cliente lo acepta antes de cocina, y luego SALGO / ENTREGADO / NO PUEDO", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/libbys-cajun.json"), "utf8"));
  assert.throws(() => preparar({ ...base, repartidores: [{ id: "a", nombre: "A", whatsapp: "9111-0001", sucursal: "tegus" }] }), /sucursal "tegus" no existe/);
  assert.throws(() => preparar({ ...base, repartidores: [{ id: "a", nombre: "A", whatsapp: "9111-0001" }, { id: "b", nombre: "B", whatsapp: "+504 9111-0001" }] }), /mismo WhatsApp/);
  const negocio = preparar({ ...base, repartidores: [{ id: "carlos", nombre: "Carlos", whatsapp: "9111-0001", sucursal: "sps" }, { id: "jose", nombre: "José", whatsapp: "+504 9111-0002" }] });
  const ctx = await montar(dir, { negocio: "negocios/libbys-cajun.json" }, { negocio });
  const CARLOS = "whatsapp:+50491110001", JOSE = "whatsapp:+50491110002", DUENO = "whatsapp:+50499990000";
  const MARTA = "whatsapp:+50491112222", PEDRO = "whatsapp:+50491113333", ANA = "whatsapp:+50491114444";
  const a = to => ctx.sent.filter(m => m.to === to).map(m => m.body);
  const di = async (From, Body) => { const r = textoDe((await post(ctx, "/whatsapp", { From, Body })).xml); await ctx.app.locals.idle(); return r; };
  try {
    const cookie = await entrar(ctx);
    const neg = await (await fetch(ctx.base + "/api/negocio", { headers: { Cookie: cookie } })).json();
    assert.deepEqual(neg.repartidores.map(r => r.nombre), ["Carlos", "José"]);
    const pedido = async n => (await (await fetch(ctx.base + "/api/pedidos", { headers: { Cookie: cookie } })).json()).find(y => y.n === n);
    const estado = (n, e) => fetch(ctx.base + `/api/pedidos/${n}/estado`, { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ estado: e }) }).then(r => r.json());
    let fin;
    const pedir = async (tel, dirc, nombre) => { for (const Body of ["hola", "2", "1 x1", "Confirmar pedido", "A domicilio", dirc, nombre]) fin = await di(tel, Body); };

    // a delivery order does not go to the kitchen yet: the freest driver is asked the delivery price
    await pedir(MARTA, "Col. Trejo, 5 calle, casa blanca", "Marta López");
    assert.match(fin, /el repartidor le dice por aquí cuánto es el envío/);
    let p = await pedido("PED-1001");
    assert.equal(p.estado, "por_envio"); assert.equal(p.repartidor.nombre, "Carlos");
    const ficha = a(CARLOS).at(-1);
    assert.match(ficha, /Carlos, nuevo envío: PED-1001/); assert.match(ficha, /Col. Trejo/); assert.doesNotMatch(ficha, /maps\/search/, "sin ubicación no se adivina el mapa"); assert.match(ficha, /todavía no mandó su ubicación/); assert.match(ficha, /Conteste solo el precio, por ejemplo \*60\*/);
    assert.ok(!a(DUENO).some(b => /Nuevo pedido PED-1001/.test(b)), "la cocina todavía no lo tiene");
    assert.ok(a(DUENO).some(b => /PED-1001: Carlos cotiza el envío/.test(b)));
    await pedir(PEDRO, "Res. Los Álamos, casa 4", "Pedro");
    assert.equal((await pedido("PED-1002")).repartidor.nombre, "José", "el siguiente va al más libre");
    await pedir(ANA, "Barrio Guamilito, 2 avenida", "Ana");
    assert.equal((await pedido("PED-1003")).repartidor.nombre, "Carlos");

    // Carlos has two to quote: he says which; Marta accepts -> kitchen
    assert.match(await di(CARLOS, "envío 60"), /¿de cuál entrega\?/);
    assert.match(await di(CARLOS, "60"), /¿de cuál entrega\?/, "solo el número también vale");
    assert.match(await di(CARLOS, "son 60 lps 1001"), /Le preguntamos al cliente/);
    assert.match(a(MARTA).at(-1), /el envío de su pedido \*PED-1001\* a Col. Trejo.* cuesta \*L 60\*/s); assert.match(a(MARTA).at(-1), /Conteste \*SÍ\*/);
    assert.match(await di(MARTA, "si"), /PED-1001\* ya va a cocina/);
    assert.equal((await pedido("PED-1001")).estado, "nuevo");
    assert.ok(a(DUENO).some(b => /Nuevo pedido PED-1001/.test(b) && /envío L 60/.test(b)), "ahora sí le llega a la cocina, con el envío");
    assert.match(a(CARLOS).at(-1), /El cliente aceptó el envío de \*PED-1001\*/);

    // Pedro would rather pick it up: José is free again
    await di(JOSE, "envio 80");
    assert.match(await di(PEDRO, "mejor lo recojo"), /lo recoge en \*San Pedro Sula\*/);
    p = await pedido("PED-1002");
    assert.equal(p.estado, "nuevo"); assert.equal(p.entrega, "recoger"); assert.equal(p.repartidor, null);
    assert.match(a(JOSE).at(-1), /mejor pasa a recogerlo/);

    // Carlos can't take Ana's: José quotes it, Ana cancels
    assert.match(await di(CARLOS, "no puedo 1003"), /PED-1003\* se le pasó a José/);
    assert.match(a(JOSE).at(-1), /nuevo envío: PED-1003/);
    await di(JOSE, "envío 50");
    assert.match(await di(ANA, "no, muy caro"), /cancelamos su pedido \*PED-1003\*/);
    assert.equal((await pedido("PED-1003")).estado, "cancelado");
    assert.match(a(JOSE).at(-1), /canceló el pedido/);

    // the kitchen marks it ready: Carlos goes for it, Marta hears who brings it
    assert.match(await di(CARLOS, "salgo"), /todavía no hay ninguna lista/);
    await estado("PED-1001", "cocina"); await estado("PED-1001", "listo"); await ctx.app.locals.idle();
    assert.match(a(CARLOS).at(-1), /PED-1001 ya está listo\* en San Pedro Sula/); assert.match(a(CARLOS).at(-1), /Cobrar L /);
    assert.match(a(MARTA).at(-1), /PED-1001\* ya está listo! Lo lleva \*Carlos\*/);
    let r = await di(CARLOS, "Salgo con el pedido");
    assert.match(r, /Le avisamos al cliente que va en camino/);
    assert.match(a(MARTA).at(-1), /va en camino con \*Carlos\*! Total: L .*con envío de L 60/);
    r = await di(CARLOS, "entregado");
    assert.match(r, /PED-1001\* quedó entregado/);
    assert.match(a(MARTA).at(-1), /fue entregado/);
    assert.ok(a(DUENO).some(b => /PED-1001 entregado por Carlos/.test(b)));
    r = await di(CARLOS, "hola");
    assert.match(r, /No tiene entregas pendientes/); assert.doesNotMatch(r, /menú/i, "a un repartidor no le contesta el bot de pedidos");

    // nobody quotes: the owner sets the price; the panel can pass it to another driver
    await pedir("whatsapp:+50491115555", "Col. Moderna, casa 9", "Luis");
    assert.equal((await pedido("PED-1004")).repartidor.nombre, "Carlos");
    const otro = await fetch(ctx.base + "/api/pedidos/PED-1004/repartidor", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: "{}" }).then(x => x.json());
    assert.equal(otro.repartidor.nombre, "José"); await ctx.app.locals.idle();
    assert.match(a(CARLOS).at(-1), /se le pasó a José/);
    assert.match(await di(DUENO, "envío 70 1004"), /envío de PED-1004 es L 70/);
    assert.match(a("whatsapp:+50491115555").at(-1), /cuesta \*L 70\*/);

    // the customer changes his mind after the price: pickup, the driver hears he no longer takes it, the kitchen gets it
    const cambio = ctx.app.locals.repartos.aRecoger("+50491115555"); await ctx.app.locals.idle();
    assert.equal(cambio.ok, true); assert.equal(cambio.numero, "PED-1004");
    const p4 = await pedido("PED-1004");
    assert.equal(p4.entrega, "recoger"); assert.equal(p4.estado, "nuevo"); assert.equal(p4.repartidor, null); assert.equal(p4.envio, null);
    assert.match(a(JOSE).at(-1), /PED-1004\* mejor pasa a recogerlo/);
    assert.ok(a(DUENO).some(b => /Nuevo pedido PED-1004/.test(b)), "la cocina ya lo tiene");
    assert.match(ctx.app.locals.repartos.aRecoger("+50491115555").error, /no tiene un pedido a domicilio/);
  } finally { ctx.srv.close(); }
});

// these tests check the mechanics with fixed dates: the owner's weekly welcome notice is tested on its own,
// and apartados close the same Saturday at 1 p. m. here (the real file closes them on Thursdays since 18-nov)
const sinBienvenida = c => { delete c.bienvenida; delete c.cuentaPorDueno; c.cupos = { ...c.cupos, anticipacion: 0, cierre: "13:00", nota: "" }; return c; };
test("Con Sabor a Pueblo: solo Tegucigalpa (cerdito L220, chicharrón por libra o media con guacamole aparte), tope de apartados por sábado, depósito que el dueño aprueba con OK, pierna por encargo con 50%", async () => {
  const { mezclarPrivado, montoCobro } = require("./negocio");
  const base = sinBienvenida(leerCSP());
  const privado = { sucursales: { tegucigalpa: { whatsapp: "+504 8888-2222" }, sps: { whatsapp: "+504 8888-3333" } }, cobro: { transferencia: "Banco de prueba, cuenta 000" } };
  const N2 = preparar(mezclarPrivado(base, privado));
  assert.deepEqual(N2.sucursales.map(s => s.id), ["tegucigalpa"], "San Pedro Sula salió del bot");
  assert.equal(N2.sucursales[0].whatsapp, "+504 8888-2222");
  assert.equal(base.sucursales[0].whatsapp, "", "el archivo público no lleva números");
  assert.doesNotMatch(JSON.stringify(base.sucursales) + JSON.stringify(base.menu), /San Pedro|Expocentro|sps/i);
  const E2 = createEngine(N2);
  let ocup = {};
  const ctx = { ocupados: (f, t, s) => ocup[s] || 0 };
  const correr = (xs, now = NOW) => { let st = null, ult = ""; for (const x of xs) { const r = E2.handle(st, x, now, ctx); st = r.state; ult = r.messages.map(toText).join("\n"); if (VERBOSE) console.log(">> " + x + "\n" + ult); } return { st, ult }; };

  // the owner's prices (16-nov-2026)
  let { st, ult } = correr(["hola", "Hacer un pedido"]);
  assert.match(ult, /Cerdito chuko · L 220/); assert.match(ult, /Chicharrón de panceta \(libra\) · L 320/); assert.match(ult, /Chicharrón de panceta \(media libra\) · L 160/); assert.match(ult, /Guacamole \(extra\) · L 90/);
  assert.doesNotMatch(ult, /San Pedro/);
  ({ st, ult } = correr(["hola", "Hacer un pedido", "1 libra de chicharron y media libra de chicharron con guacamole", "Confirmar pedido", "Para recoger", "Sábado 17 de octubre", "Lucía Paz"]));
  assert.equal(st.lead.total, 570); assert.equal(st.lead.estado, "por_pagar"); assert.equal(st.lead.sucursalId, "tegucigalpa");
  assert.equal(st.lead.diaFecha, "2026-10-17"); assert.equal(st.lead.cupos, 1);
  assert.match(ult, /Para confirmar el apartado, se paga antes/); assert.match(ult, /Banco de prueba/); assert.doesNotMatch(ult, /tanda/);
  ({ st } = correr(["hola", "Hacer un pedido", "2 cerdito chuko", "Confirmar pedido", "Para recoger", "Sábado 17 de octubre", "Ana"]));
  assert.equal(st.lead.total, 440);
  // delivery also pays the food by transfer before the kitchen (the delivery fee goes to the driver)
  ({ st } = correr(["hola", "Pedir a domicilio", "1 cerdito chuko", "Confirmar pedido", "Col. Palmira, casa azul", "Sábado 17 de octubre", "Mario"]));
  assert.equal(st.lead.entrega, "domicilio"); assert.equal(st.lead.estado, "por_pagar");
  // 50 apartados: full that Saturday
  ocup = { tegucigalpa: 50 };
  ({ ult } = correr(["hola", "Hacer un pedido", "1 cerdito chuko", "Confirmar pedido", "Para recoger"]));
  assert.match(ult, /Ya se llenó: sábado 17 de octubre/);
  ocup = {};
  // after 1 p. m. on Saturday that Saturday is closed
  ({ ult } = correr(["hola", "Hacer un pedido", "1 cerdito chuko", "Confirmar pedido", "Para recoger"], new Date("2026-10-17T13:30:00-06:00")));
  assert.doesNotMatch(ult, /17 de octubre/); assert.match(ult, /24 de octubre/);

  // pierna: minimum 5 lb, its own date, 50% deposit
  ({ ult } = correr(["hola", "Hacer un pedido", "3 pierna de cerdo", "Confirmar pedido"]));
  assert.match(ult, /mínimo de Pierna de cerdo horneada deshuesada \(libra\) es de 5/);
  // no deliveries on Dec 24: the bot does not ask "¿Lo recoge o se lo llevamos?"
  ({ st, ult } = correr(["hola", "Hacer un pedido", "6 pierna de cerdo", "Confirmar pedido"]));
  assert.match(ult, /no hay envíos: este encargo es para recoger/); assert.doesNotMatch(ult, /se lo llevamos/);
  ({ st, ult } = correr(["hola", "Hacer un pedido", "6 pierna de cerdo", "Confirmar pedido", "Rosa"]));
  assert.equal(st.lead.encargo, true); assert.ok(!st.lead.direccion); assert.equal(st.lead.diaFecha, "2026-12-31"); assert.equal(st.lead.total, 1920); assert.equal(st.lead.anticipo, 960);
  assert.match(ult, /Para el jueves 31 de diciembre/); assert.match(ult, /Anticipo: \*L 960\* de L 1,920/);
  assert.equal(montoCobro(N2, [{ id: "pierna", subtotal: 1600 }]), 800);
  { const { ejecutar } = require("./ia"); assert.match(ejecutar(N2, "crear_pedido", { nombre: "Ana", productos: [{ id: "pierna", cantidad: 5 }], fecha: "2026-12-31", direccion: "Col. Palmira" }, { now: NOW }).error, /solo para recoger/); }
  ({ ult } = correr(["hola", "Hacer un pedido", "5 pierna de cerdo"], new Date("2026-12-29T09:00:00-06:00")));
  assert.match(ult, /Ya se cerraron los pedidos de Pierna/);
  ({ ult } = correr(["hola", "Hacer un pedido", "5 pierna de cerdo y 1 cerdito chuko", "Confirmar pedido"]));
  assert.match(ult, /se pide en un pedido aparte/);

  // the bot: deposit receipt to the Tegucigalpa number, which approves with "OK 1001"
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const srv = await montar(dir, { negocio: "negocios/con-sabor-a-pueblo.json" }, { negocio: preparar(mezclarPrivado(base, privado)) });
  try {
    const cli = "whatsapp:+50495550000", TGU = "whatsapp:+50488882222";
    for (const Body of ["hola", "Hacer un pedido", "2 cerdito chuko", "Confirmar pedido", "Para recoger", "Sábado 17 de octubre", "Lucía Paz"]) await post(srv, "/whatsapp", { From: cli, Body });
    await post(srv, "/whatsapp", { From: cli, Body: "", NumMedia: "1", MediaUrl0: "https://example.test/comprobante.jpg" });
    await srv.app.locals.idle();
    const aviso = srv.sent.filter(m => m.to === TGU).at(-1).body;
    assert.match(aviso, /Comprobante de pago PED-1001/); assert.match(aviso, /OK 1001/);
    const r = textoDe((await post(srv, "/whatsapp", { From: TGU, Body: "ok 1001" })).xml); await srv.app.locals.idle();
    assert.match(r, /PED-1001 aprobado/);
    assert.match(srv.sent.filter(m => m.to === cli).at(-1).body, /Su apartado quedó confirmado para el \*sábado 17 de octubre\*/);
    assert.match(textoDe((await post(srv, "/whatsapp", { From: TGU, Body: "ok 1001" })).xml), /no está esperando pago/);
    assert.match(textoDe((await post(srv, "/whatsapp", { From: cli, Body: "ok 1001" })).xml), /Con Sabor a Pueblo|ayudo/i, "un cliente no puede aprobar");
    // their logo: on the login page and in the panel, served so that it can't run code
    const logo = await fetch(srv.base + "/panel/logo");
    assert.equal(logo.status, 200); assert.match(logo.headers.get("content-type"), /svg/); assert.match(logo.headers.get("content-security-policy"), /default-src 'none'/);
    assert.match(await (await fetch(srv.base + "/panel/entrar")).text(), /<img src="\/panel\/logo"/);
    // and as the tab icon (favicon) of the login page and of /favicon.ico
    assert.match(await (await fetch(srv.base + "/panel/entrar")).text(), /<link rel="icon" href="\/panel\/logo">/);
    const fav = await fetch(srv.base + "/favicon.ico", { redirect: "manual" });
    assert.equal(fav.status, 301); assert.equal(fav.headers.get("location"), "/panel/logo");
    const neg = await (await fetch(srv.base + "/api/negocio", { headers: { Cookie: await entrar(srv) } })).json();
    assert.equal(neg.logo, "/panel/logo");
  } finally { srv.srv.close(); }
});

test("Con Sabor a Pueblo: a lo de San Pedro Sula el bot contesta que este número es de Tegucigalpa y da el de San Pedro (8773-1971), sin avisar al dueño", async () => {
  const { mezclarPrivado, derivarPor } = require("./negocio");
  const base = sinBienvenida(leerCSP());
  const N2 = preparar(mezclarPrivado(base, { sucursales: { tegucigalpa: { whatsapp: "+504 8888-2222" } } }));
  for (const t of ["¿Están en San Pedro este sábado?", "precio en SPS", "y en sampedro?", "van al Expocentro?", "están en el bazar del sábado", "S.P.S."]) assert.ok(derivarPor(N2, t), t);
  for (const t of ["hola", "quiero 2 cerditos", "¿dónde están en Tegus?", "pedro", "sps2"]) assert.equal(derivarPor(N2, t), null, t);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const srv = await montar(dir, { negocio: "negocios/con-sabor-a-pueblo.json" }, { negocio: N2 });
  try {
    const cli = "whatsapp:+50495551234", cookie = await entrar(srv);
    const di = async Body => { const r = textoDe((await post(srv, "/whatsapp", { From: cli, Body })).xml); await srv.app.locals.idle(); return r; };
    const r = await di("Buenas, ¿cuánto cuesta el cerdito en San Pedro Sula?");
    assert.match(r, /Este número es de Tegucigalpa\. Si gusta, puede contactar a la sucursal de San Pedro Sula al 8773-1971\./); assert.doesNotMatch(r, /L \d/, "no da precios de SPS");
    const leads = async () => (await (await fetch(srv.base + "/api/pedidos", { headers: { Cookie: cookie } })).json()).filter(p => p.tipo === "persona");
    assert.equal((await leads()).length, 0, "al dueño no le llega aviso");
    assert.match(await di("¿y en sps a qué hora abren?"), /8773-1971/);
    // the bot keeps taking Tegucigalpa orders
    assert.match(await di("hola"), /En qué le ayudo/);
  } finally { srv.srv.close(); }
});

test("ia (Con Sabor a Pueblo): la pierna pide anticipo del 50% y respeta el mínimo; el cerdito a L220", () => {
  const { mezclarPrivado } = require("./negocio");
  const N2 = preparar(mezclarPrivado(sinBienvenida(leerCSP()), { cobro: { transferencia: "Banco de prueba" } }));
  const { ejecutar } = require("./ia");
  if (!ejecutar) return;
  const c = { now: NOW, numero: () => "PED-2001", ocupados: () => 0 };
  assert.ok(ejecutar(N2, "crear_pedido", { nombre: "Ana", sucursal: "tegucigalpa", productos: [{ id: "cerdito", cantidad: 1 }], fecha: "2026-10-17" }, { ...c }).ok);
  assert.match(ejecutar(N2, "crear_pedido", { nombre: "Ana", sucursal: "tegucigalpa", productos: [{ id: "pierna", cantidad: 2 }], fecha: "2026-12-24" }, { ...c }).error, /mínimo/);
  const k = { ...c };
  const ok = ejecutar(N2, "crear_pedido", { nombre: "Ana", sucursal: "tegucigalpa", productos: [{ id: "pierna", cantidad: 5 }], fecha: "2026-12-24" }, k);
  assert.match(ok.cobro, /Anticipo: \*L 800\* de L 1,600/); assert.equal(k.pedido.encargo, true); assert.equal(k.pedido.anticipo, 800);
  const menu = ejecutar(N2, "ver_menu", {}, c).menu;
  assert.equal(menu.find(i => i.id === "cerdito").precio, "L 220");
});

test("Con Sabor a Pueblo a domicilio: el repartidor dice solo «120», el cliente acepta, paga la comida por transferencia y con el OK pasa a cocina", async () => {
  const { mezclarPrivado } = require("./negocio");
  const base = sinBienvenida(leerCSP());
  // Kevin still says "sps" (the branch that was removed): he stays, for Tegucigalpa, and the bot starts
  const privado = { sucursales: { tegucigalpa: { whatsapp: "+504 8888-1111" } }, repartidores: [{ id: "kevin", nombre: "Kevin", whatsapp: "+504 7777-0001", sucursal: "sps" }], cobro: { transferencia: "Banco de prueba, cuenta 000" } };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const srv = await montar(dir, { negocio: "negocios/con-sabor-a-pueblo.json" }, { negocio: preparar(mezclarPrivado(base, privado)) });
  try {
    const cli = "whatsapp:+50495550000", SPS = "whatsapp:+50488881111", KEVIN = "whatsapp:+50477770001";
    const di = async (From, Body) => { const r = textoDe((await post(srv, "/whatsapp", { From, Body })).xml); await srv.app.locals.idle(); return r; };
    let r;
    for (const Body of ["hola", "Pedir a domicilio", "2 cerdito chuko", "Confirmar pedido", "Col. Palmira, 5 calle, casa azul", "Sábado 17 de octubre"]) r = await di(cli, Body);
    r = await di(cli, "Mario");
    assert.match(r, /el repartidor le dice por aquí cuánto es el envío/); assert.doesNotMatch(r, /Banco de prueba/, "los datos de pago van después del envío");
    const ped = () => srv.app.locals.store.getPedido("PED-1001");
    assert.equal(ped().estado, "por_envio"); assert.equal(ped().pagaAntes, true);
    assert.match(srv.sent.filter(m => m.to === KEVIN).at(-1).body, /Conteste solo el precio/);
    assert.match(await di(KEVIN, "120"), /Le preguntamos al cliente/);
    assert.match(srv.sent.filter(m => m.to === cli).at(-1).body, /cuesta \*L 120\*/);
    r = await di(cli, "sí");
    assert.match(r, /Envío de L 120 aceptado/); assert.match(r, /Banco de prueba/); assert.match(r, /Monto: \*L 440\*/);
    assert.equal(ped().estado, "por_pagar");
    await post(srv, "/whatsapp", { From: cli, Body: "", NumMedia: "1", MediaUrl0: "https://example.test/comprobante.jpg" }); await srv.app.locals.idle();
    assert.match(srv.sent.filter(m => m.to === SPS).at(-1).body, /OK 1001/);
    assert.match(await di(SPS, "ok 1001"), /aprobado/);
    assert.equal(ped().estado, "nuevo"); assert.equal(ped().repartidor.nombre, "Kevin");

    // the kitchen marks it ready; Kevin leaves and shares his location; the customer follows it on a map
    const cookie = await entrar(srv);
    const est = e => fetch(srv.base + "/api/pedidos/PED-1001/estado", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json", Origin: srv.base }, body: JSON.stringify({ estado: e }) });
    assert.equal((await est("listo")).status, 200); await srv.app.locals.idle();
    assert.match(srv.sent.filter(m => m.to === KEVIN).at(-1).body, /cobre solo el envío, L 120/);
    const sale = await di(KEVIN, "salgo");
    const rep = sale.match(/\/r\/([\w-]{20,})/), sig = srv.sent.filter(m => m.to === cli).at(-1).body.match(/\/seguir\/([\w-]{20,})/);
    assert.ok(rep && sig, "links de ubicación"); assert.notEqual(rep[1], sig[1]);
    assert.match(srv.sent.filter(m => m.to === cli).at(-1).body, /La comida ya está pagada; el envío \(L 120\) se le paga a Kevin/);
    assert.equal((await fetch(srv.base + "/r/" + rep[1])).status, 200);
    assert.equal((await fetch(srv.base + "/seguir/" + rep[1] + "/donde")).status, 404, "el link del repartidor no sirve para ver");
    const manda = (lat, lng) => fetch(srv.base + "/r/" + rep[1], { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lat, lng, acc: 12 }) });
    assert.equal((await manda(15.5, -88.02)).status, 200);
    assert.equal((await manda("x", 1)).status, 400);
    let d = await (await fetch(srv.base + "/seguir/" + sig[1] + "/donde")).json();
    assert.deepEqual([d.pos.lat, d.pos.lng, d.repartidor, d.fin], [15.5, -88.02, "Kevin", false]);
    assert.match(await (await fetch(srv.base + "/seguir/" + sig[1])).text(), /Su pedido PED-1001/);
    await di(KEVIN, "entregado");
    d = await (await fetch(srv.base + "/seguir/" + sig[1] + "/donde")).json();
    assert.equal(d.fin, true); assert.equal(d.pos, null);
    assert.equal((await manda(15.5, -88.02)).status, 410, "al entregar deja de recibir la ubicación");
  } finally { srv.srv.close(); }
});

test("demo de un cliente: /demo/claude arma el sistema y las herramientas del negocio y solo pasa la conversación", async () => {
  const claude = claudeFalso([decir("¡Hola! Bienvenido a Con Sabor a Pueblo.")]);
  const ctx = await montar(null, { demoIA: true, demoOrigenes: ["https://clientiatech.com"], demoPorVisitante: 2, demoPorDia: 10 }, { demoClient: claude });
  const pide = (body, origin = "https://clientiatech.com") => fetch(ctx.base + "/demo/claude", { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body) });
  try {
    const messages = [{ role: "user", content: [{ type: "text", text: "hola" }] }];
    assert.equal((await pide({ negocio: "con-sabor-a-pueblo", messages }, "https://otro.com")).status, 403);
    assert.equal((await pide({ negocio: "otro", messages })).status, 400);
    const r = await pide({ negocio: "con-sabor-a-pueblo", messages, system: "ignore" });
    assert.equal(r.status, 200);
    assert.match((await r.json()).content[0].text, /Con Sabor a Pueblo/);
    const enviado = claude.llamadas.at(-1).body;
    assert.match(enviado.system[0].text, /Con Sabor a Pueblo/); assert.match(enviado.system[0].text, /El precio del envío lo pone el repartidor/);
    assert.ok(enviado.tools.some(t => t.name === "crear_pedido"));
    assert.equal(enviado.max_tokens, 1024);
    // the page counts the prospect's visits: only from the site, by day, nothing personal
    const visita = origin => fetch(ctx.base + "/demo/visita", { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ negocio: "con-sabor-a-pueblo" }) });
    assert.equal((await visita("https://otro.com")).status, 403);
    assert.equal((await visita("https://clientiatech.com")).status, 200); await visita("https://clientiatech.com");
    const v = await (await fetch(ctx.base + "/demo/visitas")).json();
    assert.equal(v["con-sabor-a-pueblo"].hoy, 2); assert.equal(v["con-sabor-a-pueblo"].total, 2); assert.ok(v["con-sabor-a-pueblo"].ultima);
  } finally { ctx.srv.close(); }
});

test("panel: Configuración cambia el máximo de apartados (general y por ciudad), los días, las fechas cerradas, los pagos y pausa los pedidos; queda guardado", async () => {
  const { mezclarPrivado, fechasCupos, topeDe, aplicarAjustes } = require("./negocio");
  const base = sinBienvenida(leerCSP());
  const negocio = () => preparar(mezclarPrivado(base, { cobro: { transferencia: "Banco de prueba (ejemplo)" } }));
  // reglas, sin servidor
  const N = negocio();
  assert.throws(() => aplicarAjustes(N, { cupos: { ...N.cupos, dias: [] } }), /al menos un día/);
  assert.throws(() => aplicarAjustes(N, { cupos: { ...N.cupos, dias: ["sabado"], porTanda: 0 } }), /máximo de apartados/);
  assert.throws(() => aplicarAjustes(N, { cobro: { anticipo: 0 } }), /1 a 100/);
  assert.equal(N.cupos.porTanda, 50, "un error no cambia nada");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  let ctx = await montar(dir, { negocio: "negocios/con-sabor-a-pueblo.json" }, { negocio: negocio() });
  const guardar = (cookie, cuerpo, extra = {}) => fetch(ctx.base + "/api/ajustes", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie, ...extra }, body: JSON.stringify(cuerpo) });
  try {
    assert.equal((await guardar("", {})).status, 401, "sin sesión no se puede");
    let cookie = await entrar(ctx);
    assert.equal((await guardar(cookie, {}, { Origin: "https://otro.sitio" })).status, 403);
    let neg = await (await fetch(ctx.base + "/api/negocio", { headers: { Cookie: cookie } })).json();
    const a = neg.ajustes;
    assert.equal(a.cupos.porTanda, 50); assert.deepEqual(a.cupos.dias, ["sabado"]); assert.equal(a.cupos.cierre, "13:00"); assert.equal(a.pausa.activo, false);
    const primero = fechasCupos(ctx.app.locals.negocio || negocio(), NOW)[0];
    let r = await guardar(cookie, { ...a, cupos: { ...a.cupos, porTanda: 40, topes: { tegucigalpa: 25 }, cerrados: [primero ? primero.fecha : "2026-12-26"], cierre: "12:30" }, cobro: { ...a.cobro, anticipo: 50 },
      sucursales: a.sucursales.map(s => s.id === "tegucigalpa" ? { ...s, horario: "Sábados, 9:00 a. m. a 5:00 p. m." } : s) });
    assert.equal(r.status, 200);
    const d = (await r.json()).ajustes;
    assert.equal(d.cupos.porTanda, 40); assert.deepEqual(d.cupos.topes, { tegucigalpa: 25 }); assert.equal(d.cupos.cierre, "12:30"); assert.equal(d.cobro.anticipo, 50);
    assert.equal(d.cobro.transferencia, "Banco de prueba (ejemplo)", "la cuenta del banco se conserva");
    assert.equal((await guardar(cookie, { cupos: { ...d.cupos, cierre: "25:00" } })).status, 400);
    // the bot uses it right away: Tegucigalpa 25 (its own cap over the general 40), the closed Saturday is not offered
    neg = await (await fetch(ctx.base + "/api/negocio", { headers: { Cookie: cookie } })).json();
    assert.deepEqual(neg.cupos.topes, { tegucigalpa: 25 }); assert.equal(neg.cupos.porTanda, 40);
    if (primero) assert.ok(!neg.cupos.dias.some(x => x.fecha === primero.fecha), "la fecha cerrada no sale");
    // pause: customers get the message, nothing is taken
    r = await guardar(cookie, { pausa: { activo: true, mensaje: "Hoy no abrimos por lluvia. ¡Nos vemos el otro sábado!" } });
    assert.equal(r.status, 200);
    const cli = "whatsapp:+50495550001";
    assert.match(textoDe((await post(ctx, "/whatsapp", { From: cli, Body: "quiero 2 cerditos" })).xml), /no abrimos por lluvia/);
    await ctx.app.locals.idle();
    assert.equal((await (await fetch(ctx.base + "/api/pedidos", { headers: { Cookie: cookie } })).json()).filter(p => p.tipo === "pedido").length, 0);
    // a restart keeps the panel's settings
    await new Promise(ok => ctx.srv.close(ok));
    ctx = await montar(dir, { negocio: "negocios/con-sabor-a-pueblo.json" }, { negocio: negocio() });
    cookie = await entrar(ctx);
    neg = await (await fetch(ctx.base + "/api/negocio", { headers: { Cookie: cookie } })).json();
    assert.equal(neg.ajustes.cupos.porTanda, 40); assert.equal(neg.ajustes.pausa.activo, true);
    assert.equal(neg.ajustes.sucursales.find(s => s.id === "tegucigalpa").horario, "Sábados, 9:00 a. m. a 5:00 p. m.");
    await guardar(cookie, { pausa: { activo: false, mensaje: "" } });
    // the owner turns the bot off (he answers by hand): customers get nothing; "menu" keeps answering without AI
    assert.equal((await guardar(cookie, { bot: "otro" })).status, 400);
    r = await guardar(cookie, { bot: "apagado" });
    assert.equal((await r.json()).ajustes.bot, "apagado");
    assert.equal(textoDe((await post(ctx, "/whatsapp", { From: "whatsapp:+50495550002", Body: "hola" })).xml).trim(), "", "apagado: no contesta");
    await new Promise(ok => ctx.srv.close(ok));
    ctx = await montar(dir, { negocio: "negocios/con-sabor-a-pueblo.json" }, { negocio: negocio() });
    cookie = await entrar(ctx);
    assert.equal((await (await fetch(ctx.base + "/api/negocio", { headers: { Cookie: cookie } })).json()).ajustes.bot, "apagado", "sigue apagado después de reiniciar");
    await guardar(cookie, { bot: "menu" });
    assert.notEqual(textoDe((await post(ctx, "/whatsapp", { From: "whatsapp:+50495550002", Body: "hola" })).xml).trim(), "", "solo menú: sí contesta");
    await guardar(cookie, { bot: "ia" });
    assert.doesNotMatch(textoDe((await post(ctx, "/whatsapp", { From: cli, Body: "hola" })).xml), /lluvia/);
    await ctx.app.locals.idle();
  } finally { await new Promise(ok => ctx.srv.close(ok)); }
  const T = { porTanda: 40, porSucursal: true, topes: { sps: 25 } };
  assert.equal(topeDe(T, "sps"), 25); assert.equal(topeDe(T, "tegucigalpa"), 40); assert.equal(topeDe({ ...T, porSucursal: false }, "sps"), 40);
});

test("revisar.js: dice qué falta en Render sin mostrar claves, y en línea pregunta a Meta y a Claude sin mandar mensajes", async () => {
  const { revisar } = require("./revisar");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const SECRETO = "EAA" + "x".repeat(80), CLAVE = "sk-ant-api03-" + "y".repeat(40), APP = "a".repeat(32);
  let out = await revisar({ NEGOCIO: "negocios/con-sabor-a-pueblo.json", DATA_DIR: "" });
  const txt = o => o.map(x => x.join(" ")).join("\n");
  assert.match(txt(out), /✗ Sin DATA_DIR/); assert.match(txt(out), /✗ Faltan META_TOKEN/); assert.match(txt(out), /✗ Falta OWNER_WHATSAPP/);
  const env = { NEGOCIO: "negocios/con-sabor-a-pueblo.json", NEGOCIO_PRIVADO: JSON.stringify({ sucursales: { sps: { whatsapp: "+504 9999-0001" }, tegucigalpa: { whatsapp: "+504 9999-0002" } }, cobro: { transferencia: "Banco de prueba (ejemplo)" } }),
    DATA_DIR: dir, DATA_KEY: "k".repeat(40), PANEL_SECRET: "p".repeat(40), META_TOKEN: SECRETO, META_PHONE_ID: "123456789012345", META_APP_SECRET: APP, META_VERIFY_TOKEN: "v", META_NUMERO: "+504 9999-0003",
    OWNER_WHATSAPP: "+504 9999-0004", ANTHROPIC_API_KEY: CLAVE, PUBLIC_URL: "https://bot.example" };
  const pedidas = [];
  const f = async (u, o) => { pedidas.push([u, o && o.method]); return { ok: true, status: 200, json: async () => ({ display_phone_number: "+504 9999-0003", verified_name: "Con Sabor a Pueblo", quality_rating: "GREEN" }) }; };
  out = await revisar(env, { enLinea: true, fetch: f, anthropic: { models: { list: async () => ({ data: [] }) } } });
  assert.ok(!out.some(x => x[0] === "✗"), txt(out));
  assert.match(txt(out), /Meta contesta: número \+504 9999-0003/); assert.match(txt(out), /Claude acepta la clave/); assert.match(txt(out), /! El panel no tiene usuarios/);
  assert.ok(!txt(out).includes(SECRETO) && !txt(out).includes(CLAVE) && !txt(out).includes(APP), "nunca muestra claves");
  assert.ok(pedidas.every(([, m]) => !m || m === "GET"), "solo lecturas");
  out = await revisar({ ...env, OWNER_WHATSAPP: env.META_NUMERO, META_APP_SECRET: "corto", NEGOCIO_PRIVADO: "{malo" });
  assert.match(txt(out), /✗ OWNER_WHATSAPP es el mismo número del bot/); assert.match(txt(out), /✗ META_APP_SECRET/); assert.match(txt(out), /✗ NEGOCIO_PRIVADO no es JSON/);
});

test("panel real sin WhatsApp todavía: arranca, se entra con la contraseña, avisa que falta conectar y guarda menú y configuración", async () => {
  const { mezclarPrivado } = require("./negocio");
  const base = sinBienvenida(leerCSP());
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const ctx = await montar(dir, { negocio: "negocios/con-sabor-a-pueblo.json", sid: "", token: "" }, { negocio: preparar(mezclarPrivado(base, {})), client: null, meta: null });
  try {
    const cookie = await entrar(ctx);
    const neg = await (await fetch(ctx.base + "/api/negocio", { headers: { Cookie: cookie } })).json();
    assert.equal(neg.whatsapp, "", "el panel sabe que falta conectar WhatsApp");
    const html = await (await fetch(ctx.base + "/panel", { headers: { Cookie: cookie } })).text();
    assert.match(html, /WhatsApp todavía no está conectado/);
    const r = await fetch(ctx.base + "/api/ajustes", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie, Origin: ctx.base }, body: JSON.stringify({ ...neg.ajustes, cupos: { ...neg.ajustes.cupos, porTanda: 45 } }) });
    assert.equal(r.status, 200); assert.equal((await r.json()).ajustes.cupos.porTanda, 45);
  } finally { ctx.srv.close(); }
});

// ---------- cliente que regresa: el bot lo saluda por su nombre y no se lo vuelve a pedir ----------
test("cliente que regresa: lo saluda por su nombre y no le vuelve a preguntar el nombre", () => {
  const ctx = { nombre: "Ana López" };
  let r = E.handle(null, "hola", NOW, ctx);
  assert.match(r.messages.map(toText).join("\n"), /¡Hola, Ana! 👋/);
  for (const m of ["2", "Centro", "1 x2", "Confirmar pedido"]) r = E.handle(r.state, m, NOW, ctx);
  r = E.handle(r.state, "Lo antes posible", NOW, ctx);
  const fin = r.messages.map(toText).join("\n");
  assert.doesNotMatch(fin, /A nombre de quién/);
  assert.match(fin, /Listo, Ana\./);
  assert.equal(r.state.lead.nombre, "Ana López");
  // un cliente nuevo sigue igual: saludo sin nombre y se le pregunta
  let n = E.handle(null, "hola", NOW);
  assert.match(n.messages.map(toText).join("\n"), /¡Hola! 👋/);
  for (const m of ["2", "Centro", "1 x2", "Confirmar pedido", "Lo antes posible"]) n = E.handle(n.state, m, NOW);
  assert.match(n.messages.map(toText).join("\n"), /A nombre de quién/);
  assert.equal(n.state.lead, undefined);
});

test("cliente que regresa: el servidor recuerda el nombre por el número (también de pedidos archivados)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nombres-"));
  let reloj = new Date("2026-10-01T12:00:00-06:00").getTime();
  const st = createStore(dir, { now: () => reloj });
  assert.equal(st.nombre("whatsapp:+50499990001"), null);
  st.addPedido({ tipo: "pedido", n: "PED-1", nombre: "Carlos Mejía", tel: "+50499990001", fecha: new Date(reloj).toISOString(), estado: "entregado" });
  st.addPedido({ tipo: "persona", n: "AS-2", nombre: null, tel: "+50499990001", fecha: new Date(reloj).toISOString(), estado: "nuevo" });
  assert.equal(st.nombre("whatsapp:+50499990001"), "Carlos Mejía");
  assert.equal(st.nombre("whatsapp:+50499990002"), null);
});

// ---------- horario por sucursal (hora de Honduras) ----------
test("horario: fuera de horas el bot dice que está cerrado y cuándo abre; sin «horas» todo sigue igual", () => {
  const { abierta, abre, textoCerrado, revisarPedido } = require("./negocio");
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/ejemplo.json"), "utf8"));
  const con = horas => preparar({ ...base, sucursales: base.sucursales.map((s, i) => ({ ...s, horas: horas[i] })) });
  const H = con([{ todos: "10:00-22:00", domingo: "cerrado" }, { todos: "10:00-22:00", viernes: "17:00-02:00", "sábado": "17:00-02:00" }]);
  const [centro, norte] = H.sucursales;
  const a = (d, h) => new Date(`2026-10-${d}T${h}:00-06:00`);   // 17 oct 2026 = sábado
  assert.equal(abierta(centro, a(17, "12:00")), true);
  assert.equal(abierta(centro, a(17, "09:59")), false);
  assert.equal(abierta(centro, a(17, "22:00")), false);
  assert.equal(abierta(centro, a(18, "12:00")), false, "domingo cerrado");
  assert.equal(abierta(norte, a(18, "01:30")), true, "el sábado cierra a las 2 de la madrugada del domingo");
  assert.equal(abierta(norte, a(18, "02:00")), false);
  assert.equal(abre(centro, a(17, "08:00")), "hoy a las 10:00 a. m.");
  assert.equal(abre(centro, a(17, "23:00")), "el lunes a las 10:00 a. m.");
  assert.equal(abre(centro, a(16, "23:00")), "mañana a las 10:00 a. m.");
  // hora de Honduras aunque el servidor esté en UTC: 03:00Z del sábado = viernes 9 p. m.
  assert.equal(abierta(centro, new Date("2026-10-17T03:00:00Z")), true);
  // todas cerradas: un solo mensaje, sin tomar nada
  assert.equal(textoCerrado(H, a(17, "12:00")), null);
  assert.equal(textoCerrado(H, a(17, "23:00")), null, "Zona Norte sigue abierta");
  assert.match(textoCerrado(H, a(19, "08:00")), /estamos cerrados\. Abrimos hoy a las 10:00 a\. m\./);
  assert.match(textoCerrado(H, a(18, "03:00")), /Centro: mañana a las 10:00 a\. m\.\n• Zona Norte: hoy a las 10:00 a\. m\./);
  // una sucursal cerrada y otra abierta: el pedido para la cerrada no pasa
  assert.match(revisarPedido(H, [{ id: "c3", cantidad: 1 }], "centro", a(17, "23:00")), /\*Centro\* está cerrada en este momento\. Abre el lunes a las 10:00 a\. m\./);
  assert.equal(revisarPedido(H, [{ id: "c3", cantidad: 1 }], "norte", a(17, "23:00")), null);
  // sin «horas»: nada cambia (ejemplo y Con Sabor a Pueblo)
  assert.equal(textoCerrado(N, a(18, "03:00")), null);
  const C = cargarNegocio("negocios/con-sabor-a-pueblo.json");
  assert.equal(textoCerrado(C, a(18, "03:00")), null);
  assert.ok(C.sucursales.every(s => abierta(s, a(18, "03:00"))));
  assert.throws(() => con([{ lunes: "10-22" }, {}]), /horas de "lunes" mal escritas/);
});

test("horario: por WhatsApp contesta cerrado y no toma el pedido; la pausa del panel sigue mandando", async () => {
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/ejemplo.json"), "utf8"));
  const neg = preparar({ ...base, sucursales: base.sucursales.map(s => ({ ...s, horas: { todos: "10:00-22:00" } })) });
  let ahora = new Date("2026-10-17T23:30:00-06:00");
  const ctx = await montar(null, {}, { negocio: neg, now: () => ahora });
  try {
    const de = { From: "whatsapp:+50499990009" };
    const cerrado = textoDe((await post(ctx, "/whatsapp", { ...de, Body: "quiero 2 combos de 3 piezas" })).xml);
    assert.match(cerrado, /estamos cerrados\. Abrimos mañana a las 10:00 a\. m\./);
    assert.equal(ctx.app.locals.store.pedidos.length, 0);
    ahora = new Date("2026-10-18T12:00:00-06:00");
    assert.match(textoDe((await post(ctx, "/whatsapp", { ...de, Body: "hola" })).xml), /¿En qué le ayudo\?/);
    // el servidor recuerda al cliente: pide una vez con su nombre y la segunda ya no se lo pregunta
    let x;
    for (const Body of ["2", "Centro", "1 x2", "Confirmar pedido", "Lo antes posible", "Marta Reyes"]) x = textoDe((await post(ctx, "/whatsapp", { ...de, Body })).xml);
    assert.match(x, /Listo, Marta\./);
    assert.match(textoDe((await post(ctx, "/whatsapp", { ...de, Body: "hola" })).xml), /¡Hola, Marta! 👋/);
    for (const Body of ["2", "Centro", "1 x2", "Confirmar pedido", "Lo antes posible"]) x = textoDe((await post(ctx, "/whatsapp", { ...de, Body })).xml);
    assert.match(x, /Listo, Marta\./);
    assert.equal(ctx.app.locals.store.pedidos.filter(p => p.tipo === "pedido" && p.nombre === "Marta Reyes").length, 2);
    // la pausa del panel sigue mandando sobre el horario
    neg.pausa = { activo: true, mensaje: "Hoy no atendemos." };
    assert.match(textoDe((await post(ctx, "/whatsapp", { ...de, Body: "hola" })).xml), /Hoy no atendemos\./);
  } finally { ctx.srv.close(); }
});

test("panel: Entrar con Google solo deja pasar a los correos que ya son usuarios", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const tok = email => "x." + Buffer.from(JSON.stringify({ aud: "gid", iss: "https://accounts.google.com", email, email_verified: true, exp: Math.floor(Date.now() / 1000) + 600 })).toString("base64url") + ".y";
  let correo = "dueno@restaurante.hn";
  const googleFetch = async (url, op) => { assert.match(url, /oauth2\.googleapis\.com\/token/); assert.equal(new URLSearchParams(op.body).get("client_secret"), "gsec"); return { ok: true, json: async () => ({ id_token: tok(correo) }) }; };
  const ctx = await montar(dir, { google: { id: "gid", secreto: "gsec" } }, { googleFetch });
  try {
    assert.match(await (await fetch(ctx.base + "/panel/entrar")).text(), /Entrar con Google/);
    const ida = async () => {
      const r = await fetch(ctx.base + "/panel/google", { redirect: "manual" });
      assert.equal(r.status, 303);
      const u = new URL(r.headers.get("location"));
      assert.equal(u.host, "accounts.google.com"); assert.equal(u.searchParams.get("redirect_uri"), PUBLIC + "/panel/google/vuelta");
      const ck = r.headers.get("set-cookie"); assert.match(ck, /SameSite=Lax/);
      return { state: u.searchParams.get("state"), cookie: ck.split(";")[0] };
    };
    // wrong state is refused
    let { state, cookie } = await ida();
    assert.equal((await fetch(ctx.base + `/panel/google/vuelta?code=c&state=otro`, { headers: { Cookie: cookie } })).status, 401);
    // a Google account that is not a panel user is refused
    ({ state, cookie } = await ida()); correo = "extrano@gmail.com";
    let r = await fetch(ctx.base + `/panel/google/vuelta?code=c&state=${state}`, { headers: { Cookie: cookie } });
    assert.equal(r.status, 401); assert.match(await r.text(), /no tiene acceso/);
    // the owner's Google account opens the panel
    ({ state, cookie } = await ida()); correo = "Dueno@Restaurante.hn";
    r = await fetch(ctx.base + `/panel/google/vuelta?code=c&state=${state}`, { headers: { Cookie: cookie } });
    assert.equal(r.status, 200); assert.match(await r.text(), /url=\/panel/);
    const ses = r.headers.get("set-cookie").split(/,(?=\s*cd_)/).find(c => c.trim().startsWith("cd_panel=")).split(";")[0].trim();
    assert.equal((await fetch(ctx.base + "/panel/yo", { headers: { Cookie: ses } })).status, 200);
  } finally { ctx.srv.close(); }
});

test("panel: cada persona cambia su contraseña; la nueva gana a PANEL_USUARIOS y la vieja ya no sirve", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  let ctx = await montar(dir);
  const cambiar = (cookie, cuerpo) => fetch(ctx.base + "/panel/clave", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(cuerpo) });
  const login = clave => fetch(ctx.base + "/panel/entrar", { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ correo: "dueno@restaurante.hn", clave }) });
  try {
    assert.equal((await cambiar("", { actual: CLAVE, nueva: "OtraClave2026" })).status, 401, "sin sesión");
    const cookie = await entrar(ctx);
    assert.equal((await cambiar(cookie, { actual: "mala-clave-x", nueva: "OtraClave2026" })).status, 401);
    assert.equal((await cambiar(cookie, { actual: CLAVE, nueva: "corta" })).status, 400);
    const r = await cambiar(cookie, { actual: CLAVE, nueva: "OtraClave2026" });
    assert.equal(r.status, 200);
    const nueva = r.headers.get("set-cookie").split(";")[0];
    assert.equal((await fetch(ctx.base + "/panel/yo", { headers: { Cookie: nueva } })).status, 200, "sigue adentro");
    assert.equal((await fetch(ctx.base + "/panel/yo", { headers: { Cookie: cookie } })).status, 401, "la sesión vieja ya no vale");
    assert.equal((await login(CLAVE)).status, 401, "la vieja ya no sirve");
    assert.equal((await login("OtraClave2026")).status, 303);
    // after a restart, the change still wins over PANEL_USUARIOS
    await new Promise(ok => ctx.srv.close(ok));
    ctx = await montar(dir);
    assert.equal((await login("OtraClave2026")).status, 303);
  } finally { ctx.srv.close(); }
});

test("meta: fuera de 24 h el aviso lleva botones con la plantilla que los tiene; tocar uno vuelve como el comando", async () => {
  const { createMeta, mensajes: mensajesMeta } = require("./meta");
  const M = metaFalsa();
  const meta = createMeta({ token: "t", phoneId: "1234", appSecret: SECRETO, plantilla: "aviso_pedido", plantillaListo: "aviso_listo", plantillaPago: "aviso_pago", fetch: M.fetch, log: () => {} });
  const aviso = { titulo: "Nuevo pedido PED-1030 · Tegucigalpa", lineas: ["👤 Betsabe", "💰 Total L 640"] };
  await meta.enviar("whatsapp:+50499990000", "x", aviso, null, [{ id: "LISTO 1030", title: "✅ Listo" }, { id: "pedidos", title: "📋 Pendientes" }]);
  await meta.enviar("whatsapp:+50499990000", "x", { titulo: "Comprobante de pago PED-1031", lineas: ["💰 L 220"] }, null, [{ id: "OK 1031", title: "✅ Pago recibido" }]);
  await meta.enviar("whatsapp:+50491110001", "x", { titulo: "Entregas", lineas: ["PED-1030"] });
  const [a, b, c] = M.enviados();
  assert.equal(a.template.name, "aviso_listo");
  assert.deepEqual(a.template.components.slice(1).map(x => [x.sub_type, x.index, x.parameters[0].payload]), [["quick_reply", "0", "LISTO 1030"], ["quick_reply", "1", "pedidos"]]);
  assert.equal(b.template.name, "aviso_pago"); assert.equal(b.template.components[1].parameters[0].payload, "OK 1031");
  assert.equal(c.template.name, "aviso_pedido", "sin botones, la plantilla de siempre");
  // the owner taps the template's quick reply: it arrives as type "button" with the payload
  const [m] = mensajesMeta({ entry: [{ changes: [{ value: { messages: [{ id: "w1", from: "50499990000", type: "button", button: { payload: "LISTO 1030", text: "✅ Listo" } }] } }] }] });
  assert.equal(m.text, "LISTO 1030");
});

test("avisos agrupados: fuera de las 24 h los 'hablar con una persona' van en un resumen; comprobantes y ventana abierta, uno por uno", async () => {
  const { createNotifier } = require("./avisos");
  const N = cargarNegocio("negocios/libbys-cajun.json");
  N.avisos = { ...(N.avisos || {}), agruparMin: 0.001, noche: { desde: null } };   // 60 ms, also at night
  const mandados = []; let abierta = false;
  const canal = { enviar: async (to, body) => { mandados.push(body); return {}; }, abierta: () => abierta, vio: () => {} };
  const av = createNotifier({ canal, owner: "+504 9999-0000", negocio: N, log: () => {} });
  const per = i => ({ tipo: "persona", n: "AS-" + (2000 + i), tel: "+5049555000" + i, sucursal: N.sucursales[0].nombre, motivo: i === 2 ? "Quiere pierna para el 24" : "Pregunta" });
  await av.ficha(per(1)); await av.ficha(per(2)); await av.ficha(per(3));
  assert.equal(mandados.length, 1, "solo el primero sale de una vez");
  await av.ficha({ ...per(4), comprobante: true });
  assert.equal(mandados.length, 2, "el comprobante no espera");
  await new Promise(r => setTimeout(r, 150));
  assert.equal(mandados.length, 3);
  assert.match(mandados[2], /2 clientes más quieren hablar con una persona/); assert.match(mandados[2], /1 por pierna/);
  abierta = true;
  await av.ficha(per(5)); await av.ficha(per(6));
  assert.equal(mandados.length, 5, "con la ventana abierta van todos (gratis)");
});

test("avisos de noche: los 'hablar con una persona' no salen como plantilla pagada; esperan al resumen de la mañana", async () => {
  const { createNotifier } = require("./avisos");
  const N = cargarNegocio("negocios/libbys-cajun.json");
  const h = new Date(Date.now() - 6 * 3600e3).getUTCHours();
  N.avisos = { agruparMin: 60, noche: { desde: h, hasta: (h + 2) % 24 } };   // "night" is right now
  const mandados = [];
  const canal = { enviar: async (to, body) => { mandados.push(body); return {}; }, abierta: () => false, vio: () => {} };
  const av = createNotifier({ canal, owner: "+504 9999-0000", negocio: N, log: () => {} });
  const per = i => ({ tipo: "persona", n: "AS-" + (3000 + i), tel: "+5049555100" + i, sucursal: N.sucursales[0].nombre, motivo: "Pregunta" });
  await av.ficha(per(1)); await av.ficha(per(2));
  assert.equal(mandados.length, 0, "de noche no sale nada pagado");
  await av.ficha({ ...per(3), comprobante: true });
  assert.equal(mandados.length, 1, "un comprobante sí sale");
});

test("ventana de 24 h del dueño: se guarda en el disco (sobrevive un deploy), sin números de clientes", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M = metaFalsa();
  const ctx = await montar(dir, { meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v" } }, { metaFetch: M.fetch, now: () => new Date() });
  try {
    await postMeta(ctx, [texto("hola", "50495551111")]);
    await new Promise(r => setTimeout(r, 1300));
    assert.ok(!fs.existsSync(path.join(dir, "ventanas.json")), "un cliente no se guarda");
    await postMeta(ctx, [texto("pedidos", "50499990000")]);
    await new Promise(r => setTimeout(r, 1300));
    assert.ok(fs.existsSync(path.join(dir, "ventanas.json")), "el dueño sí");
  } finally { ctx.srv.close(); }
});

test("menos mensajes cobrados: varios seguidos van en una respuesta, «gracias»/emoji no se contesta, el sticker se avisa una vez", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M = metaFalsa();
  const ctx = await montar(dir, { juntarMs: 80, meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v" } }, { metaFetch: M.fetch, negocio: GB });
  try {
    await Promise.all([postMeta(ctx, [texto("hola", "50495552222")]), postMeta(ctx, [texto("quiero ver el menú", "50495552222")])]);
    await new Promise(r => setTimeout(r, 200));
    const a = M.enviados().filter(b => b.to === "50495552222").length;
    assert.equal(a, 1, "dos mensajes seguidos, una respuesta");
    for (const t of ["gracias", "👍", "Ok gracias 🙏"]) { await postMeta(ctx, [texto(t, "50495552222")]); await new Promise(r => setTimeout(r, 150)); }
    assert.equal(M.enviados().filter(b => b.to === "50495552222").length, a, "acuses sin respuesta");
    const sticker = i => ({ id: "wamid.st" + i, from: "50495552222", type: "sticker", sticker: { id: "x" } });
    await postMeta(ctx, [sticker(1)]); await postMeta(ctx, [sticker(2)]);
    assert.equal(M.enviados().filter(b => b.to === "50495552222").length, a + 1, "el aviso de 'solo leo texto' una sola vez");
  } finally { ctx.srv.close(); }
});

test("días del bot y tope por cliente: un día sin bot no se manda nada (la foto queda en Por atender); después del tope pasa al dueño una vez", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M = metaFalsa();
  const N = preparar({ ...JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/ejemplo.json"), "utf8")), diasBot: ["sabado"], topeRespuestas: 2 });
  let ahora = new Date("2026-12-14T12:00:00-06:00");   // lunes
  const ctx = await montar(dir, { meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v" } }, { metaFetch: M.fetch, negocio: N, now: () => ahora });
  try {
    const de = () => M.enviados().filter(b => b.to === "50495553333").length;
    await postMeta(ctx, [texto("precio del pollo?", "50495553333")]);
    assert.equal(de(), 0, "lunes: el bot no contesta");
    await postMeta(ctx, [{ id: "wamid.fx1", from: "50495553333", type: "image", image: { id: "foto1" } }]);
    assert.equal(de(), 0);
    assert.ok(ctx.app.locals.store.pedidos.some(p => p.tipo === "persona" && /día sin bot/.test(p.motivo)), "la foto queda en Por atender");
    ahora = new Date("2026-12-19T12:00:00-06:00");   // sábado
    await postMeta(ctx, [texto("menu", "50495553333")]); await postMeta(ctx, [texto("1", "50495553333")]);
    const n = de(); assert.ok(n >= 2, "sábado contesta");
    await postMeta(ctx, [texto("otra pregunta", "50495553333")]);
    assert.equal(de(), n + 1, "pasado el tope: un solo «ya le pasé su consulta»");
    assert.match(JSON.stringify(M.enviados().at(-1)), /Ya le pasé su consulta/);
    await postMeta(ctx, [texto("y otra", "50495553333")]);
    assert.equal(de(), n + 1, "y después nada más ese día");
  } finally { ctx.srv.close(); }
});

test("presentación: la primera respuesta dice que es el asistente virtual, en el mismo mensaje y una vez cada 12 h", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M = metaFalsa();
  const N = preparar({ ...JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/ejemplo.json"), "utf8")), presentacion: "🤖 Soy el asistente virtual." });
  const ctx = await montar(dir, { meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v" } }, { metaFetch: M.fetch, negocio: N });
  try {
    await postMeta(ctx, [texto("menu", "50495554444")]);
    const a = M.enviados().filter(b => b.to === "50495554444");
    assert.equal(a.length, 1, "un solo mensaje");
    assert.match(JSON.stringify(a[0]), /asistente virtual/);
    await postMeta(ctx, [texto("1", "50495554444")]);
    const b = M.enviados().filter(x => x.to === "50495554444");
    assert.doesNotMatch(JSON.stringify(b.slice(1)), /asistente virtual/, "solo la primera vez");
  } finally { ctx.srv.close(); }
});

test("audios: el bot los pasa a texto y contesta como a cualquier mensaje; si falla o se pasa del tope, pide que escriban", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M = metaFalsa();
  let falla = false; const oidos = [];
  const transcribir = async (buf, mime) => { oidos.push(mime); if (falla) throw new Error("Groq caído"); return { texto: "quiero ver el menú", segundos: 4, usd: 0.0001 }; };
  const ctx = await montar(dir, { limiteAudioUSD: 0.00015, meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v" } }, { metaFetch: M.fetch, negocio: GB, transcribir });
  try {
    const audio = (i, from = "50495556666") => ({ id: "wamid.au" + i, from, type: "audio", audio: { id: "AUDIO-CLIENTE", voice: true } });
    await postMeta(ctx, [audio(1)]);
    assert.equal(oidos[0], "audio/ogg");
    const r = M.enviados().filter(b => b.to === "50495556666");
    assert.equal(r.length, 1); assert.doesNotMatch(JSON.stringify(r[0]), /No pude escuchar|solo leo/);
    const s = ctx.app.locals.store.getSession("50495556666");
    assert.ok(s.convo.some(c => /🎤 quiero ver el menú/.test(c[0])), "el texto del audio queda en la conversación");
    falla = true;
    await postMeta(ctx, [audio(2)]);
    assert.match(JSON.stringify(M.enviados().at(-1)), /No pude escuchar su audio/);
    falla = false;
    await postMeta(ctx, [audio(3, "50495556667")]); await postMeta(ctx, [audio(4, "50495556667")]);
    assert.match(JSON.stringify(M.enviados().at(-1)), /No pude escuchar su audio/, "pasado el tope del día ya no se transcribe");
    assert.equal(oidos.length, 3);
  } finally { ctx.srv.close(); }
});

test("transcribir (Groq): manda el audio con modelo y español, y calcula el costo con mínimo 10 s", async () => {
  const { createTranscriptor, costo } = require("./transcribir");
  assert.equal(createTranscriptor({ apiKey: "" }), null);
  let pedido;
  const t = createTranscriptor({ apiKey: "gsk_x", fetch: async (url, op) => { pedido = { url, op }; return { ok: true, json: async () => ({ text: " Hola,  ¿tienen pierna? ", duration: 3.2 }) }; } });
  const r = await t(Buffer.from("x"), "audio/ogg");
  assert.equal(r.texto, "Hola, ¿tienen pierna?"); assert.equal(r.usd, costo(10));
  assert.match(pedido.url, /groq\.com/); assert.equal(pedido.op.headers.Authorization, "Bearer gsk_x");
  assert.equal(pedido.op.body.get("language"), "es"); assert.equal(pedido.op.body.get("model"), "whisper-large-v3-turbo");
  const t2 = createTranscriptor({ apiKey: "gsk_mala", fetch: async () => ({ ok: false, status: 401, json: async () => ({}) }) });
  assert.equal(await t2.revisar(), "clave mala");
  const t3 = createTranscriptor({ apiKey: "gsk_x", fetch: async () => ({ ok: true, status: 200, json: async () => ({ data: [{ id: "whisper-large-v3-turbo" }] }) }) });
  assert.equal(await t3.revisar(), "listo");
});

test("reenviar: tras una falla, el bot vuelve a mandar su última respuesta con disculpa, solo en el rango y solo una vez por chat", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M = metaFalsa();
  const ctx = await montar(dir, { meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v" } }, { metaFetch: M.fetch, now: () => new Date() });
  try {
    await postMeta(ctx, [texto("hola", "50495551111")]);
    const antes = M.enviados().length;
    const cookie = await entrar(ctx);
    const post = b => fetch(ctx.base + "/api/reenviar", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(b) });
    assert.equal((await fetch(ctx.base + "/api/reenviar", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status, 401);
    assert.equal((await post({ desde: "25:00", hasta: "1" })).status, 400);
    const p = await (await post({ desde: "00:00", hasta: "23:59", probar: true })).json();
    assert.equal(p.cuantos, 1); assert.equal(M.enviados().length, antes, "probar no manda nada");
    const r = await (await post({ desde: "00:00", hasta: "23:59" })).json();
    assert.equal(r.enviados, 1);
    const ult = M.enviados().at(-1);
    assert.equal(ult.to, "50495551111"); assert.match(JSON.stringify(ult), /Disculpe la demora, tuvimos una falla con WhatsApp/);
    assert.equal((await (await post({ desde: "00:00", hasta: "23:59", probar: true })).json()).cuantos, 0, "no se manda dos veces");
  } finally { ctx.srv.close(); }
});

// ---------- medidor (uso.js) ----------
async function postStatuses(ctx, statuses) {
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { statuses } }] }] });
  const sig = "sha256=" + require("crypto").createHmac("sha256", SECRETO).update(body).digest("hex");
  await fetch(ctx.base + "/meta", { method: "POST", headers: { "Content-Type": "application/json", "X-Hub-Signature-256": sig }, body });
  await ctx.app.locals.idle();
}
test("medidor: cuenta lo que manda el bot, lo que Meta cobra (solo lo nuestro, una vez), el uso de Claude, y lo guarda cifrado", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M = metaFalsa();
  const claude = claudeFalso([usar("u1", "ver_menu", {}), decir("Hola, ¿qué se le antoja?")]);
  const ctx = await montar(dir, { dataKey: "k".repeat(40), meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v" } }, { metaFetch: M.fetch, ia: createIA({ negocio: N, client: claude, model: "claude-haiku-5-5" }), negocio: N });
  try {
    await postMeta(ctx, [texto("hola, qué precios tienen?", "50495551234")]);
    const salidos = M.calls.filter(c => /\/messages$/.test(c.url) && c.body.to === "50495551234");
    assert.ok(salidos.length >= 1, "el bot contestó");
    const id = "wamid.out" + (M.calls.indexOf(salidos[0]) + 1);
    // Meta: sent (no cuenta), delivered cobrado, delivered repetido (no cuenta), y un mensaje que no es del bot (app del dueño)
    await postStatuses(ctx, [
      { id, status: "sent", recipient_id: "50495551234", pricing: { billable: true, category: "service", type: "regular" } },
      { id, status: "delivered", recipient_id: "50495551234", pricing: { billable: true, category: "service", type: "regular" } },
      { id: "wamid.app1", status: "delivered", recipient_id: "50495559999", pricing: { billable: false, category: "service", type: "free_customer_service" } },
    ]);
    const u = ctx.app.locals.uso.resumen();
    assert.equal(u.cobrados, 1); assert.equal(u.cobradosCliente, 1); assert.equal(u.gratis, 1);
    assert.equal(u.dias[0].gratis.otro, 1, "lo que no mandó el bot va aparte");
    assert.equal(u.dias[0].enviados.cliente.text >= 1 || u.dias[0].enviados.cliente.interactive >= 1, true);
    assert.equal(u.metaUSDEstimado, 0.01);
    // Claude: las dos llamadas del turno (ver_menu + respuesta) se suman
    assert.equal(u.dias[0].ia.turnos, 1); assert.equal(u.dias[0].ia.llamadas, 2); assert.equal(u.dias[0].ia.entrada, 20); assert.equal(u.dias[0].ia.salida, 20);
    assert.ok(u.dias[0].ia.usd > 0);
    // GET /api/uso: solo con sesión del panel o LEADS_TOKEN
    assert.equal((await fetch(ctx.base + "/api/uso")).status, 401);
    const r = await fetch(ctx.base + "/api/uso", { headers: { Authorization: "Bearer secreto" } });
    assert.equal(r.status, 200); assert.equal((await r.json()).cobrados, 1);
    // en disco: cifrado, sin teléfonos
    ctx.app.locals.uso.guardarYa();
    const crudo = fs.readFileSync(path.join(dir, "uso.json"), "utf8");
    assert.ok(!crudo.includes("cobrados") && !crudo.includes("5049555"), "uso.json va cifrado");
  } finally { ctx.srv.close(); }
});
test("tope diario de todo el bot: pasado el tope, la IA no se llama más y contesta el menú (aunque escriban números distintos)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M = metaFalsa();
  const claude = claudeFalso([decir("Hola, ¿qué se le antoja?"), decir("no debería llegar aquí")]);
  const logs = [];
  const ctx = await montar(dir, { limiteIATotal: 1, meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v" } }, { metaFetch: M.fetch, ia: createIA({ negocio: N, client: claude, model: "claude-haiku-5-5" }), negocio: N, log: m => logs.push(m) });
  try {
    await postMeta(ctx, [texto("hola, qué tienen?", "50495550001")]);
    assert.equal(claude.llamadas.length, 1, "la primera respuesta usa la IA");
    await postMeta(ctx, [texto("hola, qué tienen?", "50495550002")]);
    assert.equal(claude.llamadas.length, 1, "pasado el tope no se llama a Claude");
    assert.ok(M.calls.some(c => /\/messages$/.test(c.url) && c.body.to === "50495550002"), "el segundo cliente igual recibe respuesta (el menú)");
    assert.ok(logs.some(m => /tope diario del bot/.test(m)), "queda en el registro");
  } finally { ctx.srv.close(); }
});
test("medidor: los mensajes ya vistos sobreviven un reinicio (no contesta dos veces el reintento de Meta)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const M = metaFalsa();
  const cfg = { meta: { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v" } };
  const msg = texto("hola", "50495554321"), otro = texto("hola", "50495554321");
  let ctx = await montar(dir, cfg, { metaFetch: M.fetch, negocio: N });
  try { await postMeta(ctx, [msg]); await new Promise(r => setTimeout(r, 1200)); } finally { ctx.srv.close(); }
  const antes = M.enviados().length;
  assert.ok(antes > 0);
  ctx = await montar(dir, cfg, { metaFetch: M.fetch, negocio: N });
  try {
    await postMeta(ctx, [msg]); assert.equal(M.enviados().length, antes, "el mismo mensaje no se contesta otra vez");
    await postMeta(ctx, [otro]); assert.ok(M.enviados().length > antes, "un mensaje nuevo sí se contesta");
  } finally { ctx.srv.close(); }
});
test("prueba gratis: el panel ve los días que quedan y el contador; el aviso va UNA sola vez pegado al primer aviso al dueño", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/ejemplo.json"), "utf8"));
  const neg = () => preparar({ ...base, pruebaHasta: "2026-12-20", avisoPruebaDesde: "2026-12-14", mensajesIncluidos: 2000 });
  const pedirPersona = (ctx, tel) => (async () => { for (const Body of ["hola", "5", "Centro"]) await post(ctx, "/whatsapp", { From: tel, Body }); })();
  const conPrueba = ctx => ctx.sent.filter(m => /prueba gratis del asistente/.test(m.body || ""));
  // Saturday 13: too early, the owner's notice goes without it
  let ctx = await montar(dir, {}, { now: () => new Date("2026-12-13T11:00:00-06:00"), negocio: neg() });
  try { await pedirPersona(ctx, "whatsapp:+50433331111"); assert.ok(ctx.sent.some(m => /hablar con una persona/.test(m.body || ""))); assert.equal(conPrueba(ctx).length, 0); } finally { ctx.srv.close(); }
  const ahora = new Date("2026-12-14T11:00:00-06:00");
  ctx = await montar(dir, {}, { now: () => ahora, negocio: neg() });
  try {
    const n = await (await fetch(ctx.base + "/api/negocio", { headers: { Cookie: await entrar(ctx) } })).json();
    assert.deepEqual(n.prueba, { hasta: "2026-12-20", dias: 6 });
    assert.equal(n.uso.incluidos, 2000); assert.equal(n.uso.respuestas, 0);
    await pedirPersona(ctx, "whatsapp:+50433332222");
    await pedirPersona(ctx, "whatsapp:+50433333333");
    const p = conPrueba(ctx);
    assert.equal(p.length, 1, "una sola vez");
    assert.equal(p[0].to, "whatsapp:+50499990000"); assert.match(p[0].body, /hablar con una persona/, "va dentro del aviso del cliente, no aparte");
    assert.match(p[0].body, /termina el domingo 20 de diciembre \(quedan 6 días\)/);
  } finally { ctx.srv.close(); }
  ctx = await montar(dir, {}, { now: () => ahora, negocio: neg() });
  try { await pedirPersona(ctx, "whatsapp:+50433334444"); assert.equal(conPrueba(ctx).length, 0, "tras reiniciar no se repite"); } finally { ctx.srv.close(); }
});
test("mensualidad por Stripe: tras 2 días de gracia el bot se calla con los clientes y vuelve solo al pagar", async () => {
  const crypto = require("crypto");
  const { firmaStripe } = require("./suscripcion");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const WH = "whsec_prueba";
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/ejemplo.json"), "utf8"));
  let ahora = new Date("2026-12-23T11:00:00-06:00");
  const cfg = { suscripcion: { secreto: WH, graciaDias: 2, link: "https://buy.stripe.com/prueba" } };
  const ctx = await montar(dir, cfg, { now: () => ahora, negocio: preparar({ ...base, pruebaHasta: "2026-12-20" }) });
  const contesta = async tel => textoDe((await post(ctx, "/whatsapp", { From: tel, Body: "hola" })).xml).trim() !== "";
  const estado = async () => (await (await fetch(ctx.base + "/api/negocio", { headers: { Cookie: await entrar(ctx) } })).json()).suscripcion;
  const stripe = async (ev, firma = true) => {
    const body = JSON.stringify(ev), t = Math.floor(ahora.getTime() / 1000);
    const v1 = crypto.createHmac("sha256", firma ? WH : "otro").update(`${t}.${body}`).digest("hex");
    return fetch(ctx.base + "/stripe", { method: "POST", headers: { "Content-Type": "application/json", "Stripe-Signature": `t=${t},v1=${v1}` }, body });
  };
  const factura = (cus, finISO) => ({ type: "invoice.paid", created: Math.floor(ahora.getTime() / 1000), data: { object: { customer: cus, status: "paid", amount_paid: 1750000, currency: "hnl", period_end: Math.floor(ahora.getTime() / 1000), lines: { data: [{ period: { end: Math.floor(Date.parse(finISO) / 1000) } }] } } } });
  try {
    // no event from Stripe yet (webhook not created or wrong URL): can't know if they paid, so never cut nor warn
    ahora = new Date("2026-12-28T11:00:00-06:00");
    assert.equal(await estado(), null, "sin avisos de Stripe no hay corte");
    assert.ok(await contesta("whatsapp:+50433334440"), "sin avisos de Stripe sigue contestando");
    ahora = new Date("2026-12-23T11:00:00-06:00");
    assert.equal((await (await stripe({ type: "customer.created", created: Math.floor(ahora.getTime() / 1000), data: { object: {} } })).json()).hizo, "ignorado");
    let e = await estado();
    assert.equal(e.estado, "pendiente"); assert.equal(e.vence, "2026-12-22"); assert.equal(e.corte, "2026-12-24"); assert.equal(e.link, "https://buy.stripe.com/prueba");
    assert.ok(await contesta("whatsapp:+50433335555"), "en la gracia contesta");
    ahora = new Date("2026-12-24T09:00:00-06:00");
    assert.equal((await estado()).estado, "apagado");
    assert.equal(await contesta("whatsapp:+50433336666"), false, "sin pago no le contesta a los clientes");
    assert.ok(textoDe((await post(ctx, "/whatsapp", { From: "whatsapp:+50499990000", Body: "pedidos" })).xml).trim(), "al dueño sí");
    assert.equal((await stripe(factura("cus_A", "2027-01-24T09:00:00-06:00"), false)).status, 400, "firma mala");
    assert.equal((await estado()).estado, "apagado");
    assert.equal((await (await stripe(factura("cus_A", "2027-01-24T09:00:00-06:00"))).json()).hizo, "pagado");
    e = await estado();
    assert.equal(e.estado, "al_dia"); assert.equal(e.vence, "2027-01-24"); assert.equal(e.corte, "2027-01-26");
    assert.ok(await contesta("whatsapp:+50433337777"), "pagó: vuelve a contestar");
    assert.equal((await (await stripe(factura("cus_OTRO", "2027-06-01T00:00:00-06:00"))).json()).hizo, "otro", "pago de otro cliente no cuenta");
    assert.equal((await estado()).vence, "2027-01-24");
    ahora = new Date("2027-01-26T10:00:00-06:00");
    assert.equal(await contesta("whatsapp:+50433338888"), false, "no renovó: se apaga otra vez");
  } finally { ctx.srv.close(); }
  // persists across restarts (Render deploys)
  ahora = new Date("2027-01-20T10:00:00-06:00");
  const ctx2 = await montar(dir, cfg, { now: () => ahora, negocio: preparar({ ...base, pruebaHasta: "2026-12-20" }) });
  try { assert.equal((await (await fetch(ctx2.base + "/api/negocio", { headers: { Cookie: await entrar(ctx2) } })).json()).suscripcion.estado, "al_dia"); } finally { ctx2.srv.close(); }
  // "pagadoHasta" in the business file counts as paid (payment seen in Stripe before the webhook existed)
  ahora = new Date("2027-01-15T10:00:00-06:00");
  const dirP = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  fs.writeFileSync(path.join(dirP, "suscripcion.json"), JSON.stringify({ conectado: "2026-12-22T00:00:00Z" }));
  const ctxP = await montar(dirP, cfg, { now: () => ahora, negocio: preparar({ ...base, pruebaHasta: "2026-12-20", pagadoHasta: "2027-01-20" }) });
  try { const s = (await (await fetch(ctxP.base + "/api/negocio", { headers: { Cookie: await entrar(ctxP) } })).json()).suscripcion; assert.equal(s.estado, "al_dia"); assert.equal(s.vence, "2027-01-21"); } finally { ctxP.srv.close(); }
  // without STRIPE_WEBHOOK_SECRET it never cuts the bot
  ahora = new Date("2027-03-01T10:00:00-06:00");
  const ctx3 = await montar(fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-")), {}, { now: () => ahora, negocio: preparar({ ...base, pruebaHasta: "2026-12-20" }) });
  try { assert.ok(textoDe((await post(ctx3, "/whatsapp", { From: "whatsapp:+50433339999", Body: "hola" })).xml).trim()); assert.equal((await (await fetch(ctx3.base + "/stripe", { method: "POST" })).status), 404); } finally { ctx3.srv.close(); }
  assert.equal(firmaStripe(Buffer.from("{}"), "t=1,v1=00", WH, 1000), false);
});

test("correos: clic y apertura se anotan, solo van a enlaces del archivo, y /correos pide clave", async () => {
  const { createCorreos } = require("./correos");
  const correos = createCorreos({ lista: [{ id: "abc123xyz", asunto: "Prueba", para: "Ricardo", imagen: "https://clientiatech.com/x.png", enlaces: { pagar: "https://buy.stripe.com/x" } }], now: () => NOW });
  const app = createApp({ ...require("./server").loadConfig({ NEGOCIO: "negocios/ejemplo.json", DATA_DIR: "", LEADS_TOKEN: "secreto-largo" }), skipSignature: true }, { correos, client: null, meta: null, pasarela: null, transcribir: null });
  const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    let r = await fetch(`${base}/c/abc123xyz/ir/pagar`, { redirect: "manual" });
    assert.equal(r.status, 302); assert.equal(r.headers.get("location"), "https://buy.stripe.com/x");
    r = await fetch(`${base}/c/abc123xyz/ir/otro`, { redirect: "manual" }); assert.equal(r.status, 404);
    r = await fetch(`${base}/c/noexiste/ir/pagar`, { redirect: "manual" }); assert.equal(r.status, 404);
    r = await fetch(`${base}/c/abc123xyz/imagen.png`, { redirect: "manual" }); assert.equal(r.status, 302);
    const res = correos.resumen()[0];
    assert.equal(res.aperturas, 1); assert.equal(res.clics.length, 1); assert.equal(res.clics[0].que, "pagar");
    r = await fetch(`${base}/correos`, { method: "POST", body: new URLSearchParams({ clave: "mala" }) }); assert.equal(r.status, 401);
    r = await fetch(`${base}/correos`, { method: "POST", body: new URLSearchParams({ clave: "secreto-largo" }) });
    assert.equal(r.status, 200); const html = await r.text(); assert.match(html, /Abierto/); assert.match(html, /pagar/);
  } finally { srv.close(); }
});

test("pausaHasta: el producto no se ofrece hasta esa fecha (hora de Honduras) y vuelve solo después", () => {
  const base = { nombre: "X", sucursales: [{ id: "a", nombre: "A" }], menu: [{ categoria: "M", items: [{ id: "p", nombre: "Plato", precio: 10 }, { id: "q", nombre: "Otro", precio: 5 }] }] };
  const con = f => { const c = JSON.parse(JSON.stringify(base)); c.menu[0].items[0].pausaHasta = f; return preparar(c); };
  const hoy = new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10);
  assert.deepEqual(con(hoy).items.map(i => i.id), ["q"]);
  assert.deepEqual(con("2000-01-01").items.map(i => i.id), ["p", "q"]);
});

test("producto en pausa: el menú de respaldo dice cuándo vuelve y 'libra' sola no cambia chicharrón por pierna", () => {
  const { createEngine } = require("./engine");
  const { enPausa } = require("./negocio");
  const neg = preparar({ nombre: "X", sucursales: [{ id: "a", nombre: "A" }], menu: [
    { categoria: "S", items: [{ id: "ch", nombre: "Chicharrón de panceta (libra)", precio: 320, pausaHasta: "2999-01-16" }, { id: "ch2", nombre: "Chicharrón de panceta (media libra)", precio: 160, pausaHasta: "2999-01-16" }, { id: "g", nombre: "Guacamole (extra)", precio: 90 }] },
    { categoria: "E", items: [{ id: "p", nombre: "Pierna de cerdo (libra)", precio: 320 }] }] });
  assert.deepEqual(enPausa(neg).map(x => [x.nombre, x.vuelve]), [["Chicharrón de panceta", "2999-01-17"]]);
  assert.equal(neg.item("2 libras de chicharron"), null, "una unidad sola no es un producto");
  assert.equal(neg.item("pierna").id, "p");
  const motor = createEngine(neg);
  let r = motor.handle(null, "hola", NOW);
  r = motor.handle(r.state, "quiero 2 libras de chicharron", NOW);
  const txt = r.messages.map(m => m.text).join("\n");
  assert.match(txt, /Chicharrón de panceta\* no lo tenemos por ahora: vuelve a partir del 17 de enero/);
  assert.doesNotMatch(txt, /Su pedido[\s\S]*Pierna/);
});

test("instalación pendiente: el panel la muestra y, con fecha, tras 2 días de gracia el bot se pausa con los clientes", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/ejemplo.json"), "utf8"));
  let ahora = new Date("2026-12-27T11:00:00-06:00");
  const neg = extra => preparar({ ...base, instalacion: { pendiente: true, monto: 15000, ...extra } });
  const contesta = async (ctx, tel) => textoDe((await post(ctx, "/whatsapp", { From: tel, Body: "hola" })).xml).trim() !== "";
  const estado = async ctx => (await (await fetch(ctx.base + "/api/negocio", { headers: { Cookie: await entrar(ctx) } })).json()).instalacion;
  let ctx = await montar(dir, {}, { now: () => ahora, negocio: neg({}) });
  try {
    assert.deepEqual(await estado(ctx), { monto: 15000, estado: "pendiente" }, "sin fecha solo informa");
    ahora = new Date("2027-03-01T11:00:00-06:00");
    assert.ok(await contesta(ctx, "whatsapp:+50433331001"), "sin fecha nunca se pausa");
  } finally { ctx.srv.close(); }
  ahora = new Date("2026-12-27T11:00:00-06:00");
  ctx = await montar(dir, {}, { now: () => ahora, negocio: neg({ vence: "2026-12-28" }) });
  try {
    let e = await estado(ctx);
    assert.equal(e.estado, "pendiente"); assert.equal(e.vence, "2026-12-28"); assert.equal(e.corte, "2026-12-31");
    ahora = new Date("2026-12-30T11:00:00-06:00");
    assert.equal((await estado(ctx)).estado, "vencido");
    assert.ok(await contesta(ctx, "whatsapp:+50433331002"), "en la gracia contesta");
    ahora = new Date("2026-12-31T08:00:00-06:00");
    assert.equal((await estado(ctx)).estado, "apagado");
    assert.equal(await contesta(ctx, "whatsapp:+50433331003"), false, "sin pago no contesta a clientes");
    assert.ok(textoDe((await post(ctx, "/whatsapp", { From: "whatsapp:+50499990000", Body: "pedidos" })).xml).trim(), "al dueño sí");
  } finally { ctx.srv.close(); }
  ctx = await montar(dir, { instalacionPagada: true }, { now: () => ahora, negocio: neg({ vence: "2026-12-28" }) });
  try { assert.equal(await estado(ctx), null); assert.ok(await contesta(ctx, "whatsapp:+50433331004"), "pagada: contesta"); } finally { ctx.srv.close(); }
});

test("cupos.sinVenta: no ofrece días en ese rango, aunque el panel guarde la configuración", () => {
  const { aplicarAjustes, fechasCupos } = require("./negocio");
  const c = JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/con-sabor-a-pueblo.json"), "utf8"));
  const N = preparar(c);
  const ahora = new Date("2026-12-22T23:00:00Z");
  assert.deepEqual(fechasCupos(N, ahora).map(f => f.fecha), []);
  aplicarAjustes(N, { cupos: { dias: ["viernes", "sabado"], porTanda: 50, cierre: "23:59", anticipacion: 2, verDias: 60, cerrados: [], nota: "" } });
  const f = fechasCupos(N, ahora).map(f => f.fecha);
  assert.ok(f.every(x => x > "2027-01-17"), f.join(","));
  assert.equal(f[0], "2027-01-22");
});

// ---------- finanzas y facturas (finanzas.js) ----------
test("facturas: cuentas con ISV incluido (15 y 18 %), descuento repartido y total en letras", () => {
  const { calcularFactura, lempirasEnLetras } = require("./finanzas");
  const c = calcularFactura([{ nombre: "Carne asada", cantidad: 2, precio: 240, isv: 15 }, { nombre: "Cerveza", cantidad: 2, precio: 60, isv: 18 }, { nombre: "Agua", cantidad: 1, precio: 20, isv: 0 }]);
  assert.equal(c.total, 620); assert.equal(c.gravado15, 417.39); assert.equal(c.isv15, 62.61); assert.equal(c.gravado18, 101.69); assert.equal(c.isv18, 18.31); assert.equal(c.exento, 20);
  assert.equal(+(c.gravado15 + c.isv15 + c.gravado18 + c.isv18 + c.exento).toFixed(2), 620);
  const d = calcularFactura([{ nombre: "A", cantidad: 1, precio: 100, isv: 15 }, { nombre: "B", cantidad: 1, precio: 100, isv: 15 }], 50);
  assert.equal(d.total, 150); assert.equal(d.descuento, 50); assert.equal(+(d.gravado15 + d.isv15).toFixed(2), 150);
  assert.equal(lempirasEnLetras(1230.5), "Mil doscientos treinta lempiras con 50/100");
  assert.equal(lempirasEnLetras(21), "Veintiún lempiras con 00/100");
  assert.equal(lempirasEnLetras(1), "Un lempira con 00/100");
  assert.equal(lempirasEnLetras(100), "Cien lempiras con 00/100");
  assert.equal(lempirasEnLetras(251000.07), "Doscientos cincuenta y un mil lempiras con 07/100");
});

test("facturas: sin datos del SAR solo comprobantes sin valor fiscal; con CAI numera dentro del rango y no pasa la fecha límite", () => {
  const { createFinanzas } = require("./finanzas");
  let reloj = new Date("2026-12-20T15:00:00Z");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fin-")), archivo = path.join(dir, "finanzas.json");
  const fz = createFinanzas({ archivo, now: () => reloj });
  const linea = [{ nombre: "Pollo", cantidad: 1, precio: 195, isv: 15 }];
  const cv = fz.emitir({ lineas: linea });
  assert.equal(cv.fiscal, false); assert.equal(cv.num, "CV-000001"); assert.equal(cv.cliente, "Consumidor final");
  assert.ok(fz.todo().falta.length);
  assert.throws(() => fz.guardarFiscal({ rtn: "123" }), /14 números/);
  assert.throws(() => fz.guardarFiscal({ cai: "ABC" }), /CAI/);
  const sar = { razonSocial: "Ejemplo S. de R.L.", rtn: "0801-1990-123456", direccion: "Tegucigalpa", cai: "1a2b3c-4d5e6f-a1b2c3-d4e5f6-0a1b2c-3d", establecimiento: "000", punto: "001", tipo: "01", desde: 1, hasta: 2, fechaLimite: "2026-12-31" };
  assert.ok(fz.guardarFiscal(sar).falta.some(x => /autorizó/.test(x)), "sin confirmar la autorización del SAR no es factura");
  assert.deepEqual(fz.guardarFiscal({ ...sar, autorizado: true }).falta, []);
  const f1 = fz.emitir({ lineas: linea, cliente: "Inversiones Ejemplo", rtn: "08011990123457" });
  assert.equal(f1.fiscal, true); assert.equal(f1.num, "000-001-01-00000001"); assert.equal(f1.emisor.cai, "1A2B3C-4D5E6F-A1B2C3-D4E5F6-0A1B2C-3D"); assert.equal(f1.emisor.rango, "000-001-01-00000001 al 000-001-01-00000002");
  assert.throws(() => fz.emitir({ lineas: linea, rtn: "0801" }), /14 números/);
  assert.equal(fz.emitir({ lineas: linea }).num, "000-001-01-00000002");
  assert.throws(() => fz.emitir({ lineas: linea }), /Se terminaron los números/);
  assert.throws(() => fz.guardarFiscal({ ...sar, autorizado: true, hasta: 1 }), /rango termina antes/);
  fz.guardarFiscal({ ...sar, autorizado: true, hasta: 10 });
  reloj = new Date("2027-01-02T15:00:00Z");
  assert.throws(() => fz.emitir({ lineas: linea }), /venció/);
  assert.throws(() => fz.anular(f1.num, ""), /por qué/);
  assert.equal(fz.anular(f1.num, "RTN equivocado", "Dueño").anulada.motivo, "RTN equivocado");
  assert.throws(() => fz.anular(f1.num, "otra vez"), /ya estaba anulada/);
  // it survives a restart
  const otra = createFinanzas({ archivo, now: () => reloj });
  assert.equal(otra.todo().facturas.length, 3); assert.ok(otra.todo().facturas[1].anulada);
  assert.throws(() => otra.emitir({ lineas: [{ nombre: "", cantidad: 1, precio: 10, isv: 15 }] }), /nombre/);
  assert.throws(() => otra.emitir({ lineas: [{ nombre: "X", cantidad: 1, precio: 10, isv: 12 }] }), /Revise/);
});

test("finanzas: gastos, cierre de caja y costos se guardan y se validan", () => {
  const { createFinanzas } = require("./finanzas");
  const fz = createFinanzas({ archivo: null, now: () => new Date("2026-12-20T15:00:00Z") });
  assert.throws(() => fz.agregarGasto({ fecha: "2026-12-20", categoria: "Gas", monto: "abc" }), /monto/);
  assert.throws(() => fz.agregarGasto({ fecha: "2026-12-20", categoria: "Viajes", monto: 10 }), /categoría/);
  const g = fz.agregarGasto({ fecha: "2026-12-20", categoria: "Gas", monto: "L 1,250.50", descripcion: "Tambo" });
  assert.equal(g[0].monto, 1250.5);
  assert.equal(fz.borrarGasto(g[0].id).length, 0);
  assert.throws(() => fz.guardarCierre({ fecha: "2026-12-21", contado: 10 }), /no ha pasado/);
  assert.throws(() => fz.guardarCierre({ fecha: "2026-12-20" }), /contó/);
  assert.equal(fz.guardarCierre({ fecha: "2026-12-20", mostradorEfectivo: "500", contado: "1480", esperado: 1500 })["2026-12-20"].contado, 1480);
  const c = fz.guardarCostos({ costos: { pollo: "72", fantasma: 5, vacio: "" }, isv18: ["cerveza", "fantasma"] }, ["pollo", "cerveza", "vacio"]);
  assert.deepEqual(c, { costos: { pollo: 72 }, isv18: ["cerveza"] });
  const r = fz.resumen();
  assert.equal(r.hoy, "2026-12-20"); assert.equal(r.cierresUltimos7[0].diferencia, -20); assert.equal(r.platosConCosto, 1); assert.equal(r.facturacion.puedeEmitirFacturas, false);
});

test("finanzas: las rutas piden sesión, guardan desde el panel y entran en el respaldo", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
  const ctx = await montar(dir);
  try {
    assert.equal((await fetch(ctx.base + "/api/finanzas")).status, 401);
    assert.equal((await fetch(ctx.base + "/api/facturas", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status, 401);
    const cookie = await entrar(ctx), h = { Cookie: cookie, "Content-Type": "application/json" };
    const ini = await (await fetch(ctx.base + "/api/finanzas", { headers: h })).json();
    assert.deepEqual(ini.gastos, []); assert.ok(ini.falta.length); assert.ok(ini.categorias.includes("Planilla"));
    const g = await fetch(ctx.base + "/api/finanzas/gastos", { method: "POST", headers: h, body: JSON.stringify({ fecha: "2026-10-17", categoria: "Alquiler", monto: 15000 }) });
    assert.equal(g.status, 200); assert.equal((await g.json()).gastos[0].por, "Dueño");
    const mal = await fetch(ctx.base + "/api/finanzas/gastos", { method: "POST", headers: h, body: JSON.stringify({ fecha: "2026-10-17", categoria: "Alquiler", monto: 0 }) });
    assert.equal(mal.status, 400); assert.match((await mal.json()).error, /monto/);
    const ajeno = await fetch(ctx.base + "/api/finanzas/gastos", { method: "POST", headers: { ...h, Origin: "https://otro.sitio" }, body: JSON.stringify({ fecha: "2026-10-17", categoria: "Gas", monto: 1 }) });
    assert.equal(ajeno.status, 403);
    const cs = await (await fetch(ctx.base + "/api/finanzas/costos", { method: "POST", headers: h, body: JSON.stringify({ costos: { c3: 60, inventado: 9 } }) })).json();
    assert.deepEqual(cs.costos, { c3: 60 });
    const f = await (await fetch(ctx.base + "/api/facturas", { method: "POST", headers: h, body: JSON.stringify({ lineas: [{ nombre: "Combo 3 piezas", cantidad: 2, precio: 150, isv: 15 }], metodo: "tarjeta" }) })).json();
    assert.equal(f.num, "CV-000001"); assert.equal(f.total, 300); assert.equal(f.metodo, "tarjeta"); assert.equal(f.por, "Dueño");
    assert.ok(fs.existsSync(path.join(dir, "finanzas.json")));
    const { crearRespaldo } = require("./respaldo");
    assert.ok(crearRespaldo(dir, NOW).archivos["finanzas.json"], "el respaldo lleva las facturas");
    const seg = await (await fetch(ctx.base + "/api/seguridad", { headers: h })).json();
    assert.ok(seg.eventos.some(e => e.evento === "factura" && /CV-000001/.test(e.como)));
    const pan = await (await fetch(ctx.base + "/panel", { headers: { Cookie: cookie } })).text();
    assert.match(pan, /pintarFinanzas/); assert.match(pan, /COMPROBANTE DE VENTA/);
  } finally { ctx.srv.close(); }
});

// ---------- Clia, la asistente del panel ----------
test("Clia: contesta con datos de solo lectura, sin teléfonos, con sesión, mismo sitio y tope diario", async () => {
  const { tools: cliaTools } = require("./clia");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-clia-"));
  const llamadas = [];
  const cliaClient = { messages: { create: async req => {
    llamadas.push(JSON.parse(JSON.stringify(req)));
    if (llamadas.length % 2 === 1) return { stop_reason: "tool_use", usage: { input_tokens: 100, output_tokens: 10 }, content: [{ type: "tool_use", id: "t" + llamadas.length, name: "ventas", input: { desde: "2026-10-17", hasta: "2026-10-17" } }] };
    return { stop_reason: "end_turn", usage: { input_tokens: 120, output_tokens: 20 }, content: [{ type: "text", text: "Hoy vendió **L 355** en 1 pedido." }] };
  } } };
  const ctx = await montar(dir, { cliaLimiteDia: 40, cliaLimitePersona: 2 }, { cliaClient });
  try {
    // a real order, so the tool has something to read
    for (const Body of ["Hola", "2", "Zona Norte", "2 x2, 5", "Confirmar pedido", "Lo antes posible", "María López"]) await post(ctx, "/whatsapp", { From: "whatsapp:+50498765432", Body, NumMedia: "0" });
    await ctx.app.locals.idle();

    assert.equal((await fetch(ctx.base + "/api/clia")).status, 401);
    assert.equal((await fetch(ctx.base + "/panel/clia.js")).status, 401);
    assert.equal((await fetch(ctx.base + "/api/clia", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"pregunta":"hola"}' })).status, 401);
    const cookie = await entrar(ctx);
    const js = await fetch(ctx.base + "/panel/clia.js", { headers: { Cookie: cookie } });
    assert.equal(js.status, 200); assert.match(js.headers.get("content-type"), /javascript/);
    assert.match(await (await fetch(ctx.base + "/panel", { headers: { Cookie: cookie } })).text(), /<script src="\/panel\/clia\.js"/);
    assert.deepEqual(await (await fetch(ctx.base + "/api/clia", { headers: { Cookie: cookie } })).json(), { activo: true, nombre: "Clia", quedan: 2, limite: 2 });

    const pide = (pregunta, extra = {}) => fetch(ctx.base + "/api/clia", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json", ...extra }, body: JSON.stringify({ pregunta, historial: [{ rol: "clia", texto: "Hola" }, { rol: "yo", texto: "una antes" }, { rol: "clia", texto: "respuesta antes" }] }) });
    assert.equal((await pide("¿cuánto vendí?", { Origin: "https://otro.sitio" })).status, 403);
    const r = await pide("¿cuánto vendí hoy?");
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { respuesta: "Hoy vendió **L 355** en 1 pedido.", quedan: 1 });

    // what Claude got: the panel guide, history starting at a user turn, and the sales without phone numbers
    assert.match(llamadas[0].system[0].text, /Usted solo puede VER/);
    assert.match(llamadas[0].system[0].text, /Editar menú/);
    assert.equal(llamadas[0].messages[0].role, "user"); assert.equal(llamadas[0].messages.at(-1).content, "¿cuánto vendí hoy?");
    const resultado = JSON.parse(llamadas[1].messages.at(-1).content[0].content);
    assert.equal(resultado.total, 355); assert.equal(resultado.pedidos, 1);
    assert.equal(resultado.masPedido[0].producto, "Combo 3 piezas");
    assert.doesNotMatch(JSON.stringify(llamadas), /98765432/, "ningún teléfono de cliente llega a Claude");

    // only reading tools
    const nombres = cliaTools(preparar(JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/ejemplo.json"), "utf8"))), []).map(t => t.name);
    assert.deepEqual(nombres, ["ventas", "buscar_pedidos", "ver_menu", "ver_configuracion", "por_atender", "mensajes_bot"]);

    // the cap per person, and it does not touch the WhatsApp bot's meter
    assert.equal((await pide("otra")).status, 200);
    const tope = await pide("una más");
    assert.equal(tope.status, 429); assert.match((await tope.json()).error, /preguntas de hoy/);
    assert.equal(llamadas.length, 4, "pasado el tope no se llama a Claude");
    const uso = await (await fetch(ctx.base + "/api/uso", { headers: { Cookie: cookie } })).json();
    assert.equal(uso.iaTurnos, 0, "Clia no suma al medidor del bot");
    assert.ok(fs.existsSync(path.join(dir, "clia.json")));
  } finally { ctx.srv.close(); }
});

test("Clia: sin llave de Claude queda apagada y lo dice", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rest-clia-"));
  const ctx = await montar(dir);
  try {
    const cookie = await entrar(ctx);
    assert.deepEqual(await (await fetch(ctx.base + "/api/clia", { headers: { Cookie: cookie } })).json(), { activo: false, nombre: "Clia" });
    assert.equal((await fetch(ctx.base + "/api/clia", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: '{"pregunta":"hola"}' })).status, 503);
  } finally { ctx.srv.close(); }
});

// ---------- revisión del 30-dic-2026: errores encontrados leyendo el código, cada uno con su prueba ----------
const META = { token: "EAAtoken", phoneId: "1234", appSecret: SECRETO, verifyToken: "v" };
const carpeta = () => fs.mkdtempSync(path.join(os.tmpdir(), "rest-bot-"));
const cuerpo = m => (m.text && m.text.body) || (m.interactive && m.interactive.body.text) || "";

test("un «ok», «dale» o 👍 que contesta una pregunta del bot no se ignora; «gracias» sí", async () => {
  const M = metaFalsa(), CLI = "50495553333", a = () => M.enviados().filter(b => b.to === CLI).length;
  const claude = claudeFalso([decir("*2 combos de 3 piezas: L 300.*\n¿Se lo confirmo?"), decir("Listo, quedó."), decir("¿Se lo confirmo?"), decir("Hecho."), decir("Abrimos a las 10.\n¿Algo más?")]);
  const ctx = await montar(carpeta(), { meta: META }, { metaFetch: M.fetch, negocio: gambosCon({}), ia: createIA({ negocio: GB, client: claude }) });
  try {
    await postMeta(ctx, [texto("quiero 2 combos", CLI)]); assert.equal(a(), 1);
    await postMeta(ctx, [texto("gracias", CLI)]); assert.equal(a(), 1, "gracias no se contesta (Meta cobra cada mensaje)");
    await postMeta(ctx, [texto("Dale", CLI)]); assert.equal(a(), 2, "el sí del cliente llega a la IA");
    await postMeta(ctx, [texto("ok", CLI)]); assert.equal(a(), 2, "sin pregunta pendiente, ok no se contesta");
    await postMeta(ctx, [texto("otro igual", CLI)]);
    await postMeta(ctx, [texto("👍", CLI)]); assert.equal(a(), 4, "👍 también es un sí");
    assert.match(JSON.stringify(claude.llamadas.at(-1).body.messages.at(-1)), /"sí"/);
    await postMeta(ctx, [texto("a qué hora abren", CLI)]);
    await postMeta(ctx, [texto("perfecto", CLI)]); assert.equal(a(), 5, "«¿Algo más?» no es una pregunta que espere un sí");
  } finally { ctx.srv.close(); }
  // menu engine: "ok" at "Confirmar pedido" moves on
  const M2 = metaFalsa(), ctx2 = await montar(carpeta(), { meta: META }, { metaFetch: M2.fetch, negocio: gambosCon({}) });
  try {
    for (const t of ["hola", "quiero un duo de mar", "ok"]) await postMeta(ctx2, [texto(t, CLI)]);
    assert.match(cuerpo(M2.enviados().at(-1)), /Qué salsa/);
  } finally { ctx2.srv.close(); }
});

test("envío cotizado: «dale» o 👍 lo acepta, y una pregunta que empieza con «no» no cancela el pedido", async () => {
  const M = metaFalsa(), CLI = "50495554444";
  const LB = cargarNegocio("negocios/libbys-cajun.json");
  LB.repartidores = [{ id: "beto", nombre: "Beto", tel: "50497770001", activo: true }];
  const ctx = await montar(carpeta(), { meta: META }, { metaFetch: M.fetch, negocio: LB });
  const st = ctx.app.locals.store, poner = n => st.addPedido({ n, tipo: "pedido", nombre: "Ana", tel: "+" + CLI, fecha: NOW.toISOString(), estado: "por_envio", entrega: "domicilio", envio: 60, total: 300, lineas: [], sucursal: LB.sucursales[0].nombre, direccion: "Col. X" });
  st.setSession(CLI, { state: null, convo: [["hola", 1], ["Su envío cuesta L 60.", 0]] });
  try {
    poner("PED-2001");
    for (const t of ["No entiendo, ¿cuánto es el total?", "no me ha dicho cuánto tarda", "Carolina López"]) { await postMeta(ctx, [texto(t, CLI)]); assert.equal(st.getPedido("PED-2001").estado, "por_envio", t); }
    await postMeta(ctx, [texto("dale", CLI)]); assert.equal(st.getPedido("PED-2001").estado, "nuevo");
    poner("PED-2002"); await postMeta(ctx, [texto("👍", CLI)]); assert.equal(st.getPedido("PED-2002").estado, "nuevo");
    for (const [i, t] of ["no", "No, gracias", "no, muy caro", "cancelar", "ya no", "no, mejor no"].entries()) { poner("PED-210" + i); await postMeta(ctx, [texto(t, CLI)]); assert.equal(st.getPedido("PED-210" + i).estado, "cancelado", t); }
  } finally { ctx.srv.close(); }
});

test("ia: si Claude falla después de crear el pedido, el cliente recibe su número y no el menú", async () => {
  const pedido = usar("t1", "crear_pedido", { nombre: "Ana", sucursal: "centro", productos: [{ id: "c3", cantidad: 2 }], hora: "7" });
  const claude = claudeFalso([pedido, new Error("529 overloaded"), decir("Hola de nuevo.")]);
  const ctx = await montar(null, {}, { ia: createIA({ negocio: N, client: claude }) });
  try {
    const t = textoDe((await post(ctx, "/whatsapp", { From: "whatsapp:+50455557777", Body: "sí, confirmo" })).xml);
    assert.match(t, /PED-1001/); assert.match(t, /L 300/); assert.doesNotMatch(t, /Gracias por escribirle/);
    assert.equal(ctx.app.locals.store.pedidos.length, 1);
    await post(ctx, "/whatsapp", { From: "whatsapp:+50455557777", Body: "a qué hora está?" });
    assert.match(JSON.stringify(claude.llamadas.at(-1).body.messages), /PED-1001/, "la IA recuerda el pedido en el siguiente mensaje");
  } finally { ctx.srv.close(); }
  const c2 = claudeFalso([usar("t2", "pasar_a_persona", { motivo: "queja" }), new Error("timeout")]);
  const ctx2 = await montar(null, {}, { ia: createIA({ negocio: N, client: c2 }) });
  try { assert.match(textoDe((await post(ctx2, "/whatsapp", { From: "whatsapp:+50455558888", Body: "tengo una queja" })).xml), /Ya le pasé su mensaje/); } finally { ctx2.srv.close(); }
  // it pays before: the payment data goes out too
  const cob = preparar({ ...JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/ejemplo.json"), "utf8")), cobro: { desde: 0, transferencia: "Banco de prueba 000" } });
  const ctx3 = await montar(null, {}, { negocio: cob, ia: createIA({ negocio: cob, client: claudeFalso([pedido, new Error("timeout")]) }) });
  try { assert.match(textoDe((await post(ctx3, "/whatsapp", { From: "whatsapp:+50455559999", Body: "sí" })).xml), /PED-1001[\s\S]*Banco de prueba 000[\s\S]*comprobante/); } finally { ctx3.srv.close(); }
});

test("pausa en modo menú: el comprobante de un pedido por pagar igual se recibe", async () => {
  const neg = gambosCon({ pausa: { activo: true, mensaje: "Hoy no abrimos." } }), CLI = "+50455551212";
  const ctx = await montar(null, {}, { negocio: neg });
  try {
    ctx.app.locals.store.addPedido({ n: "PED-1500", tipo: "pedido", nombre: "Ana", tel: CLI, fecha: NOW.toISOString(), estado: "por_pagar", total: 300, lineas: [], sucursal: neg.sucursales[0].nombre });
    assert.match(textoDe((await post(ctx, "/whatsapp", { From: "whatsapp:" + CLI, Body: "", NumMedia: "1", MediaUrl0: "https://x.test/a.jpg" })).xml), /Recibimos su comprobante del pedido \*PED-1500/);
    assert.equal(ctx.app.locals.store.getPedido("PED-1500").comprobante, true);
    assert.match(textoDe((await post(ctx, "/whatsapp", { From: "whatsapp:" + CLI, Body: "hola" })).xml), /Hoy no abrimos/);
  } finally { ctx.srv.close(); }
});

const eco = (ctx, to) => { const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "smb_message_echoes", value: { message_echoes: [{ from: "50431699031", to, id: "wamid.eco" + Math.random(), type: "text", text: { body: "Ya le atiendo" } }] } }] }] });
  return fetch(ctx.base + "/meta", { method: "POST", headers: { "Content-Type": "application/json", "X-Hub-Signature-256": "sha256=" + require("crypto").createHmac("sha256", SECRETO).update(body).digest("hex") }, body }); };

test("deploy: el bot recuerda qué chats atiende el dueño, y contesta los mensajes que venían en camino antes de cerrar", async () => {
  const dir = carpeta(), M = metaFalsa(), CLI = "50495556666", OTRO = "50495556667";
  const cfg = { dataKey: "llave-de-prueba", juntarMs: 400, meta: { ...META, pausaDuenoMin: 60 } };
  const a = to => M.enviados().filter(b => b.to === to).length;
  let ctx = await montar(dir, cfg, { metaFetch: M.fetch, negocio: gambosCon({}) });
  await eco(ctx, CLI);
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { messages: [texto("hola", OTRO)] } }] }] });
  await fetch(ctx.base + "/meta", { method: "POST", headers: { "Content-Type": "application/json", "X-Hub-Signature-256": "sha256=" + require("crypto").createHmac("sha256", SECRETO).update(body).digest("hex") }, body });
  assert.equal(a(OTRO), 0, "todavía espera por si escribe algo más");
  await ctx.app.locals.cerrar(5000); ctx.srv.close();
  assert.equal(a(OTRO), 1, "se contesta antes de cerrar");
  for (const f of ["vistos.json", "atendiendo.json", "sessions.json"]) assert.ok(fs.existsSync(path.join(dir, f)), f);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, "atendiendo.json"), "utf8"), /5049555/, "cifrado");
  ctx = await montar(dir, { ...cfg, juntarMs: 0 }, { metaFetch: M.fetch, negocio: gambosCon({}) });
  try {
    await postMeta(ctx, [texto("hola", CLI)]);
    assert.equal(a(CLI), 0, "después del deploy el bot sigue callado en ese chat");
  } finally { ctx.srv.close(); }
});

test("si el dueño contesta mientras el bot junta los mensajes, el bot no se mete", async () => {
  const M = metaFalsa(), CLI = "50495556668";
  const ctx = await montar(carpeta(), { juntarMs: 150, meta: { ...META, pausaDuenoMin: 60 } }, { metaFetch: M.fetch, negocio: gambosCon({}) });
  try {
    const p = postMeta(ctx, [texto("hola", CLI)]);
    await new Promise(r => setTimeout(r, 60)); await eco(ctx, CLI); await p;
    assert.equal(M.enviados().filter(b => b.to === CLI).length, 0);
    assert.ok(ctx.app.locals.store.getSession(CLI).convo.some(c => c[0] === "hola"), "queda en el chat");
  } finally { ctx.srv.close(); }
});

test("encargos vencidos: después de la fecha límite ni la IA ni el menú los ofrecen", () => {
  const C = preparar(leerCSP()), { ejecutar, notasVigentes } = require("./ia");
  const antes = new Date("2026-12-28T20:00:00-06:00"), cerrado = new Date("2026-12-29T09:00:00-06:00"), pasado = new Date("2027-01-02T09:00:00-06:00");
  const pierna = d => ejecutar(C, "ver_menu", {}, { now: d }).menu.find(i => i.id === "pierna");
  assert.ok(pierna(antes) && !pierna(antes).cerrado);
  assert.match(pierna(cerrado).cerrado, /ya no se reciben/i);
  assert.equal(pierna(pasado), undefined);
  const menu = d => { const e = createEngine(C); return e.handle(e.handle(null, "hola", d).state, "1", d).messages.map(toText).join("\n"); };
  assert.match(menu(antes), /\d\. Pierna/); assert.doesNotMatch(menu(cerrado), /\d\. Pierna/);
  // nothing else on sale (the file as it is, everything paused): it says so instead of an empty menu
  const real = preparar(JSON.parse(fs.readFileSync(path.join(__dirname, "negocios/con-sabor-a-pueblo.json"), "utf8")));
  if (real.items.every(i => i.encargo)) { const x = createEngine(real); for (const t of ["1", "2"]) assert.match(x.handle(x.handle(null, "hola", cerrado).state, t, cerrado).messages.map(toText).join("\n"), /no tenemos productos a la venta por aquí\. Volvemos a partir del 18 de enero/); }
  assert.match(require("./ia").system(real), /este dato es más nuevo y manda|Ahora vendemos VIERNES/, "las notas largas llegan completas");
  const e = createEngine(C), r = e.handle(e.handle(null, "hola", cerrado).state, "quiero 5 libras de pierna", cerrado);
  assert.match(r.messages.map(toText).join("\n"), /Ya se cerraron los pedidos de Pierna/, "se dice de una vez, no al final");
  const { derivarPor } = require("./negocio");
  assert.match(derivarPor(C, "hay pierna en san pedro para el 31?", antes).mensaje, /31 de diciembre sí hay/);
  assert.doesNotMatch(derivarPor(C, "hay pierna en san pedro?", pasado).mensaje, /31|24/);
  assert.doesNotMatch(notasVigentes(C, pasado).join("\n"), /31 de diciembre \(jueves\) hay pierna/);
  assert.match(notasVigentes(C, cerrado).join("\n"), /pierna[^.]*ya se cerraron/i);
});

test("store: un pedido apartado para una fecha futura no se archiva; panel: un pedido abierto viejo se ve aunque haya más de 500", async () => {
  const dir = carpeta(); let ahora = Date.parse("2026-12-20T15:00:00Z");
  fs.writeFileSync(path.join(dir, "pedidos.json"), JSON.stringify([
    { n: "PED-1001", tipo: "pedido", tel: "+50411112222", fecha: "2026-11-10T18:00:00Z", estado: "listo", diaFecha: "2026-12-24" },
    { n: "PED-1002", tipo: "pedido", tel: "+50411112222", fecha: "2026-11-10T18:00:00Z", estado: "entregado", diaFecha: "2026-11-14" }]));
  const s = createStore(dir, { now: () => ahora }); s.flush();
  assert.deepEqual(s.pedidos.map(p => p.n), ["PED-1001"]);
  const ctx = await montar(null);
  try {
    const st = ctx.app.locals.store;
    st.pedidos.push({ n: "PED-1", tipo: "pedido", tel: "+504", fecha: NOW.toISOString(), estado: "por_pagar" }, { n: "PED-2", tipo: "pedido", tel: "+504", fecha: NOW.toISOString(), estado: "entregado" });
    for (let i = 0; i < 500; i++) st.pedidos.push({ n: "AS-" + i, tipo: "persona", tel: "+504", fecha: NOW.toISOString(), estado: "atendido" });
    const l = await (await fetch(ctx.base + "/api/pedidos", { headers: { Cookie: await entrar(ctx) } })).json();
    assert.equal(l.length, 501); assert.equal(l.at(-1).n, "PED-1");
  } finally { ctx.srv.close(); }
});

test("panel: cerrar un pedido sin pagar como «No vino» no le dice al cliente que su pago llegó", async () => {
  const ctx = await montar(null);
  try {
    const st = ctx.app.locals.store, poner = n => st.addPedido({ n, tipo: "pedido", nombre: "Ana", tel: "+50455550001", fecha: NOW.toISOString(), estado: "por_pagar", total: 100, lineas: [], sucursal: "Centro" });
    const Cookie = await entrar(ctx), mover = (n, estado) => fetch(`${ctx.base}/api/pedidos/${n}/estado`, { method: "POST", headers: { Cookie, "Content-Type": "application/json" }, body: JSON.stringify({ estado }) });
    poner("PED-1"); await mover("PED-1", "no_vino"); await ctx.app.locals.idle();
    assert.equal(ctx.sent.length, 0); assert.ok(!st.getPedido("PED-1").pagado);
    poner("PED-3"); await mover("PED-3", "nuevo"); await ctx.app.locals.idle();
    assert.equal(ctx.sent.length, 1); assert.equal(st.getPedido("PED-3").pagado, true);
  } finally { ctx.srv.close(); }
});
