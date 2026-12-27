// Puts the live 3D watch on the page: drag to turn, slider to take it apart. The watch is built and
// drawn in a background thread; browsers without that ability run the same code on the page instead.
import serif from '@fontsource-variable/cormorant-garamond/files/cormorant-garamond-latin-wght-normal.woff2?url';
import sans from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url';

const FONTS = [['Cormorant Garamond Variable', serif, '300 700'], ['Inter Variable', sans, '100 900']];

// The free part of this site's own 3D section: between the choices and the slider on narrow screens,
// beside the text on wide ones. The 9s are the empty edges of the round choices and the slider.
function sectionRoom(box, slider) {
  const text = box.parentElement.querySelector('.holdtext'), slide = slider.closest('.slide'), narrow = matchMedia('(max-width: 760px), (max-aspect-ratio: 1/1)');
  const room = () => {
    const b = box.getBoundingClientRect(), t = text.getBoundingClientRect(), s = slide.getBoundingClientRect(), under = narrow.matches;
    return { w: box.clientWidth, h: box.clientHeight, top: under ? t.bottom - b.top - 9 : document.getElementById('nav').offsetHeight, bottom: s.top - b.top + 9, left: under ? 0 : t.right - b.left };
  };
  room.watch = text;
  return room;
}

export async function mountLive(box, slider, calm, room = sectionRoom(box, slider)) {
  const canvas = document.createElement('canvas');
  const setup = { calm, dpr: devicePixelRatio, ...room() };
  let send;
  if (canvas.transferControlToOffscreen && window.Worker && self.FontFace) {
    const worker = new Worker(new URL('./live-worker.js', import.meta.url), { type: 'module' });
    send = (m) => worker.postMessage(m);
    const ready = new Promise((ok, no) => {
      worker.onmessage = ({ data }) => (data === 'ready' ? ok() : no(new Error(data.error)));
      worker.onerror = (e) => no(new Error(e.message || 'the 3D thread stopped'));
    });
    // building the watch waits while the film is being scrolled, so the two never compete for the graphics chip
    const film = document.getElementById('film'), wait = () => { if (film && film.getBoundingClientRect().bottom > 0) worker.postMessage({ do: 'wait' }); };
    addEventListener('scroll', wait, { passive: true }); ready.catch(() => {}).then(() => removeEventListener('scroll', wait));
    const off = canvas.transferControlToOffscreen();
    worker.postMessage({ do: 'start', canvas: off, fonts: FONTS, ...setup }, [off]);
    await ready;
  } else {
    const pause = () => new Promise((done) => (window.requestIdleCallback ? requestIdleCallback(() => done(), { timeout: 400 }) : setTimeout(done, 30)));
    await Promise.all(FONTS.map(([f]) => document.fonts?.load(`600 40px "${f}"`))).catch(() => {});
    const { createLive } = await import('./live-core.js');
    send = await createLive(canvas, setup, pause);
  }
  box.append(canvas);

  let at = null;
  const drop = () => { if (!at) return; at = null; box.classList.remove('held'); send({ do: 'drop' }); };
  box.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    at = { x: e.clientX, y: e.clientY }; send({ do: 'grab' });
    try { box.setPointerCapture(e.pointerId); } catch {}
    box.classList.add('held');
  });
  box.addEventListener('pointermove', (e) => {
    if (!at) return;
    if (!e.buttons) return drop();
    send({ do: 'move', x: e.clientX - at.x, y: e.clientY - at.y });
    at = { x: e.clientX, y: e.clientY };
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) box.addEventListener(t, drop);
  box.addEventListener('keydown', (e) => {
    const k = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.04], ArrowDown: [0, 0.04] }[e.key];
    if (k) { e.preventDefault(); send({ do: 'turn', x: k[0], y: k[1] }); }
  });
  const pull = () => send({ do: 'apart', v: slider.value / 100 });
  slider.addEventListener('input', pull); pull();
  const sizes = new ResizeObserver(() => send({ do: 'size', ...room() }));
  sizes.observe(box); if (room.watch) sizes.observe(room.watch);
  let seen = false;
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; send({ do: 'see', on: seen }); }).observe(box);
  addEventListener('scroll', () => { if (seen) send({ do: 'pass' }); }, { passive: true });
  return { wear: (look) => send({ do: 'wear', look }) };
}