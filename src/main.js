import '@fontsource-variable/cormorant-garamond';
import '@fontsource-variable/inter';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { createFilm } from './film.js';

gsap.registerPlugin(ScrollTrigger);
const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* smooth scrolling (native when the visitor prefers less motion) */
const lenis = calm ? null : new Lenis({ lerp: 0.085, wheelMultiplier: 0.95 });
if (lenis) {
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
const go = (y, o) => (lenis ? lenis.scrollTo(y, o) : scrollTo(0, typeof y === 'number' ? y : y.offsetTop));

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const el = document.querySelector(a.getAttribute('href'));
  if (!el) return;
  e.preventDefault();
  closeMenu(() => { if (el.id !== 'top') { el.tabIndex = -1; el.focus({ preventScroll: true }); } });
  go(el.id === 'top' ? 0 : el, { duration: 1.6 });
  history.replaceState(null, '', a.hash);
});

/* the menu that slides in on phones and tablets */
const menu = $('menu'), burger = $('burger'), panel = menu.querySelector('.panel');
function openMenu() {
  if (menu.open) return;
  menu.showModal(); // keeps the keyboard and screen readers inside until it closes
  burger.setAttribute('aria-expanded', true);
  lenis?.stop();
  menu.offsetWidth; // start from the closed position, so it slides
  menu.classList.add('in');
  $('shut').focus({ preventScroll: true });
}
function closeMenu(then) {
  if (!menu.classList.contains('in')) return menu.open ? undefined : then?.();
  menu.classList.remove('in');
  lenis?.start();
  setTimeout(() => { menu.close(); then?.(); }, calm ? 0 : 480); // as long as the slide in style.css
}
burger.onclick = openMenu;
$('shut').onclick = () => closeMenu();
menu.querySelector('.veil').onclick = () => closeMenu();
menu.addEventListener('cancel', (e) => { e.preventDefault(); closeMenu(); });
menu.addEventListener('close', () => { menu.classList.remove('in'); lenis?.start(); burger.setAttribute('aria-expanded', false); });
matchMedia('(min-width: 961px)').addEventListener('change', (e) => { if (e.matches) closeMenu(); });
{ // the page behind stays where it is; only the menu itself may scroll, when it is taller than the screen
  const still = (e) => { if (e.cancelable && (!e.target.closest('.panel') || panel.scrollHeight <= panel.clientHeight)) e.preventDefault(); };
  menu.addEventListener('wheel', still, { passive: false }); menu.addEventListener('touchmove', still, { passive: false });
  menu.addEventListener('keydown', (e) => {
    const list = [...panel.querySelectorAll('nav a')], step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) list[(list.indexOf(document.activeElement) + step + list.length) % list.length].focus();
    if (step || /^(Page|Home|End)/.test(e.key)) e.preventDefault();
  });
  // a swipe to the right puts it away
  let from = null;
  menu.addEventListener('touchstart', (e) => { from = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
  menu.addEventListener('touchmove', (e) => {
    const x = from ? e.touches[0].clientX - from.clientX : 0;
    if (x > 56 && x > 2 * Math.abs(e.touches[0].clientY - from.clientY)) { from = null; closeMenu(); }
  }, { passive: true });
}

/* the layer list: whichever part is passing the reading line is pointed out on the picture */
const layers = $('layers'), pin = $('pin');
const rows = [...$('parts').children].map((el) => ({ el, at: el.dataset.at.split(',').map(Number) }));
let row = null;
function followLayers() {
  const box = layers.getBoundingClientRect();
  if (box.top > innerHeight || box.bottom < 0) return;
  const line = innerHeight * (innerWidth <= 760 ? 0.68 : 0.5);
  let best = rows[0], gap = Infinity;
  for (const r of rows) { const b = r.el.getBoundingClientRect(), d = Math.abs((b.top + b.bottom) / 2 - line); if (d < gap) { gap = d; best = r; } }
  if (best === row) return;
  row?.el.classList.remove('on'); row = best; row.el.classList.add('on');
  pin.style.top = `${row.at[1]}%`; pin.style.width = `${row.at[0] + 22}%`;
}

/* film */
const section = $('film'), stage = section.querySelector('.stage'), nav = $('nav'), played = $('played');
const film = createFilm($('frames'), calm);
const caps = [...document.querySelectorAll('.cap')].map((el) => ({ el, a: +el.dataset.in, b: +el.dataset.out, o: -1 }));
const toned = [...document.querySelectorAll('[data-tone]:not(#nav)')];
const theme = document.querySelector('meta[name=theme-color]');

let lastP = -1, lastScrim = '';
function frame() {
  // first everything that is read from the page, then everything that is changed: mixed up, a phone has to
  // work out the layout several times for one picture
  const y = scrollY, tall = section.offsetHeight, span = tall - stage.offsetHeight, p = Math.min(1, Math.max(0, y / span));
  let tone = p < 0.475 ? 'dark' : 'light'; // where the backdrop turns from pale to dark
  if (y > span) for (const s of toned) { const r = s.getBoundingClientRect(); if (r.top <= 36 && r.bottom > 36) tone = s.dataset.tone; }
  if (y > span) followLayers();
  if (y < tall) film.draw(p);
  if (p !== lastP) {
    lastP = p;
    played.style.transform = `scaleX(${p})`;
    const scrim = Math.max(0, Math.min(1, (p - 0.45) / 0.07)).toFixed(3);
    if (scrim !== lastScrim) stage.style.setProperty('--scrim', lastScrim = scrim);
    for (const c of caps) {
      const { el, a, b } = c, o = Math.max(0, Math.min(1, (p - a) / 0.03, (b - p) / 0.03));
      if (o === c.o) continue;
      c.o = el.style.opacity = o;
      el.style.visibility = o > 0 ? 'visible' : 'hidden';
      if (!calm) el.style.transform = `translateY(${p < (a + b) / 2 ? (1 - o) * 36 : (o - 1) * 36}px)`;
    }
  }
  nav.classList.toggle('quiet', y > 40 && y < span);
  nav.classList.toggle('solid', y > tall - 72);
  if (nav.dataset.tone !== tone) { nav.dataset.tone = tone; theme.content = tone === 'dark' ? '#ecebe8' : '#050c1c'; }
}
gsap.ticker.add(frame);

/* grab the film and pull it, with a little throw at the end */
let held = null;
stage.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button || e.target.closest('a,button')) return;
  held = { y: e.clientY, from: scrollY, last: e.clientY, t: e.timeStamp, v: 0 };
  try { stage.setPointerCapture(e.pointerId); } catch {}
  stage.classList.add('held');
});
stage.addEventListener('pointermove', (e) => {
  if (!held) return;
  if (!e.buttons) return drop(e); // the button came up somewhere we could not see: let go, or the page stays pinned here
  const dt = Math.max(1, e.timeStamp - held.t);
  held.v = held.v * 0.7 + ((held.last - e.clientY) / dt) * 0.3;
  held.last = e.clientY; held.t = e.timeStamp;
  go(held.from + (held.y - e.clientY) * 3, { lerp: 0.18 });
});
const drop = (e) => {
  if (!held) return;
  // a flick carries on a little, never more than about one screen
  const v = e.timeStamp - held.t < 60 ? Math.max(-2, Math.min(2, held.v)) : 0;
  if (lenis && Math.abs(v) > 0.1) go(held.from + (held.y - held.last) * 3 + v * innerHeight * 0.45, { lerp: 0.06 });
  held = null; stage.classList.remove('held');
};
stage.addEventListener('pointerup', drop);
stage.addEventListener('pointercancel', drop);
stage.addEventListener('lostpointercapture', drop);
addEventListener('blur', () => drop({ timeStamp: Infinity }));

