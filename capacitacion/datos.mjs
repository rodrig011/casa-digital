// Datos FICTICIOS para los videos de capacitación. Ningún nombre, teléfono ni pedido es de un cliente real.
// El restaurante es "Su Restaurante" con el menú de bot-restaurante/negocios/ejemplo.json.
export const AHORA = new Date("2026-12-18T19:06:00-06:00").getTime();   // viernes 7:06 pm en Honduras

const MENU = { c2: ["Combo 2 piezas", 115], c3: ["Combo 3 piezas", 150], fam: ["Combo familiar 8 piezas", 420], papas: ["Papas grandes", 45], ref: ["Refresco 2 litros", 55] };
// [n, nombre, lineas, estado, entrega, dónde/hora, minutos atrás]
const P = [
  [1012, "Carlos R.", [["fam", 1]], "nuevo", "recoger", "7:40 pm", 2],
  [1011, "Ana M.", [["c2", 2], ["ref", 1]], "nuevo", "domicilio", "Col. Kennedy, bloque 3, casa 12", 6],
  [1010, "Familia Zelaya", [["fam", 1], ["papas", 2]], "cocina", "recoger", "7:30 pm", 14],
  [1009, "Josué P.", [["c3", 2]], "cocina", "domicilio", "Res. El Trapiche, bloque B, casa 4", 21],
  [1008, "Mariela S.", [["c2", 1], ["papas", 1]], "listo", "recoger", "7:15 pm", 30],
  [1007, "Óscar L.", [["c3", 1], ["ref", 1]], "entregado", "recoger", "6:50 pm", 48],
  [1006, "Denis A.", [["fam", 1], ["ref", 1]], "entregado", "domicilio", "Col. Miraflores, casa 2210", 63],
  [1005, "Karen V.", [["c2", 3]], "entregado", "recoger", "6:40 pm", 75],
  [1004, "Luis F.", [["c3", 1], ["papas", 1]], "entregado", "recoger", "6:20 pm", 95],
  [1003, "Gabriela T.", [["c2", 2]], "entregado", "recoger", "5:30 pm", 150],
  [1002, "Héctor M.", [["fam", 1]], "entregado", "domicilio", "Col. Palmira, casa 18", 260],
  [1001, "Sonia R.", [["c3", 1], ["ref", 1]], "entregado", "recoger", "12:40 pm", 400],
];
const fecha = min => new Date(AHORA - min * 60000).toISOString();
const tel = i => "+5040000" + String(2000 + i);

export function pedidos() {
  const ped = P.map(([n, nombre, ls, estado, entrega, donde, min], i) => {
    const lineas = ls.map(([id, cantidad]) => ({ id, nombre: MENU[id][0], precio: MENU[id][1], cantidad, subtotal: MENU[id][1] * cantidad }));
    const total = lineas.reduce((a, l) => a + l.subtotal, 0);
    return { tipo: "pedido", n: "PED-" + n, nombre, sucursal: "Centro", sucursalId: "centro", lineas, total,
      resumen: lineas.map(l => `${l.cantidad} × ${l.nombre}`).join(" · "), tel: tel(i),
      ...(entrega === "domicilio" ? { entrega: "domicilio", direccion: donde, hora: "A domicilio, lo antes posible" } : { hora: donde }),
      fecha: fecha(min), estado };
  });
  // clientes que pidieron hablar con una persona
  ped.push({ tipo: "persona", n: "AS-1002", nombre: null, sucursal: "Centro", motivo: "Pregunta si hacen pedidos para un cumpleaños de 30 personas", tel: tel(20), fecha: fecha(4), estado: "nuevo" });
  ped.push({ tipo: "persona", n: "AS-1001", nombre: null, sucursal: "Centro", motivo: "Dice que le faltó un refresco en su pedido", tel: tel(21), fecha: fecha(17), estado: "nuevo" });
  return ped;
}
