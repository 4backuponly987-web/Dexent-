const { sin, cos, PI, abs, min, max } = Math;
const sat = (t) => min(1, max(0, t));
export function ease(t) {
  t = sat(t);
  return t * t * (3 - 2 * t);
}
// A branch has independent surfaces, cross-section and vertical profile.
// Heights on both sides meet with zero relative grade at the junctions.
// The two streets wrap opposite sides of their common block. One may
// switch back twice. Both end tangential to the wide entry and exit.
export function mainX(p, u) {
  const f = p.fork,
    k = (u - f.start) / f.length;
  if (k <= 0 || k >= 1) return 0;
  const sweep = f.bend < 0 ? 2 : 1;
  const bow = Math.abs(f.bend) * sin(PI * k * sweep) ** 2;
  return -f.side * bow * (1 + f.offset * sin(2 * PI * k));
}
export function forkAt(f, u) {
  const k = sat((u - f.start) / f.length),
    wave = sin(k * PI) ** 2;
  const arch =
    f.kind === 'booter' || f.kind === 'drop'
      ? f.arc * ease(k / 0.41) * ease((1 - k) / 0.34)
      : f.arc * wave * (1 + f.curl * sin(2 * PI * k));
  const bend = abs(f.bend) * sin((f.bend < 0 ? 2 : 1) * PI * k) ** 2 * (1 + f.offset * sin(2 * PI * k));
  const inner = f.wall + wave * (f.plaza ? 1.42 : 0.16) - bend,
    outer = f.wall + 0.58 + arch;
  const w = f.half + wave * (f.kind === 'court' ? 2.5 : 0.18);
  return { inner, outer, edge: outer + 2 * w, mid: outer + w, k };
}
export function routeX(p, u) {
  const f = p.fork;
  return f.side * forkAt(f, u).mid * ease(u / f.start) * ease((p.len - u) / (p.len - f.end));
}
export function span(p, u, w) {
  if (!p.fork) return w;
  let f = p.fork,
    a = forkAt(f, u);
  let blend = ease((u - 1.5) / (f.start - 1.5)) * ease((p.len - u - 1) / (p.len - f.end - 1));
  return w + (a.edge - w) * blend;
}
export function limit(t, s, side) {
  let p = t.at(s);
  return t.width(s, p, p.fork ? side : 0);
}
export function forkLift(f, u) {
  const d = u - f.start,
    L = f.length;
  if (d <= 0 || d >= L) return 0;
  const k = d / L;
  let bell = sin(k * PI) ** 2;
  switch (f.kind) {
    case 'steps':
      return L * 0.059 * (k < 0.32 ? k / 0.32 : k < 0.71 ? 1 - (k - 0.32) / 0.39 : 0);
    case 'court':
      return -L * 0.033 * bell + 0.38 * bell * sin(4 * k * PI);
    case 'deck':
      return L * 0.034 * bell;
    case 'drop':
      return L * 0.025 * bell + (k < 0.48 ? 1.65 * ease((k - 0.31) / 0.16) : 0);
    case 'booter':
      return L * 0.024 * bell + (k < 0.45 ? 1.85 * sat(1 + (d - L * 0.45) / 8) ** 2 : 0);
    case 'pump':
      return bell * (1.8 + 1.1 * sin(6 * k * PI));
    case 'roots':
      return bell * (-3.6 + 0.3 * sin(11 * k * PI) + 0.11 * sin(27 * k * PI));
    default:
      return bell * (-2.6 + 0.44 * sin(5 * k * PI));
  }
}
export function branch(p, u, x) {
  const f = p.fork;
  if (!f || u < f.start || u > f.end) return false;
  const a = forkAt(f, u);
  return x * f.side > (a.inner + a.outer) * 0.5;
}
export function kick(p, u, x) {
  const a = p.hit;
  return a && u >= a.lip - a.len && u <= a.lip ? ease((x * a.side - a.inner) / 0.48) : 0;
}
export function baseLift(p, u) {
  let k = u / p.len;
  if (p.catchBank) return p.catchBank * sin(PI * sat(k)) ** 2;
  if (p.shelf)
    return (p.g * (Math.min(p.shelf, Math.max(0, u - p.shelfAt)) - p.shelf * k) * p.len) / (p.len - p.shelf);
  if (p.bow) return p.bow * sin(PI * k) ** 2;
  if (p.swell) return p.swell * sin(PI * k * 2) ** 2;
  return 0;
}
export function lift(p, u, x) {
  let y = 0;
  if (p.fork && !branch(p, u, x)) {
    const f = p.fork,
      k = sat((u - f.start) / f.length);
    y = f.amplitude * sin(PI * k) ** 2 * (1 + 0.22 * sin(k * 4 * PI));
  }
  if (p.bank) y = p.bank * x * sin((PI * u) / p.len) ** 2;
  if (p.hit) y += kick(p, u, x) * p.hit.rise * sat(1 + (u - p.hit.lip) / p.hit.len) ** p.hit.exp;
  if (p.fork && branch(p, u, x)) y += forkLift(p.fork, u);
  return y;
}
export function groundType(p, s, x) {
  let u = s - p.start;
  if (kick(p, u, x) > 0.1) return p.hit.type;
  let f = p.fork;
  if (f && u > f.start && u < f.end) {
    if (!branch(p, u, x)) return p.type;
    if (f.kind === 'steps' && (u - f.start) / f.length > 0.32 && (u - f.start) / f.length < 0.71)
      return 'steps';
    if (f.kind === 'court') return 'stone';
    return f.kind === 'deck' || f.kind === 'booter'
      ? 'deck'
      : f.kind === 'roots'
        ? 'rock'
        : p.wild
          ? 'dirt'
          : 'street';
  }
  return p.skin || p.type;
}
export function boost(p, u, x) {
  const f = p.fork;
  if (p.hit && u < p.hit.lip) return p.hit.lip;
  if (f && (f.kind === 'drop' || f.kind === 'booter') && branch(p, u, x))
    return f.start + f.length * (f.kind === 'drop' ? 0.48 : 0.45);
  return -1;
}
export function lane(t, s, x) {
  const p = t.at(s),
    u = s - p.start,
    f = p.fork;
  let lo = -t.width(s, p, -1),
    hi = t.width(s, p, 1);
  if (f && u >= f.start - 0.3 && u < f.end + 0.31) {
    const a = forkAt(f, u);
    if (x * f.side < (a.inner + a.outer) / 2) {
      if (f.side > 0) hi = a.inner;
      else lo = -a.inner;
    } else if (f.side > 0) lo = a.outer;
    else hi = -a.outer;
  }
  return [lo, hi];
}
export function setPieces(t, city) {
  t.city = city;
  t.forks = t.list.filter((p) => p.fork);
  t.hits = t.list.filter((p) => p.hit);
  // Spectator zones are shared by the mesh builder and the acoustic model.
  for (const p of t.list) {
    let crowd =
      p.id === t.list.length - 1
        ? 3
        : p.id === 0
          ? 2
          : p.type === 'ramp' || p.style === 'bridge'
            ? 0
            : (p.style === 'market' && !p.fork) || (t.list[p.id - 1]?.type === 'ramp' && !p.fork)
              ? 2
              : p.fork ||
                  p.section ||
                  (p.type === 'steps' && p.len > 23) ||
                  Math.abs(p.turn) > 68 ||
                  t.list[p.id + 1]?.type === 'ramp'
                ? 1
                : 0;
    p.crowd = crowd;
    if (!crowd) continue;
    let side = p.k ? -Math.sign(p.k) : p.id % 2 ? 1 : -1;
    let start = p.start + (p.void || 0) + 1.1;
    let stop = p.end - 1;
    if (crowd === 1) {
      if (p.fork || p.section) stop = start + min(14, p.len - 3);
      else start = max(start, stop - 17);
    }
    if (crowd === 2) stop = min(stop, start + (p.id ? 28 : 17));
    p.fans = { start, stop, side, both: crowd > 1 || p.type === 'steps' || p.style === 'market' };
  }
  t.stands = t.list.filter((p) => p.fans);
  return t;
}
export function audience(t, s, x) {
  let vol = 0,
    pan = 0;
  for (let p of t.stands) {
    let f = p.fans,
      d = Math.max(f.start - s, 0, s - f.stop);
    if (d > 34) continue;
    const radius = t.open ? 16 : t.width(Math.max(f.start, Math.min(f.stop, s)), p);
    const side = f.both ? Math.sign(x) : f.side;
    d = Math.hypot(d, Math.max(0, Math.abs(x - radius * side) - 2.6));
    let db = (p.crowd === 3 ? 1 : p.crowd === 2 ? 0.78 : 0.51) * (1 - ease(d / 34)) ** 2;
    pan += (f.both ? -x * 0.18 : f.side * 0.64) * db;
    vol += db;
  }
  return [sat(vol), Math.max(-0.86, Math.min(0.86, pan / (vol || 1)))];
}
