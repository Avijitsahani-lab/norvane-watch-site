// Puts the film on the page: picks the framing for this screen, sets the size and passes on the scroll.
import { createReel } from './film-core.js';

// Three framings: phones, tablets and square windows, wide screens. w and h are the frame's size; x and y say
// how much of what has to be cropped goes from the left and from the top (style.css has the same for #poster).
const SETS = {
  tall: { when: '(max-aspect-ratio: 5/8)', w: 1080, h: 1920, x: 0.5, y: 0.3 },
  mid: { when: '(max-aspect-ratio: 1/1)', w: 1200, h: 1500, x: 0.5, y: 0.4 },
  wide: { when: 'all', w: 1920, h: 1080, x: 0.72, y: 0.3 },
};

export function createFilm(canvas, calm = false) {
  const setup = { base: new URL(`${import.meta.env.BASE_URL}film/`, location.href).href, calm }, show = (on) => { canvas.style.opacity = on ? 1 : 0; };
  show(false);
  let size, to, last = -1;
  if (canvas.transferControlToOffscreen && window.Worker && 'requestAnimationFrame' in window && window.OffscreenCanvasRenderingContext2D) {
    const worker = new Worker(new URL('./film-worker.js', import.meta.url), { type: 'module' }), off = canvas.transferControlToOffscreen();
    worker.onmessage = ({ data }) => show(data);
    worker.postMessage({ canvas: off, ...setup }, [off]);
    size = (...a) => worker.postMessage({ size: a }); to = (p) => worker.postMessage({ p });
  } else ({ size, to } = createReel(canvas, setup, show));

  function fit() {
    const name = Object.keys(SETS).find((k) => matchMedia(SETS[k].when).matches), { w, h, x, y } = SETS[name];
    // as fine as the screen can show, but no finer than the frames are
    const cw = canvas.clientWidth, ch = canvas.clientHeight, r = Math.min(devicePixelRatio || 1, Math.max(1, 1 / Math.max(cw / w, ch / h)));
    size(name, Math.round(cw * r), Math.round(ch * r), { x, y });
  }
  addEventListener('resize', fit);
  fit();

  return { draw(p) { if (p !== last) to(last = p); } }; // p: how far the visitor has scrolled through the film, 0 to 1
}