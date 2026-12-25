# Videos de capacitación · Casa Digital

Videos cortos (1080 × 1920, para mandar por WhatsApp) que le enseñan al dueño y al personal de un restaurante a usar el panel. Se graban sobre **el panel real** (`bot-restaurante/`) con **datos ficticios** ("Su Restaurante", clientes y pedidos inventados en `datos.mjs`). Nunca salen clientes ni pedidos reales.

Archivos listos en `videos/`. Por ahora salen **con subtítulos y sin voz**; la voz de ElevenLabs entra cuando haya llave (ver abajo).

| # | Video | Para quién | Dura |
|---|---|---|---|
| 1 | Entrar a su panel | Dueño | 44 s |
| 2 | Su día en una pantalla (Hoy) | Dueño | 46 s |
| 3 | Mover un pedido, de nuevo a entregado | Dueño y caja | 82 s |
| 4 | La pantalla de la cocina | Personal | 49 s |
| 5 | Clientes que piden una persona | Dueño | 42 s |
| 6 | Cómo contesta el bot (Configuración) | Dueño | 40 s |

Con voz duran parecido: el tiempo de cada escena sale del audio. Cuando existan las pantallas de finanzas y facturas se agregan videos 7 y 8 aquí mismo.

## Qué dice cada uno

Los guiones están en `guiones.mjs` (campo `narra` de cada escena). Lo que dice la voz es lo mismo que sale escrito. Reglas: de usted, frases cortas, solo lo que el panel hace de verdad, sin precios del servicio, cierre con el WhatsApp de soporte, "De hondureños, para hondureños." y "Casa Digital by Clientia Tech".

## Cómo se generan

```bash
cd bot-restaurante && npm ci && cd ../capacitacion
node capturar.mjs            # levanta el panel local con datos ficticios, entra y hace los toques (unos 20 s por video)
node voz.mjs --contar        # cuántos caracteres de ElevenLabs gastaría (hoy: ~3,400 los 6 videos)
node voz.mjs                 # pide la voz de cada escena (solo si hay llave; guarda en voz/ y no repite lo ya hecho)
node render.mjs 3-pedidos --hoja   # hoja de cuadros sueltos para revisar
node render.mjs              # build/<video>.mp4 (los 6 tardan unos 3 minutos)
cp build/*.mp4 videos/
```

Si el panel cambia (botones, nombres), se vuelve a correr `capturar.mjs` y `render.mjs`: no hay que editar video a mano.

## La voz (ElevenLabs)

- Variables del entorno, **nunca en el chat ni en el repo**: `ELEVENLABS_API_KEY` y `ELEVENLABS_VOICE_ID` (la voz que se escoja en la biblioteca de ElevenLabs, con acento latino). Opcional `ELEVENLABS_MODEL` (por defecto `eleven_multilingual_v2`).
- Plan: el gratis **no permite uso comercial** y obliga a poner "elevenlabs.io" en el título, así que no sirve para clientes. El **Starter** (US$6 al mes, 30,000 créditos ≈ 30 min) trae licencia comercial y alcanza de sobra: los 6 videos gastan unos 3,400. Se puede pagar un mes, generar todo y cancelar; volver a pagar solo cuando haya que regrabar.
