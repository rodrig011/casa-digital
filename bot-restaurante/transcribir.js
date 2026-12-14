// Audios de WhatsApp -> texto, con Whisper en Groq (whisper-large-v3-turbo, ~USD 0.04 por hora de audio;
// Groq cobra mínimo 10 segundos por audio). Clave en Render: GROQ_API_KEY. Sin clave, el bot no escucha audios.
// El audio no se guarda: se baja de Meta, se manda a Groq y solo queda el texto en la conversación.
const MODELO = "whisper-large-v3-turbo";
const USD_POR_HORA = 0.04;
const costo = seg => +(Math.max(10, seg || 0) / 3600 * USD_POR_HORA).toFixed(6);

function createTranscriptor({ apiKey, modelo = MODELO, url = "https://api.groq.com/openai/v1/audio/transcriptions", fetch: f = globalThis.fetch } = {}) {
  if (!apiKey) return null;
  // checks the key without spending anything (lists the models): "listo" | "clave mala" | "sin conexión"
  async function revisar() {
    try {
      const r = await f("https://api.groq.com/openai/v1/models", { headers: { Authorization: `Bearer ${apiKey}` } });
      if (r.status === 401 || r.status === 403) return "clave mala";
      if (!r.ok) return `error ${r.status}`;
      const j = await r.json().catch(() => ({}));
      return (j.data || []).some(m => m.id === modelo) ? "listo" : `falta el modelo ${modelo}`;
    } catch (e) { return "sin conexión"; }
  }
  transcribir.revisar = revisar;
  return transcribir;
  async function transcribir(buf, mime = "audio/ogg") {
    const ext = /mpeg|mp3/.test(mime) ? "mp3" : /mp4|m4a|aac/.test(mime) ? "m4a" : /amr/.test(mime) ? "amr" : "ogg";
    const form = new FormData();
    form.append("file", new Blob([buf], { type: mime }), `audio.${ext}`);
    form.append("model", modelo);
    form.append("language", "es");
    form.append("response_format", "verbose_json");
    form.append("temperature", "0");
    const r = await f(url, { method: "POST", headers: { Authorization: `Bearer ${apiKey}` }, body: form });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && j.error.message) || `Groq ${r.status}`);
    const texto = String(j.text || "").replace(/\s+/g, " ").trim();
    return { texto, segundos: +j.duration || 0, usd: costo(+j.duration || 0) };
  }
}

module.exports = { createTranscriptor, costo, MODELO };
