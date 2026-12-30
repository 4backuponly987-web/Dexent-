import { band, trail, difficulty, path } from './events.js';
import { lane, mainX, branch, routeX } from './lines.js';
import { damage } from './rider.js';
import { spawn, step, dt, bikes, clamp, interpolate } from './physics.js';
import { tracks } from './routes.js';
export const races = ['Time Trial', 'Freeride', 'Ghost Race', 'Championship', 'Practice'];
export const rules = [
  'Set a personal best across all six sectors.',
  'Ride the entire route without a clock or penalties.',
  'Chase your fastest timed run on this course.',
  'The original three stages. Race Valparaíso, Medellín and Lisbon on one clock.',
  'Pick one sector to ride and repeat.',
];
export const stamp = (t) => {
  let n = Math.round(t * 1000);
  return (
    [Math.floor(n / 60000), Math.floor(n / 1000) % 60].map((x) => String(x).padStart(2, '0')).join(':') +
    '.' +
    String(n % 1000).padStart(3, '0')
  );
};
export const pretty = (t) => (t ? stamp(t) : '– – : – – . – – –');
export function storage(notify) {
  let failed = false,
    mem = new Map();
  function fail() {
    if (!failed) notify('Storage unavailable · progress stays in this tab');
    failed = true;
  }
  function put(key, val) {
    const k = (['personal', 'options', 'tunes'].includes(key) ? 'descent-1:' : 'descent-5:') + key;

    try {
      // Keep each PB and its full replay in a single atomic write.
      let data =
        key.startsWith('best') && Array.isArray(val?.tape) ? { ...val, tape: encodeTape(val.tape) } : val;
      localStorage.setItem(k, JSON.stringify(data));
      mem.delete(k);
      return true;
    } catch {
      mem.set(k, val);
      fail();
      return false;
    }
  }
  function get(key, fallback, summary = false) {
    const k = (['personal', 'options', 'tunes'].includes(key) ? 'descent-1:' : 'descent-5:') + key;
    if (mem.has(k)) return mem.get(k);
    try {
      const val = JSON.parse(localStorage.getItem(k));
      if (key.startsWith('best') && val?.tape) {
        if (summary) delete val.tape;
        else if (typeof val.tape === 'string') val.tape = decodeTape(val.tape);
      }
      if (key === 'stats' && !val) {
        const legacy = JSON.parse(localStorage.getItem('descent-1:stats'));
        if (legacy) return { ...fallback, ...legacy, visits: {}, recent: [] };
      }
      return val ?? fallback;
    } catch {
      fail();
      return fallback;
    }
  }
  return { get, put };
}
// A 12 Hz replay stores a time for every sample. Gaps caused by penalties hold
// the previous position until the restart time. The jump back is not blended.
let fields = {
  s: 100,
  x: 1000,
  y: 1000,
  angle: 1000,
  vel: 1000,
  pitch: 1000,
  lean: 1000,
  bar: 1000,
  crank: 100,
  spin: 100,
  v: 100,
  front: 1000,
  rear: 1000,
  manual: 100,
  brake: 100,
  hit: 100,
  power: 10,
  airborne: 1,
  slide: 100,
  flip: 1000,
  twist: 1000,
  whip: 1000,
  table: 1000,
  fall: 1000,
  kind: 1,
  side: 1,
  worldClock: 1000,
};
const keys = Object.keys(fields);
export function record(b, time, cut = 0) {
  const row = [Math.round(time * 1000), cut];
  for (const k of keys) row.push(Math.round((b[k] || 0) * fields[k]));
  while (row.length > 18 && !row[row.length - 1]) row.pop();
  return row;
}
// Rendering can reuse these three states. Callers that retain playback
// results (e.g. exports and tests) still receive independent objects.
export function playbackCache() {
  return { a: spawn(tracks[0]), b: spawn(tracks[0]), frame: {} };
}
function unpack(row, state = spawn(tracks[0])) {
  state.elapsed = row[0] / 1000;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    state[k] = (row[i + 2] ?? 0) / fields[k];
  }
  if (row.length < keys.length + 2) state.worldClock = state.elapsed;
  return state;
}
// An old saved freeride reel contains absolute V5 heights. Fit the sampled
// pose to the new face without rewriting the recording. Across a jump,
// blend only the change of altitude at the two contacts, keeping the
// recorded arc. A reset always separates two independent trajectories.
const col = Object.fromEntries(keys.map((k, i) => [k, i + 2]));
function fitFace(track, frame, list, i) {
  const y = track.road(frame.s, undefined, frame.x);
  if (!frame.airborne) {
    frame.y = y;
    return frame;
  }
  let a = i,
    b = i;
  while (a > 0 && list[a][col.airborne] && !list[a][1]) a--;
  while (b + 1 < list.length && !list[b + 1][1] && (b === i || list[b][col.airborne])) b++;
  const shift = (r) => track.road(r[col.s] / fields.s, undefined, r[col.x] / fields.x) - r[col.y] / fields.y;
  const l = list[a],
    r = list[b],
    k = clamp((frame.elapsed * 1000 - l[0]) / Math.max(1, r[0] - l[0]));
  const first = l[col.airborne] ? null : shift(l);
  const last = r[col.airborne] ? null : shift(r);
  frame.y = Math.max(y, frame.y + (1 - k) * (first ?? last ?? 0) + k * (last ?? first ?? 0));
  return frame;
}
export function playback(list, time, pool, refit) {
  if (!list?.length) return null;
  let i = 0,
    j = list.length - 1,
    t = Math.round(time * 1000);
  while (i < j) {
    let mid = (i + j + 1) >> 1;
    if (list[mid][0] <= t) i = mid;
    else j = mid - 1;
  }
  const x = list[i],
    y = list[i + 1];
  if (!y || y[1]) {
    // Hold the old pose through a discontinuity. Riders on the hillside
    // keep moving during a remount, but freeze during a pure time penalty.
    const frame = unpack(x, pool?.a);
    const tick = y ? (y[keys.length + 1] ?? y[0]) : x[0];
    if (y)
      frame.worldClock += (tick / 1000 - frame.worldClock) * clamp((t - x[0]) / Math.max(1, y[0] - x[0]));
    return refit ? fitFace(refit, frame, list, i) : frame;
  }
  const sampled = interpolate(
    unpack(x, pool?.a),
    unpack(y, pool?.b),
    clamp((t - x[0]) / Math.max(1, y[0] - x[0])),
    pool?.frame,
  );
  return refit ? fitFace(refit, sampled, list, i) : sampled;
}
// Normal runs keep full precision. Thin only older samples when storage
// fills, preserving discontinuities. If resets alone fill the available
// history, drop the oldest interval and never interpolate across it.
export const tapeLimit = 6000;
// Delta-encode signed integer samples without dropping frames or re-quantising
// the rider. A bitmap skips unchanged columns including inactive tricks.
// Row width is significant because old tapes may omit the world clock.
function encodeTape(rows) {
  const last = new Int32Array(keys.length + 2);
  let buf = '',
    bytes = [];
  function add(n) {
    while (n > 127) {
      bytes.push((n & 127) | 128);
      n >>>= 7;
    }
    bytes.push(n);
  }
  for (const row of rows) {
    let mask = 0;
    for (let k = 0; k < row.length; k++) if (row[k] !== last[k]) mask |= 1 << k;
    bytes.push(row.length);
    add(mask);
    for (let k = 0; k < row.length; k++)
      if (mask & (1 << k)) {
        const d = (row[k] - last[k]) | 0;
        add(((d << 1) ^ (d >> 31)) >>> 0);
        last[k] = row[k];
      }
    if (bytes.length >= 8192) {
      buf += String.fromCharCode(...bytes);
      bytes.length = 0;
    }
  }
  return 'd1.' + btoa(buf + String.fromCharCode(...bytes));
}
function decodeTape(text) {
  if (!text.startsWith('d1.') || text.length > 1500000) throw Error('Unsupported recording');
  const buf = atob(text.slice(3)),
    last = new Int32Array(keys.length + 2),
    rows = [];
  let p = 0;
  function take() {
    let n = 0;
    for (let shift = 0; shift <= 28 && p < buf.length; shift += 7) {
      const b = buf.charCodeAt(p++);
      n |= (b & 127) << shift;
      if (!(b & 128)) return n >>> 0;
    }
    throw Error('Incomplete replay');
  }
  while (p < buf.length) {
    const width = buf.charCodeAt(p++),
      mask = take();
    if (width < 18 || width > last.length || mask >>> width || rows.length >= tapeLimit)
      throw Error('Invalid replay frame');
    let row = [];
    for (let k = 0; k < width; k++) {
      if (mask & (1 << k)) {
        const u = take();
        last[k] += (u >>> 1) ^ -(u & 1);
      }
      row.push(last[k]);
    }
    rows.push(row);
  }
  if (!rows.length) throw Error('Empty recording');
  return rows;
}
function remount(t, b, x) {
  const s = b.s,
    segment = t.at(s),
    park = t.park;
  let best = Infinity,
    chosen = 0;
  // Preserve the actual crossing, even far from the signed trails. If a
  // rock blocks it, search sideways only. This never awards forward travel.
  const reach = t.radius * 2;
  for (let i = 0; i <= reach * 2; i++) {
    const d = 0.5 * i;
    if (0.12 * d >= best) break;
    for (let side of [-1, 1]) {
      const xx = x + side * d;
      if (Math.abs(xx) > t.radius - 1.6) continue;
      if (segment.localBlocks.some((o) => Math.abs(o.s - s) < o.r + 1.3 && Math.abs(o.x - xx) < o.r + 0.9))
        continue;
      if (
        segment.features.some(
          (f) =>
            f.gap &&
            s >= f.lip - f.len &&
            s <= f.lip + f.gap &&
            Math.abs(path(s, f.trail, park) - xx) < f.w + 1,
        )
      )
        continue;
      const cross = Math.abs(t.cross(s, xx)),
        grade = t.grade(s, segment, xx);
      const cost =
        0.12 * d +
        Math.max(0, cross - 0.23) * 2.4 +
        Math.max(0, grade - 0.05) * 2.7 +
        Math.max(0, -grade - 0.76);
      if (cost < best) {
        best = cost;
        chosen = xx;
      }
      if (i === 0) break;
    }
  }
  b.x = chosen;
  b.y = t.road(s, segment, chosen);
  const [line, distance] = trail(s, chosen, park);
  const theta = distance < 3.2 ? Math.atan(path(s + 0.5, line, park) - path(s - 0.5, line, park)) : 0;
  b.angle = b.vel = theta;
  b.pitch = Math.atan(t.grade(s, segment, chosen) * Math.cos(theta) + t.cross(s, chosen) * Math.sin(theta));
}
export class Run {
  constructor(city, mode, sector, opt, setup, previous) {
    this.city = city;
    this.track = tracks[city];
    this.mode = mode;
    this.opt = opt;
    this.setup = setup;
    this.rec = previous;
    this.sec = mode === 4 ? sector : 0;
    this.start = this.track.sections[this.sec].s;
    this.end = mode === 4 ? this.track.sections[sector + 1]?.s || this.track.end : this.track.end;
    this.timed = ![1, 4, 6, 7, 8].includes(mode);
    this.cp = this.start;
    this.crossingX = 0;
    this.b = spawn(this.track, this.start);
    this.before = { ...this.b };
    this.frame = {};
    this.loss = 0;
    this.ticks = 0;
    this.seen = new Map();
    this.risk =
      this.distance =
      this.precision =
      this.good =
      this.hard =
      this.combos =
      this.varietyPoints =
      this.highest =
      this.span =
      this.bestCombo =
      this.prevRisk =
        0;
    this.lastTrail = 0;

    this.tape = [record(this.b, 0)];
    this.splits = [];
    this.crashes = 0;
    this.events = [];
    this.score = 0;
    this.moves = 0;
    this.lines = 0;
    this.lineId = -1;
    this.trick = null;
    this.airId = null;
    this.peakAt = 0;
    this.peakS = 0;
    this.longest = 0;
    this.lastClose = -10;
    this.lastAir = 0;
    this.peak = 0;
    this.airtime = 0;
    this.done = false;
    this.nextSector = this.sec + 1;
    this.failTime = 0;
    this.strike = '';
    this.lastSplit = null;
    this.ghost = mode === 2 ? previous?.tape : null;
  }
  capture(b, cut = 0) {
    let a = this.tape;
    if (a.length >= tapeLimit) {
      const end = 4000;
      let w = 1;
      for (let i = 1; i < end; i++) {
        if (i % 2 === 0 || a[i][1] || a[i + 1][1]) a[w++] = a[i];
      }
      if (w > 3500) {
        w = 1;
        a[end][1] = 1;
      }
      a.copyWithin(w, end);
      a.length -= end - w;
    }
    // Rivals use venue time on film, without their individual penalties.
    a.push(record(b, this.rivalTape ? this.ticks * dt : this.time, cut));
  }
  get time() {
    return this.ticks * dt + this.loss;
  }
  get progress() {
    return clamp((this.b.s - this.start) / (this.end - this.start));
  }
  event(label, rank, angle, slow = 0.83, at = this.time) {
    this.events.push({ label, rank, angle, slow, at, s: this.b.s });
    if (this.events.length > 128)
      this.events.splice(
        this.events.findIndex((e) => e.rank === Math.min(...this.events.map((f) => f.rank))),
        1,
      );
  }
  fail(reason) {
    if (this.strike || this.done) return;
    this.crashes++;
    this.strike = reason;
    const b = this.b,
      t = this.track;
    this.reset =
      reason === 'Reset' ||
      reason === 'Short of the landing' ||
      !!(t.at(b.s).void && b.s < t.at(b.s).start + t.at(b.s).void);
    const nose = /Front|hop|Short|Under|divider/.test(reason);
    const slide = /lean|traction|Wall|boundary/.test(reason);
    const hit = clamp((b.v + Math.max(0, b.landed - 3) * 1.25) / 20);
    b.kind = nose ? 2 : slide ? 1 : 3;
    b.side = Math.sign(b.lean || b.x || b.angle - t.dir(b.s) || 1);
    this.failTime = this.duration =
      reason === 'Reset' ? 0.94 : (slide ? 1.68 : nose ? 2.19 : 2.33) + hit * 0.86;
    damage(b, this.opt, reason, b.landed, b.angle - t.dir(b.s));
    const s = b.s;
    // A stopped bike cannot clear open air from the lip. Recover at the last legal run-up.
    const nextJump = t.jumps.find((j) => j.start <= s + 18 && j.end > s && j.gap);
    if (nextJump || (t.open && t.inGap(b.s, b.x))) this.reset = true;
    let x = b.x;
    const [l, r] = lane(t, s, x);
    x = clamp(x, l + 0.83, r - 0.83);
    // Recover to a clear stance on the same cross-section. A missed hop can be ridden around.
    let back = 0;
    for (const o of t.at(s).localBlocks || t.blocks)
      if (Math.abs(s - o.s) < 1.12 + o.r && Math.abs(x - o.x) < o.r + 0.72) {
        x = o.x - l > r - o.x ? o.x - o.r - 0.76 : o.x + o.r + 0.76;
      }
    if (reason === 'Line divider') {
      const p = t.at(s);
      if (p.fork && s - p.start < p.fork.start + 1.3) {
        back = 1.15;
        x = clamp(x, -0.31, 0.31);
      }
    }
    const station = t.open ? Math.max(0, s - back) : Math.max(this.cp, s - back);
    let target = spawn(t, station);

    target.x = clamp(x, l + 0.62, r - 0.62);
    if (back && reason === 'Line divider') target.x = x;
    const seg = t.at(station),
      u = station - seg.start;
    if (seg.fork) {
      const line = branch(seg, u, target.x) ? routeX : mainX;
      target.angle = target.vel = t.dir(station) + Math.atan(line(seg, u + 0.5) - line(seg, u - 0.5));
    }
    target.y = t.road(station, undefined, target.x);
    target.pitch = Math.atan(t.grade(station, undefined, target.x));
    if (t.open) remount(t, target, b.x);
    Object.assign(target, { spin: b.spin, crank: b.crank, dirt: b.dirt, bend: b.bend, wear: b.wear });
    this.stance = target;
    this.crashPose = { ...b };
    this.capture(b);
    if (this.timed) {
      this.loss += 3;
      this.capture(b, 1);
    }
    if (reason !== 'Reset') this.event(reason, 4 + hit, 3, 0.9, this.time + 1.45);
  }
  recover() {
    const b = this.b;
    this.b = this.reset
      ? Object.assign(spawn(this.track, this.cp, this.launchSpeed || 0), {
          wear: b.wear,
          dirt: b.dirt,
          bend: b.bend,
        })
      : this.stance;
    if (this.reset && this.track.open) remount(this.track, this.b, this.crossingX);
    this.b.worldClock = (this.clockOffset || 0) + this.ticks * dt;
    this.before = { ...this.b };
    this.capture(this.b, 1);
    this.strike = '';
    this.failTime = 0;
  }
  tick(input) {
    if (this.done) return;
    this.ticks++;
    this.b.worldClock = (this.clockOffset || 0) + (this.ticks - 1) * dt;
    if (this.strike) {
      this.b.worldClock += dt;
      this.failTime -= dt;
      const b = this.b;
      Object.assign(this.before, b);
      if (this.failTime <= 0) {
        this.recover();
        return;
      }
      if (this.strike === 'Reset') return;
      let f = (b.fall = 1 - this.failTime / this.duration),
        a = clamp(f * 2.2),
        k = clamp((f - 0.25) * 1.6);
      k = k * k * (3 - 2 * k);
      for (const key of [
        'v',
        's',
        'angle',
        'vel',
        'lean',
        'pitch',
        'bar',
        'x',
        'y',
        'manual',
        'power',
        'look',
        'flip',
        'twist',
        'whip',
        'table',
      ]) {
        let m = ['s', 'x'].includes(key) ? k : key === 'v' ? clamp(f * 6) : a;
        const v = this.crashPose[key],
          d = this.stance[key] - v;
        b[key] = v + (key === 'flip' || key === 'twist' ? Math.atan2(Math.sin(d), Math.cos(d)) : d) * m;
      }
      b.airborne = false;
      b.landed = 0;
      b.hit = Math.max(0, 1 - f * 4);
      if (this.ticks % 6 === 0) this.capture(b);
      return;
    }
    const b = this.b,
      t = this.track;
    Object.assign(this.before, b);
    step(b, t, input, this.opt, bikes[this.opt.bike], this.setup);
    if (b.crashed) {
      this.fail(b.crashed);
      return;
    }
    const ds = t.open ? b.s - this.before.s : Math.max(0, b.s - this.before.s);
    this.distance += Math.hypot(ds, b.x - this.before.x, b.y - this.before.y);
    if (t.open) {
      const [way, d] = trail(b.s, b.x, t.park),
        grade = difficulty(way, band(b.s, t.park) + 3 * t.park);
      if (b.s > this.prevRisk) {
        const severity = clamp(
          Math.abs(t.grade(b.s, undefined, b.x)) * 0.94 + Math.abs(t.cross(b.s, b.x)) * 0.8,
        );
        this.risk +=
          (b.s - this.prevRisk) * (0.55 * (d > 4 ? 0.64 : [0.21, 0.58, 1][grade]) + 0.45 * severity);
        this.prevRisk = b.s;
      }
      if (way !== this.lastTrail && d < 2.6 && Math.abs(b.x) > 10) {
        this.lastTrail = way;
        this.lines++;
        this.event('New line', 6.23, 1, 0.73);
      }
    }
    if (b.airborne) {
      if (!this.before.airborne) {
        this.from = b.s;
        this.takeX = b.x;
      }
      this.highest = Math.max(this.highest, b.y - t.road(b.s, undefined, b.x));
    }
    if (!b.airborne && this.before.airborne && b.flightTime > 0.21) {
      this.span = Math.max(this.span, Math.hypot(b.s - (this.from ?? b.s), b.x - (this.takeX ?? b.x)));
      this.good++;
      this.precision += b.landedTrick?.quality ?? clamp(1 - b.landed * 0.057);
      if (b.landed > 6.9) this.hard++;
    }
    if (b.landed > 1.5) this.impact = b.landed;
    if (b.airborne) this.airtime += dt;
    if (b.v > this.peak) {
      this.peak = b.v;
      this.peakAt = this.time;
      this.peakS = b.s;
    }
    const p = t.at(b.s),
      u = b.s - p.start;
    if (b.landedTrick) {
      let a = b.landedTrick;
      this.trick = { ...a, time: this.time };
      this.moves++;
      this.score += a.points;
      const list = a.name.split(' + ');
      let reward = 0;
      for (let item of list) {
        let count = this.seen.get(item) || 0;
        reward += 1 / (1 + count * 2.6);
        this.seen.set(item, count + 1);
      }
      this.varietyPoints += (a.points * reward) / list.length;
      this.bestCombo = Math.max(this.bestCombo, list.length);
      if (new Set(list).size > 1) this.combos++;
      this.event(a.name, 9 + a.points / 150, 2, 0.56);
    } else if (this.before.airborne && !b.airborne && b.flightTime > 0.34) {
      this.event(
        b.launch || 'Airtime',
        3.2 + b.flightTime * 2 + (b.launch === 'Side hit' ? 0.65 : 0),
        1,
        0.64,
      );
    }
    if (this.before.airborne && !b.airborne) {
      this.longest = Math.max(this.longest, b.flightTime);
      this.lastAir = this.time;
    }
    if (p.fork && branch(p, u, b.x) && p.id !== this.lineId && u > p.fork.start + p.fork.length * 0.5) {
      this.lineId = p.id;
      this.lines++;
      this.event(p.fork.name, 5.65, 4);
    }
    if (this.time - this.lastClose > 8 && b.v > 7) {
      let [l, r] = lane(t, b.s, b.x);
      if (Math.min(b.x - l, r - b.x) < 0.595) {
        this.lastClose = this.time;
        this.event('Thread the needle', 4.6, 3);
      } else if (Math.abs(b.lean) > 0.48 || (p.type === 'steps' && b.v > 12)) {
        this.lastClose = this.time;
        this.event(p.type === 'steps' ? 'Stair flight' : 'On the edge', 3.35, 0);
      }
    }
    if (this.mode !== 4)
      for (let mark of t.marks)
        if (mark > this.cp && b.s >= mark + 0.35 && mark < this.end) {
          this.cp = mark;
          this.crossingX = b.x;
        }
    if (this.ticks % 10 === 0) {
      this.capture(b);
    }
    if (b.s >= this.end || b.finished) {
      this.done = true;
      this.splits.push(this.time);
      this.capture(b);
      this.fresh = this.timed && (!this.rec?.time || this.time < this.rec.time);
    } else if (this.mode !== 4 && b.s >= (t.sections[this.nextSector]?.s ?? Infinity)) {
      this.splits.push(this.time);
      let pb = (this.ghostRef || this.rec)?.splits?.[this.nextSector - 1];
      this.lastSplit = { time: this.time, index: this.nextSector, diff: pb ? this.time - pb : null };
      this.nextSector++;
    }
  }
  sample(alpha) {
    return interpolate(this.before, this.b, alpha, this.frame);
  }
  result() {
    return {
      surfaceVersion: this.track.open ? 2 : 1,
      won: this.won || false,
      close: this.close || false,
      score: this.score,
      weather: this.opt.weather || 0,
      light: this.opt.light || 0,
      moves: this.moves,
      lines: this.lines,
      longest: this.longest,
      events: [
        ...this.events,
        { label: 'Top speed', at: this.peakAt, s: this.peakS, rank: 5.41, angle: 0, slow: 1 },
      ],
      time: this.time,
      peak: this.peak,
      loss: this.loss,
      air: this.airtime,
      crashes: this.crashes,
      splits: this.splits,
      bike: this.opt.bike,
      setup: { ...this.setup },
      level: this.opt.level,
      tape: this.tape,
    };
  }
}

