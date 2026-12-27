// The live 3D watch itself: scene, turning, taking apart. Normally runs in a background thread
// (live-worker.js) so nothing it does can hold up scrolling; live.js can also run it on the page.
import * as THREE from 'three';
import { createWatchAsync, createStudio, loadStudio } from './watch.js';
import studio from './studio.bin?url';

// room: the size of the picture (w, h) and the part of it that is free for the watch (top, bottom, left), in pixels
export async function createLive(canvas, { calm, dpr, ...room }, pause) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  await pause();
  scene.environment = await loadStudio(studio).catch(() => createStudio(renderer)); // saved, or worked out here if that fails
  await pause();
  const watch = await createWatchAsync({ texture: 1024 }, pause);
  const pivot = new THREE.Group(); pivot.add(watch.root); scene.add(pivot);
  const key = new THREE.DirectionalLight(0xffffff, 2.8);
  key.position.set(-2.5, 7, 7); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02; key.shadow.radius = 3;
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.5, far: 20 });
  scene.add(key);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 80);

  const SPAN = 5.9; // the watch and its strap stay inside a ball this wide, whichever way they are turned
  // Two finenesses: as sharp as the screen can show whenever the watch is at rest, and while it is turned,
  // pulled apart or scrolled past, whatever this machine can draw smoothly. It always comes back to sharp.
  const full = Math.min(dpr || 1, 2);
  let sharp = full, ratio = full, quick = full, far = 14;
  const fit = () => {
    const { w, h, top, bottom, left } = room;
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    // as large as the free part allows, and in the middle of it
    const ball = Math.min((bottom - top) * 0.94, (w - left) * 0.88), x = left ? Math.max(w * 0.565, left + ball / 2) : w / 2, y = (top + bottom) / 2 + ball * 0.01;
    far = (h * SPAN) / ball / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.aspect = w / h; camera.setViewOffset(w, h, w / 2 - x, h / 2 - y, w, h);
  };
  fit();

  let yaw = -0.45, pitch = 0.22, vy = 0, vp = 0, held = false, aim = 0, apart = 0, clock = 0, on = false, asked = false, prev = 0, n = 0, slow = 0, seen = 0, still = 0, passing = 0, was = false;
  const cap = (v, m) => (calm ? 0 : Math.max(-m, Math.min(m, v)));

  const next = () => { if (!asked) { asked = true; requestAnimationFrame(tick); } }; // never two loops at once
  function tick(now) {
    asked = false;
    if (!on) return;
    next();
    const dt = Math.min(0.05, Math.max(0, now - prev) / 1000); prev = now;
    if (!held) { yaw += vy; pitch += vp; const f = Math.exp(-dt * 3.2); vy *= f; vp *= f; }
    pitch = Math.max(-1.1, Math.min(1.1, pitch));
    const moving = held || Math.abs(vy) + Math.abs(vp) > 0.002 || Math.abs(aim - apart) > 0.003 || performance.now() < passing;
    if (moving !== was) { was = moving; seen = slow = still = 0; }
    if (!moving) still += dt;
    if (++seen > 4) slow = slow ? slow * 0.85 + dt * 0.15 : dt; // the first few after a change do not count
    if (moving) { if (seen > 16 && slow > 0.027 && quick > 1) { quick = Math.max(1, quick - 0.25); seen = slow = 0; } }
    else if (seen > 30 && slow > 0.045 && sharp > 1) { sharp = Math.max(1, sharp - 0.25); seen = slow = 0; }
    const want = moving ? Math.min(quick, sharp) : still > 0.2 ? sharp : ratio;
    if (want !== ratio) { ratio = want; fit(); }
    n++;
    apart += (aim - apart) * (1 - Math.exp(-dt * 7));
    if (!calm) clock += dt;
    pivot.rotation.set(pitch, yaw + apart * 1.35, 0);
    watch.pose({ explode: apart, clock });
    watch.root.position.z = 1.1 * (1 - apart) - apart * 0.6; // turn about the middle of the strap loop
    camera.position.set(0, 0, far * (1 + apart * 0.25));
    renderer.shadowMap.needsUpdate = n % 2 === 0;
    renderer.render(scene, camera);
  }

  const act = {
    size: (m) => { if (m.w && m.h) { Object.assign(room, m); fit(); if (!on) renderer.render(scene, camera); } },
    see: (m) => { if (m.on && !on) { on = true; sharp = full; seen = slow = 0; prev = performance.now(); next(); } else if (!m.on) on = false; },
    grab: () => { held = true; vy = vp = 0; },
    move: (m) => { vy = m.x * 0.0075; vp = m.y * 0.0055; yaw += vy; pitch += vp; },
    drop: () => { held = false; vy = cap(vy, 0.08); vp = cap(vp, 0.05); },
    turn: (m) => { vy += m.x; vp += m.y; },
    apart: (m) => { aim = m.v; },
    pass: () => { passing = performance.now() + 250; }, // the page is being scrolled
    wear: (m) => { watch.wear(m.look); },
  };

  watch.pose({}); watch.root.position.z = 1.1; camera.position.set(0, 0, far);
  pivot.rotation.set(pitch, yaw, 0);
  await renderer.compileAsync(scene, camera);
  // hand the parts to the graphics card one at a time
  const groups = Object.values(watch.parts);
  for (const g of groups) {
    for (const other of groups) other.visible = other === g;
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    await pause();
  }
  for (const g of groups) g.visible = true;
  watch.pose({});
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
  return (m) => act[m.do]?.(m);
}
