# Arte para los estados de Ricardo (Con Sabor a Pueblo)

Ricardo pidió (07-12-2026) un arte para sus historias de WhatsApp que promocione el chat automático de Clientia Tech a otros negocios, sin invitar a pedir comida.

- `estado-clientia.png` (1080x1920): sigue el póster "Haz tu pedido por WhatsApp" (PR #210): misma foto real a su tamaño, curva, titular en Plus Jakarta Sans café, número en botón.
- Regenerar: abrir `estado.html` con Playwright a 1080x1920, escala 1 (la foto no se agranda).
- Sin precios, sin "30 días gratis", sin prometer ventas. Contacto: WhatsApp de Clientia.

La primera versión (dos variantes, A amarilla y B estilo Slush) a rodrigo le pareció fatal; queda en el historial de git (PR #241).

## Opciones estilo marcas grandes (07-12, tercera ronda)

rodrigo pidió guiarse de corporaciones grandes, con "Automatizá tu negocio" y "Con Sabor a Pueblo × Clientia Tech":
- `opcion-1.png`: tipo Apple (negro, titular blanco centrado, teléfono con el chat).
- `opcion-2.png`: colaboración tipo Nike × (dos logos, "Pedidos en automático.", foto real a su tamaño).
- `opcion-3.png`: tipo Salesforce/Stripe (azul marino, pasos 1-2-3, teléfono, botón azul).
El chat del teléfono es ilustrativo, sin precios. Regenerar con Playwright desde `opcion-N.html` a 1080x1920.

## Serie final (07-12)
- `opcion-1.png`: devuelta a la versión del PR #246 (rodrigo dijo que la del #247, más vacía, quedó fea).
- `opcion-4.png`: igual que la 1 pero como anuncio de Apple: iPhone grande cortado abajo, número en píldora bajo el titular.
- `opcion-5.png`: "Vos cociná. El chat atiende." con el chat de un pedido.
- `opcion-6.png`: solo texto en amarillo, "Hecho por hondureños, para negocios hondureños."

## Anuncios con conceptos distintos (07-12)
- `opcion-7.png`: pantalla de bloqueo llena de WhatsApp sin contestar. "¿Y quién contesta si estás cocinando?"
- `opcion-8.png`: antes/ahora. Chats con mensajes pendientes contra "El chat contesta a todos."
- `opcion-9.png`: ticket de cocina impreso. "Este pedido lo tomó un chat."
- `opcion-10.png`: 2:17 a. m., cliente pregunta y el chat contesta el horario real (sábados 10-4, Col. Palmira).

## Anuncios con foto real (07-12, ronda tras "horrible")
Referencias revisadas: business.whatsapp.com (foto real de fondo con una burbuja de chat encima), Toast ("Built For Busy": titular corto y grande). Fotos reales de Con Sabor a Pueblo a su tamaño:
- `anuncio-a.png`: cuadro de su TikTok 7706891353715641607 (seg. 18.5, recortado arriba de sus subtítulos), fondo oscuro, "Tus pedidos, en automático."
- `anuncio-b.png`: foto del chicharrón del póster original, fondo amarillo, "Automatizá tu negocio." y número en botón.

## Estilo colaboración de marcas (07-12)
Referencia: anuncios de colaboración tipo "Brex × Mode" en Dribbble (los dos logos son el protagonista, una frase, mucho espacio).
- `colab-1.png`: fondo negro con brillo cálido, los dos logos grandes, "Sus pedidos por WhatsApp, ahora en automático."
- `colab-2.png`: foto real del chicharrón, "Sabor de pueblo. Atención automática."

## Póster tipo Illustrator (08-12)
rodrigo dijo que todo se veía "muy código" y pidió que pareciera hecho en Illustrator, buscando una skill en GitHub.
- Se instaló `canvas-design` (skill oficial de Anthropic, github.com/anthropics/skills) en `.claude/skills/canvas-design/`, con sus fuentes.
- `poster-1.png`: chicharrón real recortado (rembg) con borde blanco tipo sticker y sombra dura, rayos de fondo con grano, franja café con titular en Big Shoulders, globo de diálogo vectorial, estrella "Contesta 24/7" y cinta con el WhatsApp de Clientia.

- `poster-2.png`: línea editorial tipo revista (papel crema, Instrument Serif, foto real enmarcada con pie de foto en mono). Producto con el nombre de su TikTok: "Chicharrones de panceta".

## Ronda 12-08: de vuelta al celular
rodrigo rechazó poster-1/poster-2 y dijo que le gustaban más las del celular.
- `celular-1.png`: opcion-1 pulida (fondo negro, brillo amarillo, iPhone más grande con sombra, subtítulo de una línea).
- `celular-2.png`: la misma, en fondo amarillo de Con Sabor con iPhone negro.
- v3 (12-08): iPhone 30% más grande, marco de titanio con reflejos, líneas de antena, cámara en la isla.
- v4 (12-08): el chat del iPhone usa SF Pro, la letra del sistema del iPhone con la que se ve WhatsApp en iOS. La fuente NO está en el repo (licencia de Apple, repo público): para volver a generar, instalá SF Pro (developer.apple.com/fonts) y corré `python3 gen.py`. Nuevos: celular-3 (Vos cociná / El chat vende), celular-4 (amarilla, Respondé al instante), celular-5 (Hecho en Honduras, chat con Clientia).
