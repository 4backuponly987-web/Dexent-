import { trackModel, clamp } from './physics.js';
import { ease, setPieces } from './lines.js';
const { sin, cos, PI, abs, min, max, floor, exp } = Math;
export const mountains = [
  [
    'Virgin',
    'Utah',
    'UT',
    'Burnt Mesa',
    'Extreme',
    'Spines · red rock',
    'Roll off a sandstone crown onto narrow fins. The pale wash is a long way below.',
  ],
  [
    'Kamloops',
    'Canada',
    'KA',
    'Dust Country',
    'Advanced',
    'Silt chutes · pines',
    'Swoop through dry gullies into pine islands. Follow the scooped banks or transfer across them.',
  ],
  [
    'La Palma',
    'Spain',
    'LP',
    'Ceniza',
    'Expert',
    'Ash · lava ribs',
    'Pick a path over cinders, past lava bombs and black ribs falling towards the Atlantic.',
  ],
  [
    'Cusco',
    'Peru',
    'PE',
    'High Andes',
    'Advanced',
    'Terraces · ridges',
    'Read the contours. Traverse the green terraces for a smoother ride or send the earthen lips.',
  ],
  [
    'La Grave',
    'France',
    'FR',
    'Glacier Noir',
    'Extreme',
    'Scree · moraines',
    'Trace a high arête down to a boulder field. Look for the saddles between glacial ridges.',
  ],
].map(([name, nation, code, title, difficulty, terrain, note]) => ({
  name,
  nation,
  code,
  title,
  difficulty,
  terrain,
  note,
}));
export const names = [
  ['Needle', 'Crown', 'Knife'],
  ['Spur', 'The wash', 'Anvil'],
  ['Red Fang', 'Apron', 'Mars'],
  ['Rake', 'Gully', 'Dust bowl'],
  ['Giant', 'Sage', 'Bluff'],
  ['Blitz', 'Landing', 'Cauldron'],
  ['Basalt', 'Crater', 'Vent'],
  ['Caldera', 'Embers', 'Obsidian'],
  ['Rift', 'Drift', 'Coast'],
  ['Pass', 'Puna', 'Llama'],
  ['Andén', 'Slope', 'Stones'],
  ['Steps', 'Switch', 'Ochre'],
  ['Cornice', 'Moraine', 'Icefall'],
  ['Chute', 'Split', 'Claw'],
  ['Talus', 'Lake', 'Larch'],
];
export const grades = [
  [2, 1, 2],
  [1, 0, 2],
  [2, 0, 1],
  [1, 0, 2],
  [2, 0, 2],
  [1, 0, 1],
  [1, 0, 2],
  [2, 1, 2],
  [1, 0, 1],
  [2, 0, 1],
  [2, 0, 1],
  [1, 0, 2],
  [2, 1, 2],
  [2, 0, 1],
  [2, 0, 1],
];
export const spans = [360, 440, 400, 480, 400];
export const breadth = [268, 316, 328, 356, 292],
  fall = [0.44, 0.314, 0.397, 0.318, 0.465];
