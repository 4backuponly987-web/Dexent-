import { trail, path, grades, band, contour, faceDistance, difficulty } from './events.js';
import { forkAt, forkLift, kick, lift } from './lines.js';
import * as T from './three.js';
import { random } from './material.js';
import { clamp, lerp, PI } from './physics.js';
const { min, max, cos, sin, ceil, floor, abs, round, hypot } = Math;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  up = (a, y) => [a[0], a[1] + y, a[2]],
  sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul = (a, t) => [a[0] * t, a[1] * t, a[2] * t];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm = (a) => mul(a, 1 / (hypot(...a) || 1));
export function c(hex) {
  return [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}
const white = [1, 1, 1],
  plaster = [1.98, 2.01, 2.05],
  steel = c(0x485356),
  black = c(0x191e22),
  cream = c(0xe9e0ce),
  safety = c(0xff621c),
  gold = c(0xe4ac39);
const colors = [
  [
    0x438d9d, 0xf0d075, 0xd07c64, 0x95b6af, 0x73abbe, 0xc55237, 0xefab3b, 0x438883, 0xefe2ca, 0x748899,
    0xfcbe92, 0xa63731, 0xcf7950,
  ],
  [0xeee1c0, 0x89acab, 0xd77c55, 0xe1b568, 0xdcd5bb, 0x84a4b0, 0x89b4ae],
  [0xfbf3da, 0xf2cf91, 0xf5e3ce, 0xc1cbcb, 0xffefc5, 0xd1bc86, 0xe7bb9d, 0xc6d5db],
  [0xb47151, 0xdba76e, 0xb69a82, 0xe4c597, 0xc98772, 0xb7aca1, 0xf1cca8],
  [0xeae4ce, 0xd3c6ba, 0xb88562, 0xb5a07a],
  [0xf6f3e8, 0xfff8e9, 0xe7e1d2, 0xf4efe3, 0xf6f0da],
  [0xa89165, 0x956344],
  [0xf4f1db, 0xdce5dd, 0xece2d9, 0xb5cad0, 0xf0d6b4, 0xafd0cc],
  [0xc38e59, 0x83533e, 0xb7946f, 0x886043],
  [0xb8c4bd, 0xc6b8a8, 0xd6b8ab, 0xb2cdc3, 0xb9b9b4, 0xcccbc1],
].map((a) => a.map(c));
const trim = [0x2e4a4f, 0x203d43, 0xebe4d2, 0xe2d1aa, 0x4c4236, 0x7d4138, 0x506064, 0x284958].map(c);
const mapID = {
  dirt: 51,
  rock: 52,
  mud: 50,
  gravel: 55,
  stone: 2,
  concrete: 0,
  street: 1,
  dust: 14,
  deck: 3,
  ramp: 3,
  steps: 4,
};
const yt = [0, 1, 0];
const pickLocal = (a, r) => a[floor(r() * a.length)];
// Fixed-size construction blocks avoid growing seven JS number arrays and
// copying concatenated indices. Only the exact final buffers go to WebGL.
const chunkSize = 4096;
class Block {
  p = new Float32Array(3 * chunkSize);
  n = new Int8Array(3 * chunkSize);
  c = new Float32Array(3 * chunkSize);
  u = new Float32Array(2 * chunkSize);
  t = new Uint8Array(chunkSize);
  detail = new Uint8Array(chunkSize / 4);
}
// Partition both LOD ranges by cross-slope coordinate. Each run of
// neighbouring visible cells remains one draw call. Only indices move.
function partition(g, split) {
  const coord = g.attributes.position.array,
    index = g.index.array;
  const N = 32,
    width = 36,
    counts = new Uint32Array(N * 2);
  const col = (i) => clamp(16 + floor(coord[index[i] * 3] / width), 0, N - 1) + (i >= split ? N : 0);
  for (let i = 0; i < index.length; i += 3) counts[col(i)] += 3;
  let sum = 0,
    grid = [];
  for (let k = 0; k < 2 * N; k++) {
    grid.push([sum, counts[k], 1e5, 1e5, 1e5, -1e5, -1e5, -1e5]);
    sum += counts[k];
    counts[k] = sum - grid[k][1];
  }
  const sorted = new index.constructor(index.length);
  for (let i = 0; i < index.length; i += 3) {
    const k = col(i),
      bounds = grid[k];
    for (let l = i; l < i + 3; l++) {
      let point = index[l];
      sorted[counts[k]++] = point;
      for (let j = 0; j < 3; j++) {
        const x = coord[point * 3 + j];
        if (x < bounds[j + 2]) bounds[j + 2] = x;
        if (x > bounds[j + 5]) bounds[j + 5] = x;
      }
    }
  }
  index.set(sorted);
  g.userData.cells = grid.filter((b) => b[1] > 0);
}

export class Batch {
  constructor(budget = false) {
    this.budget = budget;
    this.blocks = [];
    this.length = 0;
    this.far = 0;
  }
  q(a, b, d, e, col = white, id = 16, w = 1, h = 1, shade = 1, x = 0, y = 0, N = null) {
    const smooth = N && Array.isArray(N[0]),
      normal = smooth ? N[0] : N || norm(cross(sub(b, a), sub(e, a)));
    let v = this.length % chunkSize;
    if (!v) this.blocks.push(new Block());
    const data = this.blocks[this.blocks.length - 1];
    data.detail[v >> 2] = this.details ? 1 : 0;
    if (!this.details) this.far += 6;
    this.length += 4;
    const wave = this.wave && (id === 16 || id === 64);
    const nx = round(normal[0] * 127),
      ny = round(normal[1] * 127),
      nz = round(normal[2] * 127);
    for (let j = 0; j < 4; j++, v++) {
      const point = j === 0 ? a : j === 1 ? b : j === 2 ? d : e;
      const k = typeof shade === 'number' ? (j < 2 ? shade : 1) : shade[j];
      const at = v * 3;
      data.p[at] = point[0];
      data.p[at + 1] = point[1];
      data.p[at + 2] = point[2];
      data.n[at] = smooth ? round(N[j][0] * 127) : nx;
      data.n[at + 1] = smooth ? round(N[j][1] * 127) : ny;
      data.n[at + 2] = smooth ? round(N[j][2] * 127) : nz;
      data.c[at] = col[0] * k;
      data.c[at + 1] = col[1] * k;
      data.c[at + 2] = col[2] * k;
      if (col[0] < 0) {
        data.c[at] = col[0];
        data.c[at + 1] = k;
        data.c[at + 2] = 1;
      }
      data.t[v] = id;
      data.u[v * 2] = wave
        ? id === 64
          ? 256 + floor(this.wave[0] * 64) + (j === 1 || j === 2 ? x + w : x)
          : 64 + this.wave[0]
        : j === 1 || j === 2
          ? x + w
          : x;
      data.u[v * 2 + 1] = wave
        ? id === 64
          ? j < 2
            ? y + h
            : y
          : this.joint
            ? lerp(this.joint[2], this.wave[2], clamp(hypot(...sub(point, this.joint[0])) * this.joint[1]))
            : this.wave[2] * (this.wave[3] ?? clamp((point[1] - this.wave[1]) / 0.48))
        : j < 2
          ? y + h
          : y;
    }
  }
  box(center, W, H, D, a, col, id = 16, ao = 0.83) {
    const old = this.details;
    let thin = Math.min(W, H, D) < 0.17;
    this.details = old || thin;
    const X = [(cos(a) * W) / 2, 0, (sin(a) * W) / 2],
      F = [(-sin(a) * D) / 2, 0, (cos(a) * D) / 2],
      O = up(center, -H / 2);
    const p = [add(sub(O, X), F), add(add(O, X), F), sub(add(O, X), F), sub(sub(O, X), F)],
      q = p.map((v) => up(v, H));
    for (let i = 0; i < 4; i++) {
      if (this.budget && thin && (i === 2 || (W < 0.066 && D < 0.1 && i % 2 === 1))) continue;
      let j = (i + 1) % 4;
      this.q(p[i], p[j], q[j], q[i], col, id, (i % 2 ? D : W) / 3, H / 3, ao);
    }
    if (!this.budget || !thin || H < 0.11) this.q(...q, col, id, W / 3, D / 3);
    if (!this.budget || !thin) this.q(p[3], p[2], p[1], p[0], mul(col, 0.75), id, W / 3, D / 3);
    this.details = old;
  }
  rod(a, b, r, col = steel, sides = 5, r2 = r) {
    const old = this.details;
    this.details = old || r < 0.055;
    if (this.budget && r < 0.052) sides = 3;
    let d = norm(sub(b, a)),
      x = norm(cross(d, abs(d[1]) > 0.94 ? [1, 0, 0] : yt)),
      y = cross(d, x),
      prev = x;
    for (let i = 1; i <= sides; i++) {
      const th = (i * 2 * PI) / sides,
        u = add(mul(x, cos(th)), mul(y, sin(th)));
      this.q(add(a, mul(prev, r)), add(a, mul(u, r)), add(b, mul(u, r2)), add(b, mul(prev, r2)), col);
      prev = u;
    }
    this.details = old;
  }
  mesh(mat) {
    const g = new T.BufferGeometry(),
      bed = this.bed,
      prefix = bed?.count || 0,
      size = this.length + prefix;
    for (const [name, k, n] of [
      ['position', 'p', 3],
      ['normal', 'n', 3],
      ['tint', 'c', 3],
      ['uv', 'u', 2],
      ['tile', 't', 1],
    ]) {
      const Type = k === 'n' ? Int8Array : k === 't' ? Uint8Array : Float32Array;
      const output = new Type(size * n);
      let at = 0;
      if (bed) {
        output.set(bed[k]);
        at = prefix * n;
      }
      for (const block of this.blocks) {
        const src = block[k];
        output.set(src.subarray(0, output.length - at), at);
        at += src.length;
      }
      g.setAttribute(name, new T.BufferAttribute(output, n, k === 'n'));
    }
    const Index = size >= 65536 ? Uint32Array : Uint16Array;
    const base = bed?.indices.length || 0;
    const index = new Index(base + this.length * 1.5);
    if (bed) index.set(bed.indices);
    let far = base,
      near = base + this.far;
    for (let v = 0; v < this.length; v += 4) {
      const detailed = this.blocks[Math.floor(v / chunkSize)].detail[(v % chunkSize) >> 2];
      let offset = detailed ? near : far;
      if (detailed) near += 6;
      else far += 6;
      index[offset++] = prefix + v;
      index[offset++] = prefix + v + 1;
      index[offset++] = prefix + v + 2;
      index[offset++] = prefix + v;
      index[offset++] = prefix + v + 2;
      index[offset] = prefix + v + 3;
    }
    g.setIndex(new T.BufferAttribute(index, 1));
    g.userData.near = base + this.far;
    if (bed) partition(g, g.userData.near);
    g.computeBoundingSphere();
    return new T.Mesh(g, mat);
  }
}
function strip(m, A, B, C, D, color, id, W, H, x = 0, y = 0, sh = 1) {
  m.q(A, B, C, D, color, id, W, H, sh, x, y);
}
function tree(m, r, b, h, palm = false) {
  if (!palm || m.budget) {
    let u = random(b[2] * 56677 + 5 * b[1]),
      angle = 1.15 + u() * 0.7,
      type = u() > 0.57 ? 45 : 44;
    const width = (type === 45 ? 0.5 : 0.335) * h;
    const base = up(b, -h * 0.06);
    m.rod(base, up(base, h * 0.58), h * 0.019, c(0x61503f), 7, h * 0.009);
    for (let i = 0; i < (m.budget ? 2 : 3); i++) {
      let d = angle + (i - 1) * 1.04,
        v = [cos(d) * width, 0, sin(d) * width],
        offset = up(base, h * (i === 1 ? 0 : 0.012));
      m.q(
        sub(offset, v),
        add(offset, v),
        up(add(offset, v), h),
        up(sub(offset, v), h),
        mul(white, 1.2),
        type,
        1,
        1,
        0.65,
      );
    }
    for (let i = 0; i < 10; i++) r();
    return;
  }
  const top = add(b, [(r() - 0.5) * 0.7, h * 0.74, (r() - 0.5) * 0.48]);
  woody(m, b, top, 0.021 * h, 0.013 * h, 7);
  for (let i = 0; i < (palm ? 14 : 9); i++) {
    let a = i * 2.39,
      t = sin(a),
      u = cos(a);
    let mid = add(top, [0.176 * h * t, (r() - 0.4) * h * 0.31, 0.17 * h * u]);
    if (palm) {
      const tip = add(mid, [0.19 * h * t, -h * (0.09 + r() * 0.15), 0.19 * h * u]),
        w = [0.053 * h * u, 0, -0.053 * h * t];
      m.rod(top, mid, 0.027, c(0x657032));
      let x = c(i % 3 === 0 ? 0x516824 : 0x6d7e39);
      for (let k = 0; k < 14; k++) {
        let a = k / 14,
          d = lerp(-0.06, 0.04, sin(a * PI)),
          A = a < 0.5 ? add(top, mul(sub(mid, top), 2 * a)) : add(mid, mul(sub(tip, mid), a * 2 - 1));
        for (const dir of [-1, 1]) {
          const B = add(up(A, -h * 0.052), mul(w, dir * (0.8 + d * 5))),
            v = [0.034 * h * t, -0.01 * h, 0.034 * h * u];
          m.q(A, B, add(B, mul(v, 0.58)), add(A, mul(v, 0.71)), x);
        }
      }
      continue;
    }
    if (i < 5) m.rod(up(top, -h * 0.29), mid, h * 0.012, c(0x54483b), 5, 0.025);
    const size = h * (0.33 + r() * 0.23),
      k = i % 3 === 0 ? 31 : 29;
    for (let l = 0; l < 2; l++) {
      let v = [size * 0.5 * cos(a + l * 1.57), 0, size * 0.5 * sin(a + l * 1.57)];
      const A = up(mid, -size * 0.43),
        B = up(mid, size * 0.57);
      m.q(sub(A, v), add(A, v), add(B, v), sub(B, v), white, k, 1, 1, 0.65);
    }
  }
}
function bush(m, r, P, h) {
  h *= 0.94;
  let a = r() * 3;
  for (let i = 0; i < 3; i++, a += PI / 3) {
    let u = [cos(a) * h * 0.84, 0, sin(a) * h * 0.84];
    m.q(sub(P, u), add(P, u), up(add(P, u), h), up(sub(P, u), h), mul(white, 1.33), 46, 1, 1, 0.58);
  }
}
function face(m, A, B, h0, h1, color, id = 16, rw = 1, rh = 1, sh = 1) {
  m.q(up(A, h0), up(B, h0), up(B, h1), up(A, h1), color, id, rw, rh, sh);
}
function rail(m, A, B, r, color, solid = false, thin = false) {
  let d = sub(B, A),
    len = hypot(...d),
    n = ceil(len / 1.55),
    gap = mul(d, 1 / n);
  if (solid) {
    face(m, A, B, -0.18, 0.65, mul(white, 1.58), 7, len / 2.65, 0.36, 0.64);
    m.rod(up(A, 0.65), up(B, 0.65), 0.079, cream, 5);
  }
  m.rod(up(A, 1.02), up(B, 1.02), 0.039, color, 6);
  if (!solid) m.rod(up(A, 0.11), up(B, 0.11), 0.024, color, 4);
  m.rod(up(A, solid ? 0.79 : 0.64), up(B, solid ? 0.79 : 0.64), 0.019, color, 4);
  for (let i = 0; i < n; i++) {
    let v = add(A, mul(gap, i));
    m.rod(up(v, -0.09), up(v, 1.04), 0.038, color, 6);
    if (!solid) {
      m.rod(up(v, -0.065), up(v, 0.075), 0.076, mul(color, 0.59), 6, 0.055);
      if (!m.budget) {
        for (let h of [0.101, 0.964]) m.rod(up(v, h), up(v, h + 0.04), 0.048, mul(color, 1.315), 7);
        m.rod(up(v, 1.014), up(add(v, gap), 1.014), 0.044, mul(color, 0.8), 8);
      }
    }
    if (!solid && !thin) {
      for (let j = 1; j < (m.budget ? 4 : 6); j++) {
        let w = add(v, mul(gap, j / (m.budget ? 4 : 6)));
        m.rod(up(w, 0.1), up(w, 1), 0.013, color, 4);
      }
    }
  }
}
function makeFacade(m, r, city, A, B, base, height, col, id, side, groundDelta, style, seq, low = false) {
  const d = sub(B, A),
    w = hypot(d[0], d[2]),
    X = [d[0] / w, 0, d[2] / w],
    N = [-X[2], 0, X[0]],
    a = Math.atan2(X[2], X[0]);
  let anchor = [A[0], base, A[2]];
  const P = (u, v, z = 0) => up(add(add(anchor, mul(X, u)), mul(N, z)), v);
  const oldTown = city === 2 || city === 3 || city === 5,
    local = random(Math.floor((A[0] + A[2] * 82) * 891.34)),
    historic = city === 3,
    mexican = city === 5,
    chalet = city === 8;
  let H = height,
    D = low ? 5 : 4.5;
  const box = (x, y, z, l, h, depth, col, t = 16, shade = 0.85) =>
    m.box(P(x, y, z), l, h, depth, a, col, t, shade);
  const panel = (x, y, W, h, z, color, t = 16, repeat = 1, sy = 1, shade = 1) =>
    m.q(P(x, y, z), P(x + W, y, z), P(x + W, y + h, z), P(x, y + h, z), color, t, repeat, sy, shade);
  const post = (x, y, z, x2, y2, z2, rad, col) => m.rod(P(x, y, z), P(x2, y2, z2), rad, col, 5);
  let foundation = low ? -17 : -3.7,
    scale = id === 12 ? 3.05 : id === 6 ? 3 : 4.2;
  panel(0, foundation, w, H - foundation, 0, col, id, w / scale, (H - foundation) / scale, 0.69);
  for (let k of [0, w]) {
    let from = k === 0 ? -D : 0,
      to = k === 0 ? 0 : -D;
    m.q(
      P(k, foundation, from),
      P(k, foundation, to),
      P(k, H, to),
      P(k, H, from),
      mul(col, 0.93),
      id,
      D / scale,
      (H - foundation) / scale,
      0.67,
    );
  }
  let cap = oldTown || chalet || (city !== 9 && r() > 0.67);
  const roofColor = cap ? mul(white, 1.55) : mul(white, 1.54),
    peak = chalet ? 1.95 : cap ? 0.83 : city === 9 ? 0.01 : 0.15;
  for (let u of [0, w])
    m.q(P(u, H, 0), P(u, H, -D), P(u, H + peak, -D * 0.56), P(u, H + peak, -D * 0.54), col, id, 1, 0.27);
  m.q(
    P(-0.08, H + 0.04, 0.19),
    P(w + 0.08, H + 0.04, 0.19),
    P(w + 0.08, H + peak, -D * 0.55),
    P(-0.08, H + peak, -D * 0.55),
    roofColor,
    oldTown ? 8 : chalet ? 3 : 9,
    w / 4,
    0.82,
  );
  m.q(
    P(-0.08, H + peak, -D * 0.55),
    P(w + 0.08, H + peak, -D * 0.55),
    P(w + 0.08, H, -D),
    P(-0.08, H, -D),
    roofColor,
    oldTown ? 8 : chalet ? 3 : 9,
    w / 4,
    0.8,
  );
  let edge = mexican ? c(0x97412b) : oldTown ? cream : r() > 0.6 ? steel : mul(col, 0.46);
  box(w / 2, H, 0.062, w + 0.08, 0.135, 0.28, edge);
  if (oldTown || chalet) {
    box(w * 0.5, H - 0.16, 0.041, w + 0.08, 0.175, 0.185, chalet ? c(0x543726) : cream);
    if (!low && !m.budget)
      for (let i = 0.16; i < w; i += 0.46)
        box(i, H - 0.225, 0.14, 0.082, 0.19, 0.31, chalet ? c(0x563321) : edge);
  }
  // Household fittings are seeded independently of street and race layout.
  const home = random(floor(A[2] * 1714 + A[0] * 353));
  function address(x, y) {
    const i = floor(home() * 16);
    const plate = (u, v) => P(x + u, y + v, 0.207);
    m.q(
      plate(-0.148, -0.092),
      plate(0.148, -0.092),
      plate(0.148, 0.092),
      plate(-0.148, 0.092),
      white,
      65,
      0.234,
      0.234,
      1,
      0.008 + (i % 4) * 0.25,
      0.008 + (i >> 2) * 0.25,
    );
  }
  function flowers(x, y, z, span) {
    const col = pickLocal([cream, c(0xb26946), c(0xb97a51), c(0x35483f)], home);
    box(x, y - 0.076, z, span, 0.174, 0.195, col);
    box(x, y, z, span + 0.035, 0.037, 0.224, mul(col, 1.16));
    const tint = pickLocal([white, [1.22, 1.18, 0.6], [1.06, 0.48, 0.68], [0.87, 0.69, 1.4]], home);
    for (let j = 0; j < (m.budget ? 1 : 3); j++) {
      const d = span * (0.53 + j * 0.039),
        X = x + (home() - 0.5) * 0.09;
      m.q(
        P(X - d, y - 0.203, z + 0.113),
        P(X + d, y - 0.203, z + 0.113),
        P(X + d, y + 0.371, z - 0.072 + j * 0.085),
        P(X - d, y + 0.371, z + 0.06 + j * 0.039),
        tint,
        68,
        1,
        1,
        0.74,
      );
    }
  }
  if (!low || low === 2) {
    const q = home() > 0.5 ? 0.13 : w - 0.13,
      pipe = oldTown ? c(0x4a524c) : pickLocal([cream, c(0x3e4346), c(0x786552)], home);
    post(q, H - 0.27, 0.12, q, -1.15, 0.12, 0.049, pipe);
    post(q, H - 0.27, 0.12, q, H - 0.043, 0.236, 0.051, pipe);
    post(0, H - 0.046, 0.195, w, H - 0.046, 0.195, 0.057, pipe);
    for (let k = 1.16; k < H; k += 2.16) {
      post(q, k, 0.12, q, k + 0.063, 0.12, 0.064, mul(pipe, 0.7));
      if (!m.budget) box(q, k, 0.062, 0.132, 0.028, 0.12, steel);
    }
    if (!cap && H > 3.5 && home() < 0.67) {
      let x = w * (0.3 + home() * 0.4),
        z = -1.24;
      m.rod(P(x, H - 0.04, z), P(x, H + 0.994, z), 0.522, black, 9, 0.557);
      m.rod(P(x, H + 0.97, z), P(x, H + 1.11, z), 0.581, steel, 9, 0.019);
      if (!m.budget)
        for (let h of [0.31, 0.84])
          m.rod(P(x, H + h, z), P(x, H + h + 0.057, z), 0.566, mul(steel, 0.68), 10);
      post(x + 0.506, H + 0.75, z, x + 0.506, H - 0.12, z, 0.031, pipe);
    } else if (home() < 0.71) {
      const x = 0.65 + home() * (w - 1.3);
      box(x, H + peak + 0.1, -D * 0.54, 0.43, 1.11, 0.54, mul(col, 0.96), id);
      box(x, H + peak + 0.652, -D * 0.54, 0.54, 0.088, 0.68, edge);
      post(x, H + peak + 0.693, -D * 0.54, x, H + peak + 1.005, -D * 0.54, 0.114, c(0x96563d));
    }
  }
  if (low === 2) {
    // Compact inhabited street front. Deep masonry extends below the
    // lower stair landing. Near details share the district's two LODs.
    const trimCol = historic
      ? c(0x294942)
      : oldTown
        ? pickLocal([cream, c(0x674a36), c(0x3b685f)], r)
        : pickLocal(trim, r);
    const portal = floor(r() * 3),
      brick = city === 1,
      terrace = local() > 0.45;
    const sill = 0.6 + groundDelta * 0.5;
    panel(
      0,
      -1,
      w,
      sill + 1,
      0.013,
      oldTown ? [1.26, 1.15, 0.98] : mul(col, 0.69),
      brick ? 6 : 7,
      w / 3.5,
      1,
    );
    if (city === 2) panel(0, sill, w, 0.7, 0.024, white, 34, w / 2.1, 0.42);
    panel(0.01, sill - 0.05, w - 0.02, 0.12, 0.035, trimCol);
    for (let j = 0; j < 3; j++) {
      const x = (w * (j + 0.5)) / 3;
      const threshold = A[1] - base + ((B[1] - A[1]) * x) / w + 0.33;
      const top = Math.max(groundDelta + 0.68, 2.7);
      for (let floor = 0; floor < (m.budget ? 2 : 3); floor++) {
        const entry = j === portal && !floor;
        const v = floor ? top + 0.69 + floor * 2.68 : threshold + (entry ? -0.19 : 0.64);
        if (v + 1.5 > H) continue;
        const h = entry ? 2.23 : floor ? 1.6 : 1.21,
          width = entry ? 1.23 : 1.04 + r() * 0.38;
        panel(x - width / 2 - 0.1, v - 0.09, width + 0.2, h + 0.2, 0.05, oldTown ? cream : trimCol);
        panel(
          x - width / 2,
          v,
          width,
          h,
          0.07,
          entry ? mul(white, 1.13) : white,
          entry ? 19 + (j % 2) : r() > 0.5 ? 17 : 18,
        );
        if (entry) address(x, v + h - 0.236);
        if (!entry && !floor && home() > 0.48) flowers(x, v, 0.159, 0.727);
        if (floor > 1) continue;
        if (!entry) {
          panel(x - 0.026, v, 0.052, h, 0.085, trimCol);
          if (oldTown)
            for (let f of [-1, 1])
              panel(x + f * (width / 2 + 0.216) - 0.171, v, 0.342, h, 0.077, trimCol, 42);
          if (floor && terrace) {
            box(x, v - 0.095, 0.27, width + 0.25, 0.113, 0.51, cream);
            panel(x - width / 2 - 0.08, v, width + 0.16, 0.61, 0.528, steel, 42);
            if (!m.budget && j === 1) panel(x - 0.4, v + 0.26, 0.9, 0.61, 0.532, white, 32);
          } else if (!floor) box(x, v - 0.071, 0.112, width + 0.14, 0.096, 0.211, trimCol);
        } else if (!brick && local() > 0.5) {
          for (let i = 0; i < 6; i++) {
            let u = x - 0.88 + i * 0.294;
            m.q(
              P(u, v + h + 0.22, 0.07),
              P(u + 0.295, v + h + 0.22, 0.07),
              P(u + 0.295, v + h - 0.05, 0.8),
              P(u, v + h - 0.05, 0.8),
              i % 2 ? cream : trimCol,
            );
          }
        }
      }
    }
    if (local() < 0.54) post(0.22, -0.4, 0.14, 0.22, H, 0.14, 0.058, steel);
    if (r() > 0.47) box(w * 0.69, H + 0.4, -2.24, 0.8, 0.93, 0.81, plaster, 5);
    return;
  }
  if (low) {
    if (r() > 0.5) box(w * 0.73, H + 0.55, -1.7, 1.3, 1.2, 1.05, plaster, 5);
    return;
  }
  let color = city === 2 ? trim[r() < 0.28 ? 1 : 2] : trim[floor(r() * trim.length)],
    shutter = city === 2 ? trim[floor(r() * 3)] : color;
  if (historic) {
    color = c(0x243c39);
    shutter = c(local() > 0.3 ? 0x22443e : 0x6a5742);
  }
  if (mexican) color = c(0x492e23);
  if (chalet) {
    color = c(0x51382a);
    shutter = c(0x73332a);
  }
  let plinth = 0.57 + abs(groundDelta) * 0.5;
  panel(
    0,
    foundation,
    w,
    plinth - foundation,
    0.014,
    city === 2 ? mul(plaster, 0.81) : mul(col, 0.68),
    city === 2 ? 7 : id,
    w / 3,
    (plinth - foundation) / 3,
    0.48,
  );
  panel(0, plinth - 0.15, w, 0.17, 0.018, mexican ? c(0x8d3724) : color);
  panel(0.01, Math.min(0, groundDelta) - 0.3, w - 0.02, 1.3 + abs(groundDelta), 0.028, white, 33);
  if (city === 2 && r() < 0.65) panel(0, plinth, w, 0.7, 0.025, white, 34, w / 2.2, 0.375);
  let mural = r() < (city === 1 ? 0.12 : 0.033) && (city === 0 || city === 1) && w > 3.9;
  let shop =
    ((style === 'market' && r() > 0.38) || (w > 5.8 && style !== 'rail' && r() < 0.19)) &&
    abs(groundDelta) < 0.98;
  let floors = min(4, max(1, floor((H + 0.3) / 3))),
    cols = clamp(round(w / 2.3), 1, 4),
    door = floor(r() * cols),
    offset = r() > 0.55;
  const window = (x, y, W, h, bal, grille) => {
    if (y > (m.budget ? 2.95 : 8.99)) {
      panel(x - 0.09, y - 0.1, W + 0.18, h + 0.2, 0.047, color);
      panel(x, y, W, h, 0.063, mul(white, 1.05), r() > 0.5 ? 17 : 18);
      panel(x + 0.47 * W, y, 0.07, h, 0.072, color);
      if (!m.budget && historic) for (let d of [-0.33, W + 0.06]) panel(x + d, y, 0.3, h, 0.049, shutter, 42);
      return;
    }
    if (!m.budget) {
      const accent = oldTown ? mul(cream, 0.88) : mul(col, 0.47);
      // Reveal, lintel shadow and slightly projecting stone surround.
      panel(x - 0.19, y - 0.26, W + 0.38, h + 0.44, 0.034, mul(white, 0.85), 43);
      for (let u of [x - 0.085, x + W + 0.085]) box(u, y + h / 2, 0.079, 0.118, h + 0.09, 0.191, accent);
      m.q(
        P(x - 0.07, y + h, 0.177),
        P(x + W + 0.07, y + h, 0.177),
        P(x + W, y + h, 0.046),
        P(x, y + h, 0.046),
        mul(black, 1.28),
      );
      if (city === 0 && local() < 0.47 && !bal) {
        const k = mul(color, 0.78);
        for (let i = 0; i < 5; i++) box(x + W * 0.5, y + h - 0.089 * i, 0.14, W + 0.04, 0.078, 0.055, k);
      }
    }
    panel(x - 0.1, y - 0.11, W + 0.2, h + 0.22, 0.04, mul(black, 0.79));
    panel(x, y, W, h, 0.055, mul(white, 1.23), r() > 0.5 ? 17 : 18);
    for (let i = 0; i <= 2; i++) box(x + (W * i) / 2, y + h * 0.5, 0.092, 0.055, h + 0.085, 0.117, color);
    box(x + W / 2, y + h * 0.73, 0.099, W, 0.053, 0.11, color);
    box(x + W / 2, y - 0.052, 0.116, W + 0.26, 0.1, 0.255, city === 2 ? cream : color);
    box(x + W / 2, y + h + 0.067, 0.102, W + 0.24, 0.12, 0.22, city === 2 ? cream : color);
    const curtain = home(),
      shade = home() * 0.41 + 0.12;
    if (curtain < 0.65 && !bal) {
      panel(x, y + h * (1 - shade), W, h * shade, 0.066, mul(oldTown ? cream : color, 1.135), 42);
      box(x + W * 0.5, y + h * (1 - shade), 0.074, W, 0.034, 0.045, steel);
    } else if (!grille) {
      for (let side of [0, 1])
        panel(x + side * W * 0.79, y, W * 0.21, h, 0.067, mul(cream, 0.94), 3, 0.06, 0.68);
    }
    if (!bal && !grille && home() < (oldTown ? 0.72 : 0.43)) flowers(x + W * 0.5, y + 0.135, 0.183, 0.74 * W);
    if (grille && !m.budget)
      for (let k = 1; k < 7; k += m.budget ? 2 : 1)
        post(x + (W * k) / 7, y, 0.188, x + (W * k) / 7, y + h, 0.188, 0.014, black);
    if ((historic || city === 2 || chalet) && !grille && W > 0.86 && w / cols > 1.68) {
      for (let i of [-1, 1]) {
        let u = x + (i === 1 ? W + 0.22 : -0.22);
        box(u, y + h / 2, 0.066, 0.31, h, 0.09, shutter, 42);
        if (!m.budget)
          for (let k = 1; k < 10; k++) {
            const h1 = y + (h * k) / 10;
            m.q(
              P(u - 0.138, h1, 0.117),
              P(u + 0.138, h1, 0.117),
              P(u + 0.138, h1 - 0.052, 0.15),
              P(u - 0.138, h1 - 0.052, 0.15),
              mul(shutter, 1.51),
            );
          }
        for (let a of [0.12, 0.86]) box(u, y + h * a, 0.124, 0.33, 0.035, 0.04, black);
      }
    }
    if (bal && y > 2.8 && sin(x * 187 + y * 17 + A[0] * 0.1) > 0.38) {
      // People at selected upstairs balconies behind the iron railing.
      const mid = x + W * 0.54,
        shirt = cos(mid + y) > 0 ? c(0xd25432) : c(0x375c65),
        skin = c(0xcc8c69);
      m.rod(P(mid, y + 0.04, 0.433), P(mid, y + 0.84, 0.468), 0.115, black, 4, 0.171);
      m.rod(P(mid, y + 0.79, 0.47), P(mid, y + 1.378, 0.549), 0.145, shirt, 6, 0.204);
      m.rod(P(mid, y + 1.36, 0.549), P(mid, y + 1.676, 0.586), 0.081, skin, 6, 0.127);
      m.rod(P(mid, y + 1.622, 0.586), P(mid, y + 1.73, 0.586), 0.134, black, 6, 0.067);
      m.wave = [Math.abs(mid + y), P(mid, y + 1.26, 0.52)[1], 0.84];
      m.rod(P(mid - 0.13, y + 1.343, 0.551), P(mid - 0.386, y + 1.876, 0.711), 0.069, skin, 5, 0.045);
      m.wave = null;
    }
    if (bal) {
      box(x + W / 2, y - 0.05, 0.389, W + 0.57, 0.155, 0.83, cream);
      for (let y1 of [0.1, 0.72, 0.88])
        post(x - 0.22, y + y1, 0.77, x + W + 0.22, y + y1, 0.77, 0.021, black);
      for (let j of [-1, 1]) {
        const at = x + W * 0.5 + j * W * 0.44;
        post(at, y - 0.71, 0.094, at, y - 0.124, 0.691, 0.041, steel);
        if (!m.budget) {
          for (let k = 0; k < 9; k++) {
            const O = (k) =>
              P(
                at + Math.cos((k * 2 * PI) / 9) * 0.119,
                y + 0.422 + Math.sin((k * 2 * PI) / 9) * 0.256,
                0.792,
              );
            m.rod(O(k), O(k + 1), 0.009, black, 4);
          }
        }
      }
      for (let q = 0; q < 10; q += m.budget ? 2 : 1)
        post(
          x - 0.22 + (q * (W + 0.44)) / 9,
          y,
          0.77,
          x - 0.22 + (q * (W + 0.44)) / 9,
          y + 0.89,
          0.77,
          0.013,
          black,
        );
      for (let q of [x - 0.22, x + W + 0.22]) post(q, y + 0.88, 0.77, q, y + 0.88, 0.05, 0.024, black);
      if (r() < 0.76) {
        flowers(x + W * 0.61, y + 0.88, 0.842, 0.79);
        bush(m, r, P(x + W * 0.6, y + 0.84, 0.81), 0.67);
      }
    }
  };
  // Local construction details also break up the roofline and wall planes.
  if (city === 0 && local() > 0.47 && H > 5) {
    panel(0.009, 2.93, w - 0.02, H - 2.95, 0.031, mul(col, 0.83), 9, w / 4, (H - 3) / 3);
  }
  if (city === 9 && H > 11) {
    for (let row = 4; row * 3 + 2.55 < H && (!m.budget || row < 6); row++) {
      for (let j = 0; j < cols; j++)
        panel(0.24 + (w / cols) * j, 3.04 * row + 0.47, w / cols - 0.48, 1.73, 0.029, white, 17 + (j % 2));
      box(w / 2, 3.04 * row, 0.136, w, 0.28, 0.35, mul(col, 0.45));
    }
  }
  if (chalet) {
    panel(0.01, 0.01, w - 0.02, 1, 0.03, plaster, 7, w / 3, 0.35);
    for (let v of [0.18, w - 0.18]) box(v, H * 0.5, 0.11, 0.17, H, 0.31, c(0x603f28));
    box(w * 0.5, 2.93, 0.32, w + 0.22, 0.24, 0.88, c(0x513427));
    for (let y of [3.22, 3.46, 3.7, 3.94]) box(w * 0.5, y, 0.735, w, 0.18, 0.08, c(0x8c5c35));
    for (let j = 0.2; j < w; j += 1.1) box(j, 3.51, 0.78, 0.11, 1.16, 0.12, c(0x513427));
  }
  if (city === 1 && local() < 0.71) {
    for (let j of [0.2, w - 0.18]) {
      box(j, H * 0.5, -0.016, 0.215, H + 0.32, 0.2, plaster, 4);
      for (let a of [-1, 1])
        post(j + 0.067 * a, H, -0.05, j + 0.067 * a, H + 0.98, -0.05, 0.019, c(0x764226));
    }
    box(w * 0.5, 2.89, 0.05, w, 0.22, 0.24, plaster, 4);
  }
  if (historic || mexican) {
    for (let v = 0; v < 2.84; v += 0.41) {
      box(0.16, v, 0.052, 0.32 + (v % 0.8 < 0.4 ? 0.05 : 0), 0.39, 0.16, mul(cream, 0.89));
    }
    if (historic) panel(0, -2, w, 2.62, 0.032, mul(white, 1.68), 7, w / 3, 1, 0.74);
  }
  if (
    !m.budget &&
    H > 4 &&
    (city === 9 || city === 7 || city === 1 || city === 0) &&
    local() < (city === 9 ? 0.95 : 0.51)
  ) {
    const at = 0.57 + (w - 1.14) * local(),
      h = 2.84 + local() * 0.15;
    panel(at - 0.62, h - 0.58, 1.27, 1.1, 0.039, white, 43);
    box(at, h, 0.222, 0.82, 0.48, 0.34, c(0xbabbb2));
    box(at + 0.291, h, 0.399, 0.202, 0.407, 0.019, c(0x848986));
    post(at - 0.107, h, 0.388, at - 0.107, h, 0.417, 0.189, black);
    for (let j = -4; j <= 4; j++) box(at - 0.105, h + j * 0.039, 0.429, 0.34, 0.016, 0.019, c(0xb6bdb7));
    for (let x of [at - 0.31, at + 0.3]) box(x, h - 0.26, 0.21, 0.042, 0.047, 0.49, steel);
    for (let j = 0; j < 2; j++) {
      post(at + 0.3, h - 0.1, 0.26, at + 0.3, h - 0.425 - j * 0.055, 0.26, 0.018, steel);
      post(at + 0.3, h - 0.425 - j * 0.055, 0.26, w - 0.1, h - 0.39 - j * 0.055, 0.19, 0.018, steel);
    }
  }
  if (city === 9 && w > 3.7 && local() < 0.7) {
    const x = w - 0.47;
    box(x, 3.89, 0.684, 0.145, 2.36, 1.01, c(0x302720));
    for (let z of [2.8, 4.91]) box(x, z, 0.195, 0.085, 0.089, 0.46, steel);
    m.q(
      P(x - 0.075, 2.74, 1.16),
      P(x - 0.075, 2.74, 0.207),
      P(x - 0.075, 5, 0.207),
      P(x - 0.075, 5, 1.16),
      mul(white, 1.37),
      seq % 2 ? 62 : 63,
    );
    m.q(
      P(x + 0.075, 2.74, 0.207),
      P(x + 0.075, 2.74, 1.16),
      P(x + 0.075, 5, 1.16),
      P(x + 0.075, 5, 0.207),
      mul(white, 1.37),
      seq % 2 ? 62 : 63,
    );
  }
  if (!m.budget && local() < 0.62) {
    let h = H > 5 ? 2.86 : H - 0.57,
      prev = P(0.01, h, 0.17);
    for (let j = 1; j <= 7; j++) {
      let x = (w * j) / 7,
        next = P(x, h - 0.22 * sin((j * PI) / 7), 0.19);
      m.rod(prev, next, 0.012, black, 3);
      prev = next;
    }
    for (let i = 0; i < 3; i++) post(0.13 + i * 0.034, h, 0.19, 0.13 + i * 0.034, 0.12, 0.19, 0.012, steel);
  }
  for (let row = 0; row < floors; row++) {
    if (!row && mural) {
      panel(0.13, 0.38, w - 0.26, 2.06, 0.061, white, 39 + floor(r() * 3));
      continue;
    }
    if (row === 0 && shop && cols >= 2) {
      panel(0.29, 0.07, w - 0.58, 2.2, 0.058, mul(color, 1.2), 42);
      box(w * 0.5, 2.56, 0.14, w - 0.37, 0.59, 0.25, black);
      panel(
        0.26,
        2.32,
        w - 0.52,
        0.485,
        0.276,
        white,
        [2, 3, 7, 8, 9].includes(city) ? 38 : 35 + floor(r() * 3),
      );
      let mat = r() > 0.46 ? c(0xb3422d) : c(0x25675b);
      for (let i = 0; i < 14; i++) {
        let x = 0.14 + (i * (w - 0.28)) / 14,
          s = (w - 0.28) / 14,
          k = i % 2 === 0 ? cream : mat;
        m.q(P(x, 2.37, 0.59), P(x + s, 2.37, 0.59), P(x + s, 2.44, 0.02), P(x, 2.44, 0.02), k);
        panel(x, 2.245, s, 0.125, 0.59, k);
      }
      continue;
    }
    for (let k = 0; k < cols; k++) {
      let x = (w * (k + 0.5)) / cols,
        W = min(1.29, (w / cols) * 0.58),
        y = row * 3.05;
      let level = groundDelta * (x / w - 0.5);
      if (!row && k === door) {
        let start = level - 0.04;
        panel(x - W * 0.5 - 0.12, start, W + 0.24, 2.49, 0.041, black);
        panel(x - W * 0.5, start, W, 2.39, 0.064, mul(color, 1.69), r() > 0.5 ? 3 : 15, 0.65, 1.1);
        for (let i of [-1, 1]) box(x + i * (W * 0.5 + 0.035), start + 1.19, 0.074, 0.09, 2.46, 0.156, color);
        address(x, start + 2.192);
        if (w / cols > W + 0.78) {
          const bell = x - W * 0.5 - 0.234;
          box(bell, start + 1.29, 0.091, 0.168, 0.305, 0.11, steel);
          box(bell, start + 1.215, 0.151, 0.112, 0.056, 0.019, cream);
          if (!m.budget)
            for (let i = 0; i < 5; i++)
              box(bell, start + 1.321 + 0.016 * i, 0.148, 0.106, 0.008, 0.012, black);
        }
        box(x, start + 2.43, 0.07, W + 0.23, 0.135, 0.2, edge);
        box(x - W * 0.36, start + 1.13, 0.164, 0.065, 0.127, 0.102, c(0xbba368));
        if (!m.budget) {
          box(x, start + 0.074, 0.134, W + 0.265, 0.156, 0.37, mul(white, 1.54), 4);
          for (let j of [-1, 1])
            for (let h of [0.34, 0.802, 1.32]) {
              box(x + W * 0.225 * j, start + h, 0.084, W * 0.395, 0.38, 0.025, mul(color, 0.87));
              box(x + W * 0.225 * j, start + h, 0.102, W * 0.33, 0.304, 0.021, mul(color, 1.12));
            }
          box(x + W * 0.324, start + 1.014, 0.134, 0.124, 0.052, 0.047, c(0xaf986f));
          if (oldTown || local() < 0.39) {
            box(x, start + 2.58, 0.18, W + 0.47, 0.1, 0.46, historic ? cream : edge);
            for (let u of [-1, 1])
              post(x + 0.47 * u, start + 2.25, 0.17, x + 0.47 * u, start + 2.58, 0.39, 0.027, steel);
          }
        }
        if (offset) {
          panel(x - W * 0.38, start + 1.61, W * 0.76, 0.61, 0.121, white, 17);
          for (let k = -1; k <= 1; k++)
            post(x + W * 0.2 * k, start + 1.6, 0.135, x + W * 0.2 * k, start + 2.24, 0.135, 0.021, black);
        }
      } else if (row > 0 || r() > 0.22) {
        let balcony =
          row > 0 &&
          w > 3 &&
          (row > 1 || abs(groundDelta) < 1.76) &&
          (chalet ? row === 1 : oldTown ? r() > 0.45 : r() > 0.79);
        window(
          x - W / 2,
          y + (balcony ? 0.24 : 1.04) + (row ? 0 : max(level, -0.32)),
          W,
          balcony ? 2.05 : 1.21,
          balcony,
          !row && city !== 2 && r() > 0.37,
        );
      }
    }
    if (row && oldTown) box(w * 0.5, row * 3.05, 0.04, w, 0.12, 0.16, cream);
  }
  if (w > 3.5 && r() > 0.22) {
    let v = r() > 0.5 ? 0.15 : w - 0.15;
    post(v, -1, 0.16, v, H, 0.16, 0.055, edge);
    for (let i = 1; i < H; i += 2.85) box(v, i, 0.13, 0.16, 0.046, 0.19, black);
    if (r() > 0.33) {
      box(v + 0.18, 1.55, 0.12, 0.24, 0.37, 0.17, c(0x9a9c94));
      box(v + 0.18, 1.57, 0.215, 0.13, 0.15, 0.04, black);
    }
  }
  if (city === 1 && r() > 0.21) {
    box(w * 0.5, H + 0.36, -1.9, 1.55, 1.55, 1.48, steel, 42);
    for (let i = -1; i <= 1; i += 2)
      post(w * 0.5 + i * 0.65, H - 0.12, -1.84, w * 0.5 + i * 0.65, H + 1.68, -1.84, 0.031, black);
  } else if (city === 2 || r() < 0.34) {
    box(0.69, H + 0.69, -1.4, 0.44, 1.33, 0.57, plaster, 5);
    box(0.69, H + 1.39, -1.4, 0.57, 0.11, 0.71, cream);
  } else if (r() < 0.52) {
    post(w * 0.64, H, -0.49, w * 0.64, H + 1.6, -0.49, 0.027, black);
    for (let k = 0; k < 4; k++)
      post(w * 0.64 - 0.6, H + 1 + k * 0.16, -0.49, w * 0.64 + 0.6, H + 1 + k * 0.16, -0.49, 0.014, steel);
  }
}
export function district(t, city, p, material, budget = false) {
  if (t.open) return mountain(t, p, material, budget);
  if (p.fork) return junction(t, p, material, budget);
  city = [0, 1, 2, 3, 4, 5, 0, 6, 4, 6, 8, 8, 6, 8][t.city];
  let m = new Batch(budget),
    r = random(19783 + city * 7103 + p.id * 485),
    pick = (a) => a[floor(a.length * r())],
    st = p.style;
  const { len, start, end, type, turn } = p;
  const W = (s) => t.width(s, p),
    P = (s, x = 0, y = 0) => t.pos(s, x, y, p),
    edge = (s, f, o = 0, h = 0) =>
      P(
        s,
        f * (t.width(s, p, f) + o),
        h + (p.bank ? p.bank * f * t.width(s, p, f) * sin((PI * (s - start)) / len) ** 2 : 0),
      );
  const curved = !!p.k,
    isSteps = type === 'steps',
    roof = st === 'roof',
    market = st === 'market',
    isRamp = type === 'ramp';
  const wild =
    p.wild ||
    ['ridge', 'cloud', 'pine', 'fynbos', 'quarry', 'stairs', 'bridge', 'arena', 'meadow'].includes(st);
  const surf = wild && isSteps ? 7 : mapID[p.skin || type],
    isDeck = type === 'deck' || p.skin === 'deck';
  const color =
    surf >= 50
      ? mul(
          city === 7 ? [1.15, 1.07, 0.945] : city === 6 ? [1.03, 1.01, 1] : white,
          surf === 52 ? 1.71 : surf === 50 ? 1.22 : surf === 55 ? 1.59 : 1.69,
        )
      : wild && isSteps
        ? mul(white, 1.52)
        : mul(white, [1.64, 2.28, 1.28, 1.13, 1.05, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.87][surf]);
  const offset = p.void || 0,
    run = len - offset;
  const count = isSteps
    ? round(len / p.tread)
    : ceil(run / (isRamp || p.fork ? 0.41 : isDeck ? 0.57 : curved ? 0.97 : wild ? 1.24 : 1.62));
  const step = run / count,
    repeat = type === 'stone' ? 2.15 : isDeck ? 2.3 : 4.31;
  for (let i = 0; i < count; i++) {
    let s = start + offset + i * step,
      q = s + step,
      aa = P(s)[1],
      bb = P(q)[1],
      lift = isSteps ? aa - bb : 0;
    const R = (k, x, y = 0) =>
      P(k, x, y + (k === q ? lift : 0) + (p.bank ? p.bank * x * sin((PI * (k - start)) / len) ** 2 : 0));
    const span = (k) => {
      const edge =
        wild && !isSteps && !isDeck
          ? min(0.64 + 0.19 * sin(k * 1.7) + 0.11 * cos(k * 4.58), W(k) * 0.4)
          : 0.32;
      const a = p.fork?.side === -1 ? t.width(k, p, -1) : W(k),
        b = p.fork?.side === 1 ? t.width(k, p, 1) : W(k);
      return [-a, -a + edge, b - edge, b];
    };
    let lx = span(s),
      rx = span(q);
    for (let j = 0; j < 3; j++) {
      let U = lx[j],
        V = lx[j + 1],
        A = rx[j],
        B = rx[j + 1];
      m.q(
        R(s, U),
        R(s, V),
        R(q, B),
        R(q, A),
        wild && !isSteps && !isDeck && j !== 1
          ? mul(color, 0.79 + 0.11 * sin(s * 2.877 + j))
          : mul(color, isSteps ? 0.91 + r() * 0.16 : isDeck ? 0.815 + 0.087 * sin(i * 3.71) : 1),
        surf,
        (V - U) / repeat,
        step / repeat,
        [
          [0.54, 0.95, 0.95, 0.54],
          [1, 1, 0.99, 0.99],
          [0.95, 0.54, 0.54, 0.95],
        ][j],
        U / repeat,
        -q / repeat,
      );
    }
    if (isSteps) {
      m.details = true;
      for (let j of [-1, 1]) {
        const on = (u, v, h = 0.004) => R(s + step * u, j * (lerp(W(s), W(q), u) - v), lift * u + h);
        m.q(
          on(0.005, 0.003),
          on(0.005, 0.113),
          on(0.982, 0.126),
          on(0.982, 0.006),
          mul(plaster, 0.66),
          7,
          0.125,
          0.224,
          0.669,
          0.217 * i,
          0.45,
        );
        // Two shallow anti-slip scores and a broken wear line along each nosing.
        if (!m.budget || j === 1) {
          for (let h of m.budget ? [0.897] : [0.846, 0.919]) {
            let width = m.budget ? 2 * W(q) - 0.126 : W(q) + 0.001;
            m.q(
              on(h, 0.14),
              on(h, width),
              on(h + 0.014, width),
              on(h + 0.014, 0.14),
              mul(steel, 1.11 + 0.24 * sin(i * 0.41)),
            );
          }
        }
        if (i % 11 === 2 || i === 0 || i === count - 1)
          m.q(
            on(0.84, 0.15, 0.008),
            on(0.84, 0.46, 0.008),
            on(0.986, 0.46, 0.008),
            on(0.986, 0.15, 0.008),
            gold,
          );
      }
      m.details = false;
      let A = edge(q, -1),
        B = edge(q, 1);
      face(m, A, B, 0, lift, mul(white, 0.87), 4, 2, 0.088, 0.58);
      m.q(
        R(q - 0.015, -W(q), lift + 0.003),
        R(q - 0.015, W(q), lift + 0.003),
        R(q, W(q), 0.003),
        R(q, -W(q), 0.003),
        mul(c(0xcfc4a9), 0.92 + 0.14 * sin(i * 9.41)),
      );
    } else if (isDeck) {
      let A = P(q - 0.028, -W(q), 0.009),
        B = P(q - 0.028, W(q), 0.009);
      m.q(A, B, P(q, W(q), 0.009), P(q, -W(q), 0.009), c(0x4d3625));
      for (let side of [-1, 1]) {
        const fasten = (u, v, h) => edge(q + u, side, v - 0.204, h);
        for (let v of m.budget ? [0] : [-0.116, 0.116]) {
          m.q(
            fasten(-0.087, v - 0.017, 0.013),
            fasten(-0.087, v + 0.017, 0.013),
            fasten(-0.053, v + 0.017, 0.013),
            fasten(-0.053, v - 0.017, 0.013),
            black,
          );
          m.rod(fasten(-0.07, v, 0.011), fasten(-0.07, v, 0.02), 0.014, c(0x8e8b7f), 6, 0.009);
        }
      }
      if (!wild || isRamp)
        for (let f of [-1, 1])
          m.q(
            edge(s, f, -0.27, 0.013),
            edge(s, f, -0.15, 0.013),
            edge(q, f, -0.15, 0.013),
            edge(q, f, -0.27, 0.013),
            safety,
          );
    } else if (i % 5 === 0 && type === 'concrete') {
      m.q(
        P(s, -W(s), 0.004),
        P(s, W(s), 0.004),
        P(s + 0.013, W(s), 0.004),
        P(s + 0.013, -W(s), 0.004),
        c(0x5b5248),
      );
    }
    if (!isSteps && !wild && !isDeck && !isRamp && !roof && step > 0.8) {
      for (let side of [-1, 1]) {
        const G = (u, v, h = 0.008) => edge(s + step * u, side, -v, h);
        m.q(
          G(0, 0.034),
          G(0, 0.215),
          G(1, 0.215),
          G(1, 0.034),
          mul(plaster, 0.53),
          7,
          0.089,
          step * 0.57,
          0.83,
          0,
          -q * 0.57,
        );
        if ((i + 4 * side + p.id) % 9 === 0) {
          m.q(
            G(0.07, 0.058, 0.019),
            G(0.07, 0.307, 0.019),
            G(0.41, 0.307, 0.019),
            G(0.41, 0.058, 0.019),
            black,
          );
          for (let j = 0; j < 11; j++) {
            const u = 0.07 + 0.031 * j;
            m.q(
              G(u, 0.061, 0.023),
              G(u, 0.299, 0.023),
              G(u + 0.013, 0.299, 0.023),
              G(u + 0.013, 0.061, 0.023),
              steel,
            );
          }
        }
      }
    }
    if (!isSteps && !isDeck && !m.budget && (type === 'street' || type === 'concrete' || type === 'stone')) {
      const rr = random(p.id * 10014 + i * 107);
      for (let f of [-1, 1]) {
        let z = 0.27 + 0.33 * rr();
        m.q(
          edge(s, f, -z, 0.005),
          edge(s, f, 0.012, 0.005),
          edge(q, f, 0.012, 0.005),
          edge(q, f, -z * 0.87, 0.005),
          mul(white, 0.71),
          33,
          1,
          1,
        );
        if (rr() < 0.44)
          for (let n = 0; n < 6; n++) {
            const a = s + rr() * step * 0.76,
              u = -0.13 - 0.39 * rr(),
              w = 0.012 + rr() * 0.045;
            m.q(
              edge(a, f, u, 0.009),
              edge(a + w * 0.18, f, u + w, 0.012),
              edge(a + w * 1.66, f, u + w * 0.57, 0.014),
              edge(a + w, f, u - w * 0.32, 0.013),
              rr() < 0.64 ? c(0x877039) : c(0x595049),
            );
          }
      }
    }
    if (wild) continue;
    if (type === 'street') {
      for (let f of [-1, 1])
        m.q(
          edge(s, f, -0.41, 0.011),
          edge(s, f, -0.332, 0.011),
          edge(q, f, -0.332, 0.011),
          edge(q, f, -0.41, 0.011),
          cream,
        );
      if (i % 4 === 1 && W(s) > 3.27)
        m.q(P(s, -0.056, 0.01), P(s, 0.056, 0.01), P(q, 0.056, 0.01), P(q, -0.056, 0.01), mul(gold, 1.14));
    }
    for (let f of [-1, 1]) {
      let A = edge(s, f),
        B = edge(q, f);
      face(
        m,
        A,
        B,
        -(isDeck ? 0.35 : 14),
        isSteps ? 0.15 : 0.017,
        mul(plaster, 0.82),
        7,
        step / 3,
        isDeck ? 0.17 : 4,
      );
      let stripW = isDeck ? 0.057 : 0.15;
      const side = (j, h, x) => edge(j, f, x, h);
      let h = isDeck ? 0.068 : isSteps ? 0.18 : 0.092;
      m.q(
        side(s, h, -0.06),
        side(s, h, stripW),
        side(q, h, stripW),
        side(q, h, -0.06),
        isDeck ? safety : mul(white, 1.19),
        isDeck ? 16 : 4,
        0.14,
        0.8,
      );
      face(
        m,
        side(s, 0, -0.06),
        side(q, 0, -0.06),
        -0.12,
        h,
        isDeck ? safety : mul(white, 0.95),
        4,
        step / 4,
        0.21,
      );
      if (!isDeck) {
        const setback =
          (st === 'vista' && f === -1) ||
          (st === 'rail' && f === (p.id % 3 === 0 ? 1 : -1)) ||
          (st === 'mountain' && f === -1)
            ? 0.45
            : 5.4;
        m.q(
          side(s, -0.05, 0.01),
          side(s, -0.05, setback),
          side(q, -0.05, setback),
          side(q, -0.05, 0.01),
          mul(white, 1.26),
          7,
          2,
          step / 2,
        );
      }
      if (!isSteps && !isDeck && i % 8 === 4 && f < 0) {
        let v = side(s, 0.012, -0.35);
        m.q(
          v,
          side(s, 0.012, -0.11),
          side(s + 0.42, 0.012, -0.11),
          side(s + 0.42, 0.012, -0.35),
          mul(steel, 1.18),
          42,
          0.9,
          0.42,
        );
      }
    }
  }
  if (isRamp) {
    let A = edge(end, -1),
      B = edge(end, 1);
    face(m, A, B, -p.drop, 0.01, mul(white, 0.76), 3, 2, 1);
    m.rod(A, B, 0.06, safety, 5);
  }
  if (!wild && p.void) {
    const q = start + p.void;
    face(m, edge(q, -1), edge(q, 1), -16, 0.025, plaster, 5, 1.5, 4);
    m.rod(edge(q, -1), edge(q, 1), 0.053, safety, 5);
    const L = end - start;
    for (let k = 0; k < 4; k++) {
      let v = start + (p.void * (k + 0.5)) / 4;
      m.box(P(v, 0, -6.4), 12, 0.4, p.void * 0.25, p.angle, mul(white, 1.33), 2);
      for (let d of [-1, 1])
        m.box(
          P(v, d * (W(v) - 0.61), -3.36),
          1.22,
          0.11,
          p.void * 0.25,
          p.angle,
          k % 2 ? cream : city === 3 ? c(0x458caa) : c(0xc25539),
        );
    }
  }
  if (st === 'tunnel') vault(m, p, P, W);
  if (wild) {
    countryside(m, t, city, p, edge, P, r);
    woodland(m, t, p, P, edge, r);
  } else
    for (let side of [-1, 1]) {
      let open =
        (st === 'vista' && side === -1) ||
        (st === 'rail' && side === (p.id % 3 === 0 ? 1 : -1)) ||
        (st === 'mountain' && side === -1) ||
        roof ||
        isRamp;
      if (st === 'finish') open = false;
      let short =
        (st === 'wall' && side === 1) || st === 'garden' || (st === 'alley' && side === -1 && city === 2);
      let railColor =
        roof || st === 'rail' || st === 'vista'
          ? city === 2
            ? steel
            : city === 0
              ? pick([c(0x047897), c(0x117296), c(0x327e95)])
              : city === 9
                ? c(0x50705c)
                : black
          : pick([steel, cream, black, c(0x2a6261)]);
      const chunks = ceil(
          len / (curved ? 4.6 : isSteps ? 5.82 : city === 9 ? 9.4 : city === 3 ? 7.73 : 6.89),
        ),
        l = len / chunks;
      let last = null;
      for (let k = 0; k < chunks; k++) {
        let s = start + k * l,
          q = s + l,
          mid = (s + q) * 0.5,
          y = t.road(mid, p),
          a = p.angle + (mid - start) * p.k;
        let stands = !!p.fans && (p.fans.both || p.fans.side === side) && p.fans.start < q && p.fans.stop > s;
        let fenced =
          stands ||
          p.fork?.side === side ||
          short ||
          open ||
          st === 'finish' ||
          market ||
          st === 'rail' ||
          (!curved && r() < (city === 7 ? 0.59 : 0.17) && st !== 'alley' && st !== 'caruggi');
        let setback = fenced
          ? st === 'finish'
            ? 5.35
            : 1.55 + r() * 1.85
          : curved
            ? 0.466
            : 0.29 + r() * 0.36;
        if (stands || p.fork?.side === side) setback = Math.max(setback, 2.58);
        let A = edge(s, side, setback),
          B = edge(q, side, setback);
        let at = side === 1 ? B : A,
          bt = side === 1 ? A : B;
        if (!open && !short) {
          let H =
            3.13 * (city === 2 ? 2 + floor(r() * 2) : city === 1 ? 1 + floor(r() * 3) : r() > 0.53 ? 2 : 1) +
            0.27 +
            r() * 0.35;
          if (st === 'vista' && k === 0) H = 3.78;
          let brick = city === 1 && r() < 0.78,
            tile = brick
              ? pick([12, 6, 6, 12, 11])
              : pick(city === 2 ? [5, 5, 10, 0, 5] : [0, 10, 10, 5, 5, 0, 11]);
          let col = brick
            ? mul(white, tile === 12 ? 1.51 : 1.21)
            : mul(pick(colors[city]), tile === 10 ? 1.42 : tile === 5 ? 1.86 : tile === 0 ? 2.03 : 1.72);
          if (city === 0 && p.id === 0 && k === 0) {
            col = [0.55, 1.12, 1.26];
            tile = 10;
          }
          if (city === 0 && p.id === 0 && k === 1) {
            col = [2.16, 1.15, 0.72];
            tile = 5;
          }
          if (city === 0 && p.id === 0 && k === 2) {
            col = [2.23, 1.93, 1.35];
            tile = 0;
          }
          if (city === 3) {
            H = (3 + floor(r() * 3)) * 3.11;
            tile = pick([5, 11, 5, 0]);
            col = mul(pick(colors[city]), tile === 0 ? 2.08 : 1.83);
          }
          if (city === 5) {
            H = 3.3 * (1 + floor(r() * 2));
            tile = pick([5, 5, 0, 11]);
            col = mul(pick(colors[city]), 2.12);
          }
          if (city === 8) {
            H = r() > 0.59 ? 9.44 : 6.46;
            tile = 3;
            col = mul(pick(colors[city]), 1.92);
          }
          if (city === 7) {
            H = r() > 0.61 ? 6.6 : 3.48;
            tile = 5;
            col = mul(pick(colors[city]), 2.24);
          }
          if (city === 9) {
            H = 9.6 + floor(r() * 7) * 3.05;
            tile = pick([0, 5, 5]);
            col = mul(pick(colors[city]), 1.94);
          }
          makeFacade(m, r, city, at, bt, y, H, col, tile, side, bt[1] - at[1], st, k);
        } else if (!isRamp) {
          if (k % 3 === 0) {
            let setback = roof ? 4.3 : 3.3;
            const height = roof ? -4.32 : short ? 1.7 : -5.97 - r() * 3.8;
            let G = edge(s, side, setback),
              E = edge(q, side, setback);
            makeFacade(
              m,
              r,
              city,
              side === 1 ? E : G,
              side === 1 ? G : E,
              y + height,
              3.6,
              mul(pick(colors[city]), 1.88),
              5,
              side,
              0,
              st,
              k,
              true,
            );
          }
        }
        if (open && !curved && !isRamp && l > 3.2 && k % 2 === 0 && !(st === 'vista' && city === 7)) {
          const j = random(113 * floor(mid) + side * 1739);
          const z = city === 9 ? 1.7 : city === 1 || city === 4 || city === 5 ? 1.28 : 1;
          const dx = 6.82 + (k % 5) * 0.28;
          for (let row = 0; row < (budget ? 2 : 5); row++) {
            const set = 45 + row * 12,
              u = edge(mid, side, set, -8 - row * 1.7);
            const count = budget ? 3 : 6;
            for (let i = 0; i < count; i++) {
              let d = (i / count - 0.5) * dx * 2.35,
                h = z * (3 + 10 * j());
              const yo = [u[0] + sin(a) * d, u[1] + h - 13, u[2] - cos(a) * d];
              const base = up(yo, -17);
              let X = mul([sin(a), 0, -cos(a)], 2.8 + 1.1 * j()),
                Z = mul([cos(a), 0, sin(a)], 3.5);
              const col = mul(pickLocal(colors[city], j), 1.66);
              let corners = [
                sub(sub(base, X), Z),
                add(sub(base, X), Z),
                add(add(base, X), Z),
                sub(add(base, X), Z),
              ];
              for (let d = 0; d < 4; d++)
                face(m, corners[d], corners[(d + 1) % 4], 0, 17, col, city === 1 ? 6 : 5, 1.6, 4, 0.6);
              m.q(
                ...corners.map((o) => up(o, 17)),
                mul(white, 1.33),
                [2, 3, 5].includes(city) ? 8 : 9,
                1.7,
                1.7,
              );
            }
          }
        }
        if (open && !curved && !isRamp && l > 3.2) {
          const rr = random(mid * 123356);
          for (let j = 0; j < (budget ? 3 : 6); j++) {
            let offset = 6.4 + 6.45 * j + rr() * 1.3;
            let h = y - (roof ? 0.63 : 1.75) - rr() * (roof ? 3.64 : 5.75) - (roof ? 1.14 : 1.8) * j;
            let G = edge(s, side, offset),
              E = edge(q, side, offset);
            let A = side === 1 ? E : G,
              B = side === 1 ? G : E;
            const D = mul(sub(B, A), 1 / l);
            let col = mul(pickLocal(colors[city], rr), 1.63);
            let U = [A[0], h, A[2]],
              V = [B[0], h, B[2]],
              O = [side * cos(a) * 6.7, 0, side * sin(a) * 6.7];
            face(m, U, V, -16, 0, col, city === 1 ? 6 : 5, 2, 3, 0.6);
            face(m, V, add(V, O), -16, 0, col, 5, 2, 4, 0.62);
            face(m, add(U, O), U, -16, 0, col, 5, 2, 4, 0.66);
            const mid1 = up(add(U, mul(O, 0.49)), rr() * 0.85 + 0.17),
              mid2 = add(mid1, mul(D, l));
            const texture = [2, 3, 5].includes(city) ? 8 : pickLocal([8, 9, 15, 14, 9], rr),
              roofTint = mul(white, 1.03 + rr() * 0.68);
            m.q(U, V, mid2, mid1, roofTint, texture, 1.6, 0.9);
            m.q(mid1, mid2, add(V, O), add(U, O), roofTint, texture, 1.6, 0.9);
            m.rod(mid1, mid2, 0.043, cream, 4);
            for (let k = 0; k < 2; k++)
              for (let x of [0.16, 0.58]) {
                let A = add(add(U, mul(D, x * l)), mul(O, -0.008));
                face(m, A, add(A, mul(D, 1.33)), -2.34 - k * 2.71, -0.74 - k * 2.71, white, 17);
              }
            if (rr() < 0.49) {
              let x = add(up(U, 0.53), add(mul(D, l * (rr() * 0.6 + 0.2)), mul(O, 0.28 + rr() * 0.33)));
              m.box(x, 0.72, 1.76, 0.6, a, plaster, 5);
              m.box(up(x, 0.91), 0.82, 0.13, 0.68, a, steel);
            }
            if (rr() < 0.28 && j < 3) tree(m, rr, add(up(U, -2), mul(O, 0.79)), 3.8 + rr() * 2.4);
          }
        }
        const decor = random(215631 + floor(mid * 2133) + side);
        if (
          !open &&
          !market &&
          !isRamp &&
          !curved &&
          !isSteps &&
          st !== 'finish' &&
          !fenced &&
          l > 3.7 &&
          decor() < 0.65
        ) {
          for (let j = 0; j < (budget ? 1 : 2); j++) {
            const base = edge(s + 0.4 + j * 0.39, side, 0.21, -0.056),
              h = 0.3 + 0.18 * decor();
            m.rod(base, up(base, h), 0.11, c(0x8d4633), 9, 0.18);
            m.rod(up(base, h - 0.06), up(base, h), 0.194, c(0xb15a39), 9);
            bush(m, decor, up(base, h - 0.06), h * 2);
          }
        }
        const parked =
          !stands &&
          !p.fork &&
          !curved &&
          !open &&
          !isSteps &&
          !isRamp &&
          l > 5.36 &&
          p.g < 0.153 &&
          (st === 'finish' || (fenced && setback > 2.48 && !market && !short && st !== 'rail')) &&
          (st === 'finish' ? k % 4 === 1 : decor() < 0.75);
        if (parked) car(m, edge(mid, side, st === 'finish' ? 3.59 : 1.35, -0.057), a, p.g, decor);
        if (city === 9 && !curved && k % (budget ? 4 : 2) === 0) towers(m, edge(mid, side, 14, -8), a, decor);
        if (fenced) {
          const n = ceil(l / 1.85);
          const rr = random(mid * 1885 + side * 14225);
          if (
            !stands &&
            ((market && rr() > 0.22) || st === 'finish' || (st === 'rail' && rr() > 0.64 && !open))
          ) {
            const A = edge(mid - 1.62, side, 0.679, -0.086),
              B = edge(mid + 1.62, side, 1.15, -0.086);
            const start = side === 1 ? B : A,
              stop = side === 1 ? A : B;
            face(m, start, stop, -0.07, 1.99, mul(white, 1.12), 47 + floor(rr() * 3));
            if (st === 'finish' && rr() > 0.21) {
              const o = edge(s + 0.44, side, 0.49),
                C = up(o, 3.3);
              m.rod(o, C, 0.039, black, 6);
              const dir = [0.69 * sin(a), 0, -0.69 * cos(a)];
              face(m, o, add(o, dir), 1.37, 3.28, white, rr() > 0.45 ? 21 : 22);
            }
          }
          for (let j = 0; j < n; j++) {
            let g = s + (l * j) / n,
              h = s + (l * (j + 1)) / n;
            let aa = edge(g, side, 0.015),
              bb = edge(h, side, 0.015);
            if (!stands && !roof && !isRamp && (!open || short) && st !== 'finish' && st !== 'market') {
              face(
                m,
                side === 1 ? bb : aa,
                side === 1 ? aa : bb,
                -1,
                short ? 1.64 : 0.52,
                mul(plaster, 0.82),
                city === 1 ? 6 : 7,
                l / n / 3,
                0.83,
                0.54,
              );
            }
            if (roof && j === 0 && k % 2 === 0)
              face(m, side === 1 ? bb : aa, side === 1 ? aa : bb, 0.67, 0.98, white, 21);
            if (short && !stands) m.rod(up(aa, 1.63), up(bb, 1.63), 0.095, cream, 5);
            else if (!isRamp) rail(m, aa, bb, r, railColor, roof, st === 'finish' || roof);
            if ((market || st === 'finish') && j !== 0)
              face(m, side === 1 ? bb : aa, side === 1 ? aa : bb, 0.09, 0.94, white, k % 4 === 0 ? 21 : 22);
          }
          if (
            !stands &&
            !parked &&
            (!open || st === 'vista' || st === 'rail') &&
            !isRamp &&
            st !== 'finish'
          ) {
            if (r() < (open ? 0.31 : 0.41) || short)
              tree(
                m,
                r,
                edge(mid, side, open ? 3.59 : 2.55, open ? -3.4 : -0.25),
                open ? 8.24 : 5.8,
                (st === 'vista' || city === 1) && k % 4 === 2,
              );
            for (let h = 0; h < (short ? 5 : 3); h++)
              bush(
                m,
                r,
                edge(s + ((h + r()) * l) / (short ? 5 : 3), side, short ? 1.24 : 0.97, open ? -0.36 : -0.093),
                0.67 + r() * 0.88,
              );
          }
        }
        if (curved && side === -Math.sign(turn) && k % 2 === 0) {
          let V = edge(mid, side, -0.064, 1.26),
            X = [cos(a), 0, sin(a)],
            F = [-sin(a), 0, cos(a)],
            R = add(mul(X, 0.49), mul(F, -side * 0.39)),
            g = up(V, 0.04);
          V = add(g, mul(X, -side * 0.21));
          m.rod(up(V, -1.33), up(V, 0.4), 0.035, steel);
          face(m, sub(V, R), add(V, R), -0.3, 0.32, white, turn > 0 ? 19 : 20);
        }
        if (!isRamp && !roof && k % 3 === 1 && !(open && side === 1)) {
          let origin = edge(mid, side, 0.025, -0.07),
            tip = up(origin, 6.64 + r() * 0.41);
          m.rod(origin, tip, 0.079, steel, 7, 0.048);
          let lamp = add(up(origin, 4.98), [-side * cos(a) * 1.03, 0, -side * sin(a) * 1.03]);
          m.rod(up(origin, 4.53), lamp, 0.042, steel);
          m.box(lamp, 0.47, 0.122, 0.26, a, steel);
          m.box(up(lamp, -0.058), 0.36, 0.037, 0.21, a, cream);
          m.box(up(tip, -0.31), 0.92, 0.08, 0.11, a, steel);
          const prev = last || edge(start, side, 0.035, 6.72);
          for (let jj = 0; jj < 3; jj++) {
            let off = [(0.29 - jj * 0.29) * cos(a), -0.29, (0.29 - jj * 0.29) * sin(a)],
              u = add(prev, off);
            for (let n = 1; n <= 7; n++) {
              let d = n / 7,
                w = up(add(add(prev, mul(sub(tip, prev), d)), off), -sin(d * PI) * (0.45 + jj * 0.09));
              m.rod(u, w, 0.014, black, 3);
              u = w;
            }
          }
          last = tip;
          if (side === 1 && !curved && len > 10) {
            let prev = up(origin, 5.4);
            for (let i = 1; i <= 8; i++) {
              let v = i / 8,
                endPoint = edge(mid, -side, 0.38, 5.36),
                pt = up(add(up(origin, 5.4), mul(sub(endPoint, up(origin, 5.4)), v)), -0.48 * sin(v * PI));
              m.rod(prev, pt, 0.015, black, 4);
              if ((city === 3 || city === 2 || city === 5 || city === 9) && !market && i >= 2 && i < 8) {
                const rr = random(p.id * 3311 + i * 2000000 + k * 53444);
                let v = mul(sub(pt, prev), 0.95),
                  bottom = up(prev, -0.44 - 0.48 * rr());
                let wash = pickLocal([cream, c(0x547d95), c(0xb55b48), c(0xb2b1ab), c(0x52605e)], rr);
                m.q(bottom, add(bottom, v), add(prev, v), prev, wash, 16, 1, 1, 0.74);
              } else if (market) {
                const width = mul(sub(pt, prev), 0.65);
                m.q(
                  prev,
                  add(prev, width),
                  up(add(prev, mul(width, 0.51)), -0.46),
                  up(add(prev, mul(width, 0.47)), -0.46),
                  pick([cream, safety, gold, c(0x4a939e)]),
                );
              }
              prev = pt;
            }
          }
        }
      }
    }
  if (st === 'market' && len > 40) {
    for (let i = 0; i < 3; i++) {
      let s = start + (len * (i + 0.5)) / 3;
      const A = edge(s, -1, 0.1, 5.75),
        B = edge(s, 1, 0.1, 5.49);
      for (let j = 0; j < 18; j++) {
        let V = add(A, mul(sub(B, A), j / 18)),
          D = mul(sub(B, A), 1 / 18);
        let v = up(V, -0.86 * sin((PI * j) / 18)),
          u = up(add(V, D), -0.86 * sin((PI * (j + 1)) / 18));
        m.rod(v, u, 0.009, black, 3);
        m.q(
          v,
          u,
          up(add(v, mul(D, 0.51)), -0.45),
          up(add(v, mul(D, 0.46)), -0.47),
          pick([cream, safety, gold, c(0x507783)]),
        );
      }
    }
  }
  if (!isRamp && !curved && st === 'arches' && len > 34) {
    for (let s = start + 7; s < end - 2; s += 20) {
      let w = W(s),
        h = 4.4;
      m.box(P(s, 0, h + 1.5), 2 * w + 2.5, 2.48, 2.8, p.angle, plaster, 5);
      for (let f of [-1, 1]) {
        m.box(P(s, f * (w + 0.15), 2.37), 0.43, 5, 3, p.angle, plaster, 7);
        m.box(P(s, f * w, 3.38), 0.68, 0.24, 3.25, p.angle, cream);
      }
      for (let k = 0; k < 14; k++) {
        let a = (PI * k) / 14,
          b = a + PI / 14,
          u = w * cos(a),
          v = w * cos(b);
        for (let off of [-1.4, 1.4])
          m.q(
            P(s + off, u, 3.27 + sin(a) * 1.34),
            P(s + off, v, 3.27 + sin(b) * 1.34),
            P(s + off, v, 4.75),
            P(s + off, u, 4.75),
            plaster,
            7,
            0.38,
            0.55,
          );
        m.rod(P(s - 1.42, u, 3.27 + sin(a) * 1.34), P(s - 1.42, v, 3.27 + sin(b) * 1.34), 0.136, cream, 5);
        m.q(
          P(s - 1.4, u, 3.27 + sin(a) * 1.34),
          P(s - 1.4, v, 3.27 + sin(b) * 1.34),
          P(s + 1.4, v, 3.27 + sin(b) * 1.34),
          P(s + 1.4, u, 3.27 + sin(a) * 1.34),
          plaster,
          7,
          0.38,
          1,
        );
      }
    }
  }
  function gate(s, id, h = 3.42) {
    let a = p.angle,
      w = W(s),
      v = P(s, 0, h);
    for (let f of [-1, 1]) {
      m.box(P(s, f * (w - 0.01), h / 2), 0.196, h, 0.24, a, black);
      m.box(P(s, f * (w - 0.01), 0.72), 0.218, 1.51, 0.265, a, safety);
    }
    m.box(v, 2 * w + 0.22, 0.86, 0.2, a, black);
    face(m, P(s - 0.111, -1.55), P(s - 0.111, 1.55), h - 0.404, h + 0.42, white, id);
    for (let k = 0; k < 2; k++)
      for (let i = 0; i < 18; i++) {
        let x = w * (i / 9 - 1),
          q = s + k * 0.19;
        m.q(
          P(q, x, 0.019),
          P(q, x + w / 9, 0.019),
          P(q + 0.19, x + w / 9, 0.019),
          P(q + 0.19, x, 0.019),
          (i + k) % 2 ? cream : black,
        );
      }
  }
  if (p.id === 0) {
    gate(4.8, 27, 3.72);
    m.q(P(-12, -4), P(-12, 4), P(0, 4), P(0, -4), mul(white, 1.74), 0, 2, 3);
  } else if (p.section) gate(start + 0.64, 25);
  if (p.id === t.list.length - 1) {
    gate(end - 1, 23, 3.9);
    paddock(m, P, p, city);
    m.q(P(end, -4), P(end, 4), P(end + 33, 4), P(end + 33, -4), color, surf, 2, 6);
  }
  let next = t.list[p.id + 1];
  if (next && (next.type === 'ramp' || abs(next.turn) > 54) && len > 16) {
    const s = end - 13,
      w = W(s),
      id = next.turn ? 26 : 24;
    m.q(P(s, -1, 0.017), P(s, 1, 0.017), P(s + 1.11, 1, 0.017), P(s + 1.11, -1, 0.017), white, id);
  }
  if (p.obstacle) {
    let [d, x, w, h, kind] = p.obstacle,
      s = start + d;
    let O = P(s, x, h / 2);
    if (kind === 'rock') {
      rock(m, r, P(s, x, -0.066), w, h + 0.066, city === 7 ? 54 : 57);
      m.box(P(s, x, h * 0.88), w * 0.86, 0.048, w * 0.23, p.angle, safety);
    } else if (kind === 'bar') {
      m.box(O, 0.25, h, 0.26, p.angle, safety);
      m.box(P(s, x, h - 0.043), 0.27, 0.06, 0.28, p.angle, cream);
      m.q(
        P(s - 8, -0.77, 0.015),
        P(s - 8, 0.77, 0.015),
        P(s - 7, 0.77, 0.015),
        P(s - 7, -0.77, 0.015),
        white,
        28,
      );
    } else if (kind === 'drum') {
      let A = P(s, x, -0.09),
        B = P(s, x, h);
      m.rod(A, B, w, safety, 12);
      for (let j of [0.22, 0.75]) m.rod(up(A, j), up(A, j + 0.18), w + 0.01, cream, 12);
      m.box(B, w * 1.5, 0.022, w * 1.5, p.angle, black);
    } else {
      m.box(
        O,
        w * 2,
        h + 0.16,
        w * 2,
        p.angle,
        kind === 'planter' ? plaster : white,
        kind === 'planter' ? 7 : 3,
      );
      if (kind === 'planter') bush(m, r, up(O, h * 0.5), 1.45);
      else
        for (let j of [-1, 1])
          m.box(P(s, x + w * 0.66 * j, h * 0.5), 0.079, h + 0.18, w * 2 + 0.04, p.angle, steel);
    }
  }
  if (city === 9 && st === 'market' && !curved) {
    for (let x = start + 4; x < end; x += 7.85) {
      const s = x,
        a = edge(s, -1, 0.26, 4.74),
        b = edge(s, 1, 0.26, 4.74);
      m.rod(a, b, 0.016, black, 3);
      for (let f of [-1, 1]) {
        const o = edge(s, f, -0.51, 4.29);
        m.rod(o, up(o, 0.45), 0.01, black);
        m.rod(up(o, -0.17), up(o, 0.12), 0.196, c(0x992719), 9, 0.194);
        for (let k of [-1, 1]) m.rod(up(o, k * 0.136), up(o, k * 0.23), 0.196, c(0xbb2719), 10, 0.11);
        m.rod(up(o, -0.23), up(o, -0.28), 0.104, gold, 8);
        m.rod(up(o, -0.28), up(o, -0.46), 0.021, safety);
      }
    }
  }
  if (!wild) neighbourhood(m, t, p, P, edge, r);
  buildLines(m, t, p, P, edge);
  if (t.city === 10 && p.id === 0) {
    for (const x of [-2.34, -0.53, 1.43, 3.09]) {
      for (const d of [-0.76, 0.76]) m.rod(P(0, x + d, 0.025), P(3.96, x + d, 0.025), 0.04, cream, 4);
      m.rod(P(3.96, x - 0.76, 0.025), P(3.96, x + 0.76, 0.025), 0.056, safety, 4);
    }
  }
  if (p.fans) grandstand(m, t, p, edge, city);
  let mesh = m.mesh(material);
  mesh.name = city + ' / ' + start + ' m';
  return mesh;
}

// Cars live behind the barriers. Tilt the whole body to match its parking bay.
function car(m, A, a, g, r) {
  const coat = pickLocal([c(0x7a2921), c(0x3d555d), cream, c(0x9c9892)], r);
  const P = (x, y, z) => add(A, [cos(a) * x - sin(a) * z, y + z * g, sin(a) * x + cos(a) * z]);
  const strip = (z, y, w, z2, y2, w2, col) =>
    m.q(P(-w, y, z), P(w, y, z), P(w2, y2, z2), P(-w2, y2, z2), col);
  const profile = [
    [-2, 0.18, 0.73],
    [-2, 0.64, 0.8],
    [-1.78, 0.82, 0.835],
    [-1.04, 0.88, 0.825],
    [-0.45, 1.42, 0.691],
    [1.28, 1.39, 0.7],
    [1.84, 0.87, 0.8],
    [1.95, 0.66, 0.795],
    [1.92, 0.16, 0.76],
  ];
  for (let i = 1; i < profile.length; i++) {
    const [z, y, w] = profile[i - 1],
      [v, h, u] = profile[i];
    strip(z, y, w, v, h, u, i === 4 || i === 6 ? c(0x354651) : coat);
    for (let f of [-1, 1]) {
      m.q(P(f * w, 0.18, z), P(f * u, 0.18, v), P(f * u, h, v), P(f * w, y, z), coat, 16, 1, 1, 0.48);
    }
  }
  for (let f of [-1, 1]) {
    m.q(
      P(f * 0.84, 0.914, -0.96),
      P(f * 0.84, 0.914, 0.35),
      P(f * 0.72, 1.365, 0.33),
      P(f * 0.72, 1.365, -0.42),
      c(0x263138),
    );
    m.q(
      P(f * 0.84, 0.914, 0.44),
      P(f * 0.84, 0.914, 1.67),
      P(f * 0.72, 1.365, 1.26),
      P(f * 0.72, 1.365, 0.43),
      c(0x263138),
    );
    for (let z of [-1.31, 1.23]) {
      m.rod(P(f * 0.69, 0.316, z), P(f * 0.865, 0.316, z), 0.318, black, 15);
      for (let i = 0; i < 14; i++) {
        let b = (i * PI) / 7,
          cap = (t) => P(f * 0.867, 0.316 + 0.2 * sin(t), z + 0.2 * cos(t)),
          o = P(f * 0.867, 0.316, z);
        m.q(o, cap(b), cap(b + 0.45), o, steel);
      }
    }
    m.box(P(f * 0.568, 0.65, 1.943), 0.37, 0.14, 0.065, a, c(0xc02d21));
  }
  m.box(P(0, 0.48, 1.97), 0.45, 0.13, 0.024, a, cream);
  m.q(P(-0.87, 0.013, -2.05), P(0.87, 0.013, -2.05), P(0.87, 0.013, 2.03), P(-0.87, 0.013, 2.03), black);
}
function towers(m, A, a, r) {
  let h = 35 + r() * 53;
  m.box(up(A, h / 2), 9.4, h, 8.25, a, mul(plaster, 0.81), 5);
  const P = (u, v) => add(A, [u * cos(a) + 4.138 * sin(a), v, u * sin(a) - 4.138 * cos(a)]);
  for (let v = 4; v < h - 2; v += 2.95)
    for (let i = -4; i <= 3; i += 2)
      face(m, P(i, v), P(i + 1.4, v), 0, 1.74, mul(white, 0.8 + r() * 0.9), 17);
}

// Faceted outcrop with uninterrupted UVs around a tilted rim.
function rock(m, r, o, w, h, id) {
  const n = m.budget ? 5 : 8,
    side = [],
    cap = [],
    base = [],
    d = r() * PI;
  const col = mul(white, id === 54 ? 1.64 : 1.27);
  for (let i = 0; i < n; i++) {
    const a = d + (2 * PI * i) / n,
      rad = w * (0.57 + r() * 0.39),
      x = cos(a) * rad,
      z = sin(a) * rad;
    base.push(add(o, [x * 0.96, -h * 0.55 - w * 0.217, z * 0.76]));
    side.push(add(o, [x, h * (0.25 + r() * 0.39), z * (0.78 + 0.162 * sin(o[2]))]));
    cap.push(
      add(o, [x * 0.67 + w * 0.13 * sin(d), h * (0.796 + 0.156 * r()) + (0.173 * h * x) / w, z * 0.58]),
    );
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    m.q(base[j], base[i], side[i], side[j], col, id, w * 0.34, h * 0.27, 0.57, i * w * 0.34, h * 0.28);
    m.q(side[j], side[i], cap[i], cap[j], col, id, w * 0.34, h * 0.28, 0.83, i * w * 0.34, 0);
    m.q(cap[j], cap[i], up(o, h), up(o, h), col, id, w * 0.26, w * 0.33, 1, 0.29, 0.44);
  }
}
function plant(m, point, id, h, w, r, brightness = 1) {
  const a = r() * PI,
    n = m.budget ? 2 : id === 60 ? 2 : 3;
  const base = up(point, -0.045 * h);
  for (let i = 0; i < n; i++) {
    let u = a + (i * PI) / n,
      v = [cos(u) * w * 0.5, 0, sin(u) * w * 0.5];
    m.q(
      sub(base, v),
      add(base, v),
      up(add(base, v), h),
      up(sub(base, v), h),
      mul(white, brightness),
      id,
      1,
      1,
      0.69,
    );
  }
}
function woody(m, start, end, base, tip, n = 5) {
  const d = norm(sub(end, start)),
    x = norm(cross(d, abs(d[1]) > 0.9 ? [1, 0, 0] : yt)),
    z = cross(d, x);
  const axis = (i) => add(mul(x, cos((2 * PI * i) / n)), mul(z, sin((2 * PI * i) / n)));
  const len = hypot(...sub(end, start));
  for (let i = 0; i < n; i++) {
    const a = axis(i),
      b = axis(i + 1);
    const w = Math.min(0.92, base * 2.75);
    m.q(
      add(start, mul(a, base)),
      add(start, mul(b, base)),
      add(end, mul(b, tip)),
      add(end, mul(a, tip)),
      mul(white, 1.02 + 0.22 * cos((i * 6.3) / n)),
      67,
      w / n,
      len * 0.324,
      0.73,
      (i * w) / n,
      0.35,
      [a, b, b, a],
    );
  }
}
function evergreen(m, point, r, h) {
  const height = h * (0.64 + r() * 0.61),
    w = height * (0.33 + r() * 0.12);
  const a = r() * PI;
  const lean = [0.038 * height * sin(a * 3.7), 0, 0.02 * height * cos(a * 3.7)];
  const trunk = (t) => add(up(point, t * height), mul(lean, t));
  woody(m, trunk(-0.11), trunk(0.042), height * 0.033, height * 0.017, 7);
  woody(m, trunk(0.042), trunk(0.68), height * 0.017, 0.005 * height, m.budget ? 6 : 9);
  if (!m.budget)
    for (let i = 0; i < 5; i++) {
      let k = i * 1.256 + a;
      woody(m, trunk(0.081), add(point, [cos(k) * 0.79, -0.39, sin(k) * 0.79]), 0.117, 0.058, 4);
    }
  const rr = random(floor(point[0] * 2157 + point[2] * 3417));
  for (let k = 0; k < (m.budget ? 5 : 11); k++) {
    const th = a + k * 2.398,
      u = [sin(th), 0, cos(th)],
      v = [u[2], 0, -u[0]],
      l = height * (0.078 + 0.118 * rr()),
      h = 0.215 + 0.287 * rr(),
      o = trunk(h),
      mid = add(up(o, -0.311), mul(u, l * 0.66)),
      tip = up(add(o, mul(u, l)), 0.174);
    if (k % 3 === 0) woody(m, o, mid, 0.055, 0.02, 4);
    const z = mul(v, l * 0.41);
    m.q(
      up(sub(mid, z), -0.548 * l),
      up(add(mid, z), -0.548 * l),
      up(add(mid, z), 0.33 * l),
      up(sub(mid, z), 0.33 * l),
      mul(white, 0.861 + 0.24 * rr()),
      69,
      1,
      1,
      0.76,
    );
    m.q(
      up(o, -0.28 * l),
      up(tip, -0.21 * l),
      up(tip, 0.31 * l),
      up(o, 0.36 * l),
      mul(white, 0.94),
      69,
      1,
      1,
      0.75,
    );
  }
  plant(m, point, r() > 0.35 ? 59 : 58, height, w, r, 1.03 + r() * 0.26);
  if (!m.budget) {
    for (let j = 0; j < 5; j++) {
      const u = a + j * 2.39,
        v = [cos(u), 0, sin(u)],
        o = up(point, height * (0.21 + 0.054 * j));
      m.rod(o, add(o, mul(v, 0.45 + 0.73 * r())), 0.041, c(0x423724), 4, 0.018);
    }
  }
}
function countryside(m, t, city, p, edge, P, r) {
  const trackSeed = t.city * 281076 + 15846,
    terrainAlpine = [7, 10, 11, 13].includes(t.city);
  const { start, end, style: st, len, turn, type } = p,
    bridge = st === 'bridge',
    forest = st === 'pine' || st === 'cloud',
    cut = st === 'quarry',
    shrub = city === 7 || (t.city === 9 && exposedSlope(st)),
    stone = st === 'stairs' || type === 'steps',
    rain = city === 4 || city === 9,
    ramp = type === 'ramp',
    arena = st === 'arena',
    scree = shrub ? 54 : 57,
    ground = shrub ? 56 : cut ? 51 : city === 6 && forest ? 52 : 53,
    exposed = st === 'ridge' || st === 'fynbos' || st === 'meadow',
    guard = stone || (rain && type === 'stone');
  const hole = p.void || 0;
  if (hole) {
    const land = start + hole;
    const y = P(land)[1];
    const a = edge(land, -1),
      b = edge(land, 1);
    face(m, a, b, -6, 0.01, mul(white, 1.27), 54, 2.6, 3);
    m.rod(a, b, 0.049, safety);
    m.q(
      P(start, -6, -4.2),
      P(start, 6, -4.2),
      P(land, 6, -4.2),
      P(land, -6, -4.2),
      mul(white, 1.38),
      57,
      4,
      3,
    );
    for (let f of [-1, 1]) {
      m.rod(edge(land, f, 0, -4.4), edge(land, f, 0, 0.87), 0.108, c(0x754834));
      m.box(edge(land, f, 0, 0.46), 0.25, 0.72, 0.26, p.angle, safety);
      for (let i = 0; i < 6; i++)
        rock(m, r, P(start + hole * r(), f * 2 * r(), -4.23), 0.7 + 0.7 * r(), 0.8 + 0.6 * r(), 57);
    }
  }
  for (let f of [-1, 1]) {
    const cliff = exposed && f === -1 && (!turn || t.city === 9),
      bank = turn && f === -Math.sign(turn);
    const n = Math.max(2, ceil((len - hole) / (m.budget ? 2.8 : 1.84))),
      step = (len - hole) / n;
    // Join cross sections exactly at each boundary, including the outside of a berm.
    function profile(s) {
      const d = min((s - start - hole) / 4, (end - s) / 4, 1),
        u = clamp(d);
      const ridge =
        (0.96 + 0.38 * sin(s * 0.421 + f * 3.3) + 0.31 * cos(1.43 * s) + 0.32 * sin(s * 0.29 + f * 1.356)) *
        u;
      const rise = (bank ? 1.32 : 0.14) * u;
      // Ease every embankment into its neighbour instead of leaving square end faces.
      const taper = clamp(min(s - start - hole, end - s) / 9);
      const outLevel = cliff ? -5 : cut ? 1.86 : exposed && !bank ? 1.07 : forest ? 2.22 : 3.28;
      const contour = cut ? 0.61 * sin(s * 0.38 + 1.3 * f) + 0.36 * cos(s * 0.97 - 1.42 * f) : 0;
      const outer = bridge ? -4.8 : lerp(-1.55, outLevel + contour, taper * taper * (3 - 2 * taper));
      const off = cliff ? -1 : 1;
      const h = bridge ? -5 : off * ridge * (cut ? 1.7 : forest ? 0.83 : 0.54) + rise;
      return [
        edge(s, f, 0, bridge ? -0.21 : 0),
        edge(s, f, 0.73, bridge ? -4.55 : rise * 0.42 + ridge * 0.19),
        edge(s, f, 2.27, h),
        edge(s, f, 5.9, outer + off * ridge),
        edge(
          s,
          f,
          p.k && f === Math.sign(turn) ? min(12.4, 0.76 / abs(p.k) - p.w) : 12.4,
          outer * 1.44 + off * ridge * 1.12 - 0.76,
        ),
        edge(
          s,
          f,
          turn && f === Math.sign(turn) ? min(25, 0.9 / abs(p.k) - p.w) : 41,
          cliff ? -11 - 22 * taper : outer * 1.65 + ridge - 4.6,
        ),
      ];
    }
    for (let j = 0; j < n; j++) {
      const a = start + hole + j * step,
        b = a + step,
        mid = (a + b) / 2,
        A = profile(a),
        B = profile(b);
      for (let k = 0; k < (p.turn ? 4 : 5); k++) {
        const tile = bridge ? 57 : k === 0 && !guard ? (shrub ? 55 : 52) : cut && k < 3 ? scree : ground;
        const factor =
          tile === 53 ? 1.23 : tile === 56 ? 0.93 : tile === 54 ? 1.55 : tile === 52 ? 1.48 : 1.21;
        const tint = tile === 53 ? (city === 8 ? [0.89, 1.07, 0.7] : [0.77, 0.95, 0.56]) : white;
        const v = mul(tint, (cut && k >= 3 ? 0.8 : factor) * (0.91 + 0.11 * sin((j * 0.75 + f) * 0.42)));
        const scale = k === 0 ? 3.15 : 4.6;
        const pts = f > 0 ? [A[k], A[k + 1], B[k + 1], B[k]] : [A[k + 1], A[k], B[k], B[k + 1]];
        m.q(
          ...pts,
          v,
          tile,
          hypot(...sub(A[k + 1], A[k])) / scale,
          step / scale,
          k === 0 ? 0.74 : 1,
          k * 0.19,
          -b / scale,
        );
      }
      if (
        (bridge || hole || t.list[p.id + 1]?.style === 'bridge' || t.list[p.id - 1]?.style === 'bridge') &&
        !ramp
      ) {
        for (let segment of j === 0 ? [A] : j === n - 1 ? [B] : []) {
          for (let k = 0; k < 4; k++) {
            const c = segment[k],
              d = segment[k + 1];
            m.q(up(c, -17), up(d, -17), d, c, mul(white, 1.21), scree, hypot(...sub(c, d)) / 3, 5, 0.42);
          }
        }
      }
      if (bridge) {
        const waterPoint = (s, d) => edge(s, f, d, -6.84 + 0.49 * sin(s * 0.35 + f));
        let bankL = waterPoint(a, 0),
          bankR = waterPoint(b, 0);
        m.q(
          bankL,
          waterPoint(a, 14),
          waterPoint(b, 14),
          bankR,
          mul(white, 1.21),
          54,
          3,
          step / 3,
          1,
          0,
          -b / 3,
        );
        if (j % 2 === 0) {
          const noise = random(180900 * floor(a) + 122734 * f);
          rock(m, noise, edge(mid, f, 3 + noise() * 2, -5.65), 1.91, 1.27, 57);
          if (city === 4) tree(m, noise, edge(mid, f, 4.6, -5.92), 6.3 + noise() * 5.92);
          else evergreen(m, edge(mid, f, 5.3 + noise() * 2, -5.97), noise, 8.1 + noise() * 3);
        }
      }
      if (bridge || ramp) {
        face(m, A[0], B[0], -0.5, 0.04, mul(white, 1.13), 3, step / 2, 0.25);
        if (j % 2 === 0) {
          m.rod(up(A[0], -6.7), up(A[0], 0.26), 0.14, c(0x503624), 6);
          m.rod(up(A[0], -2.39), up(B[0], -0.08), 0.097, c(0x805b3c));
        }
        if (bridge) {
          woody(m, up(A[0], -0.45), up(A[0], 1.24), 0.095, 0.074, 6);
          woody(m, up(A[0], 0.182), up(B[0], 1.111), 0.047, 0.043, 5);
          for (let h of [0.167, 1.113]) m.rod(up(A[0], h), up(A[0], h + 0.059), 0.093, steel, 7);
          for (let h of [0.41, 1.18]) m.rod(up(A[0], h), up(B[0], h), 0.055, c(0x895f43));
        }
      }
      if (guard && !ramp) {
        face(m, A[0], B[0], -0.56, 0.32, mul(white, 1.46), 7, step / 2, 0.41, 0.61);
        rail(m, A[0], B[0], r, rain ? c(0x274e40) : steel, false, true);
      }
      if (!guard && !bridge && !ramp) {
        const h = arena ? 0.94 : 0.7;
        if (j % 2 === 0 || j === n - 1) {
          let q = edge(a, f, 0.028, -0.11);
          m.rod(q, up(q, h + 0.16), 0.039, c(0x705540), 5);
          m.rod(up(q, h - 0.02), up(q, h + 0.134), 0.042, safety, 4);
        }
        const flag = city === 6 ? c(0xf2a031) : city === 8 ? c(0xb62e1f) : cream;
        const top = (s) => edge(s, f, 0.02, h - 0.06 * (round((s - start - hole) / step) % 2));
        const A = top(a),
          B = top(b);
        face(m, A, B, -0.07, 0, flag);
        if (!p.fans && arena && j % 4 === 0) {
          face(m, edge(a, f, 0.69), edge(min(end, a + 3.3), f, 1.21), 0, 1.89, white, 47 + (j % 3));
          face(m, edge(a, f, 0), edge(min(end, a + 3.2), f, 0), 0.05, 0.82, white, j % 8 ? 21 : 22);
        }
      }
      if (!ramp && !bridge && !guard && !arena) {
        const rr = random(p.id * 7113 + j * 41783 + f * 132605 + trackSeed);
        const between = (u, v, x) => add(u, mul(sub(v, u), x));
        // Attach the understorey to the same two bank triangles drawn above.
        function field(k, x, z) {
          const t = x + z,
            wa = f > 0 ? A[k] : A[k + 1],
            wb = f > 0 ? A[k + 1] : A[k],
            wc = f > 0 ? B[k + 1] : B[k],
            wd = f > 0 ? B[k] : B[k + 1];
          const u = f > 0 ? x : 1 - x;
          return u > z
            ? add(wa, add(mul(sub(wb, wa), u - z), mul(sub(wc, wa), z)))
            : add(wa, add(mul(sub(wd, wa), z - u), mul(sub(wc, wa), u)));
        }
        const open = exposed && !cut;
        if (!cut && !cliff) {
          if (forest && j % 2 === 1) {
            const tree = field(3, rr(), rr()),
              h = 11 + rr() * 13;
            plant(
              m,
              up(tree, -0.56),
              rain ? 44 : rr() < 0.51 ? 58 : 59,
              h,
              h * (0.38 + rr() * 0.25),
              rr,
              0.68 + rr() * 0.25,
            );
            if (!m.budget && !turn) {
              let grove = field(4, rr() * 0.38, rr());
              plant(m, up(grove, -0.71), rain ? 44 : 58, h * 1.1, h * 0.52, rr, 0.754);
            }
          }
          if ((open && terrainAlpine) || forest) {
            const t = field(2, rr(), rr()),
              hi = 0.86 + rr();
            plant(m, up(t, -0.087), forest ? 66 : 60, hi, hi * 1.77, rr, forest ? 0.795 : 1.08);
          }
        }
        m.details = true;
        // Windrows of grass break up the border, with mossy fern clumps in shade.
        for (let pass = 0; pass < (m.budget ? 4 : 10); pass++) {
          const u = rr(),
            z = rr(),
            k = pass % 3,
            b = field(k, u, z),
            H = (0.166 + rr() ** 2 * (forest ? 0.66 : 0.613)) * (cut ? 0.59 : 1);
          const g = forest && rr() > 0.62 ? 66 : shrub || cut ? 61 : 60;
          plant(
            m,
            up(b, -0.026),
            g,
            H,
            H * (1.42 + rr() * 0.71),
            rr,
            (forest ? 0.82 : 1.13) * (0.85 + rr() * 0.36),
          );
          if (!cut && pass % 2 === 0) {
            let w = H * 0.33;
            for (let tick = 0; tick < (m.budget ? 6 : 16); tick++) {
              let th = rr() * 6.283,
                t = rr(),
                d = mul([sin(th), 0, cos(th)], w * t),
                e = add(up(b, -0.045), d),
                cross = [0.018 * cos(th), 0, -0.018 * sin(th)],
                tip = add(
                  up(e, H * (1.042 - 0.46 * t) * (0.48 + 0.79 * rr())),
                  add(mul(d, 1.42), [0.084, 0, 0.025]),
                );
              const leaf = mul(forest ? c(0x839447) : shrub ? c(0xbaa263) : c(0xbdb65e), 0.62 + rr() * 0.55);
              m.q(sub(e, cross), add(e, cross), tip, tip, leaf, 16, 1, 1, 0.27);
            }
          }
        }
        if (forest) {
          if (j % 3 === 2) {
            const k = field(1, 0.5, 0.08),
              l = field(1, 0.16, 0.92),
              logA = up(k, 0.076),
              logB = up(l, 0.037);
            woody(m, logA, logB, 0.116, 0.084, 6);
            const axis = norm(sub(logB, logA));
            m.rod(logB, add(logB, mul(axis, 0.021)), 0.084, c(0xbb9470), 7, 0.001);
            for (let i = 0; i < 3; i++) {
              const t = between(logA, logB, 0.28 + i * 0.24);
              woody(m, t, up(add(t, mul(axis, 0.23)), rr() * 0.26), 0.034, 0.021);
            }
          }
          if (rr() < 0.58) {
            const from = field(1, 0.84, rr());
            for (let u = 0; u < 4; u++) {
              const b = up(field(0, 0.69 + rr() * 0.29, rr()), 0.031),
                to = edge(mid + 0.43 * rr(), f, -0.184 - rr() * 0.27, 0.015);
              woody(m, up(from, 0.09), b, 0.068, 0.04);
              woody(m, b, to, 0.041, 0.012);
            }
          }
        }
        const leafTone = forest ? [0x916139, 0x8f7042, 0x765334, 0x9c812e] : [0x6f664b, 0x74694b, 0x9a875d];
        for (let k = 0; k < (m.budget ? 5 : 16); k++) {
          let side = rr(),
            x = -0.02 - side ** 3 * min(1.59, t.width(mid, p) * 0.8),
            v = a + 0.12 + rr() * (step - 0.27);
          const pt = (ds, dx, y) => edge(v + ds, f, x + dx, y);
          if (terrainAlpine || cut || shrub || rr() < 0.33) {
            const w = 0.017 + rr() ** 2 * 0.062,
              col = mul(c(0x7e7467), 0.59 + rr() * 0.73);
            const v0 = pt(-w, 0, -0.004),
              v1 = pt(0, w, 0.002),
              v2 = pt(w * 1.3, 0, -0.018),
              v3 = pt(0, -w, 0.002),
              z = pt(0.29 * w, 0.27 * w, 0.74 * w);
            m.q(v1, v0, v3, z, col, 16, 1, 1, 0.53);
            m.q(v3, v2, v1, z, col, 16, 1, 1, 0.46);
          } else {
            const w = 0.041 + rr() * 0.052;
            m.q(
              pt(-w, 0, 0.008),
              pt(w * 0.1, -0.36 * w, 0.013),
              pt(w, w * 0.32, 0.01),
              pt(-w * 0.2, w * 0.53, 0.016),
              c(pickLocal(leafTone, rr)),
              16,
              1,
              1,
              0.72,
            );
          }
        }
        m.details = false;
      }

      const noise = random(p.id * 156971 + j * 130621 + f * 720150);
      if (
        !bridge &&
        !ramp &&
        !guard &&
        !(p.fans && (p.fans.both || p.fans.side === f) && p.fans.start < b && p.fans.stop > a)
      ) {
        for (let i = 0; i < (m.budget ? 1 : 4); i++) {
          let g = a + noise() * step * 0.82,
            o = -0.04 - noise() * 0.43;
          let W = 0.016 + 0.058 * noise();
          m.q(
            edge(g, f, o, 0.007),
            edge(g + 0.3 * W, f, o + W, 0.021),
            edge(g + 1.65 * W, f, o + 0.95 * W, 0.012),
            edge(g + 1.42 * W, f, o + 0.19 * W, 0.012),
            noise() < 0.58 ? c(0x66553a) : c(0x947d57),
          );
        }
      }
      if (!bridge && !ramp && !arena) {
        if (!guard && (cut || shrub || noise() < 0.31)) {
          const q = edge(mid, f, 0.81, 0.013);
          rock(
            m,
            noise,
            q,
            0.25 + 0.55 * noise(),
            cut ? 0.83 + noise() * 0.92 : 0.39 + 0.58 * noise(),
            scree,
          );
        }
        if (!m.budget || j % 2 === 0) {
          m.details = true;
          for (let i = 0; i < (m.budget ? 1 : 4); i++) {
            const q = edge(a + (b - a) * noise(), f, 0.16 + 0.39 * noise(), 0.01);
            let h = 0.18 + 0.4 * noise();
            plant(m, q, shrub ? 61 : rain && noise() > 0.54 ? 46 : 60, h, h * (0.81 + noise()), noise, 1.28);
          }
          if (!guard && !m.budget && type !== 'deck' && noise() < 0.46) {
            const base = edge(a, f, 0.06, 0.026);
            const u = edge(a + 0.44, f, -0.33, 0.029),
              v = edge(a + 0.56, f, -0.54, 0.005);
            m.rod(base, u, 0.039, c(0x66422d), 4, 0.022);
            m.rod(u, v, 0.023, c(0x583c28), 4, 0.009);
          }
          m.details = false;
        }
        if (!m.budget && !cliff && (forest || shrub || rain || exposed)) {
          const q = profile(mid),
            high = q[3],
            low = q[2],
            pos = add(low, mul(sub(high, low), 0.48));
          if (shrub || rain || city === 6) {
            const size = 0.5 + noise() * 1.48;
            plant(m, up(pos, -0.24), shrub ? 61 : 46, size, size * (1 + noise()), noise, 1.21);
            if (shrub || noise() > 0.51)
              rock(m, noise, up(high, -0.31), 0.47 + noise() * 1.34, 0.4 + 0.87 * noise(), scree);
          }
          if (!shrub && forest && j % 2 === 0)
            plant(m, up(q[4], -1.41), rain ? 44 : 59, 9 + noise() * 6, 6 + noise() * 5, noise, 0.91);
          if (!shrub && city === 6 && noise() < 0.46) plant(m, up(q[2], -0.17), 61, 1.38, 2.01, noise, 0.96);
          if (exposed && city === 8 && noise() > 0.65)
            rock(m, noise, up(pos, -0.27), 0.49 + noise() * 1.38, 0.6 + 0.88 * noise(), 57);
        }
        if (!cliff || noise() > 0.72) {
          const q = profile(mid);
          const size = 0.42 + noise() * 0.84;
          if (shrub) plant(m, up(q[1], -0.085), 61, size, 1.63 * size, noise, 1.12);
          else if (forest || rain) bush(m, noise, up(q[1], -0.067), size + 0.37);
          if (cut && noise() > 0.21)
            rock(m, noise, up(q[2], -0.27), 0.86 + noise(), 1.55 + noise() * 1.58, scree);
          if (
            !shrub &&
            ((forest && noise() > 0.21) || (stone && noise() > 0.36) || noise() > (exposed ? 0.83 : 0.64))
          ) {
            const localQ = profile(a + noise() * step);
            let q0 = up(add(localQ[2], mul(sub(localQ[1], localQ[2]), noise() * 0.48)), -0.54);
            if (rain) tree(m, noise, q0, 6 + noise() * 5.39);
            else evergreen(m, q0, noise, city === 6 ? 11 : 9);
          }
          if (!shrub && !m.budget && !cliff && (forest || j % 4 === 0)) {
            let q0 = up(profile(a + noise() * step)[3], -0.79);
            if (rain) tree(m, noise, q0, 8 + noise() * 6);
            else evergreen(m, q0, noise, 12);
          }
        }
      }
      // A broken lip of slate and pines on the far side of the quarry.
      if (cut && !ramp && !turn && j % 2 === 1) {
        const rr = random(p.id * 81517 + j * 51 + f * 71219);
        const q = profile(mid);
        const out = add(q[3], mul(sub(q[4], q[3]), rr()));
        rock(m, rr, up(out, -0.67), 1.37 + rr() * 1.92, 1.18 + rr() * 1.83, scree);
        if (!shrub && (j % 4 === 1 || !m.budget)) {
          const root = add(q[4], mul(sub(q[5], q[4]), rr() * 0.62));
          evergreen(m, up(root, -1.16), rr, 8.2 + rr() * 6.2);
        }
      }
      if (bank && j % 5 === 2) {
        const q = edge(a, f, 0.22, 1.24),
          u = mul(norm(sub(B[0], A[0])), 0.38);
        m.rod(up(q, -1.22), up(q, 0.21), 0.033, steel);
        face(m, sub(q, u), add(q, u), -0.27, 0.26, white, turn > 0 ? 19 : 20);
      }
    }
  }
}
// Geometry and tyre contact evaluate the same local height functions.
function buildLines(m, t, p, P, edge) {
  const a = p.hit,
    f = p.fork,
    Y = p.start;
  if (a) {
    const s = a.side,
      L = Y + a.lip;
    function ramp(v, w, extra = 0) {
      let x = s * lerp(a.inner, t.width(v, p) - 0.024, w);
      return P(v, x, lift(p, Math.min(a.lip, v - Y), x) + 0.012 + extra);
    }
    for (let j = 0; j < 3; j++) {
      let v = L - a.len - 2.35 + j * 0.7,
        x = s * (a.inner + 0.62);
      const peak = P(v + 0.33, x, 0.027);
      for (let i of [-1, 1]) m.rod(P(v, x + 0.27 * i, 0.027), peak, 0.039, safety, 4);
    }
    const tex = mapID[a.type],
      n = Math.ceil(a.len / 0.31);
    for (let j = 0; j < n; j++) {
      let v = L - a.len + (j * a.len) / n,
        h = v + a.len / n;
      for (let l = 0; l < 5; l++) {
        let b = l / 5,
          e = b + 0.2;
        m.q(
          ramp(v, b),
          ramp(v, e),
          ramp(h, e),
          ramp(h, b),
          mul(white, tex === 3 ? 1.24 : 1.63),
          tex,
          0.18,
          (1 / n) * 2,
          [0.73, 0.91, 0.96, 0.7],
          b * 0.9,
          ((n - 1 - j) * 2) / n,
        );
        if (j === n - 1) {
          m.q(
            ramp(L, b),
            ramp(L, e),
            up(ramp(L - 0.061, e), -a.rise - 0.02),
            up(ramp(L - 0.061, b), -a.rise - 0.02),
            plaster,
            tex,
            0.2,
            0.42,
          );
          m.q(
            ramp(L - 0.105, b, 0.009),
            ramp(L - 0.105, e, 0.009),
            ramp(L, e, 0.009),
            ramp(L, b, 0.009),
            safety,
          );
        }
      }
      m.q(
        ramp(v, 0.415, 0.021),
        ramp(v, 0.503, 0.021),
        ramp(h, 0.503, 0.021),
        ramp(h, 0.415, 0.021),
        j % 6 < 4 ? safety : cream,
      );
      m.q(
        ramp(v, 0.906, 0.016),
        ramp(v, 0.985, 0.016),
        ramp(h, 0.985, 0.016),
        ramp(h, 0.906, 0.016),
        j % 6 < 4 ? safety : cream,
      );
      m.q(ramp(v, 1), ramp(h, 1), up(ramp(h, 1), -a.rise), up(ramp(v, 1), -a.rise), steel);
    }
  }
  if (p.roots) {
    const rr = random(p.id * 1731 + t.city * 80634);
    for (let d = 4.7; d < p.len - 0.28; d += 4.7) {
      const s = Y + d,
        side = rr() < 0.5 ? 1 : -1,
        extent = t.width(s, p, side);
      const x = 0.31 + 0.37 * sin(d),
        base = extent * side;
      let old = P(s - 0.23, base, -0.023),
        w = 0.086;
      const legs = m.budget ? 6 : 10;
      for (let k = 1; k <= legs; k++) {
        const f = k / legs,
          xx = lerp(base, x - 1.12 * side, f),
          T = s + 0.116 * sin(9 * f) + 0.29 * (rr() - 0.5) - 0.14,
          rad = lerp(0.083, 0.019, f),
          v = P(T, xx, 0.009 + rr() * 0.027 - (k === legs ? 0.064 : 0));
        woody(m, old, v, w, rad, 5);
        if (k % 3 === 1) {
          const tip = P(T + 0.08 + rr() * 0.18, xx - 0.227 * side, 0.016);
          woody(m, v, tip, 0.041, 0.024, 4);
          woody(m, tip, P(T + 0.43, xx - side * 0.514, -0.039), 0.024, 0.009, 4);
        }
        old = v;
        w = rad;
      }
    }
  }
  if (p.bow)
    for (let side of [-1, 1]) {
      let h = p.bow < 0 ? 3.36 : 1.42;
      const top = (k) => edge(Y + k * p.len, side, 0.16, 0.97 + h * (1 - 4 * k * (1 - k)));
      let n = ceil(p.len / 2.38);
      for (let j = 0; j < n; j++) {
        let u = j / n,
          v = (j + 1) / n;
        m.rod(top(u), top(v), 0.052, black, 6);
        m.rod(top(u), edge(Y + p.len * (p.bow > 0 ? v : u), side, 0.18, -0.36), 0.032, steel, 4);
      }
      for (let q of [0, 1]) m.rod(edge(Y + p.len * q, side, 0.17, -4.3), top(q), 0.145, c(0x774a34), 7);
    }
}
function grandstand(m, t, p, edge, city) {
  let f = p.fans;
  const r = random(577 + city * 173 + p.id * 971);
  const cloth = [
    0x191d26, 0x435970, 0x202631, 0xb53920, 0xf3e8d1, 0xe2bb38, 0x23585b, 0x84203c, 0x3d77a1, 0x1f1c1c,
    0xf5ead9, 0x674b71,
  ].map(c);
  const faces = [0xa46746, 0x8a5338, 0xe0ad8b, 0xc5845e, 0x704834, 0xd19570].map(c);
  for (let side of f.both ? [-1, 1] : [f.side]) {
    let L = f.stop - f.start;
    if (L < 1) continue;
    let n = ceil(L / 3.12);
    for (let k = 0; k < n; k++) {
      const s = f.start + (k * L) / n,
        q = s + L / n;
      const h = p.wild ? 0.24 : 0.035;
      let b = edge(s, side, 0.1, h),
        d = edge(q, side, 0.1, h);
      m.q(b, d, edge(q, side, 1.94, h), edge(s, side, 1.94, h), plaster, 7, 1, 0.83);
      face(m, b, d, -2.64, 0.011, steel, 7, 1, 0.53);
      let A = edge(s, side, 0.05),
        B = edge(q, side, 0.05);
      face(m, side > 0 ? B : A, side > 0 ? A : B, 0.13, 0.91, white, (k + p.id) % 4 === 0 ? 22 : 21);
      m.rod(up(A, 0.94), up(B, 0.94), 0.034, steel, 4);
      m.rod(A, up(A, 1), 0.041, black, 4);
      if (k === 0 || k === n - 1) {
        m.rod(A, up(A, 0.81), 0.108, safety, 6);
        m.rod(up(A, 0.65), up(A, 0.71), 0.111, black, 6);
      }
      if (k % 5 === 0) {
        const a = edge(s, side, 0.24),
          v = edge(s + 0.74, side, 0.24);
        m.rod(a, up(a, 3.35), 0.033, black, 5);
        face(m, side > 0 ? v : a, side > 0 ? a : v, 1.94, 3.28, white, k % 2 === 0 ? 21 : 22);
      }
      if (p.crowd > 1 || r() < 0.68) {
        let x = edge(s, side, 1.24, h),
          y = edge(q, side, 1.57, h);
        face(
          m,
          side > 0 ? y : x,
          side > 0 ? x : y,
          0.01,
          1.76 + r() * 0.27,
          mul(white, 0.96 + r() * 0.17),
          47 + floor(r() * 3),
        );
      }
    }
    // A single indexed district batch shares a cut of sixteen faces. Each
    // section has a continuous falloff from the planted feet to the hands.
    let count = 0;
    for (
      let s = f.start + 0.52;
      s < f.stop - 0.33;
      s += (m.budget ? 1.66 : 0.76) + r() * (p.crowd === 1 ? 1.8 : 0.72)
    ) {
      const height = 0.884 + r() * 0.199,
        marshal = !count++,
        pose = marshal ? 0 : floor(r() * 10),
        cam = pose === 2,
        phone = pose === 1 || pose === 6,
        clap = pose === 3 || pose === 7,
        echo = pose === 4,
        bell = pose === 8,
        flag = pose === 9,
        variant = floor(r() * 16),
        hat = r() < 0.43 || marshal,
        long = r() < 0.28,
        skin = pickLocal(faces, r),
        jersey = marshal ? safety : pickLocal(cloth, r),
        hair = pickLocal([c(0x251d1b), c(0x4a3023), c(0x231e20), c(0xba8955), c(0x755343), c(0x292225)], r),
        accent = marshal ? cream : pickLocal([cream, black, gold, steel, c(0xa73d22)], r),
        trouser = pickLocal([black, c(0x405162), c(0x646156), c(0x302c2a)], r),
        coat = r() < 0.4,
        a = t.dir(s) - side * (1.04 + r() * 0.72),
        base = edge(s, side, 0.521 + r() * 0.292, p.wild ? 0.24 : 0.035),
        sx = sin(a),
        cx = cos(a),
        lean = 0.035 + r() * 0.14,
        offset = (r() - 0.5) * 0.128,
        breadth = (long ? 0.88 : 0.957) + r() * 0.161,
        pt = (x, y, z = 0) => add(base, [(x * cx + z * sx) * height, y * height, (x * sx - z * cx) * height]),
        P = (x, y, z = 0) =>
          pt(x + offset * clamp((y - 0.55) / 0.87), y, z + lean * clamp((y - 0.84) / 0.72)),
        rod = (b, d, h, col, R = h, n = 6) => m.rod(P(...b), P(...d), h * height, col, n, R * height),
        box = (x, y, z, W, H, D, col) => m.box(P(x, y, z), W * height, H * height, D * height, a, col),
        ph = floor((1 + r() * 71) * 64) / 64,
        N = m.budget ? 6 : 10;
      m.details = true;
      // Elliptical clothing folds and head. Segment centres face the road.
      function loft(rows, col, id = 16, n = N) {
        let prev, normal;
        for (let k = 0; k < rows.length; k++) {
          const [y, w, d, z = 0, ao = 1, v = 0, X = 0] = rows[k],
            ring = [],
            normals = [];
          let lo = rows[max(0, k - 1)],
            hi = rows[min(rows.length - 1, k + 1)];
          for (let i = 0; i < n; i++) {
            let t = ((i - n * 0.5) * PI * 2) / n,
              dx = sin(t),
              dz = cos(t);
            ring.push(P(X + w * dx, y, z + dz * d));
            let fall = -((hi[1] - lo[1]) * dx * dx + (hi[2] - lo[2]) * dz * dz) / max(0.018, hi[0] - lo[0]);
            normals.push(norm([dx * cx + dz * sx, fall, dx * sx - dz * cx]));
          }
          if (k)
            for (let i = 0; i < n; i++) {
              const j = (i + 1) % n,
                shade = lo[4] ?? 1;
              let uv = id === 64,
                u0 = clamp(0.5 + 2.14 * (i / n - 0.5), 0.022, 0.978),
                u1 = clamp(0.5 + 2.14 * ((i + 1) / n - 0.5), 0.022, 0.978);
              m.q(
                prev[j],
                prev[i],
                ring[i],
                ring[j],
                uv && (i < n * 0.25 || i >= n * 0.75) ? hair : col,
                uv && (i < n * 0.25 || i >= n * 0.75) ? 16 : id,
                uv ? (u0 - u1) * 0.25 : 1,
                uv ? (lo[5] - v) * 0.25 : 1,
                [shade, shade, ao, ao],
                uv ? ((variant % 4) + u1) * 0.25 : 0,
                uv ? ((variant >> 2) + v) * 0.25 : 0,
                [normal[j], normal[i], normals[i], normals[j]],
              );
            }
          prev = ring;
          normal = normals;
        }
      }
      for (let j of [-1, 1]) {
        const foot = j * (0.105 + r() * 0.114),
          z = (r() - 0.52) * 0.18;
        rod([foot, 0.02, z], [j * 0.107, 0.46, z * 0.2 + 0.046], 0.05, trouser, 0.074, 5);
        rod([j * 0.107, 0.434, z * 0.2 + 0.045], [j * 0.083, 0.864, 0], 0.075, trouser, 0.104);
        if (!m.budget) box(foot, 0.042, z + 0.037, 0.117, 0.104, 0.241, black);
      }
      m.wave = [ph, 0.85, 0.107];
      loft(
        [
          [0.764, 0.176 * breadth, 0.114, 0, 0.63],
          [0.813, 0.198 * breadth, 0.14, 0, 0.87],
          [0.866, 0.183 * breadth, 0.13, 0, 0.93],
          [1.043, 0.162 * breadth, 0.12, 0, 0.94],
          [1.255, 0.202 * breadth, 0.146, 0.008, 1],
          [1.359, 0.218 * breadth, 0.115, 0, 1],
          [1.417, 0.16, 0.099, 0, 0.92],
          [1.466, 0.067, 0.071, 0.012, 0.72],
        ],
        jersey,
      );
      if (coat || marshal) {
        for (let j of [-1, 1])
          rod([0.095 * j, 1.394, 0.085], [j * 0.114, 0.83, 0.109], 0.017, accent, 0.028, 4);
        rod([0, 1.394, 0.096], [0, 1.22, 0.162], 0.007, steel, 0.006, 4);
        rod([0, 1.22, 0.16], [0, 0.81, 0.146], 0.006, steel, 0.006, 4);
      } else {
        for (let i = 0; i < 3; i++)
          rod(
            [-0.079 + i * 0.048, 1.22, 0.154],
            [-0.03 + i * 0.048, 1.292, 0.151],
            0.013,
            i === 0 ? accent : cream,
            0.013,
            4,
          );
      }
      if (marshal || cam) {
        for (let j of [-1, 1]) rod([0, 1.118, 0.158], [j * 0.097, 1.42, 0.084], 0.009, black);
        box(0, 1.111, 0.162, 0.108, 0.133, 0.02, cream);
        box(0, 1.144, 0.175, 0.094, 0.034, 0.006, steel);
      }
      m.wave = [ph, 0.85, 0.107, 1];
      rod([0, 1.39, 0], [0, 1.589, 0.031], 0.078, mul(skin, 0.79), 0.065);
      rod([0, 1.413, 0], [0, 1.46, 0.012], 0.109, coat ? jersey : accent, 0.089, 8);
      loft(
        [
          [1.474, 0.044, 0.052, 0.066, 0.71, 0.88],
          [1.515, 0.08, 0.094, 0.031, 0.945, 0.676],
          [1.58, 0.095, 0.11, 0.024, 1, 0.478],
          [1.65, 0.097, 0.106, 0.017, 0.98, 0.26],
          [1.706, 0.075, 0.088, 0.011, 0.82, 0.04],
        ],
        mul(skin, 1.13),
        64,
        m.budget ? 8 : 12,
      );
      for (let j of [-1, 1]) rod([0.092 * j, 1.539, 0.016], [0.099 * j, 1.604, 0.023], 0.016, skin, 0.021, 5);
      if (!m.budget) rod([0, 1.551, 0.142], [0, 1.593, 0.127], 0.014, skin, 0.008, 5);
      if (long) {
        rod([0, 1.613, -0.031], [offset, 1.355, -0.124], 0.105, hair, 0.074, 7);
        for (let j of [-1, 1]) rod([j * 0.08, 1.646, 0], [j * 0.101, 1.418, 0.014], 0.032, hair, 0.018);
      }
      const top = hat ? pickLocal([black, accent, jersey], r) : hair;
      loft(
        [
          [1.636, 0.104, 0.12, 0.01, 0.69],
          [1.66, 0.11, 0.12, 0.012, 0.96],
          [1.725, 0.088, 0.09, 0.01, 1.06],
          [1.751, 0.002, 0.004, 0.012, 1.01],
        ],
        top,
      );
      if (hat) {
        box(0, 1.649, 0.128, 0.159, 0.014, 0.139, top);
        if (!m.budget) box(0, 1.683, 0.126, 0.047, 0.025, 0.009, cream);
      } else {
        rod([-0.065, 1.674, 0.077], [0.054, 1.651, 0.114], 0.041, hair, 0.022);
        if (long && pose % 2) rod([0, 1.71, -0.066], [0.01, 1.768, -0.085], 0.05, hair, 0.025);
      }
      // Joint weights and independent phases keep props locked to the hands.
      const camY = cam ? 1.593 : 1.49 + r() * 0.236,
        handLift = r() * 0.138;
      for (let j of [-1, 1]) {
        const wave = !cam && !phone && !clap && !echo && !marshal && (j === 1 || pose === 5),
          shoulder = [j * 0.192 * breadth, 1.334, 0],
          elbow = wave
            ? [j * (0.335 + handLift), 1.553 + handLift, 0.094]
            : [j * (cam ? 0.308 : 0.246), cam || phone ? 1.317 : 1.096, 0.173],
          hand = wave
            ? [j * (0.286 + handLift), 1.847 + handLift, 0.104]
            : cam || phone
              ? [j * (cam ? 0.086 : 0.056), camY, 0.357]
              : clap
                ? [0.04 * j, 1.338, 0.389]
                : echo
                  ? [0.097 * j, 1.512, 0.207]
                  : [0.155 * j, 1.006, 0.314],
          middle = add(shoulder, mul(sub(elbow, shoulder), 0.648)),
          wrist = add(hand, mul(sub(elbow, hand), 0.132));
        m.wave = [ph, 0.85, 0.107, 1];
        rod(shoulder, middle, 0.087, jersey, 0.078, 7);
        rod(middle, elbow, 0.068, coat ? jersey : skin, 0.049);
        rod(
          add(middle, mul(sub(shoulder, middle), 0.124)),
          middle,
          0.08,
          marshal ? cream : mul(jersey, 0.78),
          0.081,
        );
        let gain = wave ? j * 0.828 : clap ? j * 0.46 : cam || phone ? 0.124 : 0.089;
        m.wave = [ph, 0.85, gain, 1];
        m.joint = [P(...elbow), 1 / max(0.04, hypot(...sub(hand, elbow)) * height), 0.107];
        rod(elbow, wrist, 0.055, coat ? jersey : skin, 0.035, 7);
        m.joint = null;
        rod(wrist, hand, 0.035, skin, 0.041);
        if (coat || j > 0) rod(wrist, add(wrist, mul(sub(hand, wrist), 0.43)), 0.04, accent, 0.039, 5);
        const lift = wave ? 0.078 : clap ? 0.074 : 0.045;
        rod([hand[0], hand[1] - 0.024, hand[2]], add(hand, [0, lift, 0]), 0.043, skin, 0.03);
        if (!m.budget && wave && !bell && !flag)
          for (let h = -1; h < 3; h++) {
            let q = (h - 0.5) * 0.014;
            rod(
              add(hand, [q, 0.047, 0]),
              add(hand, [q * 1.61, 0.112 - abs(q), -0.009]),
              0.009,
              skin,
              0.006,
              4,
            );
          }
        if (j === 1 && (cam || phone)) {
          box(0, camY, 0.362, cam ? 0.179 : 0.089, cam ? 0.113 : 0.159, cam ? 0.072 : 0.021, black);
          if (cam) {
            rod([0, camY, 0.391], [0, camY, 0.502], 0.052, steel, 0.059, 8);
            rod([0, camY, 0.498], [0, camY, 0.507], 0.053, black, 0.008, 9);
            box(-0.038, camY + 0.063, 0.368, 0.049, 0.024, 0.048, steel);
          } else {
            box(-0.019, camY + 0.043, 0.375, 0.041, 0.043, 0.007, steel);
            box(-0.02, camY + 0.05, 0.382, 0.018, 0.018, 0.009, black);
          }
        }
        if (wave && bell) rod(hand, add(hand, [0, 0.176, 0]), 0.025, gold, 0.083, 7);
        if (wave && flag) {
          rod(add(hand, [0, -0.129, 0]), add(hand, [0, 0.569, 0]), 0.012, cream);
          for (let k = 0; k < 3; k++) {
            const A = (d, h) =>
              P(...add(hand, [d * 0.119, h + 0.025 * sin(d * 2 + ph), 0.058 * sin(d * 2.1)]));
            m.q(A(k, 0.306), A(k + 1, 0.306), A(k + 1, 0.561), A(k, 0.561), k === 1 ? cream : jersey);
          }
        }
      }
      m.wave = null;
      m.details = false;
    }
  }
}

// Run-out beyond the timing mat. Keep structures clear of the camera line.
function paddock(m, P, p, city) {
  const a = p.angle,
    e = p.end,
    w = p.w,
    r = random(2341 + city);
  const routeColor = [
    0xe45121, 0x13776f, 0x2b5593, 0x9d362c, 0x117153, 0xdf4626, 0xb63921, 0x287294, 0xce3324, 0xd34834,
  ].map(c)[city];
  const at = (u, x, h = 0) => P(e + u, x, h);
  m.q(
    at(0.002, -18, -0.066),
    at(0.002, 18, -0.066),
    at(38, 18, -0.066),
    at(38, -18, -0.066),
    plaster,
    city === 6 ? 51 : 0,
    9,
    10,
  );
  for (let j of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      let a = at(i * 3, j * (w + i * 0.22)),
        b = at(i * 3 + 3, j * (w + (i + 1) * 0.22));
      face(m, j > 0 ? b : a, j > 0 ? a : b, 0, 0.914, white, i % 2 ? 21 : 22);
      m.rod(a, up(a, 0.977), 0.039, steel, 4);
      face(
        m,
        at(i * 3, j * (w + 0.79 + i * 0.22)),
        at(i * 3 + 3, j * (w + 1.29 + i * 0.22)),
        0,
        1.87,
        white,
        47 + (i % 3),
      );
    }
    for (let v of [4.2, 11.1, 18, 25]) {
      let x = j * (w + 4.6),
        col = v > 10 ? routeColor : black,
        tip = at(v, x, 3.64);
      let corners = [];
      for (let [l, h] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        let b = at(v + l * 2.72, x + h * 2.59);
        m.rod(b, up(b, 2.58), 0.043, steel, 5);
        corners.push(up(b, 2.55));
      }
      for (let k = 0; k < 4; k++) {
        let q = corners[k],
          z = corners[(k + 1) % 4];
        face(m, q, z, -0.435, 0, col);
        m.q(q, z, tip, tip, col);
      }
      m.box(at(v, x, 0.44), 3.35, 0.88, 0.96, a, black);
    }
    for (let i = 0; i < 3; i++) {
      const base = at(3.6 + i * 6.4, j * (w + 0.53 + i * 0.42));
      m.rod(base, up(base, 5.35), 0.047, steel);
      face(m, base, at(4.66 + i * 6.4, j * (w + 0.53 + i * 0.42)), 2.04, 5.21, white, i === 1 ? 22 : 21);
    }
    if (city === 6 || city === 4 || city === 8)
      for (let i = 0; i < 7; i++) evergreen(m, at(24 + r() * 11, j * (2.9 + r() * 14)), r, 9 + r() * 8);
    else
      for (let k = 0; k < 3; k++) {
        const W = 7 + r() * 3,
          H = 6 + r() * (city === 9 ? 24 : 9),
          d = 32 + r() * 5,
          x = j * (3.6 + k * 8.07);
        m.box(at(d, x, H / 2), W, H, 6.7, a, mul(pickLocal(colors[city], r), 2.03), city === 1 ? 12 : 5);
        for (let y = 1; y < H - 1.37; y += 3)
          for (let o of [-2.36, 0, 2.36])
            face(m, at(d - 3.4, x + o - 0.69), at(d - 3.4, x + o + 0.69), y, y + 1.35, white, 18);
      }
  }
  for (let k = -2; k <= 2; k++) {
    let a = at(16.1, k * 3 - 1.5),
      b = at(16.1, k * 3 + 1.5);
    face(m, a, b, 0.045, 1.01, white, k % 2 ? 21 : 22);
    face(m, at(17.4, k * 3 - 1.5), at(17.4, k * 3 + 1.5), 0, 1.8, white, 47 + ((k + 3) % 3));
  }
  m.box(at(22.5, 0, 1.9), 7.8, 3.9, 0.68, a, black);
  face(m, at(22.1, -3.4), at(22.1, 3.4), 1.67, 3.64, white, 21);
}