/* section motion: everything is readable without it */
if (!calm) {
  const st = $('statement');
  st.innerHTML = st.textContent.split(' ').map((w) => `<span>${w}</span>`).join(' ');
  gsap.fromTo(st.children, { opacity: 0.22 }, { opacity: 1, stagger: 0.1, ease: 'none', scrollTrigger: { trigger: st, start: 'top 72%', end: 'bottom 48%', scrub: true } });
  for (const img of document.querySelectorAll('.story img')) {
    gsap.fromTo(img, { scale: 1.16, yPercent: -4 }, { scale: 1.04, yPercent: 2, ease: 'none', scrollTrigger: { trigger: img.parentNode, start: 'top bottom', end: 'bottom top', scrub: true } });
  }
}

/* live 3D: built in small steps during quiet moments soon after the page opens, so it is ready
   before anyone reaches it and never makes the page stall on arrival */
let liveStarted = false, live = null;
const looks = [...document.querySelectorAll('input[name=look]')];
const wear = (look) => { for (const i of looks) i.checked = i.value === look; live?.wear(look); };
for (const i of looks) i.addEventListener('change', () => wear(i.value));
for (const a of document.querySelectorAll('a[data-look]')) a.addEventListener('click', () => wear(a.dataset.look));
const startLive = async () => {
  if (liveStarted) return;
  liveStarted = true;
  try {
    const { mountLive } = await import('./live.js');
    live = await mountLive($('live'), $('apart'), calm);
    wear(looks.find((i) => i.checked)?.value);
    $('livemsg').remove();
  } catch (err) {
    console.error(err);
    $('livemsg').textContent = 'This browser could not start the 3D view.';
  }
};
new IntersectionObserver(([e], io) => { if (e.isIntersecting) { io.disconnect(); startLive(); } }, { rootMargin: '150% 0px' }).observe($('hold'));
{
  let moved = performance.now();
  addEventListener('scroll', () => { moved = performance.now(); }, { passive: true });
  const whenQuiet = () => (liveStarted ? 0 : performance.now() - moved > 1500 ? startLive() : setTimeout(whenQuiet, 500));
  addEventListener('load', () => setTimeout(whenQuiet, 3000));
}

