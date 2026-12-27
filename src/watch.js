// The watch, built entirely in code. The dial faces +Z and one unit is about 10 mm.
// The same model drives the pre-rendered film (tools/) and the live section on the page.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const SERIF = '"Cormorant Garamond Variable", "Cormorant Garamond", Georgia, serif';
const SANS = '"Inter Variable", Inter, "Segoe UI", sans-serif';

/* ---------- textures ---------- */

function canvasTex(size, draw, srgb = false, height = size) {
  // no document in a background thread
  const c = typeof document === 'undefined' ? new OffscreenCanvas(size, height) : Object.assign(document.createElement('canvas'), { width: size, height });
  draw(c.getContext('2d'), size, height);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Woven sunray engraving for the dial
const guilloche = (size) => canvasTex(size, (g, s) => {
  const img = g.createImageData(s, s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const dx = (x / s - 0.5) * 2, dy = (y / s - 0.5) * 2;
    const r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    const twist = Math.sin(r * 34) * 0.035;
    const v = 0.5 + 0.5 * Math.sin((a + twist) * 132);
    const fade = Math.min(1, Math.max(0, (r - 0.07) * 5));
    const i = (y * s + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 128 + (v - 0.5) * 220 * fade;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
});

// Overlapping polished circles on the main plate
const perlage = (size) => canvasTex(size, (g, s) => {
  g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
  const n = 26, d = s / n;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = (i + (j % 2) * 0.5) * d, y = j * d;
    const gr = g.createRadialGradient(x, y, 0, x, y, d * 0.72);
    for (let k = 0; k <= 10; k++) {
      const v = k % 2 ? 95 : 165;
      gr.addColorStop(k / 10, `rgb(${v},${v},${v})`);
    }
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, d * 0.72, 0, TAU); g.fill();
  }
});

// Broad parallel stripes on the bridges
const stripes = () => {
  const t = canvasTex(512, (g, s) => {
    for (let i = 0; i < 4; i++) {
      const gr = g.createLinearGradient((i * s) / 4, 0, ((i + 1) * s) / 4, 0);
      gr.addColorStop(0, '#6c6c6c'); gr.addColorStop(0.5, '#b4b4b4'); gr.addColorStop(1, '#6c6c6c');
      g.fillStyle = gr; g.fillRect((i * s) / 4, 0, s / 4 + 1, s);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1.7, 1.7);
  t.rotation = 0.6;
  return t;
};

const grain = () => {
  const t = canvasTex(256, (g, s) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 5200; i++) {
      const v = 90 + Math.random() * 90;
      g.fillStyle = `rgba(${v},${v},${v},.5)`;
      g.beginPath(); g.arc(Math.random() * s, Math.random() * s, 0.6 + Math.random() * 1.6, 0, TAU); g.fill();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 5);
  return t;
};

// Everything printed on the dial: pearl minute track, a small scale around the open window, the name
const print = (size, name) => canvasTex(size, (g, s) => {
  g.clearRect(0, 0, s, s);
  g.translate(s / 2, s / 2);
  const R = (r) => (r / 3.34) * s; // dial units to pixels
  g.fillStyle = g.strokeStyle = '#eeece6';
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU;
    g.beginPath(); g.arc(Math.sin(a) * R(1.515), -Math.cos(a) * R(1.515), R(i % 5 ? 0.008 : 0.017), 0, TAU); g.fill();
  }
  const hy = R(0.86); // the window sits below the centre
  g.lineWidth = R(0.006);
  g.beginPath(); g.arc(0, hy, R(0.475), 0, TAU); g.stroke();
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU, far = R(i % 5 ? 0.502 : 0.528);
    g.lineWidth = R(i % 5 ? 0.005 : 0.01);
    g.beginPath();
    g.moveTo(Math.sin(a) * R(0.475), hy - Math.cos(a) * R(0.475));
    g.lineTo(Math.sin(a) * far, hy - Math.cos(a) * far);
    g.stroke();
  }
  g.textAlign = 'center';
  g.font = `600 ${R(0.135)}px ${SERIF}`;
  if ('letterSpacing' in g) g.letterSpacing = `${R(0.045)}px`;
  g.fillText(name, R(0.0225), -R(0.6));
  g.font = `500 ${R(0.047)}px ${SANS}`;
  if ('letterSpacing' in g) g.letterSpacing = `${R(0.026)}px`;
  g.fillText('HAND-WOUND', R(0.013), -R(0.48));
}, true);

// Minute marks for the sloped ring around the dial (wraps once around)
const minuteTrack = () => {
  const t = canvasTex(2400, (g, w, h) => {
    g.fillStyle = '#eeece6';
    for (let i = 0; i <= 60; i++) {
      const five = i % 5 === 0, tw = five ? 8 : 3, th = h * (five ? 0.72 : 0.4);
      g.fillRect((i / 60) * w - tw / 2, (h - th) / 2, tw, th);
    }
  }, true, 48);
  t.wrapS = THREE.RepeatWrapping;
  return t;
};

// Lettering engraved around the case back
const engraving = (size, name) => canvasTex(size, (g, s) => {
  g.fillStyle = '#cbcdd0'; g.fillRect(0, 0, s, s);
  g.translate(s / 2, s / 2);
  const R = (r) => (r / 2.72) * s;
  const words = `${name} ONE  ·  HAND-WOUND  ·  SEVENTEEN JEWELS  ·  STEEL  ·  SAPPHIRE  ·  `;
  g.fillStyle = '#54575c'; g.textAlign = 'center';
  g.font = `600 ${R(0.105)}px ${SANS}`;
  [...words].forEach((ch, i) => { g.save(); g.rotate((i / words.length) * TAU); g.fillText(ch, 0, -R(1.14)); g.restore(); });
  g.strokeStyle = '#7b7e83'; g.lineWidth = R(0.008);
  for (const r of [1.035, 1.32]) { g.beginPath(); g.arc(0, 0, R(r), 0, TAU); g.stroke(); }
}, true);

/* ---------- geometry helpers ---------- */

// Revolve a closed [radius, z] profile around the watch axis, keeping edges crisp
function ring(profile, seg = 160) {
  const pts = [...profile, profile[0]].map(([r, z]) => new THREE.Vector2(Math.max(r, 0.0001), z));
  const g = new THREE.LatheGeometry(pts, seg);
  g.rotateX(Math.PI / 2);
  return toCreasedNormals(g, 0.45);
}

const extrude = (shape, depth, bevel = 0.012, curveSegments = 24) => new THREE.ExtrudeGeometry(shape, {
  depth, curveSegments, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2,
});

function circleHole(x, y, r) {
  const p = new THREE.Path();
  p.absarc(x, y, r, 0, TAU, true);
  return p;
}

function roundRect(w, h, r, Kind = THREE.Shape) {
  const s = new Kind(), x = -w / 2, y = -h / 2, q = Math.PI / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -q, 0, false);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, q, false);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, q, 2 * q, false);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, 2 * q, 3 * q, false);
  return s;
}

