// Guiones de los videos de capacitación. Cada escena tiene:
//   narra  lo que dice la voz (y sale escrito abajo). Frases cortas, de usted, como se habla en Honduras.
//   antes  lo que se hace en el panel ANTES de la captura (navegar, abrir algo)
//   foco   lo que se ilumina en la pantalla (selector o función que devuelve un locator)
//   toque  lo que se toca al final de la escena: se ve el dedo y la escena siguiente muestra el resultado
// Escenas de tipo "titulo" y "cierre" no llevan captura.
const nav = v => `#nav2 .nav[data-v="${v}"]`;
const btn = (n, e) => `button[data-n="${n}"][data-e="${e}"]`;
const tarjeta = n => `#vista article.tk:has(button[data-ficha="${n}"])`;
const ir = v => async p => { await p.click(nav(v)); await p.waitForTimeout(500); };

const CIERRE = { tipo: "cierre", narra: "¿Le quedó alguna duda? Escríbanos por WhatsApp y le ayudamos." };

export const VIDEOS = [
  {
    id: "1-entrar", numero: 1, titulo: "Entrar a su panel",
    escenas: [
      { tipo: "titulo", narra: "En este video: cómo entrar a su panel y dejarlo a mano en su celular." },
      { login: true, narra: "Abra la dirección que le mandamos por WhatsApp. Termina en barra panel.", foco: "form" },
      { login: true, narra: "Escriba su correo y su contraseña. La primera vez use la temporal que le mandamos.", foco: "input[name=clave]", antes: async p => { await p.fill("input[name=correo]", "dueno@ejemplo.hn"); await p.fill("input[name=clave]", "ejemplo2026"); }, toque: "button[type=submit]" },
      { narra: "Listo, ya está adentro. La sesión dura doce horas; después le vuelve a pedir la contraseña.", foco: ".top" },
      { narra: "Para tenerlo a mano, abra el menú del navegador y toque Agregar a pantalla de inicio. Queda como una aplicación más.", foco: null },
      CIERRE,
    ],
  },
  {
    id: "2-hoy", numero: 2, titulo: "Su día en una pantalla",
    escenas: [
      { tipo: "titulo", narra: "En este video: cómo leer la pantalla Hoy, lo primero que ve al entrar." },
      { antes: ir("hoy"), narra: "Arriba está lo que se vendió hoy por WhatsApp, cuántos pedidos van y el ticket promedio.", foco: "#vista section.pulso" },
      { narra: "Abajo de eso: cuántos pedidos faltan por preparar, cuántos están listos para entregar y cuántos clientes quieren hablar con una persona.", foco: "#vista .stats" },
      { narra: "En Ahora mismo están los pedidos que siguen abiertos. Puede moverlos desde aquí sin cambiar de pantalla.", foco: "#vista section.cola" },
      { narra: "Abajo, en la barra, están las demás secciones: Atender, Pedidos y Cocina.", foco: "#nav2" },
      CIERRE,
    ],
  },
  {
    id: "3-pedidos", numero: 3, titulo: "Mover un pedido, de nuevo a entregado",
    escenas: [
      { tipo: "titulo", narra: "En este video: cómo mover un pedido, desde que entra hasta que se entrega." },
      { antes: ir("hoy"), narra: "Cada pedido que entra por WhatsApp aparece en Pedidos. Tóquelo abajo, en la barra.", toque: nav("pedidos") },
      { narra: "Arriba ve cuántos pedidos hay en cada paso: nuevos, en cocina y listos.", foco: "#vista .chips" },
      { narra: "Cada tarjeta dice quién pidió, qué pidió, el total, y si pasa a recoger o es a domicilio.", foco: tarjeta("PED-1011") },
      { narra: "Cuando la cocina empieza a prepararlo, toque A cocina.", foco: btn("PED-1011", "cocina"), toque: btn("PED-1011", "cocina") },
      { narra: "El pedido pasó a En cocina. Cuando ya esté empacado, toque Listo.", foco: btn("PED-1011", "listo"), toque: btn("PED-1011", "listo") },
      { narra: "Al tocar Listo, al cliente le llega un WhatsApp: si pasa a recoger, que ya está listo; si es a domicilio, que ya va en camino.", antes: async p => { await p.click('#vista .chips button[data-f="listo"]'); await p.waitForTimeout(400); }, foco: tarjeta("PED-1011") },
      { narra: "Cuando el cliente se lo lleva y paga, toque Entregado. Ahí se suma a la venta del día.", foco: btn("PED-1011", "entregado"), toque: btn("PED-1011", "entregado") },
      { narra: "Si un pedido no va, toque Cancelar mientras está nuevo. El panel le pregunta antes, y al cliente le llega un aviso.", antes: async p => { await p.click('#vista .chips button[data-f="nuevo"]'); await p.waitForTimeout(400); }, foco: btn("PED-1012", "cancelado") },
      { narra: "Y con el botón de WhatsApp abre la conversación con el cliente, por si quiere confirmarle algo.", foco: `${tarjeta("PED-1012")} a[href*="wa.me"]` },
      CIERRE,
    ],
  },
  {
    id: "4-cocina", numero: 4, titulo: "La pantalla de la cocina",
    escenas: [
      { tipo: "titulo", narra: "En este video: la pantalla de la cocina, para el personal." },
      { antes: ir("cocina"), narra: "Deje esta pantalla abierta en una tablet o un celular en la cocina.", foco: null },
      { narra: "Toque Activar sonido, para que suene cada vez que entra un pedido.", foco: "#son", toque: "#son" },
      { narra: "Cada tarjeta es un pedido: el número, el nombre del cliente, lo que lleva y si es a domicilio.", foco: tarjeta("PED-1009") },
      { narra: "Cuando esté empacado, toque Listo. Al cliente le llega su aviso por WhatsApp.", foco: btn("PED-1009", "listo"), toque: btn("PED-1009", "listo") },
      { narra: "Cuando llegue el cliente, pídale el número de pedido, el que empieza con PED. El total es el mismo que el bot le dio.", foco: null },
      CIERRE,
    ],
  },
  {
    id: "5-atender", numero: 5, titulo: "Clientes que piden una persona",
    escenas: [
      { tipo: "titulo", narra: "En este video: los clientes que piden hablar con una persona." },
      { antes: ir("personas"), narra: "Cuando el bot no puede resolver algo, como una queja o un pedido grande, el cliente queda aquí, en Atender.", foco: "#vista div.card:has(div.fila a.wa)" },
      { narra: "Cada fila dice qué necesita el cliente y hace cuánto escribió.", foco: "#vista div.fila:has(a.wa) >> nth=0" },
      { narra: "Toque el número y se abre su conversación de WhatsApp para contestarle.", foco: "#vista div.fila a.wa >> nth=0" },
      { narra: "Cuando ya lo atendió, toque Atendido. Revise esta sección varias veces al día: es lo único que el bot deja en sus manos.", foco: "#vista div.fila:has(a.wa) button >> nth=0" },
      CIERRE,
    ],
  },
  {
    id: "6-bot", numero: 6, titulo: "Cómo contesta el bot",
    escenas: [
      { tipo: "titulo", narra: "En este video: cómo cambiar la forma en que contesta el bot." },
      { antes: async p => { await p.click("[data-mas]"); await p.waitForTimeout(300); await p.click('#mas .nav[data-v="ajustes"]'); await p.waitForTimeout(500); }, narra: "Entre a Más y luego a Configuración.", foco: null },
      { narra: "Aquí escoge cómo contesta: conversando con inteligencia artificial, solo con un menú de opciones, o apagado, si prefiere atender usted.", foco: "#aj-bot" },
      { narra: "Si un día se llena el local, prenda el modo saturado: el bot contesta preguntas pero no toma pedidos.", foco: p => p.locator('input[data-k="saturado.activo"]').locator("xpath=ancestor::div[contains(@class,'campo')][1]") },
      { narra: "Los cambios se aplican al instante, en cuanto toca Guardar.", foco: null },
      CIERRE,
    ],
  },
];
