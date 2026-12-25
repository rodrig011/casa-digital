// Voz de ElevenLabs para cada escena. Necesita ELEVENLABS_API_KEY y ELEVENLABS_VOICE_ID en las variables del
// entorno (nunca en el chat ni en el repo). Sin llave no hace nada y los videos salen con subtítulos y sin voz.
//   node voz.mjs                -> todos los videos
//   node voz.mjs 3-pedidos      -> uno
//   node voz.mjs --contar       -> solo cuenta caracteres (lo que cobra ElevenLabs), sin gastar nada
// Guarda voz/<video>/NN-<hash>.mp3 e indice.json: si el texto no cambió, no se vuelve a pedir (no gasta créditos otra vez).
import { mkdirSync, existsSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { VIDEOS } from "./guiones.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const KEY = process.env.ELEVENLABS_API_KEY, VOZ = process.env.ELEVENLABS_VOICE_ID;
const MODELO = process.env.ELEVENLABS_MODEL || "eleven_multilingual_v2";
const args = process.argv.slice(2), contar = args.includes("--contar");
const elegidos = VIDEOS.filter(v => !args.filter(a => !a.startsWith("--")).length || args.includes(v.id));

export const archivoVoz = (video, i, texto) => path.join(HERE, "voz", video, `${String(i).padStart(2, "0")}-${createHash("sha1").update(`${VOZ}|${MODELO}|${texto}`).digest("hex").slice(0, 10)}.mp3`);

if (path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const total = elegidos.reduce((a, v) => a + v.escenas.reduce((b, e) => b + e.narra.length, 0), 0);
  console.log(`${elegidos.length} video(s), ${total} caracteres (≈ ${Math.ceil(total / 1000)} mil créditos de ElevenLabs).`);
  if (contar) process.exit(0);
  if (!KEY || !VOZ) { console.log("Falta ELEVENLABS_API_KEY o ELEVENLABS_VOICE_ID: los videos salen sin voz."); process.exit(0); }
  for (const v of elegidos) {
    const dir = path.join(HERE, "voz", v.id); mkdirSync(dir, { recursive: true });
    const quedan = new Set(), indice = [];
    for (const [i, e] of v.escenas.entries()) {
      const f = archivoVoz(v.id, i, e.narra); quedan.add(path.basename(f));
      indice[i] = { texto: e.narra, archivo: path.basename(f) };
      if (existsSync(f)) continue;
      const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOZ}?output_format=mp3_44100_128`, {
        method: "POST", headers: { "xi-api-key": KEY, "Content-Type": "application/json", Accept: "audio/mpeg" },
        body: JSON.stringify({ text: e.narra, model_id: MODELO,
          previous_text: v.escenas[i - 1]?.narra, next_text: v.escenas[i + 1]?.narra,
          voice_settings: { stability: 0.5, similarity_boost: 0.8, style: 0.15, use_speaker_boost: true } }) });
      if (!r.ok) { console.error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 300)}`); process.exit(1); }
      writeFileSync(f, Buffer.from(await r.arrayBuffer()));
      console.log(v.id, i, "ok");
    }
    writeFileSync(path.join(dir, "indice.json"), JSON.stringify(indice, null, 1)); quedan.add("indice.json");
    for (const f of readdirSync(dir)) if (!quedan.has(f)) rmSync(path.join(dir, f));   // audios de textos viejos
  }
}
