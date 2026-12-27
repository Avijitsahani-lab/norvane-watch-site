// Camera moves for the film (t from 0 to 1) and the still photographs.

// Smooth curve through timed keys: [time, value | array]
function track(keys, t) {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0; while (t > keys[i + 1][0]) i++;
  const [t0, a] = keys[i], [t1, b] = keys[i + 1], h = t1 - t0, u = (t - t0) / h;
  const slope = (j, k) => (j <= 0 || j >= n - 1) ? 0
    : (pick(keys[j + 1][1], k) - pick(keys[j - 1][1], k)) / (keys[j + 1][0] - keys[j - 1][0]);
  const pick = (v, k) => (Array.isArray(v) ? v[k] : v);
  const f = (k) => {
    const p0 = pick(a, k), p1 = pick(b, k), m0 = slope(i, k) * h, m1 = slope(i + 1, k) * h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1;
  };
  return Array.isArray(a) ? a.map((_, k) => f(k)) : f(0);
}
// Eased between keys, never overshoots
function ease(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) if (t <= keys[i + 1][0]) {
    let u = (t - keys[i][0]) / (keys[i + 1][0] - keys[i][0]); u = u * u * (3 - 2 * u);
    const a = keys[i][1], b = keys[i + 1][1];
    return Array.isArray(a) ? a.map((v, k) => v + (b[k] - v) * u) : a + (b - a) * u;
  }
  return keys.at(-1)[1];
}

const PALE = [[1.12, 1.115, 1.10], [0.80, 0.795, 0.785]];
const DEEP = [[0.014, 0.026, 0.062], [0.003, 0.006, 0.016]];

// Where the watch sits in each shape of picture: [time, size, right, down], worked out by "node tools/film.mjs frame"
// so that it stays clear of the header above and the words below. In between, the close-ups fill the picture.
const FRAME = {
  wide: [[0, [0.87,0.143,0.021]], [0.13, [0.8,0.138,0.026]], [0.2, [0.82,0.1,0.041]], [0.27, [0.9,0.076,0.036]], [0.34, [0.86,0.077,0.033]], [0.41, [0.8,0.068,0.028]], [0.52, [1,0,0]], [0.84, [1,0,0]], [0.93, [0.72,0.136,0.016]], [1, [0.88,0.148,0.02]]],
  mid: [[0, [0.62,-0.026,-0.069]], [0.13, [0.57,-0.019,-0.066]], [0.2, [0.58,-0.031,-0.055]], [0.27, [0.6,-0.02,-0.06]], [0.34, [0.555,-0.033,-0.062]], [0.41, [0.49,-0.043,-0.065]], [0.52, [1,0,0]], [0.84, [1,0,0]], [0.93, [0.55,-0.024,-0.053]], [1, [0.71,-0.022,-0.04]]],
  tall: [[0, [0.76,-0.032,-0.137]], [0.13, [0.69,-0.023,-0.134]], [0.2, [0.67,-0.036,-0.125]], [0.27, [0.63,-0.021,-0.129]], [0.34, [0.575,-0.034,-0.131]], [0.41, [0.5,-0.044,-0.133]], [0.52, [1,0,0]], [0.84, [1,0,0]], [0.93, [0.66,-0.028,-0.103]], [1, [0.86,-0.027,-0.1]]],
};
export const film = (t, set = 'wide') => {
  const tall = set !== 'wide';
  const pos = track([
    [0, [-3.2, 1.3, 11.2]], [0.13, [-1.2, 0.7, 10.2]],
    [0.27, [9.4, 3.0, 9.0]], [0.39, [11.4, 2.6, 6.4]],
    [0.52, [2.9, -1.7, 2.3]], [0.62, [1.1, -2.1, 1.25]], [0.72, [-0.45, -2.1, 1.35]],
    [0.77, [-0.85, -2.45, 2.2]], [0.84, [-0.7, -2.4, 3.3]], [0.93, [0.25, -0.25, 9.4]], [1, [0, 0, 12.2]],
  ], t);
  const target = track([
    [0, [-0.0, 0, -0.5]], [0.13, [0, 0, -0.2]],
    [0.27, [0, 0, 0.5]], [0.39, [-0.2, 0, 0.95]],
    [0.52, [0.45, -0.1, 0.25]], [0.62, [0.35, -0.2, 0.05]], [0.72, [-0.2, 0.0, 0.05]],
    [0.77, [-0.1, -0.5, 0.3]], [0.84, [0, -0.8, 0.2]], [0.93, [0, 0, 0.1]], [1, [0, 0, 0]],
  ], t);
  // leave room for the words: beside the watch on wide screens, below it on tall ones
  if (tall) target[1] += ease([[0.42, 0], [0.52, -0.3], [0.84, -0.3], [0.93, 0]], t);
  else target[0] += ease([[0.42, 0], [0.52, -0.55], [0.74, -0.4], [0.84, -0.95], [0.93, 0]], t);
  return {
    pos, target, frame: ease(FRAME[set], t),
    fov: ease([[0, 32], [0.39, 32], [0.52, 38], [0.72, 40], [0.86, 32], [1, 30]], t),
    aperture: ease([[0, 0.014], [0.39, 0.02], [0.52, 0.02], [0.6, 0.014], [0.74, 0.014], [0.84, 0.018], [1, 0.012]], t),
    pose: {
      explode: ease([[0.13, 0], [0.34, 1.08], [0.41, 1.08], [0.54, 1.35], [0.7, 1.35], [0.83, 0]], t),
      open: ease([[0.42, 0], [0.54, -0.35], [0.7, -0.35], [0.8, 0]], t),
      pulse: ease([[0.56, 0], [0.62, 1], [0.7, 1], [0.76, 0]], t),
      // slow enough that no wheel moves more than a small part of a tooth from one picture to the next
      clock: t * 5, beat: t * 3, rings: t * 14, tick: 1000,
    },
    bgA: ease([[0.38, PALE[0]], [0.53, DEEP[0]]], t), bgB: ease([[0.38, PALE[1]], [0.53, DEEP[1]]], t),
    env: ease([[0.38, 1], [0.53, 0.42], [0.74, 0.38], [0.86, 0.5], [1, 0.65]], t),
    key: ease([[0.38, 2.4], [0.53, 2.7], [0.74, 2.5], [1, 3.2]], t),
    span: ease([[0.12, 3], [0.3, 5], [0.41, 5], [0.52, 2.6], [0.8, 2.6], [1, 3]], t),
    tall: 0.8,
  };
};

