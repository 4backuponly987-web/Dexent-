import { baseLift, mainX, span, lift, lane, kick, boost, branch, groundType, forkAt } from './lines.js';
import { fresh, flight, toss, judge, damage } from './rider.js';
// Metres, seconds, radians. Positive travel is along the street, x is to the right.
// Street coordinates are a change of basis only. The rider owns an absolute heading.
export const dt = 1 / 120,
  G = 9.81,
  PI = Math.PI;
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
  lerp = (a, b, t) => a + (b - a) * t;
export const follow = (a, b, k, h = dt) => lerp(a, b, 1 - Math.exp(-k * h));
export const smooth = (x) => x * x * (3 - 2 * x);
const sin = Math.sin,
  cos = Math.cos,
  abs = Math.abs,
  min = Math.min,
  max = Math.max,
  atan = Math.atan;
export const bikes = [
  {
    name: 'Vector DH',
    type: 'Downhill',
    mass: 17.2,
    base: 1.28,
    travel: 0.203,
    turn: 1,
    roll: 0.016,
    grip: 1.01,
    stop: 755,
    pump: 1,
    desc: 'Long wheelbase and deep travel for rough, fast descents.',
  },
  {
    name: 'Sierra EN',
    type: 'Enduro',
    mass: 14.6,
    base: 1.205,
    travel: 0.166,
    turn: 1.14,
    roll: 0.012,
    grip: 0.97,
    stop: 704,
    pump: 1.08,
    desc: 'Quick steering and efficient pedalling. Less room for hard landings.',
  },
  {
    name: 'Atlas FR',
    type: 'Freeride',
    mass: 18.4,
    base: 1.235,
    travel: 0.19,
    turn: 1.07,
    roll: 0.022,
    grip: 1.05,
    stop: 795,
    pump: 1.22,
    desc: 'A grippy, playful setup for hops, manuals and big drops.',
  },
];
export const setups = () =>
  bikes.map((b, i) => ({
    spring: 1,
    rebound: 1,
    tyre: 1,
    brake: 1,
    weight: b.mass,
    paint: ['#ff5914', '#1fd8bc', '#f1c431'][i],
    grips: '#24272b',
    rim: 0,
  }));