// Each shot addresses the recorded race clock. No synthetic riding between shots.
export function highlights(info) {
  const end = info.time;
  const cuts = [],
    candidates = [...(info.events || [])].sort((a, b) => b.rank - a.rank);
  function add(e, finish = false) {
    let a = finish ? Math.max(0, end - 3.24) : clamp(e.at - 2.12, 0, Math.max(0, end - 3.19));
    let z = finish ? end : Math.min(end, a + 3.25);
    if (cuts.some((q) => q.start < z + 0.64 && q.stop > a - 0.64)) return;
    if (!finish && info.tape.some((r) => r[1] && r[0] / 1000 > a && r[0] / 1000 < z + 2.8)) {
      if (e.angle !== 3 || e.rank < 4 || e.rank > 5.05) return;
      a = Math.max(0, e.at - 1.45);
      z = Math.min(end, a + 3.18);
      if (cuts.some((q) => q.start < z + 0.64 && q.stop > a - 0.64)) return;
    }
    cuts.push({ ...e, start: a, stop: z, span: (z - a) / e.slow });
  }
  add(
    { label: info.won ? 'Victory' : info.close ? 'Photo finish' : 'Finish', at: end, angle: 5, slow: 0.92 },
    true,
  );
  for (let e of candidates) {
    if (cuts.length === 5) break;
    if (cuts.some((q) => q.angle === e.angle)) continue;
    add(e);
  }
  for (let [at, angle, label] of [
    [0.17, 0, 'Opening sector'],
    [0.62, 4, 'High line'],
    [0.38, 1, 'Trackside'],
    [0.82, 3, 'Final push'],
  ]) {
    if (cuts.length >= 5) break;
    add({ at: end * at, angle, label, slow: 0.88 });
  }
  return cuts.sort((a, b) => a.start - b.start);
}
