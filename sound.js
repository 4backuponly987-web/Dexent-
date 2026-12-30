import { audience, groundType } from './lines.js';
// Original procedural effects. The audio clock schedules short mechanical transients.
import { clamp } from './physics.js';
export class Sound {
  constructor(opt, report = () => {}) {
    this.report = report;
    this.effects = new Set();
    this.peak = 0;
    this.dropped = 0;
    this.opt = opt;
    this.next = 0;
    this.nextBird = 0;
    this.nextHub = 0;
    this.nextChain = 0;
    this.charge = 0;
    this.bell = 0;
    this.rattle = 0;
    this.rollingStep = 0;
    this.pedalBeat = 0;
    this.crowdLevel = 0;
    this.nextCity = 0;
    this.nextShock = 0;
    this.hubPan = 0;
    this.lastHub = -1;
    this.clock = 0;
  }
  // All transient nodes share an upper bound. A long-lived ride owns only
  // the filters, the ten noise loops and the two stands loops.
  reserve() {
    if (!this.ctx || this.ctx.state !== 'running' || !this.opt.volume) return false;
    if (this.effects.size < 96) return true;
    this.dropped++;
    return false;
  }
  track(source, gain, filter) {
    const dispose = () => {
      if (!this.effects.delete(dispose)) return;
      source.onended = null;
      source.disconnect();
      filter?.disconnect();
      gain.disconnect();
    };
    source.onended = dispose;
    this.effects.add(dispose);
    this.peak = Math.max(this.peak, this.effects.size);
    dispose.cancel = () => {
      try {
        source.stop();
      } catch {}
      dispose();
    };
    return dispose;
  }
  start() {
    try {
      if (!this.ctx) {
        const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
        let limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -13;
        limiter.ratio.value = 5;
        limiter.connect(ctx.destination);
        const master = (this.main = ctx.createGain());
        master.gain.value = 0;
        master.connect(limiter);
        const echo = ctx.createDelay(0.2),
          wet = ctx.createGain(),
          shade = ctx.createBiquadFilter();
        shade.type = 'lowpass';
        shade.frequency.value = 3300;
        echo.delayTime.value = 0.059;
        wet.gain.value = 0;
        master.connect(echo).connect(shade).connect(wet).connect(limiter);
        this.wet = wet.gain;
        this.loadFans(ctx, master);
        const buffer = (this.buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)),
          x = buffer.getChannelData(0);
        for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1;
        for (let [key, type, f, q] of [
          ['wind', 'lowpass', 210, 0.76],
          ['rolling', 'bandpass', 310, 0.95],
          ['road', 'highpass', 1800, 0.6],
          ['braking', 'bandpass', 1810, 3.5],
          ['air', 'bandpass', 620, 0.8],
          ['tone', 'bandpass', 940, 24],
          ['squish', 'lowpass', 310, 2.7],
          ['whoosh', 'bandpass', 510, 0.53],
          ['leaves', 'highpass', 2200, 0.67],
          ['slide', 'bandpass', 620, 0.6],
        ]) {
          let source = ctx.createBufferSource(),
            filter = ctx.createBiquadFilter(),
            gain = ctx.createGain();
          source.buffer = buffer;
          source.loop = true;
          source.playbackRate.value = 0.85 + 0.31 * Math.random();
          filter.type = type;
          filter.Q.value = q;
          filter.frequency.value = f;
          gain.gain.value = 0;
          source.connect(filter).connect(gain).connect(master);
          source.start(0, Math.random() * 2);
          this[key] = { source, filter, gain: gain.gain };
        }
      }
      if (this.ctx.state !== 'running') this.ctx.resume()?.catch(() => {});
      this.main.gain.cancelScheduledValues(this.ctx.currentTime);
      this.main.gain.setTargetAtTime(this.opt.volume, this.ctx.currentTime, 0.035);
    } catch (error) {
      this.ctx?.close()?.catch(() => {});
      this.ctx = null;
      this.voices = this.stands = this.pan = this.standBus = null;
      this.report('audio start', error);
    }
  }
  async loadFans(c, master) {
    try {
      const response = await fetch(window.localAssets?.['stands.mp3'] || './stands.mp3');
      const data = await response.arrayBuffer();
      const buf = await new Promise((ok, fail) => c.decodeAudioData(data, ok, fail));
      if (c !== this.ctx) return;
      const pan = c.createStereoPanner?.() || c.createGain();
      pan.connect(master);
      this.pan = pan.pan;
      this.voices = [];
      for (let i = 0; i < 2; i++) {
        let s = c.createBufferSource(),
          g = c.createGain();
        s.buffer = buf;
        s.loop = true;
        s.playbackRate.value = i ? 0.921 : 1.018;
        g.gain.value = 0;
        s.connect(g).connect(pan);
        s.start(0, i ? 7.49 : 0.19);
        this.voices.push({ g: g.gain, s });
      }
      this.stands = buf;
      this.standBus = pan;
    } catch (error) {
      this.report('crowd sample', error);
      this.noSample = true;
    }
  }
  react(power) {
    this.charge = Math.max(power, this.charge);
    let c = this.ctx;
    if (!c || !this.stands || this.crowdLevel < 0.16 || c.currentTime < (this.cueGate || 0)) return;
    if (!this.reserve()) return;
    this.cueGate = c.currentTime + 1.64;
    const s = c.createBufferSource(),
      g = c.createGain(),
      t = c.currentTime;
    s.buffer = this.stands;
    s.playbackRate.value = 0.91 + Math.random() * 0.2;
    g.gain.value = 0;
    g.gain.setTargetAtTime(2.12 * power * this.crowdLevel, t + 0.036, 0.118);
    g.gain.setTargetAtTime(0, t + 1.22, 0.39);
    s.connect(g).connect(this.standBus);
    const dispose = this.track(s, g);
    try {
      s.start(t, 6.36 + Math.random() * 2, 3.35);
    } catch (e) {
      dispose();
      throw e;
    }
  }
  // A local device voice is optional. Never send speech to a remote service.
  announce(line) {
    try {
      const synth = window.speechSynthesis;
      if (!synth || !this.opt.volume || synth.speaking) return;
      let voice = synth.getVoices().find((v) => v.localService && /^en[-_]/i.test(v.lang));
      if (!voice) return;
      let clip = new SpeechSynthesisUtterance(line);
      clip.voice = voice;
      clip.lang = voice.lang;
      clip.rate = 1.12;
      clip.volume = 0.27 * this.opt.volume;
      clip.pitch = 1.03;
      synth.speak(clip);
      this.announced = clip;
    } catch {}
  }
  stop() {
    for (const dispose of this.effects) dispose.cancel();
    this.cueGate = 0;
    if (this.announced) {
      this.announced = null;
    }
    this.charge = 0;
    if (this.voices && this.ctx)
      for (let v of this.voices) v.g.setTargetAtTime(0, this.ctx.currentTime, 0.06);
    if (this.ctx) {
      const t = this.ctx.currentTime;
      for (const name of [
        'wind',
        'rolling',
        'road',
        'braking',
        'air',
        'tone',
        'squish',
        'whoosh',
        'leaves',
        'slide',
      ]) {
        const control = this[name]?.gain;
        if (control) {
          control.cancelScheduledValues(t);
          control.setTargetAtTime(0, t, 0.016);
        }
      }
      this.main.gain.setTargetAtTime(0, t, 0.023);
    }
  }
  pulse(freq, amp, life, noise = false, at = 0, end = 0) {
    // Web Audio converts to float32. A still-truthy decaying brake input
    // can round to zero, which is illegal for an exponential ramp.
    amp = Math.fround(amp);
    if (
      !(
        amp > 1e-5 &&
        amp <= 8 &&
        freq > 0 &&
        freq <= 24000 &&
        life > 0.002 &&
        life < 6 &&
        Number.isFinite(at) &&
        Number.isFinite(end) &&
        end >= 0
      ) ||
      !this.reserve()
    )
      return;
    let c = this.ctx,
      t = Math.max(at, c.currentTime),
      f,
      s = noise ? c.createBufferSource() : c.createOscillator(),
      g = c.createGain();
    if (noise) {
      s.buffer = this.buffer;
      f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq;
      f.Q.value = 0.99;
      s.connect(f).connect(g);
    } else {
      s.type = 'sine';
      s.frequency.setValueAtTime(freq, t);
      s.frequency.exponentialRampToValueAtTime(end || freq * 0.44, t + life);
      s.connect(g);
    }
    g.gain.setValueAtTime(0.00001, t);
    g.gain.exponentialRampToValueAtTime(amp, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.00001, t + life);
    g.connect(this.main);
    const dispose = this.track(s, g, f);
    try {
      if (noise) s.start(t, Math.random());
      else s.start(t);
      s.stop(t + life + 0.01);
    } catch (e) {
      dispose.cancel();
      throw e;
    }
  }
  slap(level) {
    const t = this.ctx?.currentTime || 0;
    for (let k = 0; k < 3; k++) {
      let a = t + k * (0.027 + 0.015 * Math.random()),
        q = level / (k + 1);
      this.pulse(1960 + 621 * Math.random(), q * 0.156, 0.071, true, a);
      this.pulse(493 + k * 63, q * 0.051, 0.064, false, a, 410);
    }
  }
  pickup() {
    const t = this.ctx?.currentTime || 0;
    this.slap(0.64);
    this.pulse(860, 0.39, 0.43, true, t);
    this.pulse(160, 0.128, 0.26, false, t + 0.35, 63);
    this.pulse(380, 0.25, 0.39, true, t + 0.38);
  }
  takeoff() {
    this.pulse(430, 0.164, 0.34, true);
    this.pulse(167, 0.068, 0.19, false, 0, 297);
    this.slap(0.31);
  }
  impact(v = 1, type = 'rock') {
    this.slap(v * 0.93);
    const t = this.ctx?.currentTime || 0;
    this.pulse(
      type === 'deck' ? 150 : type === 'mud' || type === 'dirt' ? 315 : 895,
      0.42 * v,
      0.34,
      true,
      t + 0.009,
    );
    this.pulse(720, v * 0.18, 0.219, true, t + 0.11);
    if (v > 1.2) {
      this.pulse(77, 0.275, 0.59);
      this.pulse(1048, 0.48, 0.64, true, t + 0.21);
      this.slap(0.83);
    }
    const thump = { deck: 141, stone: 108, rock: 124, dirt: 77, gravel: 96, mud: 67, dust: 82 }[type] || 103;
    this.pulse(thump * (0.97 + Math.random() * 0.06), 0.34 * v, 0.22 + 0.13 * v);
    if (type === 'mud' || type === 'dust') this.pulse(451 + v * 362, 0.124 * v, 0.38, true, t + 0.056);
    this.pulse(390, 0.46 * v, 0.3, true);
    this.pulse(1950, 0.14 * v, 0.18, true, (this.ctx?.currentTime || 0) + 0.042);
  }
  tick(b, p, track) {
    let c = this.ctx;
    if (!c || c.state !== 'running' || c.currentTime === this.clock) return;
    let now = c.currentTime,
      v = clamp(b.v / 19),
      speed = b.airborne ? 0 : v;
    const tune = (key, vol, f, rate) => {
      let a = this[key];
      a.gain.setTargetAtTime(vol, now, 0.066);
      if (f) a.filter.frequency.setTargetAtTime(f, now, 0.08);
      if (rate) a.source.playbackRate.setTargetAtTime(rate, now, 0.035);
    };
    const type = track?.surface ? track.surface(b.s, b.x) : groundType(p, b.s, b.x);
    const time = clamp(now - this.clock, 0, 0.36);
    this.clock = now;
    const [fans, pan] = track ? audience(track, b.s, b.x) : [0, 0];
    const forest = p.wild || p.style === 'bridge' || p.style === 'stairs';
    this.crowdLevel = fans;
    const hollow = p.style === 'tunnel',
      canopy = p.style === 'cloud' || p.style === 'pine';
    const exposure = track?.open
      ? 1.22
      : canopy
        ? 0.61
        : hollow
          ? 0.21
          : p.style === 'ridge'
            ? 1.13
            : forest
              ? 0.95
              : 0.72;
    this.wet.setTargetAtTime(
      hollow ? 0.43 : !forest && p.w < 2.43 ? 0.225 : p.style === 'quarry' ? 0.17 : canopy ? 0.058 : 0.026,
      now,
      0.29,
    );
    const drives = fans * (0.8 + v * 0.73 + 0.71 * this.charge + 0.17 * Math.sin(now * 0.43));
    this.charge *= Math.exp(-time * 1.6);
    this.pan?.setTargetAtTime(pan, now, 0.14);
    if (this.voices) {
      this.voices[0].g.setTargetAtTime(drives * (1.1 + 0.38 * Math.sin(now * 0.68)), now, 0.18);
      this.voices[1].g.setTargetAtTime(drives * (0.61 - 0.39 * Math.sin(now * 0.68)), now, 0.24);
    }
    if (fans > 0.22 && this.bell < now) {
      this.bell = now + 0.128 + Math.random() ** 3 * (1.1 - fans * 0.52);
      let f = 614 + 83 * Math.sin(now * 0.76);
      for (let k of [1, 1.76, 2.38])
        this.pulse(f * k, (0.018 * drives) / k, 0.44 / k, false, now, f * k * 0.991);
      this.pulse(1840, fans * 0.076, 0.071, true);
    }
    if (!forest && now > this.nextCity) {
      this.nextCity = now + 12 + Math.random() * 18;
      for (let f of [274, 342]) this.pulse(f, 0.009, 0.41, false, now, f * 0.946);
    }
    if (b.s > (track?.end || Infinity) - 26 && !this.call) {
      this.call = true;
      this.announce('Here comes the finish!');
    }
    if (b.s < 30) this.call = false;
    if (now >= this.rattle && speed > 0.065) {
      this.rattle = now + 0.063 + Math.random() * 0.116;
      const w = b.wear || [0, 0, 0, 0, 0, 0],
        q = w[5] * 0.72 + w[0] * 0.45;
      if (q > 0.03 || type === 'rock' || type === 'gravel' || type === 'mud') this.slap(speed * (0.18 + q));
      if (w[4] > 0.03 && b.brake > 0.001) this.pulse(2421, 0.13 * w[4] * b.brake, 0.111);
      if (type === 'mud') this.pulse(809, 0.16 * speed, 0.19, true);
    }
    if (now >= this.nextShock && Math.abs(b.df) > 0.36) {
      this.nextShock = now + 0.082;
      this.pulse(b.df > 0 ? 358 : 716, 0.121 * clamp(Math.abs(b.df)), 0.094, true);
    }
    if (speed > 0.02 && b.power > 0.1 && Math.floor(b.crank / Math.PI) !== this.pedalBeat) {
      this.pedalBeat = Math.floor(b.crank / Math.PI);
      this.pulse(170, 0.046 * b.power, 0.119);
      this.pulse(640, 0.053 * b.power, 0.143, true);
    }
    tune('leaves', forest ? 0.01 + 0.006 * Math.sin(now * 2.1) : 0.001, 1680 + 400 * Math.cos(now));
    tune(
      'slide',
      speed * b.slide * 0.44 + (b.fall > 0 && b.fall < 0.34 ? 0.23 : 0),
      type === 'gravel' ? 1500 : 840,
    );
    tune('whoosh', b.airborne ? 0.098 + 0.11 * v : 0.008, 372 + 290 * v);
    tune(
      'squish',
      speed * (0.083 + 0.17 * (b.wear?.[1] || 0) + 0.05 * b.brake),
      103 + 70 * v + 24 * Math.sin(b.spin),
    );
    let f =
      {
        steps: 231,
        deck: 166,
        ramp: 191,
        stone: 384,
        street: 720,
        concrete: 566,
        dust: 1024,
        dirt: 363,
        gravel: 880,
        rock: 518,
        mud: 258,
      }[type] || 560;
    tune(
      'air',
      (this.rain || 0) * 0.106 + 0.024 + 0.008 * Math.sin(now * 1.91),
      385 + (this.rain || 0) * 1732 + 145 * Math.sin(0.55 * now),
    );
    const buffeting = 0.94 + 0.045 * Math.sin(now * 4.5 + b.x) + 0.072 * Math.sin(now * 1.13 + b.s * 0.1);
    tune(
      'wind',
      exposure * buffeting * (0.013 + 0.62 * v ** 1.82),
      117 + v * 419 + 48 * Math.sin(now * 4.82),
    );
    if (
      (type === 'rock' || type === 'gravel' || type === 'mud' || type === 'dust') &&
      speed > 0.24 &&
      now > (this.nextStone || 0)
    ) {
      this.nextStone = now + (0.09 + 0.33 * Math.random()) / (speed + 0.4);
      const freq = type === 'mud' ? 270 : type === 'dust' ? 1110 : 1470 + Math.random() * 1170;
      this.pulse(
        freq,
        (0.013 + 0.048 * b.slide + 0.023 * b.brake) * speed,
        0.07 + Math.random() * 0.079,
        true,
      );
    }
    tune('rolling', speed * (0.18 + 0.22 * b.buzz), f * (0.7 + v), 0.72 + v * 0.82);
    tune(
      'road',
      speed *
        (0.012 +
          0.023 * b.buzz +
          (type === 'dust'
            ? 0.058
            : type === 'gravel'
              ? 0.043
              : type === 'rock'
                ? 0.026
                : type === 'mud'
                  ? 0.021
                  : 0)),
      2180 - 1400 * v,
    );
    tune('braking', speed * (b.brake * 0.12 + b.slide * 0.29), 965 + v * 833);
    tune('tone', speed * b.brake * 0.12, 850 + v * 465 + 40 * Math.sin(now * 23));
    if (forest && !track?.open && this.nextBird < now) {
      this.nextBird = now + 4 + Math.random() * 9;
      this.pulse(2020, 0.013, 0.24, false, now, 3070);
      this.pulse(2410, 0.009, 0.21, false, now + 0.165, 1680);
    }
    if (this.nextHub < now && b.power < 0.15 && v > 0.063) {
      this.nextHub = now + 1 / (v * 46 + 3);
      this.pulse(3500 + Math.random() * 670, 0.052, 0.045, true);
      this.pulse(1770, 0.013, 0.025);
    }
    if (this.nextChain < now && b.power > 0.18 && v > 0.02) {
      this.nextChain = now + 0.061 + Math.random() * 0.058;
      this.pulse(1450, 0.052, 0.069, true);
      this.pulse(2840, 0.037, 0.026, true, now + 0.04);
    }
    if (
      (b.buzz > 0.18 || type === 'steps' || type === 'deck') &&
      speed > 0.012 &&
      !b.airborne &&
      this.next < now
    ) {
      let pitch = type === 'steps' ? 96 : type === 'deck' ? 161 : type === 'rock' ? 119 : 85;
      let n = 0;
      this.next = Math.max(now, this.next);
      while (this.next < now + 0.04 && n++ < 4) {
        let v = Math.max(b.buzz, type === 'steps' ? 0.53 : 0.246) * (0.61 + 0.39 * Math.random());
        this.pulse(pitch, v * 0.163, 0.099, false, this.next);
        this.pulse(478 + Math.random() * 655, v * 0.24, 0.088, true, this.next);
        this.next += (p.tread || (type === 'deck' ? 0.48 : 0.365)) / Math.max(b.v, 2);
      }
    }
  }
}

// A device or audio graph fault must never unwind the race loop. Keep
// unrelated layers playing and rate-limit retries for the failing call.
for (const method of ['start', 'stop', 'pulse', 'tick', 'react', 'impact', 'pickup', 'takeoff', 'slap']) {
  const operation = Sound.prototype[method];
  Sound.prototype[method] = function (...args) {
    if (this.retry?.[method] > performance.now()) return;
    try {
      return operation.apply(this, args);
    } catch (e) {
      this.retry ??= {};
      this.retry[method] = performance.now() + 1000;
      this.report('audio ' + method, e);
    }
  };
}
