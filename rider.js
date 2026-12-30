// Per-ride component wear. Quantities are fractional loss, independent of garage tuning.
const sat = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
  tau = 2 * Math.PI;
export const parts = ['Rim', 'Tyre', 'Fork', 'Bars', 'Brake', 'Chain'];
export const fresh = () => [0, 0, 0, 0, 0, 0];
export function damage(b, opt, reason, impact, angle) {
  if (!opt.damage || reason === 'Reset') return;
  const low = /traction|lean|Wall|divider/.test(reason),
    nose = /Front|hop|Short/.test(reason);
  const speed = b.v,
    intensity = reason
      ? sat(
          0.055 + (speed - 3) * 0.024 + Math.abs(angle) * 0.125 + Math.max(0, impact - 4) * 0.034,
          0.027,
          0.63,
        )
      : sat((impact - 7.18) * 0.03, 0, 0.105);
  if (!intensity) return;
  const mix = low
    ? [0.41, 0.21, 0.08, 0.6, 0.39, 0.25]
    : nose
      ? [0.86, 0.48, 0.67, 0.23, 0.18, 0.14]
      : [0.58, 0.62, 0.89, 0.1, 0.14, 0.38];
  for (let i = 0; i < 6; i++) b.wear[i] = sat(b.wear[i] + mix[i] * intensity * (opt.damage === 2 ? 1.64 : 1));
  if (low) b.bend = Math.sign(b.lean || b.x || angle || 1);
}
export const trickList = ['Left whip', 'Right whip', 'Tabletop', 'Backflip', 'Frontflip', '360'];
export const keys = ['J', 'L', 'I', 'K', 'U', 'O'];
export const signs = ['Swipe left', 'Swipe right', 'Diagonal', 'Swipe down', 'Swipe up', 'Draw a circle'];
export function gesture(points) {
  if (points.length < 2) return null;
  let len = 0,
    turn = 0,
    last;
  for (let i = 1; i < points.length; i++) {
    let x = points[i][0] - points[i - 1][0],
      y = points[i][1] - points[i - 1][1];
    if (Math.hypot(x, y) < 2) continue;
    len += Math.hypot(x, y);
    let a = Math.atan2(y, x);
    if (last !== undefined) turn += Math.atan2(Math.sin(a - last), Math.cos(a - last));
    last = a;
  }
  if (len < 26) return null;
  const [x, y] = points[0],
    end = points.at(-1),
    dx = end[0] - x,
    dy = end[1] - y;
  let dir = Math.sign(dx) || 1;
  if (len > 103 && Math.abs(turn) > 4.06 && Math.hypot(dx, dy) < len * 0.39)
    return { id: 5, side: Math.sign(turn), strength: sat(len / 232, 0.88, 1.13) };
  if (Math.hypot(dx, dy) < 26) return null;
  let id =
    Math.abs(dx) < Math.abs(dy) * 0.5
      ? dy > 0
        ? 3
        : 4
      : Math.abs(dy) < Math.abs(dx) * 0.5
        ? dx > 0
          ? 1
          : 0
        : 2;
  return { id, side: dir, strength: sat(0.78 + len / 422, 0.875, 1.16) };
}
export function flight() {
  return {
    flip: 0,
    twist: 0,
    whip: 0,
    table: 0,
    fw: 0,
    tw: 0,
    ww: 0,
    rw: 0,
    ft: 0,
    tt: 0,
    delay: 0,
    moves: [],
    peakWhip: 0,
    peakRoll: 0,
    held: 0,
    pose: -1,
  };
}
export function toss(b, u, h, opt) {
  let t = u.trick;
  b.delay = Math.max(0, b.delay - h);
  if (t && opt.tricks && b.delay <= 0 && b.v > 3.4 && b.moves.length < 4) {
    let i = t.id,
      k = t.strength || 1;
    if ((i === 3 && b.ft < 0) || (i === 4 && b.ft > 0) || (i === 5 && b.tt * (t.side || 1) < 0)) i = -1;
    if ((i === 5 && b.fw && Math.abs(b.fw) > 3.5) || (i >= 3 && i <= 4 && Math.abs(b.tw) > 3.5)) i = -1;
    if (i < 0) {
      b.delay = 0.063;
    } else {
      if (i === 0 || i === 1) b.ww += (i ? 1 : -1) * 8.6 * k;
      if (i === 2) b.rw += 10.5 * k * (t.side || 1);
      if (i === 3 || i === 4) {
        let dir = i === 3 ? 1 : -1;
        b.fw = dir * 9.15 * k;
        b.ft += dir * tau;
      }
      if (i === 5) {
        let dir = t.side || 1;
        b.tw = dir * 9.66 * k;
        b.tt += dir * tau;
      }
      b.delay = 0.095;
      if (i < 3) b.pose = i;
      b.moves = [...b.moves, i];
    }
  }
  if (!b.moves.length) return;
  // Relative bike angles use damped spring return. Full rotations use angular
  // momentum and a finite extension torque only as the next revolution approaches.
  for (let [axis, w] of [
    ['whip', 'ww'],
    ['table', 'rw'],
  ]) {
    const grip = u.hold,
      bank = axis === 'table';
    const active = opt.tricks && grip && grip.id === b.pose && (grip.id === 2) === bank && !b.crashed;
    let target = 0;
    if (active) {
      target = (grip.id === 0 ? -1 : grip.side || 1) * ((bank ? 0.8 : 0.63) + 0.5 * (grip.extension ?? 0.6));
      if (Math.abs(b[axis]) > 0.48) b.held += h;
    }
    // Low-amplitude flicks need room to arc before damping takes over.
    // A sustained pose stores more energy and needs a firmer recovery.
    const stiffness = active ? 184 : b.held > 0 ? 139 : 126;
    const damping = active ? 23 : b.held > 0 ? 15 : 12.3;
    b[w] += h * (stiffness * (target - b[axis]) - damping * b[w]);
    b[axis] += h * b[w];
  }
  b.peakWhip = Math.max(b.peakWhip, Math.abs(b.whip));
  b.peakRoll = Math.max(b.peakRoll, Math.abs(b.table));
  const tuck = 1 + 0.188 * b.manual - 0.27 * b.brake;
  for (let [axis, w, goal] of [
    ['flip', 'fw', 'ft'],
    ['twist', 'tw', 'tt'],
  ]) {
    if (!b[w]) continue;
    const d = (b[goal] - b[axis]) * Math.sign(b[w]);
    const rate = b[w] * tuck;
    // Holding a deep tuck past the spot for extension costs real stopping distance.
    let stop = Math.min(0.873, (rate * rate) / (2 * (71 - 24 * b.manual)));
    if (d < stop + 0.085)
      b[w] -= Math.sign(b[w]) * Math.min(Math.abs(b[w]), (h * (71 - 24 * b.manual)) / tuck);
    b[axis] += h * b[w] * tuck;
  }
}
export function judge(b, opt, air, impact, offset) {
  if (!b.moves.length) return;
  const a = Math.abs,
    tilt = b.lean + b.table,
    yaw = b.angle - b.vel + b.whip,
    ft = b.flip - b.ft,
    tt = b.twist - b.tt;
  const margin = [1.19, 1, 0.82][opt.level];
  if (
    a(ft) > 0.55 * margin ||
    a(tt) > 0.47 * margin ||
    a(b.fw) + a(b.tw) > 5.9 * margin ||
    a(offset + ft) > 0.82 * margin
  ) {
    return (ft * b.ft + tt * b.tt > 0 ? 'Over' : 'Under') + '-rotated';
  }
  if (a(yaw + tt) > 0.405 * margin || a(tilt) > 0.465 * margin || a(b.rw) + a(b.ww) > 4.4 * margin)
    return 'Off-axis landing';
  if ((b.moves.some((i) => i < 2) && b.peakWhip < 0.3) || (b.moves.includes(2) && b.peakRoll < 0.385))
    return 'Late trick';
  let difficulty = b.moves.reduce((s, i) => s + [65, 65, 85, 185, 205, 175][i], 0);
  const quality = sat(
    1 - 0.32 * a(yaw + tt) - 0.3 * a(tilt) - 0.19 * a(offset + ft) - 0.026 * impact,
    0.42,
    1,
  );
  b.landedTrick = {
    name: b.moves.map((i) => trickList[i]).join(' + '),
    points: Math.round(
      (difficulty + Math.min(125, b.held * 81)) *
        (1 + 0.19 * (new Set(b.moves).size - 1)) *
        (0.68 + air * 0.42) *
        quality,
    ),
    quality,
  };
  b.pitch += ft;
  b.lean += b.table;
  b.angle += tt + b.whip * 0.23;
}
