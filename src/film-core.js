// The film itself. Pictures arrive coarse to fine, so the whole film can be scrubbed within moments
// and gets smoother as the rest loads. It does not hop from picture to picture: it follows the scroll
// with a little ease, melts neighbouring pictures into each other on the way, and always comes to rest
// on a single sharp one. Only pictures near the playhead stay unpacked, which keeps memory low.
// Runs in a background thread (film-worker.js), or on the page in browsers without that ability.
const KEEP = 14, AT_ONCE = Math.max(3, Math.min(6, (navigator.hardwareConcurrency || 4) - 2)), EASE = 70, REST = 110, NEAR = 90;

export function createReel(canvas, { base, calm }, onShow) {
  const ctx = canvas.getContext('2d', { alpha: false });
  let set = '', crop = { x: 0.5, y: 0.5 }, count = 0, at = [], blobs = [], maps = new Map(), busy = new Set(), run = 0, shown = '', asked = false, p = 0;
  let pos = -1, goal = 0, moved = 0, was = 0, speed = 0, cost = 30; // place in the film, in pictures; how fast it moves, in pictures a second
  async function load(name) {
    set = name; const id = ++run;
    maps.forEach((m) => m.close()); maps.clear(); busy.clear(); blobs = []; shown = ''; count = 0; pos = -1;
    onShow(false);
    const res = await fetch(`${base}${name}.json`);
    if (!res.ok || id !== run) return;
    const film = await res.json();
    at = film.at || Array.from({ length: film.count }, (_, i) => i / (film.count - 1)); count = film.count;
    // on a slow or metered connection every other picture is enough: the melt covers the rest
    const net = navigator.connection, light = net?.saveData || /2g|3g/.test(net?.effectiveType || '');
    // each round halves the gaps; within a round, what is nearest to the visitor's place comes first
    const seen = new Set(), rounds = [[0, count - 1], ...(light ? [16, 8, 4, 2] : [16, 8, 4, 2, 1]).map((s) => Array.from({ length: Math.ceil(count / s) }, (_, i) => i * s))]
      .map((r) => r.filter((i) => !seen.has(i) && seen.add(i))).filter((r) => r.length);
    const take = () => {
      while (rounds.length && !rounds[0].length) rounds.shift();
      const r = rounds[0]; if (!r) return -1;
      let k = 0; for (let j = 1; j < r.length; j++) if (Math.abs(r[j] - goal) < Math.abs(r[k] - goal)) k = j;
      if (rounds.length === 1 && Math.abs(r[k] - goal) > NEAR) return -2; // the last half only as the visitor gets near it
      return r.splice(k, 1)[0];
    };
    const worker = async () => {
      for (let i; id === run && (i = take()) !== -1;) {
        if (i === -2) { await new Promise((done) => setTimeout(done, 150)); continue; }
        try {
          const r = await fetch(`${base}${name}/${String(i).padStart(4, '0')}.webp`);
          if (!r.ok) throw 0;
          const b = await r.blob();
          if (id === run) { blobs[i] = b; wake(); }
        } catch { /* a missing picture is covered by its neighbours */ }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
  }

  async function decode(i) {
    const id = run, t = performance.now(); busy.add(i);
    try {
      const m = await createImageBitmap(blobs[i]);
      if (id === run) maps.set(i, m); else m.close();
    } catch { /* tried again on the next tick */ }
    if (id === run) { wake(); busy.delete(i); cost += (performance.now() - t - cost) * 0.15; }
  }

  // the pictures wanted next, most urgent first: around the playhead, then ahead of it. When the film moves
  // faster than pictures can be unpacked, some are skipped evenly, so it keeps gliding instead of falling behind.
  function prepare() {
    const dir = speed < 0 ? -1 : 1, skip = 2 ** Math.max(0, Math.ceil(Math.log2(Math.max(1, (Math.abs(speed) * cost) / (AT_ONCE * 700), Math.abs(speed) / 45)))); // in steps of 2, so pictures unpacked at one speed still fit at the next
    const soon = pos + (speed * cost * 1.3) / 1000, from = dir > 0 ? Math.floor(soon / skip) : Math.ceil(soon / skip), want = []; // where the film will be once a picture is unpacked
    for (const d of [0, 1, 2, 3, -1, 4, 5, 6, -2]) {
      let i = (from + d * dir) * skip; if (i < 0 || i > count - 1) i = Math.max(0, Math.min(count - 1, i));
      for (let k = 0; k < 16 && !blobs[i]; k++) i += k % 2 ? -k : k; // not here yet: its nearest neighbour
      if (blobs[i] && !want.includes(i)) want.push(i);
    }
    for (const i of want) if (busy.size < AT_ONCE && !maps.has(i) && !busy.has(i)) decode(i);
    if (maps.size > KEEP) for (const i of [...maps.keys()].sort((a, b) => Math.abs(b - pos) - Math.abs(a - pos))) { if (maps.size <= KEEP) break; if (!want.includes(i)) { maps.get(i).close(); maps.delete(i); } }
    return want.every((i) => maps.has(i));
  }

  // where a point of the film (0 to 1) lies among the pictures, which are closer together where more moves
  function place(p) {
    let a = 0, b = count - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (at[m] <= p) a = m; else b = m; }
    return a + Math.max(0, Math.min(1, (p - at[a]) / (at[b] - at[a])));
  }

  // where to come to rest: on the nearest whole picture that has arrived
  function resting() {
    const i = Math.round(goal);
    for (let d = 0; d < count; d++) { if (blobs[i - d]) return i - d; if (blobs[i + d]) return i + d; }
    return i;
  }

  function paint() {
    let a = -1, b = count;
    for (const i of maps.keys()) { if (i <= pos && i > a) a = i; if (i >= pos && i < b) b = i; }
    if (a < 0 && b === count) return;
    if (a < 0) a = b; if (b === count) b = a;
    // the melt takes about two pictures of travel at most, so far-apart pictures never lie over each other for long
    const gap = b - a, f = gap ? Math.max(0, Math.min(1, 0.5 + ((pos - a) / gap - 0.5) * Math.max(1, gap / 2))) : 0, mix = calm ? Math.round(f) : Math.round(f * 64) / 64;
    const key = mix <= 0 ? `${a}` : mix >= 1 ? `${b}` : `${a} ${b} ${mix}`;
    if (key === shown) return;
    const w = canvas.width, h = canvas.height, put = (i, alpha) => {
      const m = maps.get(i), s = Math.max(w / m.width, h / m.height);
      ctx.globalAlpha = alpha; ctx.drawImage(m, (w - m.width * s) * crop.x, (h - m.height * s) * crop.y, m.width * s, m.height * s);
    };
    ctx.imageSmoothingQuality = 'high';
    if (mix < 1) put(a, 1);
    if (mix > 0) put(b, mix);
    if (!shown) onShow(true);
    shown = key;
  }

  // draws until the film has come to rest and everything around it is ready, then sleeps until there is news
  const wake = () => { if (!asked) { asked = true; self.requestAnimationFrame ? requestAnimationFrame(tick) : setTimeout(tick, 16); } };
  function tick() {
    asked = false;
    if (!count) return;
    const now = performance.now(), dt = Math.min(100, now - was), to = place(p); was = now;
    if (Math.abs(to - goal) > 0.001) { goal = to; moved = now; }
    const old = pos, aim = now - moved > REST ? resting() : goal; // at rest: one whole picture
    if (pos < 0 || calm) pos = calm ? Math.round(goal) : goal;
    else { pos += (aim - pos) * (1 - Math.exp(-dt / EASE)); if (Math.abs(aim - pos) < 0.012) pos = aim; }
    if (old >= 0 && dt > 0) speed += (((pos - old) / dt) * 1000 - speed) * 0.3;
    const ready = prepare(); paint();
    if (!ready || pos !== aim || now - moved < 400) wake(); else speed = 0;
  }

  return {
    to(where) { if (where !== p || pos < 0) { p = where; wake(); } }, // how far the visitor has scrolled, 0 to 1
    size(name, w, h, c) {
      crop = c;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; if (shown) shown = 'again'; }
      if (name !== set) load(name).then(wake, () => {}); else wake();
    },
    get state() { return { set, count, loaded: blobs.filter(Boolean).length, decoded: maps.size, shown, pos, speed: Math.round(speed), cost: Math.round(cost) }; },
  };
}