const deep = { bgA: DEEP[0], bgB: DEEP[1], env: 0.55, key: 3.2 }, pale = { bgA: PALE[0], bgB: PALE[1] };
const front = { size: [1200, 1500], fov: 28, fixedFov: true, pos: [-1.6, 0.8, 12.6], target: [0, 0, -0.3], aperture: 0.04, pose: { clock: 0 }, span: 3 };
export const stills = {
  heart: { ...deep, size: [1200, 1500], fov: 24, pos: [1.2, -2.3, 4.2], target: [0, -0.7, 0.2], aperture: 0.05, pose: { clock: 0.12 }, fixedFov: true, span: 2.6 },
  train: { ...deep, size: [1600, 1067], fov: 30, pos: [2.6, -2.2, 2.0], target: [0.35, 0.05, 0.0], aperture: 0.04, pose: { explode: 1.35, open: -0.6, clock: 3 }, span: 2.6 },
  bridges: { ...deep, size: [1200, 1500], fov: 34, pos: [-1.5, -1.5, 1.9], target: [-0.35, 0.32, 0.2], aperture: 0.02, pose: { explode: 1.35, open: -0.35, clock: 5 }, fixedFov: true, span: 2.6 },
  crown: { ...pale, size: [1600, 1067], fov: 22, pos: [6.3, 3.1, 4.7], target: [1.4, 0.05, -0.05], aperture: 0.08, focus: 7.0, pose: { clock: 0 }, span: 3 },
  profile: { ...pale, size: [1600, 1067], fov: 30, pos: [7.6, -6.4, 5.4], target: [0, 0, -1.2], aperture: 0.08, up: [0, 0, 1], pose: { clock: 0 }, span: 4.2 },
  back: { ...pale, size: [1600, 1067], fov: 26, pos: [-4.1, -3.3, -7.5], target: [0.3, 0, -0.2], aperture: 0.06, pose: { clock: 2, strap: false }, span: 3 },
  barrel: { ...deep, size: [1200, 1500], fov: 30, pos: [-2.0, -1.5, 2.4], target: [-0.45, 0.72, -0.1], aperture: 0.03, pose: { explode: 1.35, open: 0.5, clock: 4 }, fixedFov: true, span: 2.6 },
  stack: { ...deep, size: [1000, 1700], fov: 19.4, pos: [20, -25, 14], target: [0, 0, 0.72], up: [0, 0, 1], aperture: 0.05, pose: { explode: 1.62, clock: 1, strap: false }, fixedFov: true, span: 7, env: 0.7 },
  midnight: { ...front, ...deep, look: 'midnight' },
  silver: { ...front, ...pale, look: 'silver' },
  graphite: { ...front, look: 'graphite', bgA: [0.20, 0.195, 0.185], bgB: [0.07, 0.068, 0.064], env: 0.8, key: 3 },
  dial: { ...deep, size: [1200, 1500], fov: 20, pos: [-1.5, 1.4, 5.6], target: [0.25, 0.75, 0.2], aperture: 0.07, pose: { clock: 0 }, fixedFov: true, span: 2.6 },
};
