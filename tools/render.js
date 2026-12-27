// Offline film renderer. Every frame averages many passes with a jittered lens and
// jittered lights, which gives true depth of field, soft shadows and clean edges.
import '@fontsource-variable/cormorant-garamond';
import '@fontsource-variable/inter';
import * as THREE from 'three';
import { createWatch, createStudio, loadStudio } from '../src/watch.js';
import { film, stills } from './shots.js';

await Promise.all(['600 40px "Cormorant Garamond Variable"', '500 20px "Inter Variable"', '600 20px "Inter Variable"'].map((f) => document.fonts.load(f))).catch(() => {});

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
scene.environment = createStudio(renderer);
const watch = createWatch({ texture: 2048 });
scene.add(watch.root);

const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false,
  uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, asp: { value: 1 } },
  vertexShader: 'varying vec2 v; void main(){ v = position.xy; gl_Position = vec4(position.xy, 1., 1.); }',
  fragmentShader: 'uniform vec3 a, b; uniform float asp; varying vec2 v; void main(){ float d = length((v - vec2(.1,.12)) * vec2(max(asp,1.), max(1./asp,1.)) ) ; gl_FragColor = vec4(mix(a, b, smoothstep(0., 1.75, d)), 1.); }',
}));
backdrop.frustumCulled = false; backdrop.renderOrder = -10;
scene.add(backdrop);

const light = (intensity, size) => {
  const l = new THREE.DirectionalLight(0xffffff, intensity);
  l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.012; l.shadow.radius = 1;
  scene.add(l, l.target);
  return l;
};
const key = light(2.4, 2048), dome = light(0.6, 1024);

const camera = new THREE.PerspectiveCamera(30, 1, 0.02, 80);
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = (mat) => { const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat)); return s; };
// No pass may be more than a few times brighter than white. Without that limit one very bright reflection
// outweighs all the other passes at an edge, which shows as stair-steps along polished metal.
const addMat = new THREE.ShaderMaterial({
  blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, transparent: true, depthTest: false,
  uniforms: { map: { value: null }, share: { value: 1 } },
  vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: 'uniform sampler2D map; uniform float share; varying vec2 v; void main(){ vec3 c = texture2D(map, v).rgb; c *= min(1., 3.5 / max(max(c.r, c.g), max(c.b, 1e-4))); gl_FragColor = vec4(c, share); }',
});
const outMat = new THREE.MeshBasicMaterial({ depthTest: false });
const addScene = quad(addMat), outScene = quad(outMat);
let rt, acc, W = 0, H = 0;

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const V = (a) => new THREE.Vector3(...a);

function size(w, h) {
  if (w === W && h === H) return;
  W = w; H = h; rt?.dispose(); acc?.dispose();
  renderer.setPixelRatio(1); renderer.setSize(w, h);
  rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
  acc = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
  addMat.uniforms.map.value = rt.texture; outMat.map = acc.texture;
}

function render(shot, w, h, N) {
  size(w, h);
  const asp = w / h;
  watch.wear(shot.look); watch.pose(shot.pose);
  backdrop.material.uniforms.a.value.set(...shot.bgA);
  backdrop.material.uniforms.b.value.set(...shot.bgB);
  backdrop.material.uniforms.asp.value = asp;
  scene.environmentIntensity = shot.env ?? 1;
  key.intensity = shot.key ?? 2.4;

  const target = V(shot.target), pos = V(shot.pos);
  camera.aspect = asp; camera.up.set(...(shot.up ?? [0, 1, 0]));
  // On tall screens keep the same width of subject in view
  camera.fov = asp < 1 && !shot.fixedFov
    ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(shot.fov / 2)) * Math.min(2.8, (shot.tall ?? 1.15) / asp)))
    : shot.fov;
  const [zoom, panX, panY] = shot.frame ?? [1, 0, 0]; // size in the picture, then how far right and down it sits
  camera.zoom = zoom;
  const dist = pos.distanceTo(target), focus = shot.focus ?? dist;
  camera.position.copy(pos); camera.lookAt(target); camera.updateMatrixWorld();
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const fwd = target.clone().sub(pos).normalize();
  const focal = pos.clone().addScaledVector(fwd, focus);

  const span = shot.span ?? 3.2, centre = V(shot.lightAt ?? [0, 0, 0]);
  for (const l of [key, dome]) {
    Object.assign(l.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 0.5, far: 24 });
    l.shadow.camera.updateProjectionMatrix(); l.target.position.copy(centre);
  }
  renderer.setRenderTarget(acc); renderer.setClearColor(0, 0); renderer.clear();
  addMat.uniforms.share.value = 1 / N;
  for (let i = 0; i < N; i++) {
    const r1 = halton(i + 1, 2), r2 = halton(i + 1, 3), r3 = halton(i + 1, 5), r4 = halton(i + 1, 7);
    key.position.set(-3.5 + r3 * 3.4, 6 + r4 * 2.4, 6.5 + r3 * 1.5).add(centre);
    const a = r3 * 6.283, c = 0.25 + 0.75 * r4, sn = Math.sqrt(1 - c * c);
    dome.position.set(Math.cos(a) * sn * 10, Math.sin(a) * sn * 10, c * 10).add(centre);
    const lr = Math.sqrt(r1) * (shot.aperture ?? 0.02), la = r2 * 6.283;
    camera.position.copy(pos).addScaledVector(right, Math.cos(la) * lr).addScaledVector(up, Math.sin(la) * lr);
    camera.lookAt(focal);
    // keep the framing of the original aim, not the focal point's
    camera.setViewOffset(w, h, r3 - 0.5 - panX * w, r4 - 0.5 - panY * h, w, h);
    camera.updateProjectionMatrix();
    renderer.setRenderTarget(rt); renderer.render(scene, camera);
    renderer.autoClear = false; renderer.setRenderTarget(acc); renderer.render(addScene, quadCam); renderer.autoClear = true;
  }
  renderer.setRenderTarget(null); renderer.render(outScene, quadCam);
}