function gearGeo({ r, teeth, tooth = 0.045, spokes = 5, rim = 0.09, hub = 0.09, depth = 0.05, saw = false, hole = 0 }) {
  const s = new THREE.Shape();
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * TAU, d = TAU / teeth;
    const q = saw
      ? [[0, r - tooth], [0.62, r], [0.74, r], [0.8, r - tooth]]
      : [[0, r - tooth], [0.2, r - tooth * 0.15], [0.32, r], [0.44, r], [0.56, r - tooth * 0.15], [0.76, r - tooth]];
    q.forEach(([f, rr], k) => s[i + k === 0 ? 'moveTo' : 'lineTo'](Math.cos(a + d * f) * rr, Math.sin(a + d * f) * rr));
  }
  s.closePath();
  const ro = r - tooth - rim, ri = hub;
  if (hole) s.holes.push(circleHole(0, 0, hole));
  else if (spokes && ro > ri + 0.04) for (let i = 0; i < spokes; i++) {
    const a0 = (i / spokes) * TAU, a1 = ((i + 1) / spokes) * TAU, w = 0.024;
    const p = new THREE.Path();
    p.absarc(0, 0, ro, a0 + w / ro, a1 - w / ro, false);
    p.absarc(0, 0, ri, a1 - w / ri, a0 + w / ri, true);
    p.closePath();
    s.holes.push(p);
  }
  return extrude(s, depth, 0.006, hole ? 64 : 20);
}

// Outline around two circles: a tapering bridge arm
function armShape(x1, y1, r1, x2, y2, r2) {
  const a = Math.atan2(y2 - y1, x2 - x1), d = Math.hypot(x2 - x1, y2 - y1);
  const b = Math.acos((r1 - r2) / d);
  const s = new THREE.Shape();
  s.absarc(x2, y2, r2, a - b, a + b, false);
  s.absarc(x1, y1, r1, a + b, a - b + TAU, false);
  s.closePath();
  return s;
}

// Faceted hand with a raised ridge
function handGeo(len, w, tail, h) {
  const T = [0, len, 0], B = [0, -tail, 0], L = [-w, 0, 0], R = [w, 0, 0], C = [0, 0, h], Tc = [0, len, h * 0.25];
  const tris = [T, L, Tc, Tc, L, C, L, B, C, T, Tc, R, Tc, C, R, R, C, B, T, B, L, T, R, B];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  return g;
}

/* ---------- the watch ---------- */

// The three versions of the watch
export const LOOKS = {
  midnight: { dial: 0x0a1a3c, metal: 0.45, rough: 0.38, flange: 0x0c1a38, print: 0xffffff, strap: 0x0d1830, sheen: 0x33446f },
  silver: { dial: 0xc9c8c4, metal: 0.55, rough: 0.42, flange: 0xc2c1bd, print: 0x1b2230, strap: 0x5a3420, sheen: 0x8a5a3c },
  graphite: { dial: 0x201f1e, metal: 0.55, rough: 0.4, flange: 0x17181b, print: 0xffffff, strap: 0x121316, sheen: 0x3a3c42 },
};

// How far each layer travels along the axis when the watch is fully apart, front to back.
// With the three hands, which also separate, that is nineteen layers.
const REST = {
  crystal: 3.5, gasket: 3.12, bezel: 2.74, flange: 2.3, hands: 1.9, dial: 1.35, cock: 0.75, bridges: 0.55,
  balance: 0.22, gears: 0, barrel: -0.2, plate: -0.62, holder: -1.0, case: -1.45, seal: -1.85, back: -2.25, glass: -2.65,
};

