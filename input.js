import { gesture, keys, trickList } from './rider.js';
import { clamp, follow } from './physics.js';
export function rollFor(beta, gamma, angle) {
  // Roll relative to screen horizontal, including Safari's two landscape rotations.
  let b = (beta * Math.PI) / 180,
    g = (gamma * Math.PI) / 180;
  let x = Math.sin(g) * Math.cos(b),
    y = Math.sin(b);
  let v = angle === 90 ? y : angle === 270 ? -y : angle === 180 ? -x : x;
  return (Math.asin(clamp(v, -1, 1)) * 180) / Math.PI;
}
export class Controls {
  constructor(el, opt, action, notify) {
    this.el = el;
    this.opt = opt;
    this.notify = notify;
    this.action = action;
    this.press = new Map();
    this.keys = new Set();
    this.enabled = false;
    this.spin = document.getElementById('spin');
    this.touch = navigator.maxTouchPoints > 0 || matchMedia('(pointer:coarse)').matches;
    this.allowed = false;
    this.live = false;
    this.value = 0;
    this.neutral = 0;
    this.zero = true;
    this.roll = 0;
    this.lastEvent = 0;
    this.lastPad = [];
    this.keyAxis = 0;
    const keyAction = {
      Escape: 'pause',
      KeyP: 'pause',
      Enter: 'startOver',
      KeyR: 'reset',
      KeyT: 'zero',
      Space: 'jump',
    };
    addEventListener('keydown', (e) => {
      if (!this.enabled || e.repeat) return;
      this.keys.add(e.code);
      const id = e.code.startsWith('Key') ? keys.indexOf(e.code.slice(3)) : -1;
      if (id >= 0) this.requestTrick({ id, side: id === 0 ? -1 : 1, strength: 1 });
      let a = keyAction[e.code];
      if (a) {
        e.preventDefault();
        if (a === 'jump') this.jump = true;
        else action(a);
      }
      if (e.code.startsWith('Arrow')) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled || e.button > 0) return;
      let k = e.target.closest('[data-input]')?.dataset.input;
      const trace = !k && this.opt.tricks && e.clientX > innerWidth * 0.095 && e.clientX < innerWidth * 0.905;
      if (trace && this.air) k = 'swipe';
      if (!k) k = e.clientX < innerWidth / 2 ? 'brake' : 'pedal';
      e.preventDefault();
      if (['pause', 'reset', 'zero', 'startOver'].includes(k)) {
        action(k);
        return;
      }
      el.setPointerCapture?.(e.pointerId);
      if (k === 'jump') this.jump = true;
      if (k === 'spin') this.requestTrick({ id: 5, side: 1, strength: 1 });
      this.press.set(e.pointerId, {
        k,
        points: trace ? [[e.clientX, e.clientY]] : null,
        x: e.clientX,
        axis: k === 'stick' ? this.touchAxis(e.clientX) : 0,
      });
      this.pressed();
    });
    el.addEventListener('pointermove', (e) => {
      let contact = this.press.get(e.pointerId);
      if (contact?.hold)
        contact.hold.extension = Math.min(
          1,
          Math.hypot(e.clientX - contact.ox, e.clientY - contact.oy) / Math.min(150, innerWidth * 0.18),
        );
      if (contact?.points) this.trace(contact, e, false);
      if (contact && contact.k === 'stick') {
        contact.axis = this.touchAxis(e.clientX);
        this.pressed();
      }
    });
    for (let event of ['pointercancel', 'pointerup', 'lostpointercapture'])
      el.addEventListener(event, (e) => {
        let q = this.press.get(e.pointerId);
        if (event === 'pointerup' && q?.points) this.trace(q, e, true);
        if (event !== 'pointerup' && q?.hold && q.hold === this.trick) this.trick = null;
        this.press.delete(e.pointerId);
        this.pressed();
      });
    this.onOri = (e) => {
      if (e.beta == null || e.gamma == null || !this.allowed) return;
      let angle = ((window.screen.orientation?.angle ?? window.orientation ?? 0) + 360) % 360;
      let next = rollFor(e.beta, e.gamma, angle);
      if (!Number.isFinite(next)) return;
      if (this.zero || angle !== this.angle || !this.live) {
        this.neutral = next;
        this.zero = false;
        this.angle = angle;
        this.value = 0;
      }
      if (performance.now() - this.lastEvent > 1600 && this.lastEvent > 0) {
        this.neutral = next;
        this.value = 0;
      }
      this.roll = next;
      this.lastEvent = performance.now();
      this.live = true;
      let d = next - this.neutral;
      this.value = follow(this.value, Math.sign(d) * clamp((Math.abs(d) - this.opt.dead) / 23), 25, 1 / 55);
      this.scheme();
    };
    addEventListener('orientationchange', () => {
      this.zero = true;
      this.clear();
    });
    addEventListener('deviceorientation', this.onOri, true);
    this.scheme();
  }
  trace(q, e, final) {
    const a = q.points,
      z = a[a.length - 1];
    if (Math.hypot(z[0] - e.clientX, z[1] - e.clientY) > 1.4) a.push([e.clientX, e.clientY]);
    const dx = e.clientX - a[0][0],
      dy = e.clientY - a[0][1],
      d = Math.hypot(dx, dy);
    if (d > 13) q.k = 'swipe';
    if (!final && d < 27 && a.length < 6) return;
    let t = gesture(a);
    // A stroke that is already bending may become a spin. Straight strokes
    // commit on motion and cannot fire a second time on release.
    if (t && t.id !== 5 && !final && a.length > 2) {
      const h = a[1],
        m = a[Math.floor(a.length / 2)];
      const bend = Math.abs((m[0] - a[0][0]) * dy - (m[1] - a[0][1]) * dx) / d;
      const arc =
        Math.abs((h[0] - a[0][0]) * dy - (h[1] - a[0][1]) * dx) /
        (d * Math.hypot(h[0] - a[0][0], h[1] - a[0][1]));
      if (bend > Math.max(1.28, d * 0.04) || arc > 0.27) t = null;
    }
    if (t) {
      q.points = null;
      q.k = 'swipe';
      const move = this.requestTrick(t);
      if (!final && move && move.id < 3) {
        q.ox = a[0][0];
        q.oy = a[0][1];
        q.hold = move;
        move.extension = Math.min(1, d / Math.min(150, innerWidth * 0.18));
      }
    } else if (final && q.k === 'swipe' && a.length > 1) this.feedback('Longer swipe');
    else if (a.length > 96) a.splice(1, 2);
  }
  feedback(text) {
    const el = document.getElementById('attempt');
    if (!el) return;
    el.textContent = text;
    el.hidden = false;
    clearTimeout(this.fade);
    this.fade = setTimeout(() => (el.hidden = true), 490);
  }
  requestTrick(t) {
    if (!this.opt.tricks) return this.feedback('Tricks off');
    const at = performance.now();
    if (this.trick && at <= this.trick.expires) return this.feedback('One gesture at a time');
    this.trick = { ...t, at, expires: at + (this.air ? 100 : 165), fromAir: this.air };
    this.feedback(trickList[t.id] + (this.air ? '' : ' · ready'));
    return this.trick;
  }
  touchAxis(x) {
    const r = this.el.querySelector('#stick').getBoundingClientRect();
    return clamp((x - r.left - r.width / 2) / (0.41 * r.width), -1, 1);
  }
  get tilt() {
    return this.opt.steer === 0 && this.live && this.allowed && performance.now() - this.lastEvent < 1600;
  }
  scheme() {
    const tilt = this.tilt;
    const showSpin = !!(this.air && this.opt.tricks && this.enabled);
    if (this.spin && this.spin.hidden === showSpin) this.spin.hidden = !showSpin;
    if (this.wasTilt === tilt) return;
    this.wasTilt = tilt;
    document.body.classList.toggle('tilt', tilt);
    document.body.classList.toggle('touch', this.touch);
  }
  async request() {
    const E = window.DeviceOrientationEvent;
    if (!E || !window.isSecureContext) {
      this.allowed = false;
      this.scheme();
      this.notify('Tilt unavailable · using touch steering');
      return;
    }
    if (this.allowed && this.live) {
      this.calibrate();
      return;
    }
    try {
      const result = typeof E.requestPermission === 'function' ? await E.requestPermission() : 'granted';
      this.allowed = result === 'granted';
      this.zero = true;
      if (!this.allowed) this.notify('Motion denied · use the steering pad');
      else
        setTimeout(() => {
          if (!this.live && this.opt.steer === 0) this.notify('No tilt signal · steering pad active');
        }, 1750);
    } catch {
      this.allowed = false;
      this.notify('Motion unavailable · steering pad active');
    }
    this.scheme();
  }
  calibrate() {
    this.neutral = this.roll;
    this.value = 0;
    this.zero = true;
    this.notify(this.tilt ? 'Tilt centred' : 'Hold level to centre tilt');
  }
  clear() {
    this.keys.clear();
    const el = document.getElementById('attempt');
    if (el) el.hidden = true;
    this.trick = null;
    this.air = false;
    this.jump = false;
    if (this.fade) clearTimeout(this.fade);
    this.press.clear();
    this.pressed();
    this.jump = false;
    this.keyAxis = 0;
  }
  pressed() {
    const set = new Set();
    let axis = 0;
    this.press.forEach((v) => {
      set.add(v.k);
      if (v.k === 'stick') axis = v.axis;
    });
    for (let b of this.el.querySelectorAll('[data-input]'))
      b.classList.toggle('held', set.has(b.dataset.input));
    this.el.style.setProperty('--stick', axis * 100 + '%');
  }
  pad() {
    let a;
    if (!this.padBlocked) {
      try {
        a = Array.from(navigator.getGamepads?.() || []).find((x) => x && x.connected);
      } catch {
        this.padBlocked = true;
      }
    }
    if (!a) {
      this.padState = null;
      if (this.lastPad.length) this.lastPad = [];
      return;
    }
    let v = a.buttons.map((b) => b.value),
      x = a.axes[0] || 0;
    let press = (i) => v[i] > 0.55 && !(this.lastPad[i] > 0.55);
    if (this.enabled) {
      if (press(0)) this.jump = true;
      if (this.opt.tricks) {
        const id = [5, 1, 13, 12, 14, 15].findIndex(press);
        if (id >= 0) this.requestTrick({ id: [2, 5, 3, 4, 0, 1][id], side: 1, strength: 1 });
      }
      if (press(2)) this.action('reset');
    }
    if (press(9)) this.action('pause');
    this.padState = {
      pump: v[10] > 0.5,
      axis: Math.sign(x) * clamp((Math.abs(x) - 0.12) / 0.88),
      pedal: v[7],
      brake: v[6],
      look: v[3] > 0.4,
      manual: v[4] > 0.4,
    };
    this.lastPad = v;
  }
  read(b) {
    this.scheme();
    const K = this.keys,
      P = this.padState;
    let pedal = K.has('ArrowUp') || K.has('KeyW') ? 1 : P?.pedal || 0,
      brake = K.has('ArrowDown') || K.has('KeyS') ? 1 : P?.brake || 0;
    let look = K.has('KeyC') || !!P?.look;
    let manual = K.has('KeyM') || K.has('ShiftLeft') || K.has('ShiftRight') || P?.manual || false;
    const sign = Number(K.has('ArrowRight') || K.has('KeyD')) - Number(K.has('ArrowLeft') || K.has('KeyA'));
    this.keyAxis = follow(this.keyAxis, sign, sign ? 7.9 : 22);
    let steer = this.tilt ? this.value * (this.opt.invert ? -1 : 1) : 0;
    if (P && Math.abs(P.axis) > 0.01) steer = P.axis;
    if (Math.abs(this.keyAxis) > 0.012) steer = this.keyAxis;
    let hold = null;
    for (let id = 0; id < 3; id++)
      if (K.has('Key' + keys[id]) || this.lastPad[[14, 15, 5][id]] > 0.55)
        hold = { id, side: id === 0 ? -1 : 1, extension: 0.73 };
    this.press.forEach((v) => {
      if (v.hold && !this.air && this.trick !== v.hold) v.hold = null;
      if (v.hold) hold = v.hold;
      if (v.k === 'pedal') pedal = 1;
      if (v.k === 'brake') brake = 1;
      if (v.k === 'stick') steer = v.axis;
      if (v.k === 'look') look = true;
      if (v.k === 'manual') manual = true;
    });
    let pump = K.has('KeyF') || !!P?.pump;
    for (let v of this.press.values()) if (v.k === 'pump') pump = true;
    let jump = this.jump;
    this.jump = false;
    let trick = null;
    if (this.trick) {
      const t = this.trick;
      if (performance.now() > t.expires || (t.fromAir && !this.air)) {
        this.feedback(this.air ? 'Finish the last move' : 'Take off first');
        this.trick = null;
      } else if (this.air && !(b?.delay > 1 / 120)) {
        trick = t;
        this.trick = null;
      }
    }
    return { steer, pedal, brake, manual, jump, trick, hold, look, pump };
  }
}