/* details reel */
const reel = $('reel'), items = [...reel.children], prev = $('prev'), next = $('next');
const pad = () => parseFloat(getComputedStyle(reel).paddingLeft);
const at = () => { const x = reel.scrollLeft + pad(); let k = 0; items.forEach((it, i) => { if (Math.abs(it.offsetLeft - reel.offsetLeft - x) < Math.abs(items[k].offsetLeft - reel.offsetLeft - x)) k = i; }); return k; };
const step = (d) => {
  const i = Math.max(0, Math.min(items.length - 1, at() + d));
  reel.scrollTo({ left: items[i].offsetLeft - reel.offsetLeft - pad(), behavior: calm ? 'auto' : 'smooth' });
};
const ends = () => { prev.disabled = reel.scrollLeft < 8; next.disabled = reel.scrollLeft > reel.scrollWidth - reel.clientWidth - 8; };
prev.onclick = () => step(-1); next.onclick = () => step(1);
reel.addEventListener('scroll', ends, { passive: true }); addEventListener('resize', ends); ends();
reel.addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); step(d); } });
let pull = null;
reel.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button) return;
  gsap.killTweensOf(reel);
  pull = { x: e.clientX, from: reel.scrollLeft, last: e.clientX, t: e.timeStamp, v: 0 };
  try { reel.setPointerCapture(e.pointerId); } catch {}
  reel.classList.add('held');
});
reel.addEventListener('pointermove', (e) => {
  if (!pull) return;
  if (!e.buttons) return letGo();
  pull.v = pull.v * 0.7 + ((pull.last - e.clientX) / Math.max(1, e.timeStamp - pull.t)) * 0.3;
  pull.last = e.clientX; pull.t = e.timeStamp;
  reel.scrollLeft = pull.from + pull.x - e.clientX;
});
const letGo = () => {
  if (!pull) return;
  const aim = reel.scrollLeft + Math.max(-2, Math.min(2, pull.v)) * 320, max = reel.scrollWidth - reel.clientWidth;
  pull = null;
  const stops = items.map((it) => Math.min(max, it.offsetLeft - reel.offsetLeft - pad()));
  const to = stops.reduce((a, b) => (Math.abs(b - aim) < Math.abs(a - aim) ? b : a));
  gsap.to(reel, { scrollLeft: to, duration: calm ? 0 : 0.8, ease: 'power3.out', onComplete: () => reel.classList.remove('held') });
};
reel.addEventListener('pointerup', letGo);
reel.addEventListener('pointercancel', letGo);
reel.addEventListener('lostpointercapture', letGo);

/* viewing form: a demonstration, so it says plainly that nothing is sent */
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const bad = [...e.target.querySelectorAll('input')].filter((i) => { const no = !i.checkValidity(); i.setAttribute('aria-invalid', no); return no; });
  if (bad.length) { $('status').textContent = bad[0].id === 'name' ? 'Please add your name.' : 'Please enter a full email address.'; bad[0].focus(); return; }
  $('status').textContent = 'The form works, but this demonstration does not send requests yet.';
});
