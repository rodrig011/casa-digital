// Arma cada video de capacitación (1080 x 1920, 30 cuadros por segundo) con las capturas de capturar.mjs y la voz
// de voz.mjs. Si no hay voz para una escena, calcula cuánto dura leyendo el subtítulo y el video sale sin sonido.
//   node render.mjs 3-pedidos          -> build/3-pedidos.mp4
//   node render.mjs 3-pedidos --hoja   -> build/3-pedidos-hoja.jpg (cuadros sueltos para revisar)
//   node render.mjs                    -> todos los que ya tengan capturas
import { createRequire } from "node:module";
import { spawn, execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import os from "node:os";
import path from "node:path";
import { VIDEOS } from "./guiones.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const FPS = 30;
const args = process.argv.slice(2), hoja = args.includes("--hoja");
const ids = args.filter(a => !a.startsWith("--"));
const lista = VIDEOS.filter(v => (!ids.length || ids.includes(v.id)) && existsSync(path.join(HERE, "build", v.id, "escenas.json")));
if (!lista.length) { console.log("No hay capturas: corra primero node capturar.mjs"); process.exit(1); }

const dura = f => +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString().trim();
const browser = await chromium.launch();

for (const video of lista) {
  const cfg = JSON.parse(readFileSync(path.join(HERE, "build", video.id, "escenas.json"), "utf8"));
  const ind = (() => { try { return JSON.parse(readFileSync(path.join(HERE, "voz", video.id, "indice.json"), "utf8")); } catch { return []; } })();
  // tiempos: con voz, lo que dura el audio; sin voz, unos 14 caracteres por segundo
  let t = 0;
  for (const [i, e] of cfg.escenas.entries()) {
    const v = ind[i] && ind[i].texto === e.narra && path.join(HERE, "voz", video.id, ind[i].archivo);
    e.voz = v && existsSync(v) ? v : null;
    const habla = e.voz ? dura(e.voz) : e.narra.length / 14;
    e.dur = e.tipo === "titulo" ? habla + 1.4 : e.tipo === "cierre" ? Math.max(habla + 3, 5.5) : Math.max(habla + .9, 3) + (e.toque ? .9 : 0);
    e.habla = e.tipo === "titulo" ? .6 : .35;   // la voz entra un poco después del corte
    e.t0 = t; t += e.dur;
  }
  const total = t;
  cfg.base = `build/${video.id}`;
  const abrir = async () => {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
    await page.goto(pathToFileURL(path.join(HERE, "index.html")).href);
    await page.waitForFunction("window.READY === true");
    await page.evaluate(c => window.cargar(c), cfg);
    await page.evaluate(() => document.fonts.ready);
    return page;
  };
  const out = path.join(HERE, "build");
  if (hoja) {
    const page = await abrir(), tiempos = [];
    for (const e of cfg.escenas) { tiempos.push(e.t0 + .25, e.t0 + Math.min(1.6, e.dur * .5)); if (e.toque) tiempos.push(e.t0 + e.dur - .55); }
    const tmp = path.join(os.tmpdir(), "hoja-" + video.id); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp);
    for (const [k, tt] of tiempos.entries()) { await page.evaluate(x => window.seek(x), tt); await page.screenshot({ path: path.join(tmp, `c${String(k).padStart(3, "0")}.jpg`), type: "jpeg", quality: 80 }); }
    await page.close();
    const cols = 6;
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", path.join(tmp, "c%03d.jpg"), "-vf", `scale=270:-1,tile=${cols}x${Math.ceil(tiempos.length / cols)}:padding=6`, "-frames:v", "1", path.join(out, `${video.id}-hoja.jpg`)]);
    console.log(video.id, "hoja lista,", total.toFixed(1), "s");
    continue;
  }
  // cuadros en partes paralelas, cada una a su mp4; luego se juntan sin volver a codificar
  const nF = Math.ceil(total * FPS), N = Math.max(1, Math.min(os.cpus().length, 4)), paso = Math.ceil(nF / N);
  const tmp = path.join(os.tmpdir(), "render-" + video.id); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp);
  await Promise.all(Array.from({ length: N }, async (_, w) => {
    const a = w * paso, b = Math.min(nF, a + paso); if (a >= b) return;
    const page = await abrir();
    const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
      "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(FPS), path.join(tmp, `p${w}.mp4`)], { stdio: ["pipe", "inherit", "inherit"] });
    for (let f = a; f < b; f++) {
      await page.evaluate(x => window.seek(x), f / FPS);
      const buf = await page.screenshot({ type: "jpeg", quality: 92 });
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once("drain", r));
    }
    ff.stdin.end(); await new Promise(r => ff.on("close", r)); await page.close();
  }));
  writeFileSync(path.join(tmp, "lista.txt"), Array.from({ length: N }, (_, w) => existsSync(path.join(tmp, `p${w}.mp4`)) ? `file 'p${w}.mp4'\n` : "").join(""));
  const final = path.join(out, `${video.id}.mp4`);
  const voces = cfg.escenas.filter(e => e.voz);
  if (voces.length) {
    const ent = voces.flatMap(e => ["-i", e.voz]);
    const filt = voces.map((e, k) => `[${k + 1}:a]adelay=${Math.round((e.t0 + e.habla) * 1000)}:all=1[a${k}]`).join(";") + ";" + voces.map((_, k) => `[a${k}]`).join("") + `amix=inputs=${voces.length}:normalize=0,apad[voz]`;
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", path.join(tmp, "lista.txt"), ...ent, "-filter_complex", filt, "-map", "0:v", "-map", "[voz]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", final]);
  } else {
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", path.join(tmp, "lista.txt"), "-c", "copy", "-movflags", "+faststart", final]);
  }
  rmSync(tmp, { recursive: true, force: true });
  console.log(video.id, "listo:", final, total.toFixed(1), "s", voces.length ? `con voz (${voces.length} escenas)` : "SIN VOZ");
}
await browser.close();