// One connected rideable surface. Each streamed strip includes every line,
// including the ground between the trail treads. The same function supplies
// collision samples for both wheels. Lip edges have separate downhill faces.
// A fork is built as two independent road meshes, never a rectangular base
// under both. The space between them is a block or a forested spur.
function junction(t, p, material, budget) {
  const m = new Batch(budget),
    f = p.fork,
    S = f.side,
    wild = p.wild,
    city = t.city,
    start = p.start;
  const r = random(city * 211 + p.id * 31 + 17),
    paint = city === 6 ? 3 : city;
  const P = (u, x, h = 0, alt = false) => {
    const z = t.pos(start + u, S * x, h, p);
    z[1] = p.y - u * p.g + (alt ? forkLift(f, u) : lift(p, u, -S * 100)) + h;
    return z;
  };
  const section = (u, alt, split) => {
    const v = forkAt(f, u);
    return alt ? [v.outer, v.edge] : [-t.width(start + u, p, -S), split ? v.inner : t.width(start + u, p, S)];
  };
  const points = [
    0,
    f.start,
    ...[0.23, 0.32, 0.45, 0.48, 0.71, 0.82].map((k) => f.start + f.length * k),
    f.end,
    p.len,
  ];
  const stone = city === 1 ? 6 : 7,
    fence = city === 4 ? gold : city === 0 ? c(0x0b7d9e) : steel;
  const trees = (wild && city !== 9) || city === 4;
  for (let band = 0; band < points.length - 1; band++) {
    const split = band > 0 && band < points.length - 2,
      a = points[band],
      b = points[band + 1],
      L = b - a;
    const steps = split && f.kind === 'steps' && band >= 3 && band <= 5,
      deck = f.kind === 'deck' || f.kind === 'booter';
    const N = ceil(L / (steps ? 0.368 : deck ? 0.78 : 1.16));
    for (let j = 0; j < N; j++) {
      const u = a + (L * j) / N,
        v = a + (L * (j + 1)) / N;
      for (let alt = 0; alt <= +split; alt++) {
        const [l, h] = section(u, alt, split),
          [l2, h2] = section(v, alt, split);
        const A = P(u + 0.00001, l, 0, alt),
          B = P(u + 0.00001, h, 0, alt),
          C = P(v - 0.00001, h2, 0, alt),
          D = P(v - 0.00001, l2, 0, alt);
        const rise = steps && alt ? max(0, A[1] - D[1]) : 0;
        const layer = !alt
          ? mapID[p.type]
          : steps
            ? 4
            : deck
              ? 3
              : wild
                ? f.kind === 'roots'
                  ? 52
                  : 51
                : f.kind === 'court'
                  ? 2
                  : 0;
        const tint = layer === 3 ? 1.23 : layer === 4 ? 1.34 : layer === 1 ? 2.12 : layer === 2 ? 1.37 : 1.62;
        const rep = layer === 3 ? 2.2 : 3.4;
        const R = up(C, rise),
          T = up(D, rise);
        const normal = norm(mul(cross(sub(B, A), sub(T, A)), S));
        const q = (a, b, c, d, c1, c2, x, len) =>
          m.q(
            a,
            b,
            c,
            d,
            mul(white, tint),
            layer,
            len / rep,
            (v - u) / rep,
            [c1, c2, c2, c1],
            (x - l) / rep,
            -v / rep,
            normal,
          );
        const U = add(A, mul(sub(B, A), 0.12)),
          V = add(A, mul(sub(B, A), 0.88)),
          X = add(T, mul(sub(R, T), 0.12)),
          Y = add(T, mul(sub(R, T), 0.88));
        q(A, U, X, T, 0.53, 0.93, l, 0.12 * (h - l));
        q(U, V, Y, X, 1, 1, l + 0.12 * (h - l), 0.76 * (h - l));
        q(V, B, R, Y, 0.93, 0.53, l + 0.88 * (h - l), 0.12 * (h - l));
        if (rise) {
          face(m, C, D, 0, rise, white, 4, 2, 0.08, 0.56);
          m.rod(T, R, 0.012, cream, 3);
        }
        if (
          alt &&
          ((f.kind === 'booter' && band === 3) || (f.kind === 'drop' && band === 4)) &&
          j === N - 1
        ) {
          face(m, D, C, -2, 0.018, mul(white, 1.2), 3, 1, 0.33);
          m.rod(D, C, 0.047, safety, 4);
        }
        for (let right = 0; right < 2; right++) {
          const inner = split && (alt ? !right : right),
            E = right ? B : A,
            F = right ? C : D,
            side = right ? 1 : -1;
          const curb = wild ? 0.12 : 0.34;
          const depth = inner ? 1 : 6;
          face(
            m,
            E,
            F,
            -depth,
            curb,
            wild ? [1.03, 1.06, 0.8] : plaster,
            wild ? 52 : stone,
            (v - u) / 2,
            0.74,
            0.64,
          );
          const G = P(
            u,
            (right ? h : l) + side * (inner ? 0.21 : wild ? 12 : 7),
            curb + (wild && !inner ? 2.5 + 0.9 * sin(u * 0.28) : 0),
            alt,
          );
          const H = P(
            v,
            (right ? h2 : l2) + side * (inner ? 0.21 : wild ? 12 : 7),
            curb + (wild && !inner ? 2.5 + 0.9 * sin(v * 0.28) : 0),
            alt,
          );
          m.q(
            up(E, curb),
            up(F, curb),
            H,
            G,
            wild ? [0.96, 1.14, 0.78] : plaster,
            wild ? 53 : 7,
            0.42,
            inner ? 0.13 : 2.5,
            0.62,
            -u * 0.42,
          );
          const top = wild ? 0.77 : 1.01;
          if (inner || alt || wild) {
            m.rod(
              up(E, top),
              up(F, top),
              wild ? 0.016 : 0.031,
              wild ? (j % 6 < 3 ? cream : safety) : fence,
              4,
            );
            if (j % (steps ? 5 : 2) === 0) m.rod(E, up(E, top + 0.07), 0.039, wild ? safety : fence, 4);
          }
          if (wild && (!inner || forkAt(f, u).outer - forkAt(f, u).inner > 2.6)) {
            const margin = right ? h : l;
            const gt = (d, z = 0) => P(u, margin + d * side, 0.08 + 0.22 * d + z, alt);
            if (!inner && j % 3 === 0) {
              let pt = gt(0.7 + r() * 1.4, -0.25);
              if (city === 9 || r() < 0.36)
                rock(m, r, pt, 0.56 + r() * 0.77, 0.52 + r() * 1.06, city === 9 ? 54 : 57);
              else plant(m, pt, r() > 0.5 ? 46 : 61, 1.35, 1.86, r, 1.19);
            }
            m.details = true;
            if (j % (budget ? 3 : 2) === 0) {
              plant(m, gt(0.13), 60, 0.47 + r() * 0.38, 0.97, r, 1.16);
              if (!budget) plant(m, gt(0.46), 61, 0.51 + r() * 0.56, 1.26, r, 0.91);
            }
            if (alt && f.kind === 'roots' && !right && j % 5 === 1) {
              const q = h - l;
              m.rod(
                P(u, l + 0.06, 0.01, true),
                P(u + 0.31, l + q * 0.32, 0.045, true),
                0.062,
                c(0x623f2a),
                5,
                0.044,
              );
              m.rod(
                P(u + 0.31, l + q * 0.32, 0.045, true),
                P(u + 0.14, l + q * 0.74, -0.04, true),
                0.044,
                c(0x4a3021),
                4,
                0.072,
              );
            }
            m.details = false;
          }
          if (!inner && wild) {
            if (trees && r() < 0.4)
              evergreen(m, P(u, (right ? h : l) + side * (1.3 + r() * 4), 0.21, alt), r, 8 + 8 * r());
            if (trees && j % 4 === 2)
              plant(
                m,
                P(u, (right ? h : l) + side * (5 + r() * 4), 0.18, alt),
                city === 8 ? 44 : r() > 0.5 ? 58 : 59,
                12 + r() * 8,
                7,
                r,
                0.94,
              );
          }
        }
        if (!alt && split) {
          const next = P(u, forkAt(f, u).outer, 0.18, true),
            next2 = P(v, forkAt(f, v).outer, 0.18, true);
          const high = wild ? min(4, 0.29 * (forkAt(f, u).outer - h)) : 0,
            high2 = wild ? min(4, 0.29 * (forkAt(f, v).outer - h2)) : 0;
          const ridge = up(add(B, mul(sub(next, B), 0.5)), high + 0.29),
            ridge2 = up(add(C, mul(sub(next2, C), 0.5)), high2 + 0.29);
          const tile = wild ? 53 : 7;
          m.q(
            up(B, 0.13),
            up(C, 0.13),
            ridge2,
            ridge,
            wild ? [1.11, 1.24, 0.92] : plaster,
            tile,
            0.45,
            (forkAt(f, u).outer - h) * 0.18,
            1,
            u * 0.4,
          );
          m.q(
            next,
            next2,
            ridge2,
            ridge,
            wild ? [0.83, 1.02, 0.76] : plaster,
            tile,
            0.46,
            (forkAt(f, u).outer - h) * 0.18,
            1,
            u * 0.4,
          );
          if (wild && high > 1 && j % 2 === 0) {
            if (trees && r() < 0.66) evergreen(m, ridge, r, 10 + r() * 7);
            else rock(m, r, up(ridge, -0.64), 1.4, 2.8, 57);
          }
        }
      }
    }
  }
  if (!wild) {
    // A long frontage on each outside street. Fill the island with back-to-back facades.
    for (let u = 0.06; u < p.len - 4;) {
      const v = min(p.len - 0.04, u + 7 + r() * 4),
        z = (u + v) / 2;
      for (let k = 0; k < 4; k++) {
        const alt = k % 2 === 1,
          inner = k >= 2,
          side = (alt ? 1 : -1) * (inner ? -1 : 1);
        const boundary = (q) =>
          inner
            ? alt
              ? forkAt(f, q).outer
              : forkAt(f, q).inner
            : alt
              ? t.width(start + q, p, S)
              : -t.width(start + q, p, -S);
        const space = Math.min(...[u, z, v].map((q) => forkAt(f, q).outer - forkAt(f, q).inner));
        if (inner && space < (alt ? 13 : 7)) continue;
        const setback = p.fans && z < 20 ? 2.7 : (inner ? 1.12 : 1.35) + r() * 0.38;
        function at(q) {
          return P(q, boundary(q) + side * setback, 0, alt);
        }
        const A = at(u),
          B = at(v),
          end = S * side === 1;
        const palette = colors[paint],
          hue = city === 6 ? colors[0] : palette;
        const tint = mul(hue[floor(r() * hue.length)], 1.92);
        if (alt && f.kind === 'court' && z > p.len * 0.41 && z < p.len * 0.59) {
          if (!inner) tree(m, r, at(z), 5.6);
          m.rod(A, up(A, 4.8), 0.18, cream, 6);
          m.rod(up(A, 4.4), up(B, 4.4), 0.28, cream, 5);
        } else
          makeFacade(
            m,
            r,
            paint,
            end ? B : A,
            end ? A : B,
            min(A[1], B[1]) - 0.62,
            7 + floor(3 * r()) * 2.91,
            tint,
            city === 1 ? 6 : 5,
            S * side,
            abs(A[1] - B[1]),
            'pueblo',
            floor(u),
            2,
          );
      }
      u = v;
    }
  }
  if (!wild) {
    for (const alt of [0, 1]) {
      for (let j = f.start + 8; j < f.end - 4; j += 12 + r() * 9) {
        const [l, h] = section(j, alt, true),
          [l2, h2] = section(j + 1.43, alt, true);
        const side = alt ? 1 : -1,
          out = alt ? h : l;
        const A = P(j, out + 0.53 * side, 0.27, alt);
        const height = 4.4 + r() * 0.61;
        const wire = (v) =>
          P(j + 1.43 * v, (1 - v) * (l - 0.75) + v * (h2 + 0.75), height - 0.52 * sin(PI * v), alt);
        m.rod(A, up(A, height + 0.22), 0.081, steel, 6);
        for (let i = 0; i < 7; i++) m.rod(wire(i / 7), wire((i + 1) / 7), 0.014, black, 3);
        const tip = P(j, out - 0.67 * side, height - 0.36, alt);
        m.rod(up(A, height - 0.48), tip, 0.042, steel, 5);
        m.box(tip, 0.4, 0.096, 0.26, p.angle, cream);
        if (j + 4 < f.end && r() > 0.4) {
          const C = section(j + 4, alt, true);
          const x = (alt ? C[1] : C[0]) + side * 0.76;
          tree(m, r, P(j + 4, x, 0.17, alt), 3.65 + r() * 2);
        }
      }
    }
    if (f.kind === 'deck' || city === 6 || f.kind === 'court') {
      // Covered passage through the block with an open arch on each side.
      const from = f.start + f.length * (city === 6 ? 0.32 : 0.61);
      const length = f.kind === 'deck' ? 14 : 8;
      for (let j = 0; j < length; j += 2) {
        const vault = (s, v) => {
          const [l, h] = section(s, 1, true);
          return P(s, (l + h) / 2 + ((h - l) * 0.5 + 0.39) * cos(v), 2.86 + 1.34 * sin(v), true);
        };
        for (let i = 0; i < 8; i++) {
          const a = from + j,
            v = (i * PI) / 8;
          const x = vault(a, v),
            y = vault(a, v + PI / 8);
          m.q(x, y, vault(a + 2, v + PI / 8), vault(a + 2, v), mul(plaster, 0.72), stone, 0.38, 1, 0.71);
          if (j % 4 === 0) m.rod(x, y, 0.12, cream, 4);
        }
        for (let t of [0, PI])
          if (j % 4 === 0) {
            const cap = vault(from + j, t);
            m.rod(up(cap, -2.71), cap, 0.18, plaster, 6);
          }
      }
    }
  }
  for (let u of [f.start, f.end]) {
    const mid = forkAt(f, u).inner + 0.28;
    if (u === f.start) {
      for (let j of [0, 1, 2]) {
        const z = f.start - 5 - 5 * j;
        const width = t.width(start + z, p, S);
        for (let k of [0, 1]) {
          const x = k ? width * 0.7 : -0.61,
            side = k ? 1 : -1;
          const A = P(z + 0.29, x + side * 0.35, 0.062),
            B = P(z - 0.34, x - side * 0.32, 0.062);
          m.rod(A, B, 0.052, k ? safety : cream, 4);
          m.rod(A, P(z - 0.24, x + side * 0.35, 0.063), 0.051, k ? safety : cream, 4);
          m.rod(A, P(z + 0.29, x - side * 0.21, 0.063), 0.051, k ? safety : cream, 4);
        }
      }
    }
    m.box(P(u, mid, 0.65), 0.52, 1.33, 0.49, p.angle, black);
    for (let i = 0; i < 3; i++)
      m.rod(
        P(u - 0.26, mid - 0.23, 0.19 + i * 0.41),
        P(u - 0.26, mid + 0.23, 0.41 + i * 0.41),
        0.058,
        safety,
        5,
      );
  }
  if (p.fans)
    grandstand(
      m,
      t,
      p,
      (s, side, d = 0, h = 0) => P(s - start, side * S * (t.width(s, p, side) + d), h),
      city,
    );
  return m.mesh(material);
}
// A single indexed grid joins the streamed mountain to its skyline. Only
// the strip immediately beyond the current high-detail districts is drawn.
export function massif(t, material) {
  const width = t.radius,
    step = 5,
    n = t.park;
  const xs = [-width - 196, -width - 110, -width - 60, -width - 22];
  for (let x = -width; x < width; x += 5) xs.push(x);
  xs.push(width, width + 22, width + 60, width + 110, width + 196);
  const cols = xs.length,
    rows = (t.end + 360) / step + 1,
    size = cols * rows;
  const pos = new Float32Array(3 * size),
    tint = new Float32Array(3 * size),
    uv = new Float32Array(2 * size);
  const tile = new Uint8Array(size).fill([56, 51, 55, 51, 55][n]),
    idx = new Uint16Array(6 * (cols - 1) * (rows - 1));
  let q = 0;
  for (let j = 0; j < rows; j++) {
    let s = j * step;
    for (let k = 0; k < cols; k++) {
      const v = j * cols + k,
        x = xs[k],
        d = max(0, abs(x) - width),
        side = Math.sign(x);
      let h = t.road(s, null, x) - 0.74;
      if (d)
        h +=
          d * (0.14 + 0.12 * sin(s * 0.027 + side + 3 * n) + 0.06 * sin(s * 0.073 + d * 0.02)) +
          0.31 * d * sin(s * 0.018 + side) -
          6;
      if (s > t.end + 32) h += Math.min(0.32, (s - t.end - 32) * 0.003) * (s - t.end - 32);
      pos[3 * v] = x;
      pos[3 * v + 1] = h;
      pos[3 * v + 2] = -s;
      tint[3 * v] = -2 - n;
      tint[3 * v + 1] = 0.89;
      tint[3 * v + 2] = 1;
      uv[2 * v] = x / 4.7;
      uv[2 * v + 1] = -s / 4.7;
      if (j && k) {
        idx[q++] = v - cols - 1;
        idx[q++] = v - cols;
        idx[q++] = v;
        idx[q++] = v - cols - 1;
        idx[q++] = v;
        idx[q++] = v - 1;
      }
    }
  }
  const g = new T.BufferGeometry();
  for (const [id, data, count] of [
    ['position', pos, 3],
    ['tint', tint, 3],
    ['uv', uv, 2],
    ['tile', tile, 1],
  ])
    g.setAttribute(id, new T.BufferAttribute(data, count));
  g.setIndex(new T.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  g.userData.stride = (cols - 1) * 6;
  g.userData.step = step;
  return new T.Mesh(g, material);
}
// The footing extends to the local talus, even on a concave cross-slope.
// A broken rim and undercut seam give each vertical face its own silhouette.
function outcrop(t, m, r, o, id) {
  const { s, x, h, r: rad } = o,
    y = t.road(s, null, x);
  const n = t.park,
    sides = m.budget ? 6 : 8,
    spin = r() * PI,
    lean = r() * 0.36 - 0.18;
  const shade = [
    [1.7, 1.26, 0.95],
    [1.25, 1.16, 0.97],
    [0.69, 0.62, 0.55],
    [1.28, 1.23, 1.1],
    [1.41, 1.47, 1.58],
  ][n];
  const form =
    n === 0
      ? [
          [0, 1],
          [0.38, 0.92],
          [0.43, 0.78],
          [0.48, 0.86],
          [0.91, 0.69],
          [1, 0.53],
        ]
      : n === 2
        ? [
            [0, 1],
            [0.42, 0.94],
            [0.47, 0.81],
            [0.84, 0.73],
            [1, 0.27],
          ]
        : [
            [0, 1],
            [0.39, 0.95],
            [0.82, 0.66],
            [1, 0.36],
          ];
  const clr = mul(shade, 0.86 + r() * 0.29);
  const rims = form.map(() => []);
  for (let i = 0; i < sides; i++) {
    const theta = spin - (i * 2 * PI) / sides;
    const d = rad * (0.85 + 0.15 * r()),
      dx = cos(theta) * d,
      dz = sin(theta) * d;
    const offset = (n === 0 ? 0.07 : 0.17) * (r() - 0.5) + (0.15 * dx) / rad;
    for (let k = 0; k < form.length; k++) {
      const [z, w] = form[k];
      rims[k].push([
        x + dx * w + lean * z * rad,
        k ? y + h * (z + offset) : min(y - 0.55, t.road(s - dz, null, x + dx) - 0.6) - rad * 0.52,
        dz * w - s,
      ]);
    }
  }
  for (let i = 0; i < sides; i++) {
    let j = (i + 1) % sides;
    for (let k = 1; k < form.length; k++) {
      const l = rims[k - 1],
        u = rims[k];
      const color = k === 2 ? mul(clr, 0.69) : clr;
      m.q(
        l[i],
        l[j],
        u[j],
        u[i],
        color,
        id,
        rad * 0.29,
        (form[k][0] - form[k - 1][0]) * h * 0.27,
        k === 1 ? 0.53 : 0.86,
        i * rad * 0.29,
        -h * form[k][0] * 0.27,
      );
    }
    const top = rims.at(-1),
      O = [x + lean * rad, y + h, -s];
    m.q(top[i], top[j], O, O, clr, id, rad * 0.24, rad * 0.23, 1);
  }
}
function mountain(t, p, material, budget) {
  const m = new Batch(budget),
    n = t.park,
    P = t.pos,
    w = t.radius,
    a = p.start,
    b = p.end;
  const r = random(321 * p.id + 997 * n + 554),
    rockId = [54, 57, 57, 54, 57][n],
    soil = [56, 51, 55, 51, 55][n],
    ink = c(0x20252b);
  const dx = budget ? 2 : 1,
    dy = budget ? 2 : 1;
  const samples = new Set([a, b]);
  for (let s = a; s < b; s += dy) samples.add(s);
  for (let f of p.features)
    for (let j = -f.len; j <= 1; j++) if (f.lip + j > a && f.lip + j < b) samples.add(f.lip + j);
  // A single vertex at each terrain sample, including one-sided edges at
  // abrupt lips. Normal gradients use the ride surface, not faceted quads.
  const marker = [-2 - n, 1, 1],
    levels = [];
  for (const v of [...samples].sort((x, y) => x - y)) {
    levels.push(v);
    if (p.features.some((f) => f.lip === v)) levels.push(v + 0.001);
  }
  const cols = (2 * w) / dx + 1,
    rows = levels.length,
    count = cols * rows;
  const bed = (m.bed = {
    count,
    p: new Float32Array(3 * count),
    c: new Float32Array(3 * count),
    n: new Int8Array(3 * count),
    t: new Uint8Array(count).fill(soil),
    u: new Float32Array(2 * count),
    indices: new Uint32Array(6 * (rows - 1) * (cols - 1)),
  });
  let at = 0;
  for (let i = 0; i < rows; i++) {
    const v = levels[i],
      mask = contour(v, n);
    for (let j = 0; j < cols; j++) {
      const x = -w + j * dx,
        k = i * cols + j,
        d = faceDistance(x, mask);
      bed.p[3 * k] = x;
      bed.p[3 * k + 1] = t.road(v, p, x);
      bed.p[3 * k + 2] = -v;
      bed.c[3 * k] = marker[0];
      bed.c[3 * k + 1] = clamp((d - 1.98) * 0.185 + 0.108 * sin(0.63 * v + x) + 0.105 * cos(0.86 * x));
      // Signed transverse coordinate for sub-metre tyre ruts. Clamp in
      // metres so a transition between distant trails cannot make a new rut.
      const sign =
        abs(x - mask.a) === d
          ? mask.a
          : abs(x - mask.b) === d
            ? mask.b
            : abs(x - mask.c) === d
              ? mask.c
              : abs(x - mask.h) === d
                ? mask.h
                : abs(x - mask.l) === d
                  ? mask.l
                  : abs(x - mask.j) === d
                    ? mask.j
                    : mask.k;
      bed.c[3 * k + 2] = clamp(x - sign, -6, 6);
      bed.u[2 * k] = x / 4.7;
      bed.u[2 * k + 1] = -v / 4.7;
      if (i && j) {
        const a = k - cols - 1;
        bed.indices[at++] = a;
        bed.indices[at++] = a + 1;
        bed.indices[at++] = k;
        bed.indices[at++] = a;
        bed.indices[at++] = k;
        bed.indices[at++] = k - 1;
      }
    }
  }
  for (let i = 0; i < rows; i++) {
    const v = levels[i],
      q = i > 0 && v - levels[i - 1] > 0.01 ? i - 1 : i,
      h = i < rows - 1 && levels[i + 1] - v > 0.01 ? i + 1 : i;
    for (let j = 0; j < cols; j++) {
      const k = i * cols + j,
        mid = 3 * k + 1;
      const ax =
        (bed.p[mid + (j < cols - 1 ? 3 : 0)] - bed.p[mid - (j ? 3 : 0)]) / (dx * (j && j < cols - 1 ? 2 : 1));
      const az =
        (bed.p[3 * (h * cols + j) + 1] - bed.p[3 * (q * cols + j) + 1]) / max(0.001, levels[h] - levels[q]);
      const d = 127 / Math.sqrt(ax * ax + az * az + 1);
      bed.n[mid - 1] = -ax * d;
      bed.n[mid] = d;
      bed.n[mid + 1] = az * d;
    }
  }
  // Distinct volcanic scree, eroded mudstone, terraced meadows, alpine cirques.
  for (let side of [-1, 1]) {
    for (let s = a; s < b; s += 8) {
      let bank = (j, d) =>
        P(
          j,
          side * (w + d),
          d
            ? d * (0.14 + 0.12 * sin(j * 0.027 + side + 3 * n) + 0.06 * sin(j * 0.073 + d * 0.02)) +
                0.31 * d * sin(j * 0.018 + side) -
                6
            : 0,
        );
      for (let d of [0, 22, 60, 110]) {
        const e = d === 0 ? 22 : d === 22 ? 60 : d === 60 ? 110 : 200;
        m.q(
          bank(s, d),
          bank(s, e),
          bank(s + 8, e),
          bank(s + 8, d),
          marker,
          soil,
          (e - d) * 0.14,
          1,
          [1, 1, 1, 1],
        );
      }
    }
  }
  // Near-slope details and visible perimeters.
  for (let side of [-1, 1])
    for (let s = a; s < b; s += 5) {
      const rim = side * (w - 0.6);
      const Q = P(s, rim);
      m.rod(up(Q, -0.11), up(Q, 1.22), 0.05, safety, 4);
      m.rod(up(Q, 0.88), P(s + 5, rim, 0.88), 0.029, cream, 4);
    }
  for (const o of p.localBlocks)
    if (o.s >= a && o.s < b) {
      if (o.kind === 'butte') outcrop(t, m, r, o, rockId);
      if (o.kind === 'pine') evergreen(m, P(o.s, o.x, -0.2), r, o.h * 1.27);
      if (o.kind === 'rock') rock(m, r, P(o.s, o.x, -0.16), o.r, o.h + 0.21, rockId);
    }
  // Scrub follows dry side gullies. Avoidable talus is dressed with
  // small broken shards. Larger rocks use the actual collision set above.
  const rr = random(n * 7681 + p.id * 80409 + 317);
  const grass = n === 1 || n === 3 || (n === 4 && a > 890);
  for (let i = 0; i < (budget ? 132 : 266); i++) {
    let v = a + rr() * (b - a),
      x = (rr() - 0.5) * (2 * w - 2);
    const d = faceDistance(x, contour(v, n));
    if (d < 3.7 || abs(t.cross(v, x)) > 1.16) continue;
    const size = 0.19 + rr() ** 2 * 0.47;
    if (grass || rr() < 0.42) {
      for (let k = 0; k < (budget ? 2 : 4); k++) {
        let u = v + rr() * 1.86,
          z = x + rr() * 1.24;
        plant(
          m,
          P(u, z, -0.083),
          grass ? 60 : 61,
          grass ? size * 1.7 : size,
          size * 2.46,
          rr,
          grass ? 1.165 : 0.782,
        );
      }
    } else {
      const scale = size * 0.45;
      for (let k = 0; k < 3; k++) {
        const s = v + rr() * 1.16,
          z = x + rr() * 1.16,
          A = P(s, z - scale, -0.03),
          B = P(s + 0.9 * scale, z + 0.13 * scale, -0.027),
          C = P(s + 0.18 * scale, z + 1.1 * scale, -0.03),
          D = P(s - scale * 1.21, z + 0.24 * scale, -0.042),
          peak = P(s, z, 0.93 * scale);
        m.q(A, D, C, peak, mul(white, 1.32), rockId, 0.18, 0.18, 0.47);
        m.q(C, B, A, peak, mul(white, 1.28), rockId, 0.18, 0.18, 0.53);
      }
    }
  }
  for (const i of [0, -1, 1, 2, -2, 3, -3]) {
    m.details = true;
    const layer = abs(i) > 1 ? 0.73 : 1;
    for (let j = 0; j < (budget ? 21 : 40) * layer; j++) {
      let s = a + rr() * 40,
        x = path(s, i, n) + (rr() < 0.5 ? 1 : -1) * (0.54 + rr() * 3.62);
      if (p.features.some((f) => abs(f.lip - s) < 17 && abs(x - f.mid) < 6.1)) continue;
      const w = 0.042 + rr() ** 2 * 0.126;
      rock(m, rr, P(s, x, -0.023), w, w * (0.33 + rr() * 0.287), rockId);
    }
    m.details = false;
    const rate = [53, 71, 52, 84, 57][n] * (abs(i) === 3 ? 0.37 : abs(i) === 2 ? 0.76 : 1);
    for (let k = 0; k < rate; k++) {
      const s = a + r() * 40,
        side = r() > 0.5 ? 1 : -1,
        x = path(s, i, n) + side * ((abs(i) > 1 ? 3.7 : 2.16) + r() ** 2 * 8.5);
      if (p.features.some((f) => abs(f.lip - s) < 13 && abs(x - f.mid) < 6)) continue;
      const size = 0.14 + r() * 0.74;
      m.details = true;
      if ((n === 1 || n === 3 || (n === 4 && s > 915)) && k % 3) {
        plant(m, P(s, x), k % 2 ? 60 : 61, size, size * 1.62, r, 1.15);
        if (k % 4 === 1) plant(m, P(s + 0.28, x + 0.23), 60, size * 0.59, size * 1.17, r, 0.83);
      } else if (k % 2 === 0) rock(m, r, P(s, x, -0.04), size * 0.54, size * 0.34, rockId);
      m.details = false;
    }
    if (abs(i) === 3) continue;
    for (let s = a + 6; s < b; s += 18) {
      if (abs(i) > 1 && abs(path(s, i, n)) < 22) continue;
      const side = (floor(s / 13) + i) % 2 ? 1 : -1,
        x = path(s, i, n) + side * (abs(i) > 1 ? 5.2 : 3.77);
      if (p.features.some((f) => abs(f.lip - s) < 14 && abs(x - f.mid) < 7)) continue;
      const flag = [c(0x5dc38b), c(0x459bd8), safety][difficulty(i, 3 * n + band(s, n))];
      if (a === 0 || s % 120 < 40) {
        m.rod(P(s, x, -0.13), P(s, x, 0.78), 0.029, ink, 4);
        m.q(P(s, x, 0.45), P(s, x + side * 0.36, 0.48), P(s, x + side * 0.36, 0.71), P(s, x, 0.78), flag);
      }
    }
  }
  for (const f of p.features)
    if (a <= f.lip && f.lip < b) {
      for (let side of [-1, 1]) {
        if (f.timber && side === 1) {
          for (let z = f.lip - f.len; z < f.lip; z += 0.5) {
            const at = (s, factor) => P(s, path(s, f.trail, n) + factor * 1.85, 0.052);
            const A = at(z, -1),
              B = at(z, 1),
              C = at(z + 0.5, 1),
              D = at(z + 0.5, -1);
            m.q(A, B, C, D, mul(white, 1.13 + r() * 0.23), 3, 1.49, 0.21, 0.87, 0, -z * 0.42);
            m.rod(A, B, 0.022, c(0x473930), 3);
            for (let j of [-1, 1]) {
              const pin = at(z + 0.134, j * 0.92);
              m.rod(pin, up(pin, 0.014), 0.029, steel, 6, 0.009);
              const end = at(z + 0.5, j);
              m.q(up(at(z, j), -0.22), up(end, -0.22), end, at(z, j), mul(white, 0.93), 3, 0.33, 0.12, 0.48);
              if (z % 2 === 0) woody(m, up(at(z, j), -0.497), at(z, j), 0.08, 0.065);
            }
            for (let x of [-1, 1]) m.rod(at(z, x), at(z + 0.5, x), 0.061, c(0xbd8151), 4);
          }
        }
        if (f.gap && side === 1) {
          const at = f.lip + f.gap;
          for (let j of [-1, 1]) {
            const q = P(at, path(at, f.trail, n) + j * 2.7, 0.04);
            m.rod(up(q, -0.3), up(q, 1.61), 0.07, ink, 6);
            m.rod(up(q, 1.01), up(q, 1.63), 0.081, safety, 5);
          }
        }
        const x = f.mid + side * f.w * 0.48;
        for (let j = 0; j < 2; j++) {
          let s = f.lip - 0.6 - j * 1.2;
          m.rod(P(s, x, -0.07), P(s, x, 0.69), 0.031, ink, 5);
          m.rod(P(s, x, 0.46), P(s, x, 0.72), 0.044, safety, 4);
        }
        const A = P(f.lip - 0.12, x, 0.027),
          B = P(f.lip - 0.12, x - side * 0.59, 0.03);
        m.rod(A, B, 0.039, cream, 4);
      }
    }
  if (!a || b === t.end) {
    const s = a ? b - 2 : 5;
    if (p.fans) grandstand(m, t, p, (v, side, o = 0, h = 0) => P(v, side * (16 + o), h), t.city);
    const Y = P(s, 0)[1] + 4.38,
      at = (x, y = 0) => [x, Y + y, -s];
    for (let f of [-1, 1]) m.rod(P(s, f * 9, -0.5), at(f * 9), 0.27, ink, 5);
    m.box(at(0), 18.5, 1.46, 0.53, 0, ink);
    m.q(
      [-4, Y - 0.63, 0.32 - s],
      [4, Y - 0.63, 0.32 - s],
      [4, Y + 0.63, 0.32 - s],
      [-4, Y + 0.63, 0.32 - s],
      white,
      a ? 23 : 27,
    );
    if (a) m.q(P(b, -w), P(b, w), P(b + 40, w), P(b + 40, -w), marker, soil, 65, 8, [1, 1, 1, 1]);
    else m.q(P(-16, -w), P(-16, w), P(0, w), P(0, -w), marker, soil, 65, 4, [1, 1, 1, 1]);
  }
  return m.mesh(material);
}
const exposedSlope = (s) => s === 'ridge' || s === 'meadow';
function vault(m, p, P, W) {
  const R = (s, j) => P(s, (W(s) + 0.27) * cos((j * PI) / 10), 2.54 + sin((j * PI) / 10) * 2.34);
  for (let i = 0; i < p.len; i += 3) {
    const a = p.start + i,
      b = min(a + 3, p.end);
    for (let j = 0; j < 10; j++) {
      const A = R(a, j),
        B = R(a, j + 1);
      m.q(A, B, R(b, j + 1), R(b, j), mul(plaster, 0.47), 7, 0.38, (b - a) * 0.36, 0.72);
      if (i % 9 === 0) m.rod(A, B, 0.117, c(0x726458), 5);
    }
    for (let f of [-1, 1]) {
      const wall = (s) => P(s, f * (W(s) + 0.26), 0);
      face(m, wall(a), wall(b), -1, 2.6, mul(plaster, 0.45), 7, 1, 1);
      if (i % 9 === 0) {
        m.rod(wall(a), up(wall(a), 2.58), 0.115, c(0x726458), 5);
        m.box(P(a, f * W(a), 2.28), 0.18, 0.28, 0.72, p.angle + p.k * i, [2.4, 1.64, 0.75]);
      }
    }
  }
}
function neighbourhood(m, t, p, P, edge, r) {
  if (p.type === 'ramp' || p.style === 'tunnel') return;
  const city = t.city,
    terrace = ['roof', 'vista', 'rail', 'garden'].includes(p.style);
  if (!p.turn && (terrace || p.type === 'steps')) {
    for (let f of [-1, 1])
      for (let s = p.start + 3; s < p.end; s += 6 + r() * 4) {
        for (let i = 0; i < (m.budget ? 2 : 4); i++) {
          const offset = 13 + i * 10 + r() * 3,
            H = (terrace ? -3 : 1) + r() * 7 - i * 1.86,
            A = edge(s, f, offset, H),
            B = edge(s + 7.5, f, offset, H),
            col = mul(pickLocal(colors[city === 6 ? 0 : city], r), 1.91);
          const a = t.dir(s),
            F = [sin(a), 0, -cos(a)],
            R = [cos(a), 0, sin(a)];
          const base = add(A, mul(R, f * 3.34));
          m.box(up(base, -10), 7, 20, 7.9, a, col, city === 1 ? 6 : 5);
          m.box(base, 7.35, 0.26, 8.17, a, [1, 2, 3, 5].includes(city) ? c(0xae6141) : c(0x929292), 3);
          const block = (x, y, z) => add(add(up(base, y), mul(F, z)), mul(R, x));
          const detail = random(floor(s * 41831 + f * 903 + i));
          for (let k = 0; k < (m.budget ? 1 : 3); k++) {
            for (let j = -2; j <= 2; j += 2) {
              const y = -2.45 - k * 2.905;
              const glass = mul(white, 0.63 + detail() * 0.84);
              m.q(
                block(j - 0.575, y, -3.963),
                block(j + 0.575, y, -3.963),
                block(j + 0.575, y + 1.34, -3.963),
                block(j - 0.575, y + 1.34, -3.963),
                glass,
                detail() < 0.54 ? 17 : 18,
              );
              if (k > 0)
                m.q(
                  block(-f * 3.515, y, j - 0.59),
                  block(-f * 3.515, y, j + 0.59),
                  block(-f * 3.515, y + 1.32, j + 0.59),
                  block(-f * 3.515, y + 1.32, j - 0.59),
                  glass,
                  17,
                );
            }
          }
          if (detail() > 0.55) {
            m.box(block(1.77, 0.515, 1.09), 1.4, 1.04, 1.51, a, mul(col, 0.861), 5);
            m.box(block(1.77, 1.09, 1.09), 1.58, 0.137, 1.75, a, steel);
            m.rod(block(1.4, 1.09, 0.9), block(1.4, 3.07, 0.9), 0.031, steel);
            m.rod(block(0.59, 2.92, 0.9), block(2.2, 2.92, 0.9), 0.024, steel);
          }
          if (i < 2)
            for (let j = -2; j <= 2; j += 2)
              m.box(add(add(up(base, -1.53), mul(F, j)), mul(R, -f * 3.53)), 0.12, 1.33, 1.1, a, c(0x435157));
        }
      }
  }
  if (p.style === 'roof')
    for (let side of [-1, 1]) {
      for (let s = p.start + (p.void || 0) + 1; s < p.end; s += 4.4) {
        const pt = edge(s, side, 1.65, -2.33);
        m.box(pt, 3.24, 4.04, 4.76, t.dir(s), city === 1 ? mul(plaster, 0.91) : plaster, city === 1 ? 6 : 5);
        for (let j = 0; j < 6; j++) {
          const v = s + j * 0.47;
          m.q(
            edge(v, side, 0.22, -0.26),
            edge(v + 0.49, side, 0.22, -0.26),
            edge(v + 0.49, side, 2.91, -1.02),
            edge(v, side, 2.91, -1.02),
            j % 2 ? cream : city === 5 ? c(0x08797f) : c(0xca4527),
          );
        }
      }
    }
  if (!p.turn && ['alley', 'pueblo', 'caruggi'].includes(p.style) && p.len > 22) {
    let s = p.start + 10 + r() * (p.len - 19);
    const line = (u) => P(s + 0.66 * u, (u - 0.5) * t.width(s) * 2.72, 5.59 - 0.78 * sin(PI * u));
    for (let k = 0; k < 12; k++) {
      const a = line(k / 12),
        b = line((k + 1) / 12);
      m.rod(a, b, 0.018, steel, 4);
      if (k % 4 !== 1) {
        const h = -0.31 - 0.4 * r();
        m.q(a, b, up(b, h - 0.07), up(a, h), pickLocal([cream, c(0x387395), c(0xb7472c), c(0xfbd784)], r));
      }
    }
  }
}
function woodland(m, t, p, P, edge, r) {
  const forest = ['cloud', 'pine'].includes(p.style),
    meadow = exposedSlope(p.style),
    terrain = t.city;
  if (p.type === 'ramp' || p.style === 'bridge' || p.style === 'arena') return;
  const wet = p.type === 'mud',
    rocky = p.type === 'rock' || p.type === 'gravel';
  for (let side of [-1, 1]) {
    for (let s = p.start + (p.void || 0) + 0.38; s < p.end - 0.6; s += 1.36 + r() * 0.9) {
      let w = t.width(s, p);
      if (forest && r() < 0.62) {
        const h = terrain === 8 ? 21 : 13 + r() * 6,
          x = r() * 8 + 5;
        const Q = edge(s, side, x, -1.1);
        plant(m, Q, terrain === 8 ? 44 : r() > 0.5 ? 58 : 59, h, h * 0.44, r, 0.76 + r() * 0.28);
        if (terrain === 8) m.rod(Q, add(Q, [0.47, h * 0.86, 0.52]), 0.28, c(0x9a8e7e), 6, 0.091);
      }
      if (meadow && terrain === 9 && side === 1 && r() < 0.31)
        rock(m, r, edge(s, side, 2.39, -0.27), 1.36, 1.52, 57);
      m.details = true;
      for (let j = 0; j < (m.budget ? 2 : 5); j++) {
        let u = s + 0.39 * r(),
          x = -0.18 + r() * 0.66,
          o = edge(u, side, x, -0.035);
        const h = 0.15 + r() * (wet ? 0.55 : 0.36);
        plant(m, o, wet && r() < 0.37 ? 61 : 60, h, h * (1.2 + r()), r, meadow ? 1.47 : 1.08);
      }
      if (rocky || wet) {
        for (let j = 0; j < (m.budget ? 1 : 3); j++) {
          let x = r() ** 2 * w * 0.9,
            sz = 0.044 + r() ** 2 * (rocky ? 0.17 : 0.096);
          const pt = edge(s + r() * 0.51, side, -x, -0.008);
          rock(m, r, pt, sz, sz * (0.32 + 0.43 * r()), rocky ? 57 : 52);
        }
      }
      m.details = false;
    }
  }
}
