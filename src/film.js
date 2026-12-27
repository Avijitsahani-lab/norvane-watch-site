// Scroll-driven film. Frames arrive coarse to fine, so the whole film can be
// scrubbed within moments and sharpens in time as the rest loads.
// Only frames near the playhead stay decoded, which keeps memory low.
const KEEP = 12, AHEAD = 8, FROM = `${import.meta.env.BASE_URL}film/`;
// Three framings: phones, tablets and square windows, wide screens. w and h are the frame's size; x and y say
// how much of what has to be cropped goes from the left and from the top (style.css has the same for #poster).
const SETS = {
  tall: { when: '(max-aspect-ratio: 5/8)', w: 1080, h: 1920, x: 0.5, y: 0.3 },
  mid: { when: '(max-aspect-ratio: 1/1)', w: 1200, h: 1500, x: 0.5, y: 0.4 },
  wide: { when: 'all', w: 1920, h: 1080, x: 0.72, y: 0.3 },
};

export function createFilm(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  let set = '', count = 0, blobs = [], maps = new Map(), busy = new Set(), run = 0, shown = -1, last = 0, dir = 1;
  canvas.style.opacity = 0;

  async function load(name) {
    set = name; const id = ++run;
    maps.forEach((m) => m.close()); maps.clear(); busy.clear(); blobs = []; shown = -1; count = 0;
    canvas.style.opacity = 0;
    const res = await fetch(`${FROM}${name}.json`);
    if (!res.ok || id !== run) return;
    ({ count } = await res.json());
    const order = [0, count - 1];
    for (const s of navigator.connection?.saveData ? [16, 8, 4, 2] : [16, 8, 4, 2, 1]) for (let i = 0; i < count; i += s) order.push(i);
    const queue = [...new Set(order)];
    const worker = async () => {
      while (queue.length && id === run) {
        const i = queue.shift();
        try {
          const r = await fetch(`${FROM}${name}/${String(i).padStart(4, '0')}.webp`);
          if (!r.ok) throw 0;
          const b = await r.blob();
          if (id === run) blobs[i] = b;
        } catch { /* a missing frame is covered by its neighbour */ }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
  }

  async function decode(i) {
    if (maps.has(i) || busy.has(i) || !blobs[i]) return;
    const id = run; busy.add(i);
    try {
      const m = await createImageBitmap(blobs[i]);
      if (id === run) maps.set(i, m); else m.close();
    } catch { /* tried again on the next tick */ }
    busy.delete(i);
  }
  const nearest = (has, i) => {
    for (let d = 0; d < count; d++) { if (has(i - d)) return i - d; if (has(i + d)) return i + d; }
    return -1;
  };

  function fit() {
    const want = Object.keys(SETS).find((k) => matchMedia(SETS[k].when).matches), { w, h } = SETS[want];
    // as fine as the screen can show, but no finer than the frames are
    const cw = canvas.clientWidth, ch = canvas.clientHeight, r = Math.min(devicePixelRatio || 1, Math.max(1, 1 / Math.max(cw / w, ch / h)));
    const W = Math.round(cw * r), H = Math.round(ch * r);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    shown = -1;
    if (want !== set) load(want).catch(() => {});
  }
  addEventListener('resize', fit);
  fit();

  return {
    draw(p) {
      if (!count) return;
      const i = Math.round(p * (count - 1));
      if (i !== last) { dir = i > last ? 1 : -1; last = i; }
      const base = nearest((k) => !!blobs[k], i);
      if (base >= 0) decode(base);
      for (let d = 1; d <= AHEAD; d++) { decode(i + d * dir); if (d < 4) decode(i - d * dir); }
      for (const [k, m] of maps) if (Math.abs(k - i) > KEEP && k !== base && maps.size > KEEP) { m.close(); maps.delete(k); }
      const j = nearest((k) => maps.has(k), i);
      if (j < 0 || j === shown) return;
      const m = maps.get(j), w = canvas.width, h = canvas.height, s = Math.max(w / m.width, h / m.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(m, (w - m.width * s) * SETS[set].x, (h - m.height * s) * SETS[set].y, m.width * s, m.height * s);
      shown = j; canvas.style.opacity = 1;
    },
    get state() { return { set, count, loaded: blobs.filter(Boolean).length, decoded: maps.size, shown }; },
  };
}