// Historical frames remain as a data reference for V1–3 recordings and tests.
// New rides always use the single personal build, independent of event.
export const personal = (old = {}, id = 0) => ({
  ...setups()[0],
  bars: '#24272b',
  saddle: '#24272b',
  pedals: '#ff5914',
  decal: 1,
  reach: Math.round((bikes[id]?.base || 1.28) * 1000),
  travel: Math.round((bikes[id]?.travel || 0.203) * 1000),
  pressure: 25,
  ...old,
});
export const modes = ['Assisted', 'Realistic', 'Simulation'];
export const handling = [
  'Extra grip, stronger slip damping, softer impacts and optional heading correction on straights.',
  'Natural lean recovery and light slip damping. Steering is entirely yours.',
  'Slower slip recovery, stricter lean and landing limits. No heading correction.',
];
export const defaults = {
  bike: 0,
  level: 1,
  sense: 1,
  dead: 3,
  invert: 0,
  assist: 0.5,
  braking: 1,
  shake: 0.65,
  fov: 78,
  units: 0,
  quality: 0,
  volume: 0.65,
  steer: 0,
  tricks: 1,
  damage: 1,
  highlights: 1,
  cues: 1,
  shadow: 1,
};
export function wetness(k, time) {
  if (k === 4) return 0.5 + 0.49 * sin(time * 0.073 - 1.6);
  return [0, 0.12, 0.93, 0.29][k] || 0;
}
const loss = {
  deck: 0.33,
  stone: 0.29,
  mud: 0.31,
  rock: 0.235,
  street: 0.19,
  concrete: 0.17,
  steps: 0.25,
  gravel: 0.13,
  dirt: 0.18,
  dust: 0.12,
  ramp: 0.24,
};
const info = {
  concrete: [0.94, 1],
  street: [1.05, 0.8],
  stone: [0.83, 1.5],
  steps: [0.83, 2.9],
  deck: [0.9, 1.25],
  dirt: [0.87, 1.45],
  gravel: [0.76, 1.63],
  rock: [0.8, 2.12],
  mud: [0.72, 2.08],
  dust: [0.73, 1.75],
  ramp: [0.96, 1.15],
};
export function trackModel(list) {
  let end = 0,
    x = 0,
    y = 0,
    z = 0,
    angle = 0,
    w = list[0].w;
  const points = [],
    marks = [],
    turns = [],
    sections = [],
    blocks = [],
    jumps = [];
  let cp = 0;
  for (const [i, part] of list.entries()) {
    const p = {
      type: 'concrete',
      turn: 0,
      g: 0.11,
      style: 'street',
      ...part,
      start: end,
      y,
      angle,
      from: w,
      id: i,
    };
    if (!info[p.type] || !Number.isInteger(p.len) || p.len <= 0 || !Number.isFinite(p.turn + p.w + p.g))
      throw Error('Invalid course segment ' + i);
    if (p.section) sections.push({ s: end, name: p.section });
    let l = p.len;
    if (p.type === 'steps') {
      p.tread = l / Math.round(l / (p.spacing || 0.405));
      p.rise = p.g * p.tread;
    }
    p.k = (p.turn * Math.PI) / 180 / l;
    if (p.turn) turns.push(p);
    if (p.type === 'ramp') jumps.push(p);
    if (!p.void && !p.turn && !['steps', 'ramp'].includes(p.type) && (end - cp >= 56 || p.section || !end)) {
      marks.push(end);
      cp = end;
    }
    if (p.obstacle) {
      const [d, lateral, radius, height, kind] = p.obstacle;
      blocks.push({ s: end + d, x: lateral, r: radius, h: height, kind });
    }
    p.end = end += l;
    p.delta = p.g * l + (p.drop || 0);
    w = p.w;
    points.push(p);
    if (p.k) {
      x += (cos(angle) - cos(angle + p.k * l)) / p.k;
      z += (sin(angle) - sin(angle + p.k * l)) / p.k;
    } else {
      x += l * sin(angle);
      z -= l * cos(angle);
    }
    angle += p.k * l;
    y -= p.delta;
  }
  let X = 0,
    Z = 0;
  const table = [];
  for (let p of points) {
    p.X = X;
    p.Z = Z;
    for (let i = p.start; i < p.end; i++) table.push(p);
    let a = p.angle,
      b = a + p.k * p.len;
    X += p.k ? (cos(a) - cos(b)) / p.k : p.len * sin(a);
    Z += p.k ? (sin(a) - sin(b)) / p.k : -p.len * cos(a);
    p.widthIn = min(p.len, max(6, abs(p.w - p.from) * 3.6));
  }
  const at = (s) => table[clamp(Math.floor(s), 0, table.length - 1)];
  const width = (s, p = at(s), side = 0) => {
    let w = lerp(p.from, p.w, smooth(clamp((s - p.start) / p.widthIn)));
    if (!p.fork || !side) return w;
    return side === p.fork.side ? span(p, s - p.start, w) : w + side * mainX(p, s - p.start);
  };
  function road(s, p = at(s), x = 0) {
    const u = s - p.start;
    if (p.type === 'ramp') return p.y - p.g * p.len * Math.pow(Math.max(0, u / p.len), p.exp || 2);
    return p.y - p.g * u + baseLift(p, u) + lift(p, u, x);
  }
  function grade(s, p = at(s), x = 0) {
    if (p.type === 'ramp')
      return -p.g * (p.exp || 2) * Math.pow(Math.max(0, (s - p.start) / p.len), (p.exp || 2) - 1);
    if (p.fork) {
      // Sample the selected road on both sides even near a lateral divider.
      const f = p.fork,
        d = s - p.start;
      const outer = branch(p, d, x),
        X = outer ? f.side * 100 : -f.side * 100;
      const lip = boost(p, d, x);
      const h = lip > 0 && d < lip ? -0.024 : 0.024;
      return clamp((road(s + h, p, X) - road(s, p, X)) / h, -1.12, 0.85);
    }
    if (!(p.catchBank || p.fork || p.hit || p.bank || p.bow || p.shelf || p.swell)) return -p.g;
    const lip = boost(p, s - p.start, x);
    if (lip > 0 && s - p.start < lip && s - p.start > lip - 0.06)
      return (road(s, p, x) - road(s - 0.05, p, x)) / 0.05;
    return clamp((road(s + 0.044, p, x) - road(s, p, x)) / 0.044, -0.68, 0.57);
  }
  function pos(s, d = 0, h = 0, p = at(s)) {
    let t = s - p.start,
      a = p.angle + p.k * t,
      c = cos(a),
      sn = sin(a);
    return [
      p.X + (p.k ? (cos(p.angle) - c) / p.k : t * sn) + c * d,
      road(s, p) + h,
      p.Z + (p.k ? (sin(p.angle) - sn) / p.k : -t * c) + sn * d,
    ];
  }
  const dir = (s) => {
    const p = at(s);
    return p.angle + (s - p.start) * p.k;
  };
  return {
    list: points,
    end,
    drop: -y,
    at,
    pos,
    width,
    road,
    grade,
    dir,
    sections,
    marks,
    turns,
    blocks,
    jumps,
  };
}
export function spawn(track, s = 0, v = 0) {
  const y = track.road(s),
    a = track.dir(s),
    pitch = atan(track.grade(s));
  return {
    ...flight(),
    fall: 0,
    kind: 0,
    side: 0,
    wear: fresh(),
    bend: 1,
    dirt: 0,
    look: 0,
    landedTrick: null,
    flightTime: 0,
    launch: '',
    rootHit: 0,
    s,
    x: 0,
    y,
    v,
    vy: v * sin(pitch),
    angle: a,
    vel: a,
    pitch,
    lean: 0,
    yaw: 0,
    bar: 0,
    input: 0,
    manual: 0,
    airborne: false,
    air: 0,
    omega: 0,
    front: 0.043,
    rear: 0.055,
    df: 0,
    dr: 0,
    frontDown: true,
    rearDown: true,
    spin: 0,
    crank: 0,
    hit: 0,
    buzz: 0,
    slide: 0,
    skid: 0,
    stumble: 0,
    hop: 0,
    pumpLoad: 0,
    brake: 0,
    power: 0,
    load: 0.48,
    crashed: '',
    finished: false,
    elapsed: 0,
    worldClock: 0,
    landed: 0,
    hops: 0,
  };
}
export function interpolate(prev, cur, alpha, target = {}) {
  for (const k in cur) target[k] = typeof cur[k] === 'number' ? lerp(prev[k], cur[k], alpha) : cur[k];
  for (const k of ['flip', 'twist', 'angle', 'vel']) {
    const d = cur[k] - prev[k];
    if (Math.abs(d) > Math.PI) target[k] = prev[k] + Math.atan2(sin(d), cos(d)) * alpha;
  }
  return target;
}
function spring(b, key, speed, goal, stiffness, damping, range) {
  let vel = b[speed];
  vel += ((goal - b[key]) * stiffness - vel * (vel > 0 ? 39 : damping)) * dt;
  b[key] = clamp(b[key] + vel * dt, 0, range);
  b[speed] = b[key] === 0 || b[key] === range ? 0 : vel;
}
function ripple(s, p, x) {
  if (p.fork && p.fork.kind === 'roots' && branch(p, s - p.start, x))
    return 0.021 * sin(s * 8.5) + 0.008 * sin(s * 19);

  if (p.shelf && s - p.start > p.shelfAt && s - p.start < p.shelfAt + p.shelf) return 0;
  if (p.fork && groundType(p, s, x) === 'steps') {
    let d = s - p.start - p.fork.start;
    return 0.022 * sin((2 * PI * (d - 0.32 * p.fork.length)) / 0.367);
  }
  if (p.type === 'steps') return sin((2 * PI * (s - p.start)) / p.tread) * p.rise * 0.15;
  if (p.type === 'rock') return 0.017 * sin(s * 8.08) + 0.011 * sin(s * 17.23) + 0.008 * cos(s * 29.91);
  if (p.type === 'mud' || p.type === 'gravel' || p.type === 'dirt')
    return 0.006 * cos(s * 8.56) + 0.005 * sin(s * 22.45) + 0.004 * sin(s * 13.78);
  if (p.type === 'stone') return 0.008 * sin(36 * s) + 0.004 * sin(17.3 * s);
  return 0.002 * sin(13 * s) + 0.002 * cos(29 * s);
}
const empty = fresh();
export function step(b, t, u, opt, bike, setup) {
  if (b.crashed || b.finished) return;
  const s = b.s,
    p = t.at(s),
    h = dt,
    L = setup.reach ? setup.reach / 1000 : bike.base,
    half = L * 0.5,
    level = opt.level;
  const surface = t.surface ? t.surface(s, b.x) : groundType(p, s, b.x),
    [grip, rr] = info[surface],
    w = opt.damage ? b.wear : empty,
    mass = 74 + setup.weight,
    ground = t.road(s, p, b.x),
    slope = t.grade(s, p, b.x),
    beta = atan(t.open ? slope * cos(b.vel) + t.cross(s, b.x) * sin(b.vel) : slope),
    a = t.dir(s),
    rel = b.vel - a,
    dx = sin(rel),
    forward = cos(rel);
  const wet = wetness(opt.weather, b.worldClock);
  const leanHelp = [1.15, 1, 0.94][level],
    travel = (setup.travel ? setup.travel / 1000 : bike.travel) * (1 - 0.167 * w[2]);
  b.elapsed += h;
  b.worldClock += h;
  b.landedTrick = null;
  b.look = follow(b.look, u.look ? 1 : 0, u.look ? 7 : 9);
  b.rootHit = Math.max(0, b.rootHit - h * 9);
  if (!b.airborne && opt.damage)
    b.dirt = clamp(b.dirt + b.v * h * (surface === 'mud' ? 0.002 : surface === 'dirt' ? 0.00046 : 0.000073));
  if (!b.airborne) b.launch = '';
  if (
    !b.airborne &&
    p.roots &&
    Math.floor((s - p.start) / 4.7) !== Math.floor((s - p.start + b.v * h) / 4.7) &&
    Math.abs(b.x - 0.3) < 1.32
  ) {
    b.rootHit = 1;
    b.df += 0.6;
    b.v *= 0.995;
  }

  b.landed = 0;
  b.brake = follow(b.brake, clamp(u.brake * opt.braking), 23);
  b.power = follow(b.power, u.pedal * (1 - b.brake), 12);
  b.manual = follow(b.manual, u.manual ? 1 : 0, 7);
  b.hop = max(0, b.hop - h);
  b.hit *= 0.937;
  let steer = clamp(u.steer * opt.sense + w[3] * 0.108 * b.bend + w[0] * 0.093 * sin(b.spin), -1, 1);
  if (!level && !t.open && !p.fork && !p.k && abs(steer) < 0.13 && !b.airborne) {
    steer += clamp((a - b.angle) * 2.4, -0.24, 0.24) * opt.assist;
  }
  b.input = follow(b.input, steer, abs(steer) > 0.08 ? 12 : 20);
  const n = G * cos(beta),
    maxGrip =
      grip *
      (1 - wet * (loss[surface] || 0.19)) *
      bike.grip *
      setup.tyre *
      (1 - ((setup.pressure || 25) - 25) * 0.004) *
      leanHelp *
      n *
      (1 - 0.27 * w[1]) *
      (1 + Math.abs(p.bank || 0) * 0.69);
  const brake = min((b.brake * bike.stop * setup.brake * (1 - w[4] * 0.39)) / mass, maxGrip * 0.94);
  // Low gear for a walking-speed restart on a rising lip.
  const pedal =
    (min(slope > 0.02 ? 440 : 195, 620 / max(1.32, b.v)) *
      b.power *
      (1 - 0.19 * w[5]) *
      clamp((18 - b.v) / 5)) /
    mass;
  b.load = clamp(0.465 - 0.31 * b.manual + (0.69 * (brake - pedal)) / n / L, 0.12, 0.97);
  const support = (b.frontDown ? b.load : 0) + (b.rearDown ? 1 - b.load : 0);
  const displacement = Math.abs(b.front - 0.043) + Math.abs(b.rear - 0.054);
  const contact = clamp(
    0.86 + 0.14 * support - 0.44 * displacement - 0.08 * b.buzz * Math.abs(setup.rebound - 1),
    0.69,
    1,
  );
  const traction = (1 - 0.27 * b.manual) * contact;
  const available = Math.sqrt(max(0, maxGrip * maxGrip - brake * brake)) * traction;
  // Speed-sensitive steering lock, limited by physical bar travel at walking speed.
  const demand = (0.32 * b.input + 0.68 * b.input * abs(b.input)) * bike.turn;
  const lock = min(0.62, atan((10.4 * L) / (b.v * b.v + 0.35)));
  b.bar = follow(b.bar, demand * lock, 19);
  const requested = (b.v * Math.tan(b.bar)) / L;
  const corner = clamp(requested, -available / max(b.v, 0.35), available / max(b.v, 0.35));
  const excess = max(0, abs(requested) * b.v - available);
  const inAir = b.airborne;
  if (!inAir) {
    b.yaw = follow(b.yaw, corner, 18);
    b.angle += b.yaw * h;
    b.vel = follow(b.vel, b.angle, [28, 20, 14][level] / (1 + excess * 0.22));
    b.lean = follow(b.lean, atan((requested * b.v) / n), 10);
    b.skid = clamp(b.skid + h * (excess > 0.45 ? excess * 0.65 : -2.8), 0, 3);
    b.slide = clamp(excess / 4 + b.skid * 0.28);
    let grav = -G * sin(beta) * (t.open ? 1 : forward);
    // The rider pushes down the back of a crest, then must unload again.
    const pump = u.pump ? 1 : 0;
    let delta = follow(b.pumpLoad, pump, pump ? 10 : 6) - b.pumpLoad;
    b.pumpLoad += delta;
    if (delta > 0 && b.v > 2) {
      const change = t.grade(s - 1.8, undefined, b.x) - slope;
      grav += (delta / h) * clamp(change * 3.2, -0.29, 0.58) * contact;
    }
    if (wet) grav -= wet * (surface === 'mud' ? 0.59 : 0.075);
    if (opt.weather === 4) grav -= 0.21 * sin(b.worldClock * 0.53) * clamp(b.v / 13);
    if (t.open) {
      const cross = t.cross(s, b.x);

      b.vel -= clamp(cross, -0.6, 0.6) * h * 0.42;
      // Dismount and push if stranded on a steep uphill rock face.
      if (b.v < 1.55 && u.pedal && !u.brake && beta > 0.25)
        grav = max(grav, -pedal + 1.62 * clamp(1.6 - b.v));
    }
    let drag = (0.5 * 1.19 * 0.58 * b.v * b.v) / mass;
    let roll =
      0.053 * w[0] +
      0.21 * w[1] +
      (branch(p, s - p.start, b.x)
        ? p.fork.kind === 'roots'
          ? 0.18
          : 0
        : p.fork && p.type === 'rock'
          ? 0.18
          : 0) +
      bike.roll * rr * n * (1 + (25 - (setup.pressure || 25)) * 0.032) * (1 + (setup.tyre - 1) * 1.9) +
      b.buzz * (0.051 + 0.09 * Math.abs(setup.spring - 1) + 0.043 * Math.abs(setup.rebound - 1));
    let brakeForce = brake * (1 - 0.09 * b.manual) * contact;
    let resistance = roll + drag + brakeForce + b.slide * 1.4 + abs(corner) * b.v * 0.033;
    b.v = max(0, b.v + (grav + pedal - resistance) * h);
    if (b.brake > 0.9 && b.v < 0.1 && grav < brakeForce) b.v = 0;
    if (b.v > 4 && b.skid > [2.2, 1.52, 1][level]) b.crashed = 'Lost traction';
    // Sustaining a near-maximum lean on a sliding tyre risks a low-side.
    if (abs(b.lean) > [0.899, 0.794, 0.757][level] && b.v > 4 && b.slide > 0.35) b.stumble += h;
    else b.stumble = max(0, b.stumble - h * 2);
    if (b.stumble > 0.24) b.crashed = 'Over-leaned';
    if (u.jump && b.hop <= 0 && b.v > 1) {
      b.airborne = true;
      b.hop = 0.72;
      b.vy = b.v * sin(beta) + 3.12 * bike.pump;
      b.v *= cos(beta);
      b.omega = 0.72;
      b.hops++;
    }
  } else {
    b.angle += b.yaw * h;
    b.yaw *= 0.976;
    b.v *= 1 - 0.00345 * b.v * h;
    b.lean = follow(b.lean, steer * 0.45, 2.2);
    b.bar = follow(b.bar, steer * 0.25, 5);
    b.slide *= 0.965;
  }
  // Integrate world velocity in an orthonormal moving frame.
  const rate = b.v * (b.airborne ? 1 : cos(beta));
  const ds = (rate * forward * h) / max(0.44, 1 - p.k * b.x);
  b.s += ds;
  if (t.open && b.s < 0) {
    b.s = 0;
    b.crashed = 'Summit edge';
  }
  b.x += rate * dx * h;
  const p2 = t.at(b.s),
    fy = t.road(b.s, p2, b.x),
    after = t.open ? t.grade(b.s, p2, b.x) * forward + t.cross(b.s, b.x) * dx : t.grade(b.s, p2, b.x);
  if (!b.airborne) {
    b.vy = rate * (slope * forward + (t.open ? t.cross(s, b.x) * dx : 0));
    if (u.pump && slope > 0 && (p.type === 'ramp' || t.open)) b.vy *= 0.67;
    const lip = boost(p, s - p.start, b.x);
    const launched =
      lip >= 0 &&
      s - p.start < lip &&
      b.s - p.start >= lip &&
      (p.hit ? kick(p, s - p.start, b.x) > 0.11 : branch(p, s - p.start, b.x));
    const crest =
      t.open && p.features.find((f) => s <= f.lip && b.s > f.lip && abs(b.x - f.mid) < f.w - 0.19);
    if (
      crest ||
      launched ||
      (p !== p2 && p.drop > 0) ||
      (!t.open && p !== p2 && b.vy - rate * after > 1.53 && b.v > 3.2 && !p.landing) ||
      (t.open &&
        b.v > 5 &&
        (slope - t.grade(s + 0.52 * forward, undefined, b.x + 0.52 * dx)) * rate * forward > 2.32 &&
        !p.features.some((f) => abs(f.lip - s) < 0.6))
    ) {
      b.airborne = true;
      b.v = rate;
      if (crest) b.launch = crest.gap ? 'Canyon gap' : 'Spine';
      else if (launched) b.launch = p.hit ? 'Side hit' : p.fork.name;
      else if (p.type === 'ramp') b.launch = p.gap ? 'Gap' : 'Ramp';
      b.omega = p.type === 'ramp' ? 0.04 : 0;
      b.pitch = clamp(b.pitch + max(0, slope) * 0.175, -0.96, 0.54);
    }
  }
  if (b.airborne) {
    b.air += h;
    toss(b, inAir ? u : {}, h, opt);
    b.y += b.vy * h - 0.5 * G * h * h;
    b.vy -= G * h;
    let arc = atan(b.vy / max(2, b.v));
    b.omega +=
      h *
      ((arc + 0.055 + b.manual * 0.65 - 0.25 * b.brake - (u.pump ? 0.19 : 0) - b.pitch) *
        [26, 19, 13][level] -
        b.omega * 6);
    b.pitch += b.omega * h;
    if (b.y <= fy + 1e-5 && b.vy <= b.v * after + 0.05) {
      const impact = max(0, (b.v * after - b.vy) / Math.hypot(1, after));
      const offset = b.pitch - atan(after);
      const hardness = (0.82 + 0.18 * setup.spring) * Math.sqrt(0.2 / travel) * (0.94 + 0.06 * setup.rebound);
      // Bent arms and legs can soak up a straight, wheels-first touchdown.
      const matched = clamp(1 - abs(offset - 0.055) * 2.36 - abs(b.lean) * 0.7 - 0.47 * b.brake);
      const limit = [11.1, 8.85, 7.65][level] + (p2.landing || t.open || p2.fork ? 2.8 : 1.3) * matched;
      if (t.open && t.inGap(b.s, b.x)) b.crashed = 'Short of the landing';
      else if (p2.void && b.s < p2.start + p2.void) b.crashed = 'Short of the landing';
      else if (!t.open && (impact * hardness > limit || (impact > 5.5 && b.v > 22 && p2.type === 'steps')))
        b.crashed = 'Hard landing';
      else if (b.air > 0.19 && b.v > 2.5 && impact > 4 && offset < -[0.78, 0.525, 0.45][level])
        b.crashed = 'Front wheel first';
      else if (
        b.air > 0.19 &&
        (abs(offset) > [1.05, 0.78, 0.63][level] || abs(b.angle - b.vel) > 0.59 || abs(b.lean) > 0.71)
      )
        b.crashed = 'Off-axis landing';
      b.flightTime = b.air;
      if (!b.crashed) b.crashed = judge(b, opt, b.air, impact, offset) || '';
      if (!b.crashed) {
        if (b.moves.length) Object.assign(b, flight());
        // Freeride permits big, correctly aligned drops without impact wear.
        if (!t.open) damage(b, opt, '', impact, offset);
      }
      b.v = max(0, (b.v + b.vy * after) / Math.hypot(1, after) - 0.025 * impact * impact);
      b.vel = b.angle;
      b.landed = impact;
      b.airborne = false;
      b.air = 0;
      b.hit = clamp(impact / 7);
      b.df += impact * clamp(0.62 - offset, 0.2, 1);
      b.dr += impact * clamp(0.57 + offset, 0.2, 1);
    }
  }
  if (!b.airborne) {
    b.y = fy;
    let pitch = p2.fork
      ? atan(after * forward)
      : atan(
          (t.road(b.s + half, undefined, b.x) -
            (p2.type === 'ramp' && b.s + half > p2.end ? -p2.drop : 0) -
            t.road(b.s - half, undefined, b.x)) /
            L,
        );
    b.pitch = follow(
      b.pitch,
      clamp(t.open ? atan(after) : pitch, -0.97, 0.54) + b.manual * 0.48 * (1 - b.brake) - b.brake * 0.048,
      14,
    );
  }
  let front = b.s + half * forward,
    rear = b.s - half * forward;
  let pf = t.at(front),
    pr = t.at(rear);
  b.frontDown =
    !b.airborne && b.manual < 0.6 && b.y + half * sin(b.pitch) - t.road(front, pf, b.x + dx * half) < 0.25;
  b.rearDown = !b.airborne && b.y - half * sin(b.pitch) - t.road(rear, pr, b.x - dx * half) < 0.26;
  let k = (setup.spring * 57500) / mass,
    damp = 30 * setup.rebound * (1 - 0.46 * w[2]);
  spring(
    b,
    'front',
    'df',
    b.frontDown ? (0.089 * b.load + 0.027 * b.pumpLoad) / setup.spring + ripple(front, pf, b.x) : 0,
    k,
    damp,
    travel,
  );
  spring(
    b,
    'rear',
    'dr',
    b.rearDown ? (0.109 * (1 - b.load) + 0.032 * b.pumpLoad) / setup.spring + ripple(rear, pr, b.x) : 0,
    k * 0.9,
    damp,
    travel,
  );
  b.buzz = follow(
    b.buzz,
    b.airborne
      ? 0
      : clamp(b.v * 0.08) *
          (1 + 0.32 * w[2]) *
          (surface === 'steps'
            ? 1
            : p2.type === 'stone'
              ? 0.38
              : p2.type === 'rock'
                ? 0.68
                : p2.type === 'gravel'
                  ? 0.33
                  : p2.type === 'mud'
                    ? 0.28
                    : p2.type === 'dirt'
                      ? 0.2
                      : 0.09),
    32,
  );
  b.spin += ((b.v * h) / 0.365) * (1 - 0.25 * b.brake * b.slide);
  b.crank += h * b.power * min(12, b.v * 1.6);
  let [lo, hi] = lane(t, b.s, b.x);
  const nose = b.x + sin(b.angle - t.dir(b.s)) * half;
  const [fl, fr] = lane(t, b.s + half, b.x);
  if (b.x < lo + 0.404 || b.x > hi - 0.404 || nose < fl + 0.19 || nose > fr - 0.19) {
    const sign = b.x < lo + 0.404 || nose < fl + 0.19 ? -1 : 1;
    let impact = abs(dx * b.v);
    const f = p2.fork;
    let split =
      f &&
      b.s - p2.start >= f.start - 1.1 &&
      b.s - p2.start < f.end + 0.4 &&
      b.x * f.side > forkAt(f, b.s - p2.start).inner - 0.67 &&
      b.x * f.side < forkAt(f, b.s - p2.start).outer + 0.69;
    if (impact > 1.32 || b.v > 9.7 || abs(rel) > 0.56 || (split && b.v > 3.4))
      b.crashed = split ? 'Line divider' : t.open ? 'Basin edge' : p2.wild ? 'Trail edge' : 'Wall strike';
    else {
      b.x = clamp(b.x, Math.max(fl, lo) + 0.43, Math.min(fr, hi) - 0.43);
      b.v *= 0.96;
      b.angle = b.vel = t.dir(b.s) - sign * 0.048;
      b.yaw = 0;
      b.hit = max(0.22, b.hit);
    }
  }
  for (const o of p2.localBlocks || t.blocks) {
    if (abs(o.s - b.s) > 0.78 + o.r) continue;
    const side = abs(b.x - o.x);
    const clearance = b.y - fy + 0.21 * b.manual;
    if (side < o.r + 0.235 && clearance < o.h - 0.003 && abs(b.s - o.s) < 0.58 + o.r)
      b.crashed = o.kind === 'bar' ? 'Missed hop' : 'Front wheel impact';
  }
  // Traverse a face perpendicular to the fall line. Brief uphill motion is
  // legal on open ground. Non-competitive boundaries remain the mountain rim.
  if (!t.open && abs(b.vel - t.dir(b.s)) > 1.49) b.crashed = 'Course boundary';
  if (t.open) {
    if (abs(b.vel) > PI && abs(b.angle) > PI && Math.sign(b.angle) === Math.sign(b.vel)) {
      const lap = Math.sign(b.vel) * 2 * PI;
      b.vel -= lap;
      b.angle -= lap;
    }
  }
  if (t.open && !b.airborne && !b.crashed && t.inGap(b.s, b.x)) b.crashed = 'Short of the landing';
  if (b.s >= t.end && !b.crashed) {
    b.finished = true;
    b.s = t.end;
  }
}
