// Background thread for the live 3D watch. Messages that arrive while it is being built wait their turn.
import { createLive } from './live-core.js';

const rest = (ms) => new Promise((done) => setTimeout(done, ms));
let until = 0;
const pause = async () => { await rest(12); while (performance.now() < until) await rest(60); };
let handle = null;
const waiting = [];
self.onmessage = async ({ data }) => {
  if (data.do === 'wait') { until = performance.now() + 350; return; }
  if (data.do !== 'start') { if (handle) handle(data); else waiting.push(data); return; }
  try {
    await Promise.all(data.fonts.map(async ([family, url, weight]) => {
      const f = new FontFace(family, `url(${url})`, { weight }); self.fonts.add(f); await f.load();
    })).catch(() => {}); // the dial falls back to a system face
    handle = await createLive(data.canvas, data, pause);
    for (const m of waiting) handle(m);
    self.postMessage('ready');
  } catch (err) { self.postMessage({ error: String(err?.message || err) }); }
};
