// Decisions at 20–60 Hz, wheel dynamics and contact at 120 Hz. Rivals have no
// access to position setters, extra thrust or a speed multiplier.
import { Run, record } from './session.js';
import { clamp, bikes, personal, dt, wetness } from './physics.js';
import { routeX, mainX, ease, lane, branch } from './lines.js';
import { path, band, spans } from './events.js';
export const roster = ['M. Cruz', 'N. Voss', 'A. Kato'];
export const jerseys = ['#21d7ce', '#fdcd39', '#f14d68'];
export const skill = ['Beginner', 'Amateur', 'Professional', 'Elite', 'Legend'];
const { min, max, abs, sin, sqrt, atan, sign } = Math;
export const sky = wetness;
export const judgeMode = (k) => k === 6;
export const categories = [
  'Time trial',
  'Free ride',
  'Ghost race',
  'Championship',
  'Practice',
  'Race',
  'Freeride jam',
  null,
  'Explore',
];
export const cups = [
  ['Urban trophy', [0, 1, 2, 3, 4, 5, 6]],
  ['World downhill', [9, 11, 12, 13]],
  ['Hard lines', [7, 8, 10]],
  ['Across the range', [14, 15, 16, 17, 18]],
  ['Gravity tour', [1, 10, 14, 5, 7, 18]],
];
export const caps = (i) => (i === 10 ? 3 : 2);
export function racingLine(b, t, brain, pack = []) {
  const skill = brain.skill,
    s = b.s,
    v = b.v,
    id = brain.id;
  const D = clamp(2.5 + v * 0.32, 3, 9),
    turn = t.dir(s + D),
    he = t.dir(s);
  const wet = sky(brain.weather, b.worldClock);
  let target = 0,
    hop = false,
    limit = ([10.7, 13.1, 15.2, 17.4, 20.6][skill] + (t.wild ? 1.9 : 0) + 0.25 * (id - 1)) * (1 - wet * 0.07);
  let sway = sin(b.elapsed * 0.51 + id * 33) * (0.133 - 0.033 * skill),
    slope = 0;
  const cross = t.city === 10;
  if (cross) limit += 0.87;
  if (t.open) {
    const lanes = brain.lanes;
    const n = t.park,
      L = spans[n];
    const P = (x) => {
      const z = band(x, n),
        q = Math.round(x / L),
        i = lanes[z];
      if (q < 1 || q >= 3 || lanes[q - 1] === lanes[q]) return path(x, i, n);
      const w = 54,
        k = ease((x - q * L + w) / (2 * w));
      return path(x, lanes[q - 1], n) * (1 - k) + path(x, lanes[q], n) * k;
    };
    target = P(s) * ease(s / 32);
    const depth = abs(b.x - target);
    if (depth > 3.6) {
      const across = clamp(target - b.x, -3.4, 3.4);
      target = b.x + across;
      limit = min(limit, 7.8 + 0.28 * skill);
    }
    slope = atan(P(s + 0.5) * ease((s + 0.5) / 32) - P(s - 0.5) * ease((s - 0.5) / 32));
    limit = min(limit, 10.6 + skill * 1.16);
    for (let d = 0; d <= 52; d += 6) {
      const x = s + d,
        k = abs(P(x + 4) + P(x - 4) - 2 * P(x)) / 16;
      limit = min(
        limit,
        sqrt(((2.64 + skill * 0.46) * (1 - wet * 0.25)) / max(k, 0.001) + max(0, d - 6) * 5.7),
      );
    }
    for (let f of t.at(s).features)
      if (f.lip > s && abs(f.mid - P(f.lip)) < 5)
        limit = min(limit, sqrt(13.4 ** 2 + max(0, f.lip - s - 12) * 5.7));
  } else {
    for (let o of t.blocks) {
      const d = o.s - s;
      if (d > 34 || d < -18) continue;
      if (o.kind === 'bar') {
        if (d < v * 0.34 && d > 0) hop = true;
        continue;
      }
      target +=
        -(sign(o.x) || 1) *
        (o.r + 0.84 - Math.min(abs(o.x), o.r + 0.7)) *
        clamp((28 - d) / 15) *
        clamp((d + 14) / 11);
    }
    for (let p of t.turns) {
      let d = p.start - s;
      if (d > 112) break;
      if (d >= -p.len - 1) {
        let grip = [3.25, 4.08, 4.86, 5.57, 6.58][skill] * (1 - wet * 0.29) * (1 + 0.44 * abs(p.bank || 0));
        limit = min(limit, sqrt(grip / abs(p.k) + max(d - 4, 0) * (7.6 - 2.1 * wet)));
        if (d < 15 && d > -p.len + 2)
          target += sign(p.k) * clamp((15 - d) / 22) * clamp((d + p.len - 2) / 9) * (0.1 + 0.045 * skill);
      }
    }
    for (let p of t.list) {
      if (p.start > s + 84) break;
      if (p.type !== 'steps' || p.end < s) continue;
      let targetV = (p.shelf ? 10.98 : 13.84) + 0.29 * skill;
      limit = min(limit, sqrt(targetV * targetV + max(0, p.start - s - 4) * 6.7));
    }
    for (let p of t.jumps) {
      if (p.start - s > 95) break;
      if (p.end > s) {
        const safe = p.target - (4 - skill) * (p.gap ? 0.21 : 0.45) + (id - 1) * 0.08;
        limit = min(limit, sqrt(safe ** 2 + max(0, p.start - s - 6) * 7.3));
        if (p.gap && p.start - s < 38) limit = max(limit, safe);
      }
    }
    let f = t.forks.find((p) => p.end > s && p.start < s + 53);
    if (f) {
      const d = s - f.start;
      // A rider can be forced onto the other street in a bunch. From the
      // splitter onwards read the tyres' side, including after a remount.
      if (brain.splitId !== f.id) {
        brain.splitId = f.id;
        brain.tookOuter = brain.forks.includes(f);
      }
      if (d >= f.fork.start && d < f.fork.end) brain.tookOuter = branch(f, d, b.x);
      else if (d > f.fork.start - 6 && d < f.fork.start && v < 4.8)
        brain.tookOuter = b.x * f.fork.side > f.fork.wall + 0.29;
      const alt = brain.tookOuter;
      const mid = (x) => (alt ? routeX(f, x) : mainX(f, x));
      const lastCorner = f.end - s;
      if (alt && lastCorner < 42) limit = min(limit, 10.3 + 0.34 * skill);
      if (d >= 0) {
        target = mid(d);
        slope = atan(mid(d + 0.5) - mid(d - 0.5));
        sway = 0;
      }
      for (let q = max(0, d); q <= min(f.len, d + 63); q += 4) {
        const k = abs(mid(q + 3) + mid(q - 3) - 2 * mid(q)) / 9;
        limit = min(
          limit,
          sqrt(((2.97 + 0.59 * skill) * (1 - 0.26 * wet)) / max(k, 0.0001) + max(0, q - d - 5) * 6.72),
        );
      }
      if (alt) {
        const pace = f.fork.kind === 'booter' ? 14.3 : f.fork.kind === 'steps' ? 11.7 : 13.65;
        limit = min(limit, pace + skill * 0.77);
      }
    }
    if (cross && !f && !t.at(s).fork) {
      const line = (id - 1) * Math.min(1.27, t.width(s) * 0.27);
      target += line + (id === 0 ? -1 : 1) * 0.22 * sin(s * 0.035 + id) + 0.27 * sign(turn - he);
      target = brain.grid + (target - brain.grid) * ease((s - 11) / 25);
    } else if (!f && !t.at(s).fork)
      target += brain.grid * ease((13 - s) / 12) + 0.1 * (id - 1) * sin(s * 0.071);
    if (!f && !t.at(s).fork && pack.length) {
      const [l, r] = lane(t, s, b.x);
      for (let o of pack) {
        const d = o.s - s;
        if (o === b || d < -3 || d > 13 || abs(b.y - o.y) > 4) continue;
        // Commit to the available side. Avoid swapping left/right as the
        // defended line oscillates around the centre of a bank.
        let side = abs(b.x - o.x) > 0.21 ? sign(b.x - o.x) : sign(target - o.x) || (id === 0 ? -1 : 1);
        if (o.x + side * 1.25 < l + 0.56 || o.x + side * 1.25 > r - 0.56) side = -side;
        const pass = o.x + side * 1.27;
        if (d >= -2.7 && d < 11) {
          const room = pass > l + 0.51 && pass < r - 0.51;
          const weight = ease((11 - d) / 7) * ease((d + 2.7) / 1.8);
          if (room && side * (target - o.x) < 1.27) target += (pass - target) * weight;
          if (d > 0 && d < 5.4 && abs(o.x - b.x) < 0.91) {
            const buffer = room ? 1.8 : 2.6;
            limit = min(limit, max(0.35, o.v + max(0, d - buffer) * 1.5));
          }
        }
      }
      target = clamp(target, l + 0.7, r - 0.7);
    }
  }
  // Occasional late turn-in, plus speed lost to actual hardware damage.
  const error = (0.18 - 0.044 * skill) * sin(s * 0.33 + id) * max(0, sin(s * 0.037 + id)) ** 10;
  let a =
    ((turn - he) / D) * v * v +
    (!t.open && t.at(s).fork
      ? (() => {
          let p = t.at(s),
            d = s - p.start;
          const centre = brain.tookOuter ? routeX : mainX;
          return (centre(p, d + 3) + centre(p, d - 3) - 2 * centre(p, d)) * v * v * 0.095;
        })()
      : 0) +
    (target + sway + error - b.x) * (t.open ? 5.1 : 5.5) +
    (he + slope - b.angle) * v * (t.open ? 4.4 : 3.92) -
    b.yaw * 1.19 +
    ((turn - he) / D) * v * 1.19;
  if (t.open) {
    const cap = (4.6 + 0.45 * skill) * (1 - 0.27 * wet) * (1 - 0.27 * b.brake);
    a = clamp(a, -cap, cap);
  }
  const delta =
    atan((bikes[0].base * a) / max(v * v, 0.5)) / min(0.62, atan((10.4 * bikes[0].base) / (v * v + 0.35)));
  const steer = clamp(
    (sign(delta) * (-0.32 + sqrt(0.32 ** 2 + 2.72 * abs(delta)))) / 1.36 -
      0.108 * b.wear[3] * b.bend -
      0.093 * b.wear[0] * sin(b.spin),
    -1,
    1,
  );
  let trick = null;
  if (b.airborne && b.air > 0.05 && b.air < 0.15 && !b.moves.length && v > 5 && brain.tricks && b.launch) {
    const style = (t.at(s).id + id + skill) % 6;
    if (
      (t.open &&
        b.vy > 0.1 &&
        b.y - b.vy * 0.1 - t.road(s + v * 0.49, undefined, b.x + sin(b.vel) * v * 0.49) > 0.98) ||
      (skill > 1 && b.launch === 'Gap' && style < 2)
    )
      trick = { id: style % 3, strength: 1, side: id === 1 ? -1 : 1 };
  }
  return {
    steer,
    manual: 0,
    pedal: clamp((limit - v) * 2),
    brake: clamp(0.12 + (v - limit) * 1.1),
    jump: hop,
    trick,
  };
}
function rider(i, run, opts) {
  const id = i,
    skill = opts.skill,
    t = run.track;
  const delay = t.city === 10 || judgeMode(run.mode) ? 0 : (opts.format === 1 ? 5 : 1.2) * (i + 1);
  const grid = t.city === 10 ? [-2.34, 1.43, 3.09][i] : 0;
  const bot = new Run(
    t.city,
    0,
    0,
    { ...run.opt, level: 1, sense: 1, braking: 1, bike: 0, assist: 0 },
    personal(),
  );
  bot.rivalTape = true;
  bot.clockOffset = delay;
  bot.b.worldClock = bot.before.worldClock = delay;
  bot.b.x = grid;
  bot.before.x = grid;
  bot.tape[0] = record(bot.b, 0);
  const forks = t.forks.filter((p, n) => {
    // Lead seed favours the straighter route. A second rider takes
    // one independent line for a pass without crowding the divider.
    const switchback = p.fork.bend < 0,
      technical = ['steps', 'roots'].includes(p.fork.kind);
    if (skill >= 3) {
      const preferOuter = switchback && !technical;
      if (i === 0) return preferOuter;
      if (i === 1) return n === t.city % 2 ? !preferOuter : preferOuter;
      return n === 1;
    }
    return (n + t.city + i + skill) % 2 === 0;
  });
  const lanes = [
    [0, 0, 0],
    [-1, 0, 1],
    [1, 0, -1],
  ][id];
  const brain = { id, skill, delay, grid, forks, lanes, tricks: opts.tricks, weather: opts.weather };
  return { id, run: bot, brain, delay, started: !delay, control: null, last: 0 };
}
function touch(a, b) {
  if (a.strike || b.strike || a.done || b.done) return;
  const x = a.b,
    y = b.b;
  const ds = x.s - y.s,
    dx = x.x - y.x;
  if (abs(ds) > 1.69 || abs(dx) > 0.82 || abs(x.y - y.y) > 1.02 || x.airborne || y.airborne) return;
  const norm = Math.hypot(ds / 1.69, dx / 0.82);
  if (norm >= 1) return;
  const side = sign(dx) || 1,
    pen = 1 - norm;
  if (abs(ds) > 0.85 && abs(dx) < 0.5) {
    const fast = ds > 0 ? y : x,
      slow = ds > 0 ? x : y;
    const impulse = max(0, fast.v - slow.v) * 0.8;
    fast.v = max(0, fast.v - impulse);
    slow.v += impulse * 0.34;
    if (impulse > 0.11) fast.hit = 0.18;
  }
  // Compliant bar contact. A small correction separates riders within
  // their own legal line. Energy loss depends on approach speed.
  const slope = clamp(abs(dx) / 0.31 + pen * 0.35);
  const push = (u, track, h) => {
    const [lo, hi] = lane(track, u.s, u.x);
    const before = u.x;
    if (before > lo + 0.46 && before < hi - 0.46) {
      u.x = clamp(before + h * min(0.025, pen * 0.194) * slope, lo + 0.46, hi - 0.46);
      u.y += track.road(u.s, undefined, u.x) - track.road(u.s, undefined, before);
    }
    const kick = h * pen * dt * 3.5;
    u.vel += kick;
    u.angle += kick * 0.42;
    u.v *= 1 - dt * 0.44 * pen;
  };
  push(x, a.track, side);
  push(y, b.track, -side);
  // Both simulations have stepped. Correct any keyframe made this tick
  // so replay positions also include the lateral separation.
  for (const run of [a, b]) {
    const list = run.tape,
      row = list.at(-1);
    if (row[0] === Math.round(1000 * (run.rivalTape ? run.ticks * dt : run.time)))
      list[list.length - 1] = record(run.b, row[0] / 1000, row[1]);
  }
}
export class Field {
  constructor(run, options) {
    this.r = run;
    this.judged = judgeMode(run.mode);
    this.options = options;
    this.bots = Array.from({ length: min(caps(run.city), options.count) }, (_, i) => rider(i, run, options));
    this.pack = [];
    this.rank = 1;
    this.passes = 0;
    this.lastBattle = -8;
    this.contacts = run.city === 10 || (!this.judged && options.format !== 1);
    this.visual = [];
    this.clock = 0;
  }
  step(finish = false) {
    const { r, bots, pack } = this;
    this.clock++;
    pack.length = 0;
    if (!r.done && !r.strike) pack.push(r.b);
    for (let a of bots) if (a.started && !a.run.done && !a.run.strike && !a.dnf) pack.push(a.run.b);
    for (let a of bots) {
      let q = a.run,
        b = q.b;
      if (q.done || this.clock * dt <= a.delay || a.dnf) continue;
      if (!a.started && this.contacts && pack.some((o) => o.s < 2.1 && abs(o.x) < 0.93)) {
        // Wait behind the start tape when another rider blocks a narrow gate.
        a.delay = this.clock * dt;
        q.clockOffset = a.delay;
        continue;
      }
      if (!a.started) {
        q.b.worldClock = q.before.worldClock = a.delay;
        q.tape[0] = record(q.b, 0);
        pack.push(q.b);
        a.started = true;
      }
      if (!a.control || q.ticks % [6, 5, 4, 3, 2][a.brain.skill] === 0) {
        a.control = racingLine(b, q.track, a.brain, this.contacts ? pack : []);
        if (a.control.jump || a.control.trick) {
          q.tick(a.control);
          a.control.jump = false;
          a.control.trick = null;
        } else q.tick(a.control);
      } else q.tick(a.control);
      if (!Number.isFinite(q.b.x + q.b.s + q.b.y + q.b.angle + q.b.v))
        throw Error('Invalid opponent state ' + a.id + ' at ' + this.clock);
      if (!q.done && (q.time > 440 || q.crashes > 18)) a.dnf = true;
      if (!q.done && this.contacts) {
        if (!finish) touch(r, q);
        for (let peer of bots) if (peer.id < a.id && peer.started && !peer.dnf) touch(q, peer.run);
      }
    }
    if (finish || this.judged) return;
    let rank = 1;
    for (let a of bots) if (a.started && !a.dnf && (a.run.done || a.run.b.s > r.b.s)) rank++;
    if (rank < this.rank && r.b.s > 9 && !r.strike) {
      this.passes++;
      if (r.time - this.lastBattle > 3) {
        r.event('Overtake', 9.72, 4, 0.72);
        this.lastBattle = r.time;
      }
    }
    this.rank = rank;
  }
  states(alpha) {
    this.visual.length = 0;
    if (!this.judged)
      for (const a of this.bots)
        if (a.started && !a.dnf && !a.run.done && abs(a.run.b.s - this.r.b.s) < 85)
          this.visual.push({ id: a.id, b: a.run.sample(alpha) });
    return this.visual;
  }
  finish() {
    // Resolve only the unobserved tail. No time extrapolation. Tick behind
    // the scenes with the same course, weather, controls and damage rules.
    while (this.bots.some((a) => !a.run.done && !a.dnf)) this.step(true);
    const row = (name, r, dnf = false) => ({
      name,
      time: r.time,
      score: rating(r).total,
      crashes: r.crashes,
      dnf,
    });
    const ranks = [row('You', this.r), ...this.bots.map((a) => row(roster[a.id], a.run, !!a.dnf))];
    ranks.sort(
      (a, b) => Number(a.dnf) - Number(b.dnf) || (this.judged ? b.score - a.score : 0) || a.time - b.time,
    );
    this.r.won = ranks[0].name === 'You';
    if (!this.judged) {
      const finish = ranks.find((x) => x.name !== 'You' && abs(x.time - this.r.time) < 1.4);
      if (finish) {
        this.r.close = true;
        this.r.event('Photo finish', 12, 5, 0.61);
      }
    }
    this.ranks = ranks;
    return ranks;
  }
  reel() {
    return this.judged ? [] : this.bots.map((a) => ({ id: a.id, delay: a.delay, tape: a.run.tape }));
  }
}
export function rating(r) {
  let quality = r.good ? r.precision / r.good : 0;
  const feature = Math.min(22, (r.risk * 22) / (0.79 * r.track.end));
  const moves = Math.min(23, Math.sqrt(r.varietyPoints) * 0.95);
  const flow = clamp((r.distance / Math.max(1, r.ticks * dt) - 3) / 13) * 15;
  const land = (r.good ? quality : 0.24) * 19;
  const variety = Math.min(10, r.seen.size * 2.5 + r.combos * 1.6);
  const air = Math.min(11, r.longest * 5 + r.airtime * 0.73);
  const parts = [
    ['Line', feature],
    ['Tricks', moves],
    ['Variety', variety],
    ['Landings', land],
    ['Flow', flow],
    ['Air', air],
    ['Penalties', -Math.min(90, r.crashes * 9 + r.hard * 2.5)],
  ];
  return {
    parts,
    total:
      Math.round(
        clamp(
          parts.reduce((n, x) => n + x[1], 0),
          0,
          100,
        ) * 10,
      ) / 10,
  };
}