// Written as a generator so the page can build it in small steps (see createWatchAsync) and never stall.
function* build({ texture = 1024, name = 'NORVANE' } = {}) {
  const tex = {};
  tex.perlage = perlage(texture); yield;
  tex.stripes = stripes(); yield;
  tex.guilloche = guilloche(texture * 2); yield;
  tex.print = print(texture * 2, name); yield;
  tex.grain = grain(); tex.track = minuteTrack(); tex.engraving = engraving(texture, name); yield;
  const phys = (o) => new THREE.MeshPhysicalMaterial(o);
  const M = {
    steel: phys({ color: 0xd4d6d8, metalness: 1, roughness: 0.13 }),
    satin: phys({ color: 0xb4b7ba, metalness: 1, roughness: 0.36 }),
    brushed: phys({ color: 0xbcbfc3, metalness: 1, roughness: 0.3, anisotropy: 0.75 }),
    brass: phys({ color: 0xe0b06a, metalness: 1, roughness: 0.22 }),
    rose: phys({ color: 0xd9997a, metalness: 1, roughness: 0.2 }),
    plate: phys({ color: 0xa9adb2, metalness: 1, roughness: 0.32, bumpMap: tex.perlage, bumpScale: 1.4 }),
    bridge: phys({ color: 0xc4c8cd, metalness: 1, roughness: 0.2, bumpMap: tex.stripes, bumpScale: 0.9 }),
    dial: phys({ clearcoat: 0.6, clearcoatRoughness: 0.14, envMapIntensity: 0.7, bumpMap: tex.guilloche, bumpScale: 0.45 }),
    flange: phys({ metalness: 0.4, roughness: 0.5, envMapIntensity: 0.7 }),
    track: new THREE.MeshStandardMaterial({ map: tex.track, roughness: 0.6, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    print: new THREE.MeshStandardMaterial({ map: tex.print, transparent: true, roughness: 0.6, depthWrite: false }),
    ruby: phys({ color: 0xc4082c, roughness: 0.06, clearcoat: 1, emissive: 0x5a0010, emissiveIntensity: 0.5 }),
    blued: phys({ color: 0x1b3a86, metalness: 1, roughness: 0.18 }),
    gold: phys({ color: 0xdba77f, metalness: 1, roughness: 0.16 }),
    strap: phys({ roughness: 0.7, sheen: 0.5, sheenRoughness: 0.5, bumpMap: tex.grain, bumpScale: 0.6 }),
    thread: new THREE.MeshStandardMaterial({ color: 0xaeb6c6, roughness: 0.8 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.85 }),
    engraved: phys({ map: tex.engraving, bumpMap: tex.engraving, bumpScale: 0.6, metalness: 1, roughness: 0.34 }),
    crystal: phys({ color: 0x000000, metalness: 0, roughness: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, envMapIntensity: 1, opacity: 0.22, side: THREE.DoubleSide }),
    slot: new THREE.MeshStandardMaterial({ color: 0x05070f, roughness: 1 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
  };

  const wear = (name) => {
    const l = LOOKS[name] || LOOKS.midnight;
    M.dial.color.set(l.dial); M.dial.metalness = l.metal; M.dial.roughness = l.rough;
    M.flange.color.set(l.flange); M.print.color.set(l.print); M.track.color.set(l.print);
    M.strap.color.set(l.strap); M.strap.sheenColor.set(l.sheen);
  };
  wear('midnight');

  const root = new THREE.Group();
  const parts = {};
  const part = (key) => { const g = new THREE.Group(); root.add(g); parts[key] = g; return g; };
  const add = (parent, geo, mat, x = 0, y = 0, z = 0, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow; m.receiveShadow = shadow;
    parent.add(m);
    return m;
  };
  const rod = (r, len, seg = 20) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2); // along the axis

  // small parts used all over the movement; "down" turns them to face the case back
  const jewelGeo = ring([[0.02, 0], [0.052, 0], [0.052, 0.02], [0.04, 0.03], [0.02, 0.014]], 40);
  const settingGeo = ring([[0.052, 0], [0.078, 0], [0.078, 0.016], [0.07, 0.022], [0.052, 0.016]], 40);
  const screwGeo = ring([[0, 0], [0.066, 0], [0.066, 0.024], [0.056, 0.034], [0, 0.034]], 40);
  const slotGeo = new THREE.BoxGeometry(0.11, 0.015, 0.004);
  const jewel = (G, x, y, z, down = false) => {
    for (const [geo, mat] of [[jewelGeo, M.ruby], [settingGeo, M.brass]]) add(G, geo, mat, x, y, z).rotation.x = down ? Math.PI : 0;
  };
  const screw = (G, x, y, z, a, down = false, mat = M.blued) => {
    add(G, screwGeo, mat, x, y, z).rotation.x = down ? Math.PI : 0;
    add(G, slotGeo, M.slot, x, y, z + (down ? -0.034 : 0.034), false).rotation.z = a;
  };
  yield;

  /* case, lugs, spring bars, crown */
  const kase = part('case');
  add(kase, ring([[1.7, -0.36], [1.88, -0.36], [1.98, -0.27], [2.02, -0.18], [2.02, 0.2], [1.97, 0.27], [1.72, 0.27], [1.7, 0.25]]), M.brushed);
  add(kase, ring([[1.96, 0.272], [1.985, 0.262], [2.03, 0.2], [2.03, 0.175], [2.0, 0.175]]), M.steel);
  const lug = new THREE.Shape();
  lug.moveTo(1.25, 0.235); lug.lineTo(1.9, 0.235);
  lug.bezierCurveTo(2.2, 0.225, 2.5, 0.02, 2.62, -0.34);
  lug.quadraticCurveTo(2.62, -0.48, 2.48, -0.47);
  lug.bezierCurveTo(2.2, -0.42, 2.0, -0.34, 1.25, -0.32);
  lug.closePath();
  const toYZ = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0));
  const lugGeo = toCreasedNormals(extrude(lug, 0.24, 0.035).applyMatrix4(toYZ), 0.5);
  for (const flip of [0, Math.PI]) for (const x of [-1.4, 1.16]) add(kase, lugGeo, M.steel, flip ? -x : x).rotation.z = flip;
  const bar = new THREE.CylinderGeometry(0.034, 0.034, 2.9, 16).rotateZ(Math.PI / 2);
  for (const y of [-2.33, 2.33]) add(kase, bar, M.steel, 0, y, -0.29);
  add(kase, new THREE.CylinderGeometry(0.1, 0.1, 0.16, 28).rotateZ(Math.PI / 2), M.satin, 2.06, 0, -0.04); // crown tube

  const crown = new THREE.Group();
  crown.position.set(2.02, 0, -0.04); crown.rotation.y = Math.PI / 2;
  kase.add(crown);
  add(crown, rod(0.13, 0.16, 32), M.steel, 0, 0, 0.04);
  add(crown, gearGeo({ r: 0.27, teeth: 40, tooth: 0.022, spokes: 0, depth: 0.2 }), M.steel, 0, 0, 0.12);
  add(crown, rod(0.2, 0.02, 40), M.steel, 0, 0, 0.335);
  add(crown, ring([[0.085, 0.345], [0.125, 0.345], [0.125, 0.357], [0.085, 0.357]], 48), M.gold);
  add(crown, rod(0.028, 1.0, 16), M.satin, 0, 0, -0.5); // winding stem, seen when the crown is drawn out
  yield;

  /* case back with a sapphire window, its seal and its screws */
  const back = part('back');
  add(back, ring([[1.35, -0.46], [1.6, -0.46], [1.78, -0.36], [1.78, -0.33], [1.35, -0.33]]), M.steel);
  add(back, ring([[1.0, -0.4], [1.36, -0.4], [1.36, -0.37], [1.0, -0.37]]), M.satin);
  const es = new THREE.Shape(); es.absarc(0, 0, 1.352, 0, TAU);
  es.holes.push(circleHole(0, 0, 1.004));
  const eg = new THREE.ShapeGeometry(es, 96);
  for (let i = 0, uv = eg.attributes.uv, p = eg.attributes.position; i < uv.count; i++) uv.setXY(i, p.getX(i) / 2.72 + 0.5, p.getY(i) / 2.72 + 0.5);
  add(back, eg, M.engraved, 0, 0, -0.402, false).rotation.y = Math.PI;
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.26; screw(back, Math.cos(a) * 1.475, Math.sin(a) * 1.475, -0.46, a * 2.3, true, M.steel); }
  add(part('glass'), new THREE.CircleGeometry(1.0, 96), M.crystal, 0, 0, -0.385, false);
  add(part('seal'), new THREE.TorusGeometry(1.56, 0.02, 10, 160), M.rubber, 0, 0, -0.345, false);
  yield;

  /* strap: a closed wrist loop in two halves, with a keeper on one and the buckle on the other */
  const strapHalf = () => {
    const g = new THREE.Group();
    const cz = -1.49, ry = 2.75, rz = 2.3, th = 0.13, n = 48, out = [], inn = [];
    const at = (k) => {
      const a = THREE.MathUtils.lerp(0.546, -Math.PI * 0.497, k);
      const t = th * (1 - 0.35 * k), nx = Math.cos(a) / ry, nz = Math.sin(a) / rz, l = Math.hypot(nx, nz);
      return { y: Math.cos(a) * ry, z: cz + Math.sin(a) * rz, ny: nx / l, nz: nz / l, t };
    };
    for (let i = 0; i <= n; i++) {
      const p = at(i / n);
      out.push(new THREE.Vector2(p.y + p.ny * p.t, p.z + p.nz * p.t));
      inn.push(new THREE.Vector2(p.y - p.ny * p.t, p.z - p.nz * p.t));
    }
    const shape = new THREE.Shape([...out, ...inn.reverse()]);
    add(g, toCreasedNormals(extrude(shape, 1.96, 0.05).applyMatrix4(toYZ), 0.6), M.strap, -0.98);
    add(g, new THREE.CylinderGeometry(0.18, 0.18, 2.06, 32).rotateZ(Math.PI / 2), M.strap, 0, 2.34, -0.3); // folded round the spring bar
    const st = new THREE.CapsuleGeometry(0.014, 0.075, 3, 8), count = 44;
    for (const x of [-0.86, 0.86]) {
      const im = new THREE.InstancedMesh(st, M.thread, count), o = new THREE.Object3D();
      for (let i = 0; i < count; i++) {
        const p = at((i + 1) / (count + 2)), off = p.t + 0.052;
        o.position.set(x, p.y + p.ny * off, p.z + p.nz * off);
        o.rotation.x = Math.atan2(p.nz, p.ny);
        o.updateMatrix(); im.setMatrixAt(i, o.matrix);
      }
      g.add(im);
    }
    return g;
  };
  const strapA = strapHalf();
  const keeper = roundRect(2.1, 0.32, 0.07); keeper.holes.push(roundRect(1.99, 0.2, 0.04, THREE.Path));
  add(strapA, extrude(keeper, 0.2, 0.02, 8).rotateX(Math.PI / 2), M.strap, 0, 0.66, -3.74).rotation.x = 0.17;
  part('strapA').add(strapA);
  const strapB = strapHalf(); strapB.rotation.z = Math.PI;
  const frame = roundRect(2.36, 0.58, 0.09); frame.holes.push(roundRect(2.04, 0.3, 0.04, THREE.Path));
  add(strapB, extrude(frame, 0.07, 0.014, 10), M.steel, 0, 0, -3.965);
  add(strapB, new THREE.BoxGeometry(0.07, 0.52, 0.05), M.steel, 0, 0, -3.93);
  part('strapB').add(strapB);
  yield;

  /* movement: main plate, its screws, the jewels on its back, and the ring that holds it in the case */
  const HEART = [0, -0.86], PIVOT = [0.4, -1.14];
  const plate = part('plate');
  const ps = new THREE.Shape(); ps.absarc(0, 0, 1.64, 0, TAU);
  ps.holes.push(circleHole(...HEART, 0.3), circleHole(-1.12, -0.95, 0.1), circleHole(1.2, 0.9, 0.08));
  const plateGeo = extrude(ps, 0.08, 0.015, 90);
  const uv = plateGeo.attributes.uv, pos = plateGeo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 3.4 + 0.5, pos.getY(i) / 3.4 + 0.5);
  add(plate, plateGeo, M.plate, 0, 0, -0.27);
  add(plate, ring([[1.56, -0.18], [1.65, -0.18], [1.65, -0.09], [1.63, -0.07], [1.58, -0.07], [1.56, -0.09]]), M.steel);
  for (const a of [1.95, 1.07, -0.37, -1.35, -2.6]) screw(plate, Math.cos(a) * 1.47, Math.sin(a) * 1.47, -0.175, a * 2);
  for (const [x, y] of [[0, 0], [0.72, 0.5], [0.93, -0.22], [0.62, -0.78], [-0.98, -0.32], [-0.62, -0.95], PIVOT]) jewel(plate, x, y, -0.285, true);
  const holder = part('holder');
  add(holder, ring([[1.655, -0.31], [1.695, -0.31], [1.695, -0.09], [1.655, -0.09]]), M.brass);
  for (const a of [0.75, 2.95, 4.75]) {
    add(holder, new THREE.BoxGeometry(0.2, 0.09, 0.03), M.steel, Math.cos(a) * 1.6, Math.sin(a) * 1.6, -0.05).rotation.z = a;
    screw(holder, Math.cos(a) * 1.57, Math.sin(a) * 1.57, -0.035, a);
  }
  yield;

  /* movement: the wheels, each with an axle. The mainspring barrel and winding wheels are a layer of their own. */
  const gears = part('gears'), barrel = part('barrel');
  const spin = [];
  const wheel = (G, x, y, z, o, mat, speed, axle = 0.26) => {
    const g = new THREE.Group(); g.position.set(x, y, z);
    add(g, gearGeo(o), mat);
    add(g, rod(0.026, axle), M.steel, 0, 0, 0.03);
    add(g, gearGeo({ r: 0.085, teeth: 10, tooth: 0.022, spokes: 0, depth: 0.07 }), M.steel, 0, 0, 0.05);
    G.add(g); spin.push([g, speed]);
    return g;
  };
  wheel(barrel, -0.66, 0.66, -0.13, { r: 0.68, teeth: 84, tooth: 0.036, spokes: 0, depth: 0.05 }, M.brass, 0.25);
  add(barrel, ring([[0, -0.06], [0.5, -0.06], [0.5, 0.0], [0.48, 0.02], [0, 0.02]], 96), M.satin, -0.66, 0.66, 0);
  wheel(barrel, -0.66, 0.66, 0.025, { r: 0.42, teeth: 44, tooth: 0.05, spokes: 0, depth: 0.03, saw: true }, M.steel, 0.25, 0.1);
  wheel(barrel, -0.05, 1.05, 0.02, { r: 0.3, teeth: 30, tooth: 0.045, spokes: 0, depth: 0.03, saw: true }, M.steel, -0.35, 0.1);
  add(barrel, extrude(armShape(-0.9, 1.17, 0.05, -0.796, 1.057, 0.02), 0.02, 0.005, 16), M.steel, 0, 0, 0.03); // the click
  screw(barrel, -0.9, 1.17, 0.055, 0.5);
  yield;
  wheel(gears, 0, 0, -0.1, { r: 0.52, teeth: 76, tooth: 0.036, spokes: 5 }, M.brass, -0.5);
  wheel(gears, 0.72, 0.5, -0.04, { r: 0.46, teeth: 68, tooth: 0.034, spokes: 5 }, M.rose, 1);
  wheel(gears, 0.93, -0.22, -0.1, { r: 0.4, teeth: 60, tooth: 0.032, spokes: 4 }, M.brass, -2);
  wheel(gears, 0.62, -0.78, -0.03, { r: 0.22, teeth: 18, tooth: 0.07, spokes: 4, rim: 0.025, hub: 0.04, depth: 0.03, saw: true }, M.steel, 4);
  wheel(gears, -0.98, -0.32, -0.09, { r: 0.38, teeth: 48, tooth: 0.04, spokes: 6 }, M.satin, -0.8);
  wheel(gears, -0.62, -0.95, -0.11, { r: 0.25, teeth: 32, tooth: 0.036, spokes: 0 }, M.rose, 1.2);
  // pallet fork between the escape wheel and the balance, with its two ruby pallets and its own small bridge
  const lever = (x, y, r) => add(gears, extrude(armShape(...PIVOT, 0.034, x, y, r), 0.014, 0.004, 16), M.steel, 0, 0, -0.06);
  lever(0.13, -0.94, 0.016); lever(0.47, -0.93, 0.02); lever(0.56, -1.02, 0.02);
  for (const [x, y] of [[0.47, -0.93], [0.56, -1.02]]) add(gears, new THREE.BoxGeometry(0.022, 0.04, 0.05), M.ruby, x, y, -0.04).rotation.z = Math.atan2(-0.78 - y, 0.62 - x);
  add(gears, rod(0.012, 0.2, 12), M.steel, ...PIVOT, 0);
  add(gears, extrude(armShape(0.8, -1.2, 0.1, ...PIVOT, 0.055), 0.03, 0.01, 24), M.bridge, 0, 0, 0.012);
  jewel(gears, ...PIVOT, 0.052); screw(gears, 0.8, -1.2, 0.052, 0.4);
  yield;

  /* movement: balance wheel and hairspring, a layer of their own */
  const balance = new THREE.Group();
  balance.position.set(...HEART, 0);
  part('balance').add(balance);
  add(balance, ring([[0.33, -0.03], [0.4, -0.03], [0.4, 0.03], [0.33, 0.03]], 96), M.brass);
  for (let i = 0; i < 3; i++) add(balance, new THREE.BoxGeometry(0.68, 0.035, 0.03), M.brass).rotation.z = (i * Math.PI) / 3;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    add(balance, new THREE.CylinderGeometry(0.018, 0.018, 0.04, 12), M.steel, Math.cos(a) * 0.415, Math.sin(a) * 0.415).rotation.z = a + Math.PI / 2;
  }
  const spiral = [];
  for (let i = 0; i <= 420; i++) { const a = (i / 420) * TAU * 9, r = 0.045 + (i / 420) * 0.2; spiral.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0.06)); }
  const hair = add(balance, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spiral), 900, 0.0045, 6), M.blued);
  add(balance, rod(0.03, 0.2), M.steel);
  yield;

  /* movement: bridges, each with a screw at its foot and a ruby over its wheel */
  const bridges = part('bridges'), cock = part('cock');
  const Z = 0.075;
  const arm = (G, ang, r1, x, y, r2, z = Z) => {
    const ex = Math.cos(ang) * 1.45, ey = Math.sin(ang) * 1.45;
    add(G, extrude(armShape(ex, ey, r1, x, y, r2), 0.05, 0.016, 32), M.bridge, 0, 0, z);
    add(G, rod(r1 * 0.62, 0.24, 28), M.satin, ex, ey, z - 0.12);
    screw(G, ex, ey, z + 0.066, ang * 3); jewel(G, x, y, z + 0.066);
  };
  arm(bridges, 2.62, 0.15, -0.66, 0.66, 0.2);
  arm(bridges, 1.72, 0.15, 0, 0, 0.17);
  arm(bridges, 0.42, 0.15, 0.72, 0.5, 0.15);
  arm(bridges, -0.02, 0.13, 0.93, -0.22, 0.13);
  arm(bridges, -0.72, 0.14, 0.62, -0.78, 0.11);
  arm(bridges, 3.36, 0.14, -0.98, -0.32, 0.14);
  // the balance cock is its own layer: it carries the regulator and the spring that cushions the balance jewel
  arm(cock, -1.98, 0.14, ...HEART, 0.1, Z + 0.012);
  const top = Z + 0.012 + 0.066, aim = -1.71;
  const reg = armShape(...HEART, 0.118, HEART[0] + Math.cos(aim) * 0.37, HEART[1] + Math.sin(aim) * 0.37, 0.02);
  reg.holes.push(circleHole(...HEART, 0.086));
  add(cock, extrude(reg, 0.012, 0.004, 24), M.steel, 0, 0, top + 0.004);
  add(cock, new THREE.TorusGeometry(0.036, 0.006, 6, 24, Math.PI * 1.4), M.gold, ...HEART, top + 0.034).rotation.z = 0.9;
  yield;

  /* dial, with an open window over the balance */
  const dial = part('dial');
  const ds = new THREE.Shape(); ds.absarc(0, 0, 1.67, 0, TAU);
  ds.holes.push(circleHole(...HEART, 0.4));
  const dialGeo = new THREE.ShapeGeometry(ds, 128);
  const duv = dialGeo.attributes.uv, dp = dialGeo.attributes.position;
  for (let i = 0; i < duv.count; i++) duv.setXY(i, dp.getX(i) / 3.34 + 0.5, dp.getY(i) / 3.34 + 0.5);
  add(dial, dialGeo, M.dial, 0, 0, 0.2);
  const under = add(dial, dialGeo, M.satin, 0, 0, 0.175); under.material = M.satin.clone(); under.material.side = THREE.BackSide;
  add(dial, dialGeo, M.print, 0, 0, 0.203, false).receiveShadow = true;
  add(dial, ring([[0.385, 0.17], [0.44, 0.17], [0.44, 0.215], [0.425, 0.23], [0.4, 0.22], [0.385, 0.19]], 96), M.steel, ...HEART, 0);
  add(dial, ring([[1.64, 0.172], [1.67, 0.172], [1.67, 0.2], [1.64, 0.2]]), M.satin);
  const baton = (w, l) => {
    const s = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [w / 2 * 0.7, -l], [-w / 2 * 0.7, -l]].map((p) => new THREE.Vector2(...p)));
    return extrude(s, 0.03, 0.013, 1);
  };
  const b1 = baton(0.062, 0.34), b2 = baton(0.05, 0.34);
  for (let h = 0; h < 12; h++) {
    if (h === 6) continue;
    const a = -(h / 12) * TAU;
    for (const off of h === 0 ? [-0.055, 0.055] : [0]) {
      const m = add(dial, h ? b1 : b2, M.steel, 0, 0, 0.215);
      m.position.set(Math.cos(a) * off - Math.sin(a) * 1.46, Math.sin(a) * off + Math.cos(a) * 1.46, 0.215);
      m.rotation.z = a;
    }
  }
  // the sloped ring around the dial carries the minute marks
  const flange = part('flange');
  add(flange, ring([[1.56, 0.206], [1.7, 0.206], [1.7, 0.34], [1.688, 0.34], [1.56, 0.218]]), M.flange);
  const slope = new THREE.LatheGeometry([new THREE.Vector2(1.688, 0.3425), new THREE.Vector2(1.56, 0.2205)], 160).rotateX(Math.PI / 2);
  add(flange, slope, M.track, 0, 0, 0, false).receiveShadow = true;
  yield;

  /* hands */
  const hands = part('hands');
  const hour = add(hands, handGeo(0.86, 0.085, 0.2, 0.035), M.steel, 0, 0, 0.27);
  const minute = add(hands, handGeo(1.34, 0.066, 0.24, 0.03), M.steel, 0, 0, 0.315);
  const second = new THREE.Group(); second.position.z = 0.36; hands.add(second);
  const ss = new THREE.Shape([[-0.011, -0.42], [0.011, -0.42], [0.005, 1.48], [-0.005, 1.48]].map((p) => new THREE.Vector2(...p)));
  add(second, extrude(ss, 0.01, 0.003, 1), M.gold);
  add(second, ring([[0, 0], [0.052, 0], [0.052, 0.022], [0.04, 0.032], [0, 0.032]], 40), M.gold);
  add(second, ring([[0.035, 0], [0.062, 0], [0.062, 0.014], [0.035, 0.014]], 40), M.gold, 0, -0.42);
  add(hands, ring([[0, 0.22], [0.06, 0.22], [0.06, 0.36], [0, 0.36]], 40), M.steel);
  yield;

  /* bezel with a coin edge, its gasket, and the crystal */
  const bezel = part('bezel');
  add(bezel, ring([[1.7, 0.26], [1.95, 0.26], [1.95, 0.3], [1.83, 0.42], [1.75, 0.44], [1.7, 0.42]]), M.steel);
  add(bezel, gearGeo({ r: 1.985, teeth: 180, tooth: 0.018, depth: 0.04, hole: 1.72 }), M.steel, 0, 0, 0.268);
  add(part('gasket'), new THREE.TorusGeometry(1.705, 0.02, 10, 160), M.rubber, 0, 0, 0.405, false);
  const crystal = part('crystal');
  const dome = [[0, 0.5]];
  for (let i = 1; i <= 12; i++) { const r = (i / 12) * 1.7; dome.push([r, 0.5 - 0.075 * (r / 1.7) ** 2]); }
  const cg = new THREE.LatheGeometry(dome.map(([r, z]) => new THREE.Vector2(Math.max(r, 1e-4), z)), 128).rotateX(Math.PI / 2);
  add(crystal, cg, M.crystal, 0, 0, 0, false);
  add(crystal, ring([[1.66, 0.415], [1.7, 0.415], [1.7, 0.43], [1.66, 0.435]]), M.crystal, 0, 0, 0, false);

  /* light rings that travel out from the balance */
  const pulses = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.0035, 8, 200), M.glow.clone());
    m.position.set(...HEART, 0.09); m.visible = false;
    root.add(m); pulses.push(m);
  }

  return {
    root, parts, wear, layers: Object.keys(REST).length + 2,
    // explode 0..1, clock in seconds, open = extra gap between the movement layers, pulse 0..1, strap false hides the strap;
    // beat and rings: the balance wheel and the light rings can run slower than the clock, tick = steps the second hand takes in a second
    pose({ explode = 0, clock = 0, open = 0, pulse = 0, strap = true, time = 10 * 3600 + 8 * 60 + 38, beat = clock, rings = clock, tick = 6 } = {}) {
      for (const k in REST) parts[k].position.z = REST[k] * explode;
      parts.bridges.position.z += open; parts.cock.position.z += open; parts.plate.position.z -= open * 0.5;
      hour.position.z = 0.27; minute.position.z = 0.315 + explode * 0.13; second.position.z = 0.36 + explode * 0.26;
      crown.position.x = 2.02 + explode * 0.8;
      const away = Math.min(1, explode * 1.6);
      parts.strapA.position.set(0, away * away * 9, -1.45 * explode);
      parts.strapB.position.set(0, -away * away * 9, -1.45 * explode);
      parts.strapA.visible = parts.strapB.visible = strap && away < 1;
      const t = time + clock;
      second.rotation.z = -((Math.floor(t * tick) / tick / 60) % 1) * TAU;
      minute.rotation.z = -((t / 3600) % 1) * TAU;
      hour.rotation.z = -((t / 43200) % 1) * TAU;
      for (const [g, s] of spin) g.rotation.z = clock * s * 0.35;
      const swing = Math.sin(beat * TAU * 0.9);
      balance.rotation.z = swing * 1.9;
      const breathe = 1 + swing * 0.05; hair.scale.set(breathe, breathe, 1);
      pulses.forEach((m, i) => {
        const k = (rings * 0.32 + i / pulses.length) % 1;
        m.visible = pulse > 0.002;
        m.position.z = parts.balance.position.z + 0.09;
        m.scale.setScalar(0.42 + k * 2.6);
        m.material.color.set(0xf2c9a4).multiplyScalar(1.9);
        m.material.opacity = pulse * (1 - k) ** 1.5 * Math.min(1, k * 8);
      });
    },
  };
}