const grab = (q) => new Promise((ok) => renderer.domElement.toBlob(async (b) => {
  const u = new Uint8Array(await b.arrayBuffer()); let s = '';
  for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  ok(btoa(s));
}, 'image/webp', q));

const setOf = (w, h) => (w > h ? 'wide' : w / h > 0.6 ? 'mid' : 'tall');
window.renderFilm = async (t, w, h, n, q) => { render(film(t, setOf(w, h)), w, h, n); return grab(q); };
// where the watch without its strap sits in a frame, in % of the picture: [left, top, right, bottom]
window.boxOf = (t, w, h, plain) => {
  const s = film(t, setOf(w, h)); if (plain) s.frame = [1, 0, 0];
  render(s, w, h, 1); const [, px, py] = s.frame ?? [1, 0, 0]; camera.clearViewOffset(); camera.position.set(...s.pos); camera.lookAt(...s.target); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
  const b = [1e9, 1e9, -1e9, -1e9], v = new THREE.Vector3(); watch.root.updateMatrixWorld(true);
  for (const [name, part] of Object.entries(watch.parts)) if (!name.startsWith('strap')) part.traverse((o) => {
    const p = o.geometry?.attributes?.position; if (!p || !o.visible) return;
    for (let i = 0; i < p.count; i += Math.max(1, Math.floor(p.count / 1500))) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).project(camera); const X = (v.x + 1) * 50 + px * 100, Y = (1 - v.y) * 50 + py * 100; b[0] = Math.min(b[0], X); b[1] = Math.min(b[1], Y); b[2] = Math.max(b[2], X); b[3] = Math.max(b[3], Y); }
  });
  return b.map((n) => +n.toFixed(1));
};
window.partNames = Object.keys(watch.parts);
// how far things move across the picture (in pixels) in each of n equal steps of the film: [typical, near the top, the strap]
window.paceOf = (n, w, h) => {
  const v = new THREE.Vector3(), out = []; let was = null;
  for (let k = 0; k <= n; k++) {
    const s = film(k / n, setOf(w, h)); render(s, w / 8, h / 8, 1);
    const [, px, py] = s.frame; camera.clearViewOffset(); camera.position.set(...s.pos); camera.lookAt(...s.target); camera.updateMatrixWorld(); camera.updateProjectionMatrix(); watch.root.updateMatrixWorld(true);
    const now = [];
    for (const [name, part] of Object.entries(watch.parts)) part.traverse((o) => {
      const p = o.geometry?.attributes?.position; if (!p) return;
      for (let i = 0; i < p.count; i += Math.max(1, Math.floor(p.count / 60))) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).project(camera); now.push(o.visible && part.visible && v.z < 1 && Math.abs(v.x + 2 * px) < 1 && Math.abs(v.y - 2 * py) < 1 ? [(v.x / 2 + px) * w, (py - v.y / 2) * h, name.startsWith('strap')] : null); }
    });
    if (was) { const d = [], e = []; now.forEach((a, i) => { const b = was[i]; if (a && b) { const far = Math.hypot(a[0] - b[0], a[1] - b[1]); d.push(far); if (a[2]) e.push(far); } }); d.sort((a, b) => a - b); e.sort((a, b) => a - b); out.push([d[d.length >> 1] || 0, d[Math.floor(d.length * 0.85)] || 0, e[e.length >> 1] || 0]); }
    was = now;
  }
  return out;
};
window.renderStill = async (name, n, q) => { const s = stills[name]; render(s, s.size[0], s.size[1], n); return grab(q); };
window.stillNames = Object.keys(stills);
// the studio reflections as a file for the page: see loadStudio in src/watch.js
window.bakeStudio = async (size) => {
  const gl = renderer.getContext(), tex = createStudio(renderer), full = tex.mipmaps[0].width, levels = tex.mipmaps.length, shrink = full / size;
  const from = THREE.DataUtils.fromHalfFloat, to = THREE.DataUtils.toHalfFloat, fb = gl.createFramebuffer(), parts = [];
  renderer.setRenderTarget(null); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  for (let l = 0; l < levels; l++) for (const face of [1, 0, 2, 3, 4, 5]) { // loaded cubes are read mirrored: swap left and right, flip each face
    const s = full >> l, o = s / shrink, px = new Uint16Array(s * s * 4), out = new Uint16Array(o * o * 3);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, renderer.properties.get(tex).__webglTexture, l);
    gl.readPixels(0, 0, s, s, gl.RGBA, gl.HALF_FLOAT, px);
    for (let y = 0; y < o; y++) for (let x = 0; x < o; x++) for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let j = 0; j < shrink; j++) for (let i = 0; i < shrink; i++) sum += from(px[((y * shrink + j) * s + (s - 1 - x * shrink - i)) * 4 + c]);
      out[(y * o + x) * 3 + c] = to(sum / shrink / shrink);
    }
    parts.push(out);
  }
  const error = gl.getError(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); renderer.resetState();
  const n = parts.reduce((a, p) => a + p.length / 3, 0), out = new Uint8Array(4 + n * 6); new Uint16Array(out.buffer, 0, 2).set([size, levels]);
  for (let c = 0; c < 3; c++) { let k = 4 + c * n, was = 0; for (const p of parts) for (let i = c; i < p.length; i += 3, k++) { const d = ((p[i] - was) << 16) >> 16, z = ((d << 1) ^ (d >> 15)) & 65535; was = p[i]; out[k] = z >> 8; out[k + 3 * n] = z & 255; } }
  const gz = new Uint8Array(await new Response(new Blob([out]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let s = ''; for (let i = 0; i < gz.length; i += 32768) s += String.fromCharCode(...gz.subarray(i, i + 32768));
  return { b64: btoa(s), levels, error, lit: parts.every((p) => p.some((v) => v > 0)) };
};
// how far a picture lit by the saved file is from one lit by the calculated studio, in steps of 255
window.compareStudio = async (url, names) => {
  const was = scene.environment, saved = await loadStudio(url), gl = renderer.getContext(), out = {};
  const shoot = (name, env) => { const s = stills[name], w = 480, h = Math.round(480 * s.size[1] / s.size[0]), px = new Uint8Array(w * h * 4); scene.environment = env; render(s, w, h, 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
  for (const name of names) {
    const a = shoot(name, was), b = shoot(name, saved), d = [];
    for (let i = 0; i < a.length; i++) if (i % 4 < 3) d.push(Math.abs(a[i] - b[i]));
    d.sort((x, y) => x - y);
    out[name] = { average: +(d.reduce((x, y) => x + y, 0) / d.length).toFixed(2), '99%': d[Math.floor(d.length * 0.99)], most: d.at(-1) };
  }
  scene.environment = was; saved.dispose();
  return out;
};// where each layer sits in the exploded picture, in % of its width and height, for the labels on the page
window.layerPoints = (name) => {
  const s = stills[name]; render(s, s.size[0], s.size[1], 1); camera.clearViewOffset(); camera.position.set(...s.pos); camera.lookAt(...s.target); camera.updateMatrixWorld();
  const left = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).negate();
  // rings are pointed at on their left edge; the small parts at their own place: [radius, z] or [x, y, z]
  const at = { crystal: [1.7, 0.42], gasket: [1.7, 0.4], bezel: [1.95, 0.3], flange: [1.7, 0.27], hands: [0.3, 0.42], dial: [1.67, 0.2], cock: [-0.55, -1.33, 0.12], bridges: [-1.26, 0.72, 0.12], balance: [-0.36, -0.86, 0], gears: [-1.3, -0.32, -0.06], barrel: [-1.3, 0.66, -0.1], plate: [1.64, -0.2], holder: [1.69, -0.2], case: [2.02, 0], seal: [1.56, -0.345], back: [1.78, -0.35], glass: [1.0, -0.385] };
  return Object.fromEntries(Object.entries(at).map(([k, a]) => {
    const z = watch.parts[k].position.z, v = a.length === 2 ? left.clone().setZ(0).multiplyScalar(a[0]).setZ(z + a[1]) : new THREE.Vector3(a[0], a[1], z + a[2]);
    v.project(camera);
    return [k, [+((v.x + 1) * 50).toFixed(1), +((1 - v.y) * 50).toFixed(1)]];
  }));
};
const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
window.gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown';
window.ready = true;
