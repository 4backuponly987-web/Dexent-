import { jerseys, sky } from './field.js';
import { ease, lane } from './lines.js';
import * as T from './three.js';
import { resources, illumination, horizonShader } from './material.js';
import { district, massif } from './streets.js';
import { clamp, bikes } from './physics.js';
import { cockpit, completeBike, distantBike, brace, release } from './bike.js';
import { tracks } from './routes.js';
const V = (...a) => new T.Vector3(...a);
const { sin, cos, atan, abs, min, max, floor } = Math;
const levels = [
  null,
  [0.88, 1, 94, 640, 0],
  [1, 1.25, 134, 1024, 1],
  [1, 1.65, 172, 1536, 1],
  [1, 2, 218, 2048, 1],
];
// Direction, key colour, distant air, horizon strip, longitude, direct light and visibility.
// The strips supply only the remote environment. All streets, hills and plants are in the world.
const climate = [
  [[-0.71, 1, 0.9], [1.14, 1.04, 0.9], [0.73, 0.83, 0.9], 0, 0.22, 1.02, 1.15],
  [[0.57, 0.96, -0.31], [1.09, 1, 0.88], [0.67, 0.78, 0.84], 3, -0.21, 0.89, 0.91],
  [[-0.96, 0.71, 0.29], [1.24, 1.02, 0.77], [0.91, 0.82, 0.72], 5, 0.08, 1, 0.98],
  [[0.72, 1, 0.52], [1.13, 1.04, 0.93], [0.76, 0.83, 0.86], 5, -0.1, 0.94, 1.04],
  [[0.37, 1, 0.54], [1.05, 1.01, 0.94], [0.68, 0.78, 0.79], 3, 0.1, 0.77, 0.86],
  [[-0.35, 1, 0.49], [1.14, 1.02, 0.88], [0.85, 0.8, 0.73], 3, 0.24, 1.11, 1.18],
  [[-0.48, 1, 0.61], [1.03, 1.01, 0.96], [0.67, 0.74, 0.74], 4, 0.04, 0.62, 0.74],
  [[0.59, 0.94, 0.83], [1.16, 1.01, 0.83], [0.82, 0.85, 0.86], 1, -0.08, 1.02, 1.17],
  [[-0.78, 0.85, 0.08], [1.14, 1.05, 0.93], [0.76, 0.84, 0.92], 2, -0.085, 1, 1.22],
  [[0.45, 1, -0.58], [1.01, 1, 0.98], [0.76, 0.83, 0.86], 0, 0.14, 0.67, 0.75],
];
climate.push(
  climate[8],
  climate[6],
  climate[8],
  [[0.66, 1, 0.45], [1.23, 1.01, 0.78], [0.94, 0.75, 0.59], 3, 0.2, 1.2, 1.21],
  climate[8],
);
const atlas = climate.slice();
const palettes = [0, 1, 2, 3, 4, 5, 7, 6, 4, 6, 8, 8, 6, 4, 13, 8, 0, 4, 6];
const suns = [
  [0.63, 1, 0.85],
  [-0.6, 1, 0.31],
  [0.78, 1, -0.37],
  [-0.8, 0.92, 0.52],
  [0.34, 1, 0.73],
];
for (let i = 0; i < palettes.length; i++) {
  let sky = (climate[i] = [...atlas[palettes[i]]]);
  if (i >= 14) {
    sky[0] = suns[i - 14];
    sky[6] = 1.28;
  }
  if (i === 9 || i === 11) sky[6] = 1.17;
  if (i === 12) sky[6] = 0.84;
}
climate[9][3] = 1;
climate[9][4] = 0.03;
climate[18][3] = 2;
climate[18][4] = -0.014;
climate[18][2] = [0.77, 0.84, 0.92];
climate[16][4] = 0.055;
climate[15][4] = 0.14;
function skyline(city, sky) {
  const [, , air, strip, longitude, energy] = climate[city];
  const mat = new T.ShaderMaterial({
    uniforms: {
      sky: { value: sky },
      elevation: { value: city === 18 ? 0.135 : city === 15 ? 0.072 : city === 16 ? 0.031 : 0 },
      skyline: { value: new T.Vector3(strip, longitude, energy) },
      air: { value: V(...air) },
    },
    vertexShader: `varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `${horizonShader}
    varying vec3 ray;
    void main(){gl_FragColor=vec4(panorama(ray),1.);}`,
    side: T.BackSide,
    depthWrite: false,
  });
  let obj = new T.Mesh(new T.SphereGeometry(345, 52, 32), mat);
  obj.renderOrder = 1;
  return obj;
}
function mist(n, color, rain) {
  const positions = new T.BufferAttribute(new Float32Array(n * (rain ? 6 : 3)), 3);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', positions);
  const common = { color, transparent: true, depthWrite: false };
  const cloud = rain
    ? new T.LineSegments(geometry, new T.LineBasicMaterial(common))
    : new T.Points(geometry, new T.PointsMaterial({ ...common, size: 0.045 }));
  cloud.visible = false;
  cloud.frustumCulled = false;
  cloud.renderOrder = 3;
  return cloud;
}
function lights(scene) {
  const a = new T.HemisphereLight(0xf3f9ff, 0xb49e89, 1.69),
    b = new T.DirectionalLight(0xffedcc, 2.13);
  b.position.set(-4, 8, 1);
  scene.add(a, b);
  return [a, b];
}
export class Renderer {
  constructor(el, opt, report = () => {}) {
    this.report = report;
    this.busy = 0;
    this.previewID = 0;
    this.queue = [];
    this.opt = opt;
    this.el = el;
    this.mobile = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 1;
    const r = (this.r = new T.WebGLRenderer({
      canvas: el,
      alpha: false,
      antialias: !this.mobile,
      stencil: false,
      powerPreference: 'high-performance',
    }));
    r.autoClear = false;
    r.info.autoReset = false;
    this.scene = new T.Scene();
    this.near = new T.Scene();
    this.cam = new T.PerspectiveCamera(78, 2, 0.043, 410);
    this.handleCam = new T.PerspectiveCamera(76, 2, 0.009, 3);
    this.key = lights(this.near);
    this.worldKey = lights(this.scene);
    this.map = new Map();
    this.ground = new T.Group();
    this.scene.add(this.ground);
    this.sunCam = new T.OrthographicCamera(-24, 24, 24, -24, 0.45, 114);
    this.city = -1;
    this.version = 0;
    this.pending = new Set();
    this.frames = 0;
    this.rivals = [];
    this.distant = [];
    this.frustum = new T.Frustum();
    this.box = new T.Box3();
    this.proj = new T.Matrix4();
    this.rain = mist(212, 0xbdd4e9, true);
    this.dust = mist(56, 0xfcc887, false);
    this.scene.add(this.rain, this.dust);
    try {
      this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessageerror = this.worker.onerror = (e) => {
        e.preventDefault();
        this.worker?.terminate();
        this.worker = null;
        this.pending.clear();
        this.busy = 0;
        this.queue.length = 0;
        this.report('geometry worker', e.message || 'Worker stopped. Using synchronous geometry.');
      };
      this.worker.onmessage = ({ data }) => {
        this.busy--;
        this.pump();
        let { version, city, id, index, attributes, near, cells } = data;
        if (version !== this.version || city !== this.city) return;
        if (data.preview) {
          if (data.preview === this.previewID) this.onDeck?.set(id, data);
          return;
        }
        this.pending.delete(id);
        let p = this.track.list[id];
        if (this.map.has(p) || p.end < this.at - 56 || p.start > this.at + this.far + 75) return;
        let g = new T.BufferGeometry();
        for (let name in attributes) g.setAttribute(name, new T.BufferAttribute(...attributes[name]));
        g.setIndex(new T.BufferAttribute(index, 1));
        g.userData.near = near;
        g.userData.cells = cells;
        g.computeBoundingSphere();
        this.insert(p, new T.Mesh(g, this.material));
      };
    } catch (e) {
      this.report('geometry worker', e);
      this.worker = null;
    }
    this.adapt = 1;
    this.avg = 0;
    this.scale = 1;
    this.shadowAt = -1e3;
  }
  pump() {
    while (this.worker && this.busy < 3 && this.queue.length) {
      const task = this.queue.shift();
      if (!task.preview && this.map.has(this.track.list[task.id])) {
        this.pending.delete(task.id);
        continue;
      }
      this.worker.postMessage(task);
      this.busy++;
    }
  }
  lost() {
    // Detach the old renderer callbacks before Three rebuilds the GL context.
    // Keep the source arrays and canvases for the next upload.
    this.clear();
    this.target?.dispose();
    this.target = null;
    const resources = new Set([
      this.material,
      this.shadowMat,
      this.u.surfaces.value,
      this.u.grain.value,
      this.skyTex,
    ]);
    for (const root of [this.scene, this.near])
      root.traverse((o) => {
        if (o.geometry) resources.add(o.geometry);
        if (o.material) resources.add(o.material);
        if (o.material?.map) resources.add(o.material.map);
      });
    for (const resource of resources) resource.dispose();
    this.r.renderLists.dispose();
  }
  restore() {
    this.r.resetState();
    this.scene.overrideMaterial = null;
    this.sky.visible = true;
    for (const tex of [this.skyTex, this.u.surfaces.value, this.u.grain.value]) tex.needsUpdate = true;
    this.apply();
  }
  async init(advance) {
    let { maps, normals, sky } = await resources(advance);
    this.skyTex = sky;
    Object.assign(this, illumination(maps, normals));
    this.settings();
    this.updateBike();
    this.course(0);
  }
  settings() {
    const old = this.quality;
    this.auto = this.opt.quality === 0;
    this.quality = this.opt.quality || (this.mobile ? 1 : 3);
    if (old && old !== this.quality) this.clear();
    this.adapt = 1;
    this.apply();
  }
  apply() {
    let [scale, limit, far, res, n] = levels[this.quality];
    this.far = far;
    this.scale = scale * min(devicePixelRatio, limit) * this.adapt;
    this.u.fogRange.value = far * 0.85 * (climate[this.city]?.[6] || 1);
    this.u.level.value = this.quality;
    this.u.normalOn.value = n;
    const atlas = this.u.surfaces.value,
      filter = this.quality === 4 ? 6 : this.quality === 3 ? 4 : this.quality === 2 ? 2 : 1;
    if (atlas.anisotropy !== filter) {
      atlas.anisotropy = filter;
      atlas.needsUpdate = true;
    }
    const shadow = this.opt.shadow && this.adapt > 0.62;
    if (this.target && (!shadow || this.target.width !== res)) {
      this.target.dispose();
      this.target = null;
    }
    if (shadow && !this.target) {
      this.target = new T.WebGLRenderTarget(res, res, {
        minFilter: T.NearestFilter,
        magFilter: T.NearestFilter,
      });
      this.target.depthTexture = new T.DepthTexture(res, res, T.UnsignedIntType);
    }
    this.u.depth.value = this.target?.depthTexture || null;
    this.u.shadowStep.value = shadow ? 1 / res : 0;
    this.u.fast.value = this.quality === 1 ? 1 : 0;
    this.shadowAt = -1e3;
    this.resize();
  }
  adjust(avg) {
    if (!this.auto) return;
    let before = this.adapt;
    if (avg > 0.037) this.adapt = max(0.57, this.adapt - (avg > 0.055 ? 0.24 : 0.12));
    else if (avg < 0.021) this.adapt = min(1, this.adapt + 0.08);
    if (before !== this.adapt) {
      if (before <= 0.62 !== this.adapt <= 0.62) {
        this.apply();
        return;
      }
      this.scale *= this.adapt / before;
      this.resize();
    }
  }
  resize() {
    const w = innerWidth,
      h = innerHeight,
      scale = min(this.scale, Math.sqrt((this.mobile ? 1250000 : 3900000) / (w * h)));
    const width = Math.max(2, Math.round(w * scale)),
      height = Math.max(2, Math.round(h * scale));
    if (width !== this.el.width || height !== this.el.height) this.r.setSize(width, height, false);
    this.cam.aspect = this.handleCam.aspect = w / h;
    this.handleCam.fov = clamp(77 + 0.33 * (this.opt.fov - 78) + (1.97 - w / h) * 16, 65, 105);
    this.handleCam.updateProjectionMatrix();
    this.cam.updateProjectionMatrix();
  }
  updateBike(setup = this.setup, model = this.opt.bike) {
    if (!setup) setup = { paint: '#ff5914', grips: '#202529', rim: 0 };
    const previous = this.setup;
    this.setup = {
      ...setup,
      base: setup.reach ? setup.reach / 1000 : bikes[model].base,
      model: setup.reach ? 'D   /   0 1' : bikes[model].name.split(' ')[0].toUpperCase().split('').join(' '),
    };
    if (
      previous &&
      ['base', 'paint', 'grips', 'rim', 'bars', 'saddle', 'pedals', 'decal', 'model'].every(
        (key) => previous[key] === this.setup[key],
      )
    )
      return;
    for (let g of [this.hands, this.rider, this.ghost, this.brace]) if (g) release(g.group);
    this.hands = cockpit(this.setup);
    this.brace = brace(this.setup.paint);
    this.brace.group.visible = false;
    this.near.add(this.brace.group);
    this.rider = completeBike(this.setup);
    this.ghost = completeBike(this.setup, true);
    this.scene.add(this.rider.group, this.ghost.group);
    this.near.add(this.hands.group);
    this.tint = [];
    this.hands.group.traverse((o) => {
      if (o.material?.vertexColors) this.tint.push(o.material.color);
    });
  }
  clear() {
    for (const v of this.map.values()) {
      this.ground.remove(v);
      v.geometry.dispose();
    }
    this.map.clear();
    this.onDeck = null;
    this.previewS = null;
    this.queue.length = 0;
    this.previewID++;
    this.version++;
    this.pending.clear();
    this.shadowAt = -1e3;
  }
  course(city) {
    if (this.city === city) return;
    this.clear();
    this.city = city;
    if (this.massif) {
      this.scene.remove(this.backSlope);
      this.backSlope.geometry.dispose();
      this.backSlope = null;
      this.scene.remove(this.massif);
      this.massif.geometry.dispose();
      this.massif = null;
    }
    this.track = tracks[city];
    if (this.track.open) {
      this.massif = massif(this.track, this.material);
      this.scene.add(this.massif);
      const rear = new T.BufferGeometry(),
        src = this.massif.geometry;
      for (const k in src.attributes) rear.setAttribute(k, src.attributes[k]);
      rear.setIndex(src.index);
      this.backSlope = new T.Mesh(rear, this.material);
      this.backSlope.visible = false;
      this.scene.add(this.backSlope);
    }
    if (this.sky) {
      release(this.sky);
    }
    this.sky = skyline(city, this.skyTex);
    this.scene.add(this.sky);
    // Share uniforms so the far slope fades into the exact pixel behind it.
    for (const name of ['sky', 'air', 'skyline', 'elevation'])
      this.u[name].value = this.sky.material.uniforms[name].value;
    this.u.basin.value = this.track.open ? 1 : 0;
    const u = this.u;
    const [dir, color, haze, , , strength, visibility] = climate[city];
    u.shine.value.set(...dir).normalize();
    u.warmth.value.set(...color);
    u.haze.value.setRGB(...haze);
    u.light.value = strength;
    u.fogRange.value = this.far * 0.85 * visibility;
    this.key[1].color.setRGB(...color);
  }
  insert(p, obj) {
    if (obj.geometry.userData.cells) obj.material = [this.material];
    this.map.set(p, obj);
    this.ground.add(obj);
  }
  // Decode upcoming highlight districts in the worker while the preceding
  // camera is still on screen. Keep typed arrays off the GPU until the cut.
  prepare(s) {
    if (!this.worker || this.previewS === s) return;
    this.previewID++;
    this.queue = this.queue.filter((item) => !item.preview);
    this.previewS = s;
    this.onDeck = s == null ? null : new Map();
    if (!this.onDeck) return;
    for (let p of this.track.list) {
      if (p.end < s - 34 || p.start > s + Math.min(96, this.far)) continue;
      this.queue.push({
        city: this.city,
        id: p.id,
        version: this.version,
        budget: this.quality === 1,
        preview: this.previewID,
      });
    }
    this.pump();
  }
  stream(s, preload = false) {
    const t = this.track;
    this.at = s;
    const budget = this.quality === 1;
    const far = this.far * (0.52 + 0.48 * this.adapt),
      detail =
        (budget ? 29 : this.quality === 2 ? 43 : this.quality === 3 ? 66 : 99) * (0.74 + 0.26 * this.adapt);
    let edge = s,
      back = s;
    for (let p of t.list) {
      let dist = p.start - s;
      let obj = this.map.get(p);
      if (obj && (p.end < s - 87 || dist > this.far + 75)) {
        this.ground.remove(obj);
        obj.geometry.dispose();
        this.map.delete(p);
        continue;
      }
      if (
        p.end < s - (this.behind ? 62 : 32) ||
        dist >= (this.cinematic ? Math.min(this.far, 94) + 8 : this.far + 58)
      ) {
        if (obj) obj.visible = false;
        continue;
      }
      if (!obj && this.onDeck?.has(p.id)) {
        const { attributes, index, near, cells } = this.onDeck.get(p.id);
        const g = new T.BufferGeometry();
        for (let k in attributes) g.setAttribute(k, new T.BufferAttribute(...attributes[k]));
        g.setIndex(new T.BufferAttribute(index, 1));
        g.userData.near = near;
        g.userData.cells = cells;
        g.computeBoundingSphere();
        obj = new T.Mesh(g, this.material);
        this.insert(p, obj);
        this.onDeck.delete(p.id);
      }
      if (!obj) {
        if (this.worker && dist > this.far - (preload ? 0 : 30)) {
          if (!this.pending.has(p.id) && this.pending.size < 6) {
            this.pending.add(p.id);
            this.queue.unshift({ city: this.city, version: this.version, id: p.id, budget });
            this.pump();
          }
          continue;
        }
        obj = district(t, this.city, p, this.material, budget);
        this.insert(p, obj);
      }
      obj.visible = dist < far && p.end > s - (this.behind ? 60 : 10);
      if (obj.visible) {
        edge = max(edge, p.end);
        back = min(back, p.start);
        const g = obj.geometry;
        g.setDrawRange(0, dist > detail ? g.userData.near : g.index.count);
      }
    }
    if (this.massif) {
      const g = this.massif.geometry,
        { step, stride } = g.userData;
      const first = max(0, floor(edge / step) - 2);
      const past = max(0, floor((s - 343) / step)),
        stop = Math.ceil(back / step);
      this.backSlope.geometry.setDrawRange(past * stride, (stop + 2 - past) * stride);
      this.backSlope.visible = back > 0 && this.behind;
      g.setDrawRange(first * stride, Math.max(0, Math.ceil((s + 350) / step) - first) * stride);
    }
  }
  visibility(cam, shadow = false) {
    if (!this.track.open) return;
    cam.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(
      this.proj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
    );
    for (const o of this.map.values()) {
      const g = o.geometry;
      if (!o.visible || !g.userData.cells) continue;
      const cap = g.drawRange.count;
      let end = -1,
        index = 0;
      // Reuse the group's objects rather than reallocating per cell.
      for (const b of g.userData.cells) {
        if (b[0] >= cap) break;
        this.box.min.set(b[2] - 0.4, b[3] - 0.4, b[4] - 0.4);
        this.box.max.set(b[5] + 0.4, b[6] + 0.4, b[7] + 0.4);
        if (!this.frustum.intersectsBox(this.box)) continue;
        if (b[0] === end) g.groups[index - 1].count += b[1];
        else {
          const z = g.groups[index] || (g.groups[index] = { materialIndex: 0 });
          z.start = b[0];
          z.count = b[1];
          index++;
        }
        end = b[0] + b[1];
      }
      g.groups.length = index;
    }
  }

  shadow(s, x) {
    if (
      !this.target ||
      (abs(this.shadowAt - s) < (this.quality <= 1 ? 6.4 : 3.2) && abs(this.shadowX - x) < 3)
    )
      return;
    const cam = this.sunCam,
      r = this.r,
      scene = this.scene,
      pt = V(...this.track.pos(s + 11, x, 1));
    pt.y = this.track.road(s + 11, undefined, x) + 1;
    cam.position.copy(pt).addScaledVector(this.u.shine.value, 60);
    cam.lookAt(pt);
    cam.updateMatrixWorld();
    this.u.matrixSun.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    let vis = this.rider.group.visible;
    const dormant = [];
    for (const far of this.distant)
      if (far?.visible) {
        far.visible = false;
        dormant.push(far);
      }
    for (const bot of this.rivals)
      if (bot?.group.visible) {
        bot.group.visible = false;
        dormant.push(bot.group);
      }
    if (this.massif) {
      this.massif.visible = false;
      dormant.push(this.massif);
      if (this.backSlope.visible) {
        dormant.push(this.backSlope);
        this.backSlope.visible = false;
      }
      this.visibility(cam, true);
    }
    for (let [p, mesh] of this.map)
      if (mesh.visible && p.start > s + 43) {
        dormant.push(mesh);
        mesh.visible = false;
      }
    const rain = this.rain.visible,
      dust = this.dust.visible;
    this.rain.visible = this.dust.visible = false;
    this.rider.group.visible = this.ghost.group.visible = this.sky.visible = false;
    scene.overrideMaterial = this.shadowMat;
    r.setRenderTarget(this.target);
    r.clear();
    r.render(scene, cam);
    this.sky.visible = true;
    this.rain.visible = rain;
    this.dust.visible = dust;
    this.rider.group.visible = vis;
    scene.overrideMaterial = null;
    r.setRenderTarget(null);
    for (let obj of dormant) obj.visible = true;
    this.shadowAt = s;
    this.shadowX = x;
  }
  skyState(b, env, menu) {
    const [dir, color, haze, , , strength, visibility] = climate[this.city];
    const u = this.u,
      clock = env.seconds ?? b.worldClock ?? b.elapsed;
    const w = env.weather || 0,
      wet = sky(w, clock);
    const fog = w === 3,
      rain = w === 2 ? 1 : w === 4 ? clamp((wet - 0.42) * 2) : 0;
    const shade = w === 1 ? 0.56 : fog ? 0.69 : wet * 0.59;
    const dusk = env.light || 0;
    u.shine.value.set(dir[0] - 0.5 * dusk, dir[1] - 0.44 * dusk, dir[2]).normalize();
    u.haze.value.setRGB(haze[0] + dusk * 0.09, haze[1] - dusk * 0.07, haze[2] - dusk * 0.18);
    u.warmth.value.set(color[0] + dusk * 0.09, color[1] - 0.14 * dusk, color[2] - 0.29 * dusk);
    u.light.value = strength * (1 - shade);
    u.moisture.value = wet;
    this.worldKey[1].position.copy(u.shine.value).multiplyScalar(8);
    for (const pair of [this.worldKey, this.key]) {
      pair[1].color.setRGB(u.warmth.value.x, u.warmth.value.y, u.warmth.value.z);
      pair[0].intensity = 1.49 + 0.29 * (1 - u.light.value);
    }
    this.worldKey[1].intensity = 2.01 * u.light.value;
    u.fogRange.value =
      (this.massif ? max(226, this.far * 1.16) : this.far * 0.85) *
      visibility *
      (fog ? 0.43 : 1 - shade * 0.52);
    this.sky.material.uniforms.air.value.copy(u.warmth.value).multiplyScalar(0.77);
    this.sky.material.uniforms.skyline.value.z = 1 - shade * 0.49;
    if (this.lastLight !== dusk) {
      this.lastLight = dusk;
      this.shadowAt = -1e3;
    }
    const cloud = this.rain,
      part = this.dust;
    cloud.visible = rain > 0.003 && !menu;
    if (cloud.visible) {
      cloud.material.opacity = 0.35 * rain;
      const a = cloud.geometry.attributes.position;
      for (let j = 0; j < a.count / 2; j++) {
        const x = b.x + sin(j * 2.334 + clock * 0.2) * 7,
          y = b.y + 8 - ((clock * 11 + j * 4.57) % 10),
          z = b.s + ((j * 6.073 + clock * 0.54) % 19) - 2;
        const xyz = this.track.pos(z, x);
        a.setXYZ(j * 2, xyz[0], y, xyz[2]);
        a.setXYZ(j * 2 + 1, xyz[0] + 0.035, y + 0.34, xyz[2] + 0.06);
      }
      a.needsUpdate = true;
    }
    const loose = this.track.at(b.s).wild;
    part.visible = !menu && b.v > 3 && !b.airborne && (wet > 0.5 || loose || b.slide > 0.22);
    if (part.visible) {
      part.material.opacity = clamp(
        ((0.1 + b.brake * 0.63 + b.slide * 0.76 + wet * 0.2) * b.v) / 13,
        0.045,
        0.81,
      );
      part.material.color.setHex(wet > 0.5 ? (loose ? 0x77513b : 0xc4d7eb) : 0xdabd99);
      const a = part.geometry.attributes.position;
      for (let j = 0; j < a.count; j++) {
        let f = (clock * 2.21 + j * 0.37) % 1,
          d = j % 2 ? -1 : 1,
          o = this.track.pos(b.s + 0.88 - f * 2.46, b.x + d * (0.12 + 0.63 * f) * sin(j * 17));
        a.setXYZ(j, o[0], b.y + 0.13 + sin(f * 3.14) * (0.06 + wet * 0.44 + 0.25 * b.slide), o[2]);
      }
      a.needsUpdate = true;
    }
  }
  draw(b, { ghost = null, replay = null, menu = false, garage = false, rivals = [], env = this.opt } = {}) {
    const t = this.track,
      r = this.r,
      cam = this.cam,
      opt = this.opt,
      s = b.s;
    const third = !!replay,
      fall = b.fall || 0,
      side = b.side || 1,
      look = b.look || 0,
      hitType = Math.round(b.kind);
    const down = ease(fall / 0.213),
      up = ease((fall - 0.41) / 0.369),
      pick = ease((fall - 0.569) / 0.26),
      mount = ease((fall - 0.747) / 0.253);
    const roll = side * (hitType === 1 ? 1.16 : hitType === 2 ? 0.56 : 0.84) * down * (1 - up);
    const loose = fall > 0.093 && fall < 0.849;
    this.cinematic = third;
    this.behind = (t.open && Math.cos(b.angle) < 0.45) || look > 0.015 || third || !!b.twist || !!b.flip;
    this.u.clock.value = this.frameTime ?? performance.now() * 0.001;
    const battle = rivals.some((o) => o.b && abs(o.b.s - s) < 4 && abs(o.b.x - b.x) < 3.2);
    this.u.cheer.value = b.airborne || fall || b.hit > 0.15 || battle || s > t.end - 48 ? 1.42 : 0.21;
    this.stream(s);
    this.skyState(b, env, menu || garage);
    r.info.reset();
    const a = b.angle,
      p = t.pos(s, b.x),
      F = V(sin(a), 0, -cos(a)),
      R = V(cos(a), 0, sin(a)),
      U = V(0, 1, 0),
      O = V(p[0], b.y, p[2]);
    const movement = opt.shake,
      shock = movement * (0.064 * b.hit + b.buzz * 0.011 * sin(s * 14.3) + b.buzz * 0.007 * cos(s * 9.72));
    const lean = b.lean,
      pitch = b.pitch,
      angle = a + 0.18 * b.bar;
    const ground = Math.atan(t.grade(s, undefined, b.x)),
      sag = (b.front + b.rear - 0.095) * 0.73;
    const headPitch = clamp(
      0.44 * pitch +
        0.435 *
          atan(
            (t.road(s + 6 * (t.open ? cos(b.vel) : 1), undefined, b.x + 6 * sin(b.vel - t.dir(s))) -
              t.road(s, undefined, b.x)) /
              6,
          ) -
        0.285 -
        0.083 * b.manual -
        b.brake * 0.018 +
        shock * 0.54,
      -1.04,
      0.29,
    );
    const now = this.u.clock.value;
    if (
      !this.head ||
      this.head.track !== t ||
      abs(s - this.head.s) > 4 ||
      now - this.head.at > 0.25 ||
      menu ||
      garage ||
      third
    )
      this.head = { pitch: headPitch, at: now, s, track: t };
    const head = this.head;
    head.pitch +=
      (headPitch - head.pitch) * (1 - Math.exp(-clamp(now - head.at, 0.003, 0.1) * (10 + movement * 7)));
    head.at = now;
    head.s = s;
    this.rider.group.visible = third || garage || loose;
    const spin = (group, state, crashing = false) => {
      let z = state.fall || 0,
        slip = state.side || 1;
      let q = crashing ? ease(z / 0.24) * (1 - ease((z - 0.56) / 0.27)) : 0;
      let pivot = V(0, 0.86, 0);
      group.rotation.set(
        state.pitch + state.flip,
        -state.angle - state.twist + state.whip * 0.76,
        -state.lean - state.table - slip * q * 1.38,
        'YXZ',
      );
      if (state.flip && (!crashing || z < 0.22))
        group.position.add(pivot).sub(pivot.clone().applyQuaternion(group.quaternion));
      if (q > 0) group.position.addScaledVector(U, q * 0.275);
    };
    if (loose && !third) {
      const g = this.rider.group;
      this.rider.pose(b, true);
      g.position
        .copy(O)
        .addScaledVector(F, 1.02 * (1 - mount))
        .addScaledVector(R, -side * 0.655 * (1 - pick));
      g.position.y = t.road(s + 1.02 * (1 - mount), undefined, b.x);
      spin(g, { ...b, angle: a + side * 0.28 * (1 - pick), flip: 0, twist: 0, table: 0, whip: 0 }, true);
    }
    if (third || garage) {
      this.rider.pose(b, garage);
      this.rider.group.position.copy(O);
      this.rider.group.rotation.set(pitch, -a, -lean, 'YXZ');
      const g = this.rider.group;
      if (garage) {
        g.rotation.x = 0;
        g.rotation.z = ground * cos(this.orbit || 0);
        g.rotation.x = ground * sin(this.orbit || 0);
        g.position.addScaledVector(R, 0.77);
        g.rotation.y += Math.PI * 0.5 + (this.orbit || 0);
        cam.position
          .copy(O)
          .addScaledVector(F, -2.65)
          .addScaledVector(R, -0.48)
          .addScaledVector(U, 1.13 + (this.rise || 0));
        cam.lookAt(
          O.clone()
            .addScaledVector(U, 0.615)
            .addScaledVector(R, 0.77 - 1.13 / (this.zoom || 1)),
        );
      } else {
        spin(g, b, !!fall);
        const n = replay.angle || 0,
          at = replay.anchor ?? s;
        const progress = replay.progress || 0;
        // Camera stations follow the current ride corridor. Fixed views only
        // stay fixed on straight sections where the rider cannot be occluded.
        let lead = [-3.6, 2.65, -2.45, 1.59, -2.65, 3.65][n];
        let station = clamp(
          n === 1 || n === 5 ? clamp(at + lead, s - 3.8, s + 4.84) : s + lead,
          0,
          t.end + 2.6,
        );
        let height = [1.53, 0.68, 1.45, 1.69, 3.12, 1.41][n];
        let [lo, hi] = lane(t, station, b.x),
          p = t.at(station);
        const limit = 2.08;
        if (n === 4 && (!p.wild || p.section)) height = limit;
        let shift = n === 0 ? 0 : n === 4 ? 0.47 : n === 2 ? 0.79 + 0.17 * sin(Math.PI * progress) : 1;
        const left = replay.left ?? b.x > (lo + hi) * 0.5;
        let lateral = clamp(
          b.x + shift * (left ? -1 : 1) * Math.min(2.71, Math.max(b.x - lo, hi - b.x)),
          lo + 0.37,
          hi - 0.37,
        );
        if (n === 5) lateral = clamp(b.x - 1.52, lo + 0.42, hi - 0.42);
        if (t.open) {
          for (let o of p.localBlocks)
            if (abs(o.s - station) < o.r + 0.7 && abs(o.x - lateral) < o.r + 0.79)
              lateral = clamp(o.x + (o.x < b.x ? 1 : -1) * (o.r + 0.84), lo + 0.3, hi - 0.3);
        }
        if (p.fork) lateral = clamp(b.x, lo + 0.39, hi - 0.39);
        if (n === 1 && p.void && station < p.start + p.void) height = Math.max(height, 1.42);
        let xyz = t.pos(station, lateral, height);
        xyz[1] = Math.max(t.road(station, p, lateral) + height, b.y + (n === 1 ? 0.05 : height * 0.61));
        // Test the sightline against the same height field as the tyres.
        // Lift the camera over convex lips, low walls and track furniture.
        for (let i = 1; i < 19; i++) {
          const k = i / 19,
            sample = s + (station - s) * k,
            x = b.x + (lateral - b.x) * k;
          const slice = t.at(sample),
            [l, h] = lane(t, sample, x);
          let floor = t.road(sample, slice, x);
          if (t.open)
            for (const o of slice.localBlocks)
              if (Math.abs(o.s - sample) < o.r + 0.15 && Math.abs(o.x - x) < o.r + 0.18)
                floor += Math.min(2.2, o.h);
          if (slice.void && sample < slice.start + slice.void) floor -= 3.2;
          if (x < l || x > h) floor += 1.6;
          if (
            slice.obstacle &&
            Math.abs(sample - slice.start - slice.obstacle[0]) < 0.66 &&
            Math.abs(x - slice.obstacle[1]) < slice.obstacle[2] + 0.2
          )
            floor += slice.obstacle[3];
          xyz[1] = Math.max(xyz[1], Math.min(b.y + 3.32, (floor + 0.255 - (b.y + 0.83) * (1 - k)) / k));
        }
        cam.position.set(...xyz);
        let aim = O.clone().addScaledVector(U, fall ? 0.67 : 0.906);
        if (cam.position.distanceTo(aim) < 1.77)
          cam.position.y += 1.92 * (1 - ease((cam.position.distanceTo(aim) - 0.71) / 1.06));
        cam.lookAt(aim);
        cam.rotateZ(-lean * 0.07);
      }
    } else if (menu) {
      cam.position.copy(O).addScaledVector(U, 1.42);
      cam.rotation.set(-0.165 + 0.61 * pitch, -a - 0.025, -0.032, 'YXZ');
    } else {
      cam.position
        .copy(O)
        .addScaledVector(F, 0.045 + b.brake * 0.102 - b.manual * 0.176 - down * (1 - mount) * 0.685)
        .addScaledVector(R, 0.33 * sin(lean) + side * 0.132 * down * (1 - mount));
      cam.position.y +=
        1.56 -
        sag -
        shock -
        abs(sin(lean)) * 0.15 -
        b.brake * 0.044 -
        1.17 * down +
        0.736 * up +
        0.434 * mount +
        0.032 * down * (1 - up) * sin(fall * 44);
      if (fall) cam.position.y = Math.max(cam.position.y, t.road(s, undefined, b.x) + 0.23);
      cam.rotation.set(
        head.pitch +
          b.flip +
          0.19 * look -
          down * (1 - mount) * (0.073 + 0.326 * up) +
          (hitType === 2 ? -0.975 : hitType === 3 ? 0.37 : -0.04) * sin(Math.PI * clamp(fall / 0.38)),
        -angle + 0.115 * b.whip - 3.064 * look - b.twist + side * down * (1 - mount) * 0.11,
        -lean * 0.44 -
          roll -
          b.table * 0.32 +
          0.13 * sin(look * 3.14) +
          0.004 * movement * b.buzz * sin(s * 17),
        'YXZ',
      );
    }
    cam.fov = garage
      ? 45 / (this.zoom || 1)
      : third
        ? [54, 71, 66, 72, 56, 61][replay.angle || 0]
        : menu
          ? 70
          : clamp(opt.fov + clamp((b.v - 3) / 21) * 5.3, 54, 110);
    cam.updateProjectionMatrix();
    this.sky.position.copy(cam.position);
    this.u.rider.value.copy(O);
    this.u.bearing.value.set(sin(a), -cos(a), menu || garage ? 0 : loose || third ? -1 : 1);
    this.u.spinPose.value.set(
      0.83 * sin(lean),
      0.13 * b.brake + 0.15 * b.hit + 0.19 * sag,
      0.173 * cos(b.crank),
      0.173 * sin(b.crank),
    );
    let traces = this.u.contact.value;
    for (let i = 0; i < 4; i++) traces[i].set(0, 0, 0, 0);
    if (garage || (!menu && !b.airborne && !loose)) {
      let base = garage ? this.rider.group.position : O,
        v = garage ? -this.rider.group.rotation.y : a;
      traces[0].set(base.x, base.z, sin(v), -cos(v));
    }
    for (const v of this.rivals) if (v) v.group.visible = false;
    for (const far of this.distant) if (far) far.visible = false;
    for (const { id, b: other } of rivals) {
      if (!other || abs(other.s - b.s) > 83 || (t.open && abs(other.x - b.x) > 94)) continue;
      const pt = t.pos(other.s, other.x);
      const diff =
        (pt[0] - cam.position.x) ** 2 +
        (pt[2] - cam.position.z) ** 2 +
        (other.y + 0.83 - cam.position.y) ** 2;
      if (diff > (this.quality === 1 ? 23 : 37) ** 2 && !other.airborne && !other.fall) {
        let hull = this.distant[id];
        if (!hull) {
          hull = this.distant[id] = distantBike(jerseys[id]);
          this.scene.add(hull);
        }
        hull.visible = true;
        hull.position.set(pt[0], other.y, pt[2]);
        spin(hull, other);
        continue;
      }
      let v = this.rivals[id];
      if (!v) {
        v = this.rivals[id] = completeBike({
          paint: jerseys[id],
          base: 1.28,
          grips: '#27282b',
          rim: 1,
          model: 'TEAM',
        });
        this.scene.add(v.group);
      }
      v.group.visible = true;
      if (abs(other.s - s) < 36 || this.frames % 3 === 0) v.pose(other);

      v.group.position.set(pt[0], other.y, pt[2]);
      if (!other.airborne && !other.fall && id < 3)
        traces[id + 1].set(pt[0], pt[2], sin(other.angle), -cos(other.angle));
      spin(v.group, other, !!other.fall);
    }
    this.shadow(s, b.x);
    if (this.massif) this.visibility(cam);
    let gr = this.ghost.group;
    gr.visible = !!ghost && abs(ghost.s - s) < 67 && abs(ghost.s - s) > 0.8;
    if (gr.visible) {
      this.ghost.pose(ghost);
      const pt = t.pos(ghost.s, ghost.x);
      gr.position.set(pt[0], ghost.y, pt[2]);
      spin(gr, ghost, !!ghost.fall);
    }
    r.clear();
    r.render(this.scene, cam);
    if (!third && !menu && !garage) {
      this.brace.group.visible = loose;
      if (loose) this.brace.pose(fall, side);
      let hand = this.hands,
        z = clamp(pitch - head.pitch - 0.251, -0.34, 0.44);
      hand.group.visible = !loose && look < 0.59;
      const lost = fall ? (fall < 0.2 ? ease(fall / 0.116) : 1 - ease((fall - 0.835) / 0.165)) : 0;
      hand.group.position.set(
        0.018 * sin(b.spin * 0.34) * b.power - 0.028 * lean + look * 1.18 + 0.118 * b.whip - 0.076 * b.table,
        -0.255 + z * 0.201 + shock * 0.65 - 0.025 * b.brake - 0.59 * lost - 0.57 * look - sag * 0.4,
        -0.621 + 0.035 * b.brake + 0.032 * b.manual + 0.012 * b.hit,
      );
      hand.group.rotation.set(
        0.783 + z * 0.64 + 0.014 * sin(s * 18) * movement * b.buzz,
        -b.bar * 0.94 - 0.046 * lean + 0.77 * b.whip + 0.68 * look + (b.wear?.[3] || 0) * 0.08 * b.bend,
        -lean * 0.56 + 0.019 * b.power * sin(b.crank) - side * lost * 0.49 - b.table * 0.76,
        'YXZ',
      );
      hand.front.rotation.x = -b.spin;
      hand.front.rotation.z = (b.wear?.[0] || 0) * 0.066 * sin(b.spin);
      for (const c of this.tint) c.setRGB(1 - 0.21 * b.dirt, 1 - 0.33 * b.dirt, 1 - 0.42 * b.dirt);
      hand.fork.position.y = b.front - 0.04;
      hand.fork.position.z = (b.front - 0.04) * 0.42;
      hand.flex(b.brake, b.front, b.lean, b.whip, b.table, b.hit, b.manual, b.power * sin(b.crank), b.bar);
      const sun = this.u.shine.value;
      this.key[1].position.set(
        sun.x * cos(a) + sun.z * sin(a),
        sun.y,
        0.25 + sun.z * cos(a) - sun.x * sin(a),
      );
      this.key[1].intensity = this.u.light.value * (t.width(s) < 1.9 ? 0.79 : 2.33);
      hand.pull(b.brake);
      r.clearDepth();
      r.render(this.near, this.handleCam);
    }
    this.frames++;
  }
}