// All at once, for the film renderer.
export function createWatch(options) {
  const steps = build(options);
  let step;
  do step = steps.next(); while (!step.done);
  return step.value;
}

// One piece at a time with a pause between pieces, for the page.
export async function createWatchAsync(options, pause) {
  const steps = build(options);
  let step;
  while (!(step = steps.next()).done) await pause();
  return step.value;
}

/* ---------- studio ---------- */

// Softboxes and black flags: what polished metal needs to look like metal
export function createStudio(renderer, size = 256) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec3 d; void main(){ vec3 n = normalize(d); float g = mix(.035, 1.05, smoothstep(-.35, .9, n.y)); g *= mix(1., .4, smoothstep(.1, 1., n.z)); gl_FragColor = vec4(vec3(g) * vec3(.99, .99, 1.01), 1.); }',
  })));
  const card = (w, h, x, y, z, v, tint = [1, 1, 1]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(v * tint[0], v * tint[1], v * tint[2]), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  card(9, 5, 0, 9, 5, 7);
  card(2, 11, -9, 1, 3, 8, [0.94, 0.97, 1]);
  card(1.2, 10, 9, 1, 4, 6, [1, 0.97, 0.93]);
  card(9, 2.6, 1, -8, 5, 2.4);
  card(5, 5, 4, 5, -9, 3);
  card(3, 9, -5, 0, 9, 0.02);
  card(3, 9, 6, -2, 8, 0.02);
  card(14, 3, 0, -5, -8, 0.03);
  const p = new THREE.PMREMGenerator(renderer);
  const env = p.fromScene(s, 0.012, 0.1, 100, { size });
  p.dispose();
  return env.texture;
}