export const band = (s, n = 0) => min(2, max(0, floor(s / spans[n])));
// Cross-slope control stations are percentages of total descent and basin
// radius. Outer lines carry through the old saddles rather than folding back
// to the central track. Each side has independent shoulders and transfer cuts.
export const flanks = [
  ['Cathedral', 'The shelf'],
  ['High timber', 'Silt bank'],
  ['Malpaís', 'Fire road'],
  ['West terraces', 'Sun gate'],
  ['Blue ice', 'Pinnacle'],
];
const surveys = [
  [
    [0, 3, 18, 51, 69, 76, 69, 63, 66, 79, 66, 49, 30, 12, 0],
    [0, 4, 22, 40, 53, 60, 75, 83, 79, 68, 65, 60, 43, 16, 0],
  ],
  [
    [0, 5, 18, 36, 53, 65, 72, 77, 69, 63, 70, 63, 38, 15, 0],
    [0, 3, 19, 44, 62, 68, 59, 53, 64, 80, 84, 68, 54, 22, 0],
  ],
  [
    [0, 4, 20, 39, 55, 68, 73, 69, 58, 62, 75, 73, 54, 19, 0],
    [0, 3, 16, 32, 49, 68, 78, 84, 76, 61, 48, 40, 31, 12, 0],
  ],
  [
    [0, 4, 18, 41, 61, 74, 76, 64, 53, 51, 57, 47, 34, 12, 0],
    [0, 3, 22, 49, 67, 69, 62, 68, 77, 83, 74, 61, 40, 17, 0],
  ],
  [
    [0, 5, 21, 44, 62, 71, 69, 56, 57, 70, 80, 70, 47, 18, 0],
    [0, 4, 18, 34, 52, 68, 78, 75, 67, 57, 53, 48, 37, 15, 0],
  ],
];
const stations = [
  0, 0.041, 0.104, 0.192, 0.272, 0.331, 0.408, 0.486, 0.561, 0.643, 0.718, 0.788, 0.867, 0.946, 1,
];
function shoulder(s, side, n) {
  const f = clamp(s / (3 * spans[n])),
    u = surveys[n][side > 0 ? 1 : 0];
  let j = 1;
  while (f > stations[j] && j < stations.length - 1) j++;
  const k = j - 1,
    ds = stations[j] - stations[k],
    q = (f - stations[k]) / ds;
  const a = k === 0 ? 0 : ((u[j] - u[k - 1]) * ds) / (stations[j] - stations[k - 1]);
  const b = j + 1 === u.length ? 0 : ((u[j + 1] - u[k]) * ds) / (stations[j + 1] - stations[k]);
  return (
    side *
    breadth[n] *
    0.01 *
    (u[k] + q * (a + q * (3 * (u[j] - u[k]) - 2 * a - b + q * (2 * (u[k] - u[j]) + a + b))))
  );
}
export function path(s, i, n = 0) {
  if (abs(i) === 2) return shoulder(s, i / 2, n);
  if (abs(i) === 3) {
    let side = i / 3,
      f = s / (3 * spans[n]);
    // Two long diagonals join the inside and outside lines in opposite directions.
    const q =
      side === 1
        ? ease((f - 0.122) / 0.26) * (1 - ease((f - 0.53) / 0.262))
        : 1 - ease((f - 0.208) / 0.245) + ease((f - 0.56) / 0.28);
    return path(s, side, n) * (1 - q) + shoulder(s, side, n) * q;
  }
  const L = spans[n],
    z = band(s, n),
    k = clamp((s - z * L) / L),
    w = sin(k * PI) ** 2;
  const spread = [63, 78, 87, 89, 71][n] * (1 - 0.12 * (z % 2));
  const phase = i * 0.69 + z * 0.41 + n * 0.28;
  const bend =
    n === 0
      ? 10 * sin(k * 6 + phase)
      : n === 1
        ? 22 * sin(k * 8 + phase)
        : n === 2
          ? 16 * cos(k * 5 + phase)
          : n === 3
            ? 27 * sin(k * 6 + phase)
            : 14 * cos(k * 9 + phase);
  return i * (6 + spread * w) + bend * w;
}
export function trail(s, x, n) {
  let way = 0,
    d = 1e4;
  for (const i of [0, -1, 1, -2, 2, -3, 3]) {
    const e = abs(x - path(s, i, n));
    if (e < d) {
      way = i;
      d = e;
    }
  }
  return [way, d];
}
export const difficulty = (i, z) => (abs(i) === 3 ? 1 : abs(i) === 2 ? (i > 0 ? 2 : 1) : grades[z][i + 1]);
export function lineTitle(i, z) {
  return abs(i) === 3 ? 'Traverse' : abs(i) === 2 ? flanks[floor(z / 3)][i === 2 ? 1 : 0] : names[z][i + 1];
}
// Zones of full-width free movement alternate with exposed knife edges.
export function contour(s, n) {
  const r = s / spans[n],
    z = band(s, n);
  const rise = sin(PI * r) ** 2;
  const pinch = n === 0 || n === 4 ? ease((rise - 0.7) * 4.6) * (0.68 + 0.32 * cos(r * 10 + n)) : 0;
  const deck = [10.8, 14.5, 12.8, 16.5, 11.2][n] + 2.8 * cos(r * 9 + n);
  const cuts = abs(r - 1.39) < 0.43 || abs(r - 2.05) < 0.43 || abs(r - 0.75) < 0.39;
  return {
    a: path(s, -1, n),
    b: path(s, 0, n),
    c: path(s, 1, n),
    l: path(s, -2, n),
    h: path(s, 2, n),
    j: path(s, -3, n),
    k: path(s, 3, n),
    deck: deck * (1 - pinch) + 3.24 * pinch,
    crease: sin(s * 0.025 + n * 4.7) * 2.4,
    z,
    pinch,
    cuts,
  };
}
export function faceDistance(x, v) {
  return min(
    abs(x - v.a),
    abs(x - v.b),
    abs(x - v.c),
    abs(x - v.l),
    abs(x - v.h),
    abs(x - v.j),
    abs(x - v.k),
  );
}
function shelf(n, s, x, v) {
  const inner = min(abs(x - v.a), abs(x - v.b), abs(x - v.c));
  const outer = min(abs(x - v.l), abs(x - v.h)),
    cut = min(abs(x - v.j), abs(x - v.k));
  const D = min(inner, outer, cut);
  const shoulder = v.deck + min(5.2, abs(x) * 0.041) + v.crease * sin(0.081 * x + 0.018 * s);
  const width = outer < inner ? max(8.3, shoulder * 0.92) : shoulder;
  const rim = min(inner - max(3.35, width), outer - max(9, width), cut - 7.8);
  const d = 3.6 + max(0, rim) * (0.68 + 0.22 * v.pinch);
  const k = ease((D - 3.6) / max(3, width));
  const field = relief(n, s, x, min(d, 3.6 + D * 0.93) * k + min(D, 3.6) * (1 - k));
  const ripple =
    0.9 * sin(s * 0.054 + x * 0.141) + 0.65 * cos(s * 0.113 - 0.072 * x) + 0.21 * cos(x * 0.45 + 0.12 * s);
  const flank = ease((abs(x) - 30) / 85);
  const roof =
    sin(s * 0.017 + n + 0.012 * x) * (n === 0 ? 5.2 : n === 1 ? -4 : n === 2 ? 6.8 : n === 3 ? 3 : 5);
  const bowl = 1.9 * sin(0.026 * s + 0.08 * x) + 0.66 * cos(0.047 * s + 0.175 * x);
  const talus = (n === 3 ? 0.6 : 1) * ripple * ease((D - 2) / 9);
  const Y = ease(s / 33) * ease((3 * spans[n] - s) / 54);
  return (
    field +
    Y *
      (talus +
        (roof + bowl) * flank * ease((inner - 4) / 29) +
        ease((D - 2.5) / 10) * (1.4 * sin(0.066 * x + sin(0.05 * s)) + 1.03 * sin(0.035 * x - 0.069 * s)))
  );
}
// Integrate a different fall line on each massif. Spines pinch above the
// gullies, but flatten at the saddles to allow large cross-slope transfers.
function relief(n, s, x, dist) {
  const L = spans[n],
    u = s / L,
    k = sin(PI * u) ** 2,
    f = ease(s / 27) * ease((3 * L - s) / 40);
  const shape = [
    4.45 * sin(0.037 * s) + 1.9 * sin(s * 0.076),
    6 * sin(0.024 * s) + 1.4 * sin(0.059 * s),
    -5 * sin(0.029 * s) + 2.7 * sin(0.045 * s),
    3.6 * sin(0.044 * s) + 0.81 * sin(0.147 * s),
    5.8 * sin(0.031 * s) + 1.4 * sin(0.084 * s),
  ][n];
  const base = -s * fall[n] + shape * f;
  const d = dist,
    blend = ease((d - 2.7) / 12);
  const bowl = sin(0.081 * x + 0.2 * cos(0.12 * s)) * cos(0.048 * s - 0.03 * x);
  const rock = sin(x * 0.41 + s * 0.082) * sin(0.325 * s - 0.29 * x) + 0.48 * cos(x * 0.63 + s * 0.12);
  const fan = 0.09 * k + 0.91 * ease(k * 2.2);
  let y;
  if (n === 0) {
    const fold = 1 - exp(-Math.max(0, d - 3.85) * 0.058);
    y = -fan * (20 + 12 * k) * fold - 4.1 * ease((d - 10) / 3.5) * k + blend * (2.2 * bowl + 0.48 * rock);
  } else if (n === 1) {
    y =
      fan * (11 * (1 - exp(-d * d * 0.0038)) + 3.1 * blend * sin(x * 0.21 - s * 0.077)) +
      blend * (2 * bowl + 0.28 * rock);
  } else if (n === 2) {
    y =
      blend *
        (0.73 * rock + 1.6 * bowl + fan * (7 * sin(x * 0.134 + s * 0.048) + 4.5 * sin(0.13 * x - 0.02 * s))) -
      fan * ease((d - 2) / 18) * 8;
  } else if (n === 3) {
    const terrace = s + x * 0.45 + 3 * bowl;
    y =
      blend * (2.8 * bowl + 0.25 * rock + 1.4 * Math.tanh(3 * sin(terrace * 0.123))) -
      fan * ease((d - 2) / 28) * 8.6;
  } else {
    y =
      -fan * min(max(0, d - 2.8) * 0.78, 24) +
      blend * (3 * bowl + 1.25 * rock + fan * 5 * sin(0.127 * x - 0.082 * s));
  }
  const stratum = sin(0.16 * x + 0.12 * s) + 0.5 * cos(0.047 * x - 0.21 * s) + 0.32 * sin(x * 0.7 + s * 0.63);
  const ledges =
    blend *
    (n === 0
      ? 1.55 * Math.tanh(3.6 * stratum) + 0.56 * rock
      : n === 1
        ? stratum * 0.56
        : n === 2
          ? stratum * 0.41
          : n === 3
            ? Math.tanh(6 * sin((s + 0.25 * x) * 0.23)) * 0.66
            : 1.16 * stratum);
  return (
    base +
    f * (y + ledges + 0.09 * sin(0.43 * s + 0.21 * x) + 0.11 * cos(0.25 * s - x * 0.47)) +
    max(0, abs(x) - breadth[n] + 10) ** 2 * 0.087
  );
}
const takeoffs = [
  [
    [73, 213],
    [163, 274],
    [69, 177, 301],
  ],
  [
    [97, 254, 350],
    [122, 309],
    [181, 360],
  ],
  [
    [102, 233],
    [139, 294],
    [92, 202, 337],
  ],
  [
    [113, 253, 396],
    [76, 194, 335],
    [144, 313],
  ],
  [
    [95, 219, 303],
    [144, 259],
    [113, 237, 334],
  ],
];
export function basin(n) {
  const L = spans[n],
    w = breadth[n],
    parts = [],
    features = [],
    rows = new Map(),
    city = 14 + n;
  const skins = [
    ['dust', 'rock', 'dust'],
    ['dirt', 'dust', 'gravel'],
    ['gravel', 'rock', 'dust'],
    ['dirt', 'gravel', 'dirt'],
    ['rock', 'gravel', 'dirt'],
  ][n];
  for (let s = 0; s < 3 * L; s += 40)
    parts.push({
      w,
      len: 40,
      g: fall[n],
      type: skins[band(s, n)],
      style: 'ridge',
      wild: true,
      section: s % L ? null : names[n * 3 + s / L][1],
    });
  const t = setPieces(trackModel(parts), city);
  t.open = t.wild = true;
  t.park = n;
  t.radius = w;
  t.features = features;
  t.stands = [];
  for (let z = 0; z < 3; z++)
    for (let i = -1; i <= 1; i++) {
      const grade = grades[3 * n + z][i + 1];
      for (let [j, u] of takeoffs[n][i + 1].entries()) {
        if (grade === 0 && (j + z) % 2 === 0) continue;
        const lip = z * L + u + (z ? Math.round(22 * sin(5 * z + i + j)) : 0);
        const mid = path(lip, i, n),
          len = grade === 2 ? 13 : 10;
        const gap =
          grade === 2 &&
          Math.abs(path(lip + 12, i, n) - mid) < 4.8 &&
          Math.abs(path(lip - 11, i, n) - mid) < 4.8;
        const f = {
          lip,
          mid,
          trail: i,
          len,
          w: gap ? 7.5 : grade === 2 ? 6.3 : 5.1,
          rise: gap ? 2.62 : grade === 2 ? 1.96 : grade ? 1.44 : 1.09,
          grade,
          gap: gap ? [11, 9, 10, 8, 12][n] : 0,
          timber: (n === 1 || n === 3 || n === 4) && j === 0 && grade > 0,
        };
        features.push(f);
      }
    }
  // Wide side-by-side landings taper into the next shelf. The two lip
  // heights give a fast low option and a pop line on the same jump.
  for (const i of [-2, 2]) {
    const stations = [
      [
        [0.235, 0.358, 0.501, 0.604, 0.763],
        [0.213, 0.316, 0.462, 0.588, 0.722, 0.825],
      ],
      [
        [0.249, 0.354, 0.493, 0.629, 0.752],
        [0.233, 0.316, 0.413, 0.558, 0.687, 0.791],
      ],
      [
        [0.25, 0.349, 0.467, 0.614, 0.711, 0.79],
        [0.261, 0.413, 0.51, 0.659, 0.814],
      ],
      [
        [0.219, 0.329, 0.428, 0.584, 0.752],
        [0.218, 0.328, 0.431, 0.582, 0.687, 0.785],
      ],
      [
        [0.231, 0.36, 0.505, 0.641, 0.759],
        [0.26, 0.39, 0.512, 0.642, 0.77],
      ],
    ][n][i < 0 ? 0 : 1];
    for (let [j, q] of stations.entries()) {
      const lip = Math.round(t.end * q),
        mid = path(lip, i, n),
        len = 13 + (j % 2) * 3;
      const turn = abs(path(lip + 15, i, n) + path(lip - 15, i, n) - 2 * mid);
      const gap = i > 0 && turn < 2.4 && j % 2 === 1 && abs(path(lip + 12, i, n) - mid) < 6;
      features.push({
        lip,
        mid,
        trail: i,
        len,
        w: gap ? 9.5 : 11.7,
        grade: i > 0 ? 2 : 1,
        wide: true,
        rise: gap ? 2.74 : 1.79 + 0.29 * ((n + j) % 3),
        gap: gap ? [10, 8, 9, 9, 11][n] : 0,
        timber: (n === 1 || n === 3 || n === 4) && j % 3 === 0,
      });
    }
  }
  features.sort((a, b) => a.lip - b.lip);
  for (let p of t.list) {
    p.crowd = 0;
    delete p.fans;
    p.features = features.filter((f) => f.lip >= p.start - 38 && f.lip <= p.end + f.len + 6);
  }
  // Two-dimensional continuously rideable surface. Bound the row cache in both threads.
  function row(s) {
    if (rows.has(s)) return rows.get(s);
    const h = new Float32Array(2 * w + 1),
      line = contour(s, n);
    for (let x = -w; x <= w; x++) h[x + w] = shelf(n, s, x, line);
    if (rows.size >= 324) rows.delete(rows.keys().next().value);
    rows.set(s, h);
    return h;
  }
  const height = (s, x) => {
    let k = floor(s),
      a = row(k),
      b = row(k + 1),
      v = clamp(x + w, 0, 2 * w - 0.0001),
      j = floor(v),
      q = v - j;
    return (a[j] * (1 - q) + a[j + 1] * q) * (1 - s + k) + (b[j] * (1 - q) + b[j + 1] * q) * (s - k);
  };
  // Cut a platform into the natural grade, then build a concave lip and
  // a steep catch bank. Preserve the raw mountain outside the feature.
  for (let f of features) {
    f.base = height(f.lip - f.len, path(f.lip - f.len, f.trail, n));
    f.floor = height(f.lip, f.mid);
    f.catch = height(f.lip + 36, path(f.lip + 36, f.trail, n));
    if (f.gap) {
      // Recurve a steep approach where the straight takeoff tangent points
      // below the landing. Resolve the required rise over the real cross-slope run.
      const d = f.gap + 2.2,
        dx = path(f.lip + 0.5, f.trail, n) - path(f.lip - 0.5, f.trail, n);
      const rise = ((f.catch - f.floor) * d) / 36 + 2.7 * sin((PI * d) / 36) - f.rise;
      const grade = (rise + (4.905 * d * d * (1 + dx * dx)) / 13.25 ** 2) / d;
      const native = (f.floor - f.base + 2.5 * f.rise) / f.len;
      f.curve = clamp(grade - native + 0.024, 0, 0.28) * f.len;
    }
  }
  const road = (s, p, x = 0) => {
    let y = height(s, x);
    for (let f of (p || t.at(s)).features) {
      const d = s - f.lip;
      if (d < -f.len || d >= 36) continue;
      const lane = path(s, f.trail, n);
      if (abs(x - lane) >= f.w) continue;
      const near = ease((f.w - abs(x - lane)) / (f.w * 0.52)),
        k = clamp(1 + d / f.len);
      let z;
      if (d <= 0) {
        z = f.base + (f.floor - f.base) * k + (f.rise + (f.curve || 0) * (k - 1)) * k ** 2.5;
        if (f.wide) z += clamp(((x - lane) * Math.sign(f.trail)) / 5, -1, 1) * 0.68 * k ** 2.6;
        z = y + (z - y) * ease(k * 2.6);
      } else {
        z = f.floor + ((f.catch - f.floor) * d) / 36 + (f.gap ? 2.7 : 1.39) * sin((PI * d) / 36);
        if (f.gap && d < f.gap) z -= 3.2 * sin((PI * d) / f.gap) ** 2;
        if (f.wide) z += clamp(((x - lane) * Math.sign(f.trail)) / 5, -1, 1) * 0.6 * sin((PI * d) / 36);
        z += (y - z) * ease((d - 17) / 19);
      }
      y += (z - y) * near;
    }
    return y;
  };
  t.inGap = (s, x) =>
    t
      .at(s)
      .features.some(
        (f) =>
          f.gap && s > f.lip + 0.03 && s < f.lip + f.gap - 0.08 && abs(x - path(s, f.trail, n)) < f.w * 0.48,
      );
  t.road = road;
  t.pos = (s, x = 0, h = 0) => [x, road(s, null, x) + h, -s];
  t.grade = (s, p, x = 0) => clamp((road(s, p, x) - road(s - 0.08, null, x)) / 0.08, -1.65, 0.9);
  t.cross = (s, x) => clamp((road(s, null, x + 0.2) - road(s, null, x - 0.2)) / 0.4, -1.4, 1.4);
  t.surface = (s, x) =>
    t
      .at(s)
      .features.some((f) => f.timber && s >= f.lip - f.len && s <= f.lip && abs(path(s, f.trail, n) - x) < 2)
      ? 'deck'
      : trail(s, x, n)[1] < 3
        ? t.at(s).type
        : ['rock', 'dirt', 'rock', 'dirt', 'rock'][n];
  t.drop = -road(t.end, null, 0);
  for (let s = 17; s < t.end - 21; s += n === 1 ? 4 : 7) {
    for (let side of [-1, 1]) {
      const x = side * (9 + (w - 21) * (0.5 + 0.5 * sin(1.82 * s + n + side * 0.48)));
      if (trail(s, x, n)[1] < 9.3 || features.some((f) => abs(f.lip - s) < 22 && abs(f.mid - x) < 9))
        continue;
      const tree = (n === 1 || (n === 2 && s > 645) || (n === 4 && s > 985)) && sin(s * 5 + x) > 0.02;
      t.blocks.push({
        s,
        x,
        r: tree ? 0.28 : 0.6 + 0.58 * (1 + cos(s * 0.85)),
        h: tree ? 9 : 1.35 + 0.63 * sin(s * 7),
        kind: tree ? 'pine' : 'rock',
      });
    }
  }
  // Clusters grow out of ribs on the flanks, with clear fall lines near
  // jumps. Mesh and contact data come from these same locations.
  let seed = 76412 + n;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let z = 23; z < t.end - 32; z += 13 + rand() * 12) {
    for (let i of [-2, -1, 0, 1, 2]) {
      if (rand() < 0.16) continue;
      const sign = rand() > 0.5 ? 1 : -1,
        s0 = z + rand() * 10;
      const x0 = path(s0, i, n) + sign * (8.5 + rand() * 12);
      const trees =
        n === 1 ? rand() < 0.88 : n === 2 && s0 > 635 ? rand() < 0.44 : n === 4 && s0 > 931 && rand() < 0.4;
      const count = trees ? 4 + floor(rand() * 5) : n === 3 ? 2 : 3;
      const size = 0.52 + rand() * 0.49;
      for (let j = 0; j < count; j++) {
        const s = s0 + (j ? rand() - 0.5 : 0) * (trees ? 14 : 5.9);
        const x = x0 + (j ? rand() - 0.5 : 0) * (trees ? 12 : 5.7);
        const r = trees ? 0.19 + rand() * 0.11 : (j ? 1 + rand() : 2.38 + rand() * 0.64) * size;
        if (
          abs(x) > w - 4 ||
          trail(s, x, n)[1] < r + 8.7 ||
          features.some((f) => abs(f.lip - s) < 24 && abs(f.mid - x) < r + 8.5)
        )
          continue;
        const h = trees
          ? 6 + rand() * 6
          : r * ([2.97, 1.15, 2.1, 0.8, 1.78][n] + rand() * 0.77) * (j ? 0.77 : 1);
        t.blocks.push({ s, x, r, h, kind: trees ? 'pine' : 'butte' });
      }
    }
  }
  for (let p of [t.list[0], t.list.at(-1)]) {
    const s = p.start ? p.end - 16 : 2;
    p.fans = { both: true, start: s, stop: s + 12 };
    p.crowd = 2;
    t.stands.push(p);
    for (let f of [-1, 1])
      for (let h = 0; h <= 12; h += 1.2)
        t.blocks.push({ s: s + h, x: 16.59 * f, h: 1.72, r: 0.67, kind: 'rail' });
  }
  for (let x of [-9, 9]) for (let s of [5, t.end - 2]) t.blocks.push({ s, x, r: 0.27, h: 4.3, kind: 'gate' });
  // Keep the centre apron and transfer saddles free of generated collisions.
  t.blocks = t.blocks.filter(
    (o) =>
      o.kind === 'gate' ||
      o.kind === 'rail' ||
      (o.s > 47 &&
        o.s < t.end - 44 &&
        Math.abs(o.x) > 5 &&
        !(abs(o.s / L - Math.round(o.s / L)) < 0.074 && Math.abs(o.x) < 0.71 * w)),
  );
  t.blocks.sort((a, b) => a.s - b.s);
  for (let p of t.list) p.localBlocks = t.blocks.filter((o) => o.s > p.start - 4 && o.s < p.end + 4);
  t.marks = t.list
    .filter((p) => !p.features.some((f) => p.start >= f.lip - f.len - 6 && p.start <= f.lip + 25))
    .map((p) => p.start);
  return t;
}