// The same reflections, worked out ahead of time (tools/film.mjs env), so the page does not have to.
// File, gzipped: face size, number of levels, then red, green and blue as half floats. Each value is stored
// as its step from the one before, high bytes and low bytes kept apart, which packs small.
export async function loadStudio(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('studio file missing');
  const raw = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const [size, levels] = new Uint16Array(raw.buffer, 0, 2), n = (raw.length - 4) / 6, data = new Uint16Array(n * 4).fill(0x3c00); // alpha one
  for (let c = 0; c < 3; c++) for (let i = 0, v = 0, hi = 4 + c * n, lo = hi + 3 * n; i < n; i++) {
    const z = (raw[hi + i] << 8) | raw[lo + i];
    data[i * 4 + c] = v = (v + ((z >>> 1) ^ -(z & 1))) & 65535;
  }
  const faces = Array.from({ length: 6 }, () => ({ width: size, height: size, mipmaps: [] }));
  for (let l = 0, at = 0; l < levels; l++) for (const f of faces) {
    const s = size >> l;
    f.mipmaps.push({ width: s, height: s, data: data.subarray(at, at += s * s * 4) });
  }
  const t = new THREE.CompressedCubeTexture(faces, THREE.RGBAFormat, THREE.HalfFloatType); // the kind that brings its own levels
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.isPMREMTexture = true; t.needsUpdate = true;
  return t;
}