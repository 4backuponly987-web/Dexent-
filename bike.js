import * as T from './three.js';
import { mergeGeometries } from './merge.js';
import { clamp, PI } from './physics.js';
import { canvas } from './material.js';
const V = (...a) => new T.Vector3(...a);
const steel = 0x4f5864,
  graphite = 0x23272e,
  black = 0x0b0f14,
  grey = 0xb6bec9,
  orange = 0xff5016;
// Finish classes travel with the batched vertices, so changing from a
// brushed crown to a tyre or woven jersey doesn't split the draw call.
const METAL = 0,
  SILK = 1,
  TREAD = 2,
  WEAVE = 3,
  COAT = 4,
  LENS = 5;
function finishModel(shader) {
  shader.vertexShader =
    'attribute float finishId; varying float finishV; varying vec3 rest;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
     finishV=finishId; rest=position;`,
    );
  shader.fragmentShader =
    'varying float finishV; varying vec3 rest;\n' +
    shader.fragmentShader
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
    float kind=finishV;
    vec3 q=fract(floor(rest*1117.)*.1031);
    q+=dot(q,q.zyx+33.33);
    float pore=fract((q.x+q.y)*q.z);
    float fabric=step(2.5,kind)*(1.-step(3.5,kind));
    float casing=step(1.5,kind)*(1.-step(2.5,kind));
    float clean=1.-max(casing,fabric);
    float gloss=step(3.5,kind);
    float hard=1.-step(1.5,kind);
    float bright=step(.5,kind)*(1.-step(1.5,kind));
    float seam=sin(dot(rest,vec3(2165.,1044.,899.)))*sin(dot(rest,vec3(-813.,1981.,3161.)));
    diffuseColor.rgb*=1.+(pore-.52)*(.115+.23*fabric+.24*casing)+.18*fabric*seam;
    diffuseColor.rgb*=1.-.16*hard+.15*gloss;`,
      )
      .replace(
        '#include <lights_phong_fragment>',
        `#include <lights_phong_fragment>
    material.specularColor=vec3(.022+.032*casing+.12*gloss+.116*hard+.35*bright);
    material.specularShininess=12.+10.*casing+84.*hard+60.*gloss;
    vec3 ray=normalize(vViewPosition);
    vec3 refl=reflect(-ray,normal);
    float edge=pow(1.-max(0.,dot(normal,ray)),3.0);
    float horizon=smoothstep(-.16,.41,refl.y);
    vec3 bounce=mix(vec3(.016,.012,.009),vec3(.165,.20,.243),horizon);
    float band=pow(max(0.,1.-abs(refl.y-.29+refl.x*.26)),18.);
    float stripe=pow(max(0.,1.-abs(refl.x*.41+refl.z*.83+.28)),26.);
    bounce+=vec3(.53,.52,.49)*band+vec3(.41,.46,.52)*stripe;
    float metal=clean*(.049+.18*bright+.031*gloss+.36*step(4.5,kind));
    totalEmissiveRadiance+=bounce*(metal+edge*(.035*fabric+.042*casing+.25*clean));
    totalEmissiveRadiance+=vec3(.027,.03,.033)*edge*fabric;`,
      );
}
function craft(g, surface = METAL) {
  const pieces = [];
  function add(geo, col, center = [0, 0, 0], scale = [1, 1, 1], rotation, kind = surface) {
    const q = Array.isArray(rotation)
      ? new T.Quaternion().setFromEuler(new T.Euler(...rotation))
      : rotation || new T.Quaternion();
    geo.applyMatrix4(new T.Matrix4().compose(V(...center), q, V(...scale)));
    geo.deleteAttribute('uv');
    const count = geo.attributes.position.count;
    const colors = new Float32Array(count * 3),
      c = new T.Color(col);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    geo.setAttribute('finishId', new T.BufferAttribute(new Uint8Array(count).fill(kind), 1));
    pieces.push(geo);
  }
  function box(p, d, c, r, k) {
    add(new T.BoxGeometry(), c, p, d, r, k);
  }
  function oval(p, d, c, r, seg = 12, k) {
    add(new T.SphereGeometry(1, seg, Math.max(5, Math.floor(seg * 0.58))), c, p, d, r, k);
  }
  function tube(a, b, r, c, r2 = r, n = 10, k) {
    let p = V(...a),
      d = V(...b).sub(p),
      l = d.length();
    if (l < 1e-5) return;
    add(
      new T.CylinderGeometry(r2, r, l, n),
      c,
      p.addScaledVector(d, 0.5).toArray(),
      [1, 1, 1],
      new T.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()),
      k,
    );
  }
  function cable(points, r, c, n = 14, k = surface) {
    add(
      new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => V(...p))), n, r, 6),
      c,
      undefined,
      undefined,
      undefined,
      k,
    );
  }
  // Elliptical sections along a centreline. Frame directions stay continuous
  // over changes in taper. Optional baffles break the silhouette of jerseys.
  function shell(points, col, k = surface, N = 14, creases = 0) {
    const pts = [],
      idx = [],
      centers = points.map((p) => V(...p.slice(0, 3)));
    let A = V(1, 0, 0);
    for (let i = 0; i < points.length; i++) {
      const d = centers[Math.min(i + 1, centers.length - 1)]
        .clone()
        .sub(centers[Math.max(0, i - 1)])
        .normalize();
      if (Math.abs(d.dot(A)) > 0.975) A = V(0, 1, 0);
      A.addScaledVector(d, -A.dot(d)).normalize();
      let B = V().crossVectors(d, A).normalize();
      const [x, y, z, w, h = w] = points[i];
      for (let j = 0; j < N; j++) {
        let a = (j * 2 * PI) / N,
          f = 1 + creases * (0.61 * Math.cos(3 * a + i * 0.74) + 0.43 * Math.cos(5 * a - i * 1.71));
        const u = w * Math.cos(a) * f,
          v = h * Math.sin(a) * f;
        pts.push(x + A.x * u + B.x * v, y + A.y * u + B.y * v, z + A.z * u + B.z * v);
        const b = i * N + j,
          e = i * N + ((j + 1) % N);
        if (i) idx.push(b - N, e - N, b, e - N, e, b);
      }
    }
    const end = (points.length - 1) * N;
    for (let j = 2; j < N; j++) idx.push(0, j, j - 1, end, end + j - 1, end + j);
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    add(geo, col, undefined, undefined, undefined, k);
  }
  function finish(color = 0x96eaff, ghost = false) {
    const geometry = mergeGeometries(pieces);
    pieces.length = 0;
    const mat = ghost
      ? new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.42, depthWrite: false })
      : new T.MeshPhongMaterial({ vertexColors: true });
    if (!ghost) mat.onBeforeCompile = finishModel;
    const obj = new T.Mesh(geometry, mat);
    g.add(obj);
    return obj;
  }
  return { add, box, oval, tube, cable, shell, finish };
}
function wheel(parent, setup, hi = false, ghost = false, team = false) {
  const w = new T.Group();
  parent.add(w);
  const { add, box, tube, finish } = craft(w, TREAD);
  const detail = !team && !ghost,
    rubber = 0x242428,
    wall = setup.rim === 2 ? 0x956041 : 0x303032;
  const rim = setup.rim === 1 ? setup.paint : 0x303339,
    N = hi ? 72 : detail ? 54 : 32;
  function ring(rad, gauge, x, c, kind, wide = 1, arc = 2 * PI, angle = 0) {
    add(
      new T.TorusGeometry(
        rad,
        gauge,
        hi && gauge > 0.009 ? 8 : 5,
        Math.max(5, Math.ceil(((gauge > 0.009 ? N : 28) * arc) / (2 * PI))),
        arc,
      ),
      c,
      [x, 0, 0],
      [1, 1, wide],
      [angle, PI / 2, 0],
      kind,
    );
  }
  ring(0.333, 0.031, 0, wall, TREAD, 1.13);
  ring(0.348, 0.016, 0, rubber, TREAD, 1.82);
  ring(0.3, 0.016, 0, rim, METAL, 1.14);
  for (let f of [-1, 1]) {
    ring(0.317, 0.0035, 0.03 * f, black, TREAD);
    ring(0.29, 0.0025, 0.013 * f, steel, METAL);
    if (detail)
      for (let j = 0; j < 3; j++) {
        const a = (j * 2 * PI) / 3 + 0.23;
        ring(0.332, 0.0031, 0.034 * f, 0xddcfb0, TREAD, 0.3, 0.133, a);
        for (let i = 0; i < 4; i++)
          ring(
            0.333,
            0.0036,
            0.034 * f,
            i ? 0xcfc4a6 : setup.paint,
            TREAD,
            0.33,
            0.014,
            a + 0.15 + i * 0.024,
          );
        ring(0.3, 0.0045, 0.016 * f, 0x8e9498, METAL, 0.34, 0.091, a + 0.38);
      }
  }
  const radial = (x, r, a) => [x, r * Math.cos(a), r * Math.sin(a)];
  const spokes = detail ? 32 : 20;
  for (let i = 0; i < spokes; i++) {
    const f = i % 2 ? 1 : -1,
      a = (i * 2 * PI) / spokes,
      b = a + (i % 4 < 2 ? -0.68 : 0.68);
    tube(radial(f * 0.033, 0.029, b), radial(f * 0.006, 0.299, a), 0.00142, 0x65696e, 0.0011, 3, METAL);
    if (detail && !hi)
      tube(radial(f * 0.006, 0.278, a), radial(f * 0.006, 0.293, a), 0.0025, grey, 0.002, 4, SILK);
  }
  tube([-0.076, 0, 0], [0.076, 0, 0], 0.0186, steel, 0.0186, 12, SILK);
  for (let f of [-1, 1]) tube([f * 0.022, 0, 0], [f * 0.037, 0, 0], 0.021, graphite, 0.032, 12, METAL);
  ring(0.095, 0.007, -0.043, 0xbcc3c9, SILK, 0.29);
  ring(0.084, 0.004, -0.043, steel, SILK, 0.4);
  for (let j = 0; j < 6; j++) {
    const a = (j * PI) / 3;
    tube(radial(-0.043, 0.022, a), radial(-0.043, 0.085, a - 0.49), 0.0075, 0x777980, 0.004, 4, METAL);
    if (detail) tube(radial(-0.048, 0.028, a), radial(-0.04, 0.028, a), 0.004, grey, 0.004, 6, SILK);
  }
  const blocks = hi ? 60 : detail ? 48 : 32;
  if (!ghost)
    for (let k = 0; k < blocks; k++) {
      const a = (2 * k * PI) / blocks;
      if (!detail) {
        box(radial(0, 0.363, a), [0.047, 0.011, 0.033], 0x16171a, [a, 0, 0]);
        continue;
      }
      for (let f of [-1, 1]) {
        const t = a + (k % 2 ? -0.02 : 0.022),
          a2 = a + 0.054;
        box(radial(f * (k % 2 ? 0.011 : 0.007), 0.364, t), [k % 2 ? 0.016 : 0.014, 0.012, 0.023], 0x191b1d, [
          t,
          0.27 * f,
          0,
        ]);
        box(radial(0.028 * f, 0.353, a2), [0.015, 0.015, 0.024], 0x1c1d1e, [a2, 0.15 * f, -0.73 * f]);
        if (hi && k % 2 === 0)
          box(radial(f * 0.007, 0.3702, t), [0.012, 0.0012, 0.0034], 0x41403e, [t, 0.27 * f, 0]);
      }
    }
  finish(0x73e7ff, ghost);
  return w;
}
function label(parent, text, position, size, rot, color = '#e6eadf') {
  const c = canvas(256, 48);
  c.scale(0.5, 0.5);
  c.fillStyle = color;
  c.font = 'italic 800 85px Title,sans-serif';
  c.textAlign = 'center';
  c.fillText(text, 256, 75, 490);
  const map = new T.CanvasTexture(c.canvas);
  map.colorSpace = T.SRGBColorSpace;
  let plate = new T.Mesh(
    new T.PlaneGeometry(...size),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: T.DoubleSide }),
  );
  plate.position.set(...position);
  plate.rotation.set(...rot);
  parent.add(plate);
}
export function cockpit(setup) {
  const group = new T.Group(),
    fork = new T.Group();
  group.add(fork);
  const { box, oval, tube, cable, finish } = craft(group);
  const paint = setup.paint;
  const blades = [],
    sleeves = [];
  // Blade and index finger pivot as a unit with the lever pin.
  function reach(side) {
    const g = new T.Group();
    group.add(g);
    blades.push(g);
    const fit = craft(g, WEAVE);
    const X = (x, y, z) => [side * (x - 0.246), y - 0.016, z + 0.035];
    g.position.set(side * 0.246, 0.016, -0.035);
    fit.cable(
      [
        X(0.246, 0.016, -0.035),
        X(0.262, 0.014, -0.055),
        X(0.287, 0.01, -0.06),
        X(0.339, 0.006, -0.052),
        X(0.358, 0.004, -0.06),
      ],
      0.0055,
      0x818993,
      18,
      SILK,
    );
    fit.oval(X(0.359, 0.004, -0.06), [0.006, 0.007, 0.008], steel);
    fit.cable(
      [X(0.308, 0.054, 0.008), X(0.304, 0.046, -0.025), X(0.301, 0.017, -0.057), X(0.303, 0.004, -0.064)],
      0.0125,
      0x181f26,
    );
    fit.oval(X(0.303, 0.003, -0.062), [0.012, 0.014, 0.014], black);
    fit.oval(X(0.304, 0.05, -0.024), [0.01, 0.005, 0.019], 0x343a40, [0.82, 0, 0]);
    fit.finish();
  }
  // Down tube, headset spacers, fork bridge and machined stem cap.

  tube([0, -0.119, 0.011], [0, -0.136, 0.047], 0.042, graphite, 0.042, 22);
  for (let k = 0; k < 18; k++) {
    const a = (k * PI) / 9,
      X = (d) => [d * Math.cos(a), 0.023, 0.051 + d * Math.sin(a)];
    tube(X(0.011), X(0.016), 0.00075, k === 0 ? paint : grey, 0.00075, 4);
  }
  // Oversize clamp, machined stem and headset
  tube([0, -0.16, 0.008], [0, 0.013, 0.043], 0.035, paint, 0.027, 24);
  box([0, -0.002, 0.025], [0.053, 0.039, 0.085], graphite);
  tube([0, -0.008, 0.051], [0, 0.021, 0.051], 0.021, black, 0.021, 24);
  tube([0, 0.021, 0.051], [0, 0.0225, 0.051], 0.017, steel, 0.014);
  tube([0, 0.022, 0.051], [0, 0.026, 0.051], 0.006, black, 0.004, 6);
  tube([-0.077, 0, 0], [0.077, 0, 0], 0.018, graphite, 0.018, 24);
  for (let f of [-1, 1]) {
    let X = (x, y, z) => [x * f, y, z];
    tube(X(0.013, -0.0005, 0), X(0.034, -0.0005, 0), 0.0215, black, 0.0215, 16);
    for (let j of [-1, 1]) {
      tube(X(0.024, 0.009, j * 0.013), X(0.024, 0.019, j * 0.013), 0.004, grey, 0.004, 6);
      tube(X(0.024, 0.019, j * 0.013), X(0.024, 0.02, j * 0.013), 0.002, black, 0.002, 6);
    }
    for (let i = 0; i < 6; i++)
      tube(X(0.036 + i * 0.003, 0, 0), X(0.037 + i * 0.003, 0, 0), 0.0183, i === 2 ? paint : steel);
    let profile = [
      [0.073, 0, 0, 0.018],
      [0.112, 0.006, 0.002, 0.016],
      [0.195, 0.021, 0.014, 0.013],
      [0.295, 0.024, 0.03, 0.012],
      [0.409, 0.028, 0.048, 0.012],
    ];
    for (let j = 1; j < profile.length; j++) {
      let a = profile[j - 1],
        b = profile[j];
      tube(X(...a), X(...b), a[3], setup.bars || graphite, b[3], 18);
    }
    tube(X(0.284, 0.024, 0.028), X(0.41, 0.028, 0.05), 0.018, setup.grips, 0.018, 18);
    for (let i = 0; i < 18; i++) {
      let x = 0.286 + i * 0.007;
      tube(
        X(x, 0.024, 0.029 + i * 0.0012),
        X(x + 0.002, 0.024, 0.029 + i * 0.0012),
        0.0186,
        0x13151a,
        0.0186,
        14,
      );
    }
    for (let j of [0, 1]) {
      tube(
        X(0.277 + j * 0.127, 0.024, 0.028 + j * 0.021),
        X(0.285 + j * 0.127, 0.024, 0.029 + j * 0.021),
        0.019,
        steel,
        0.019,
        16,
      );
    }
    // Lever master cylinders, reach adjusters and blades
    tube(X(0.229, 0.021, 0.019), X(0.247, 0.023, 0.023), 0.017, black, 0.017, 16);
    box(X(0.253, 0.016, -0.003), [0.057, 0.029, 0.043], graphite, [0.19, -f * 0.16, 0.055 * f]);
    box(X(0.254, 0.032, -0.004), [0.042, 0.004, 0.03], black, [0.19, -f * 0.16, 0.055 * f]);
    tube(X(0.246, 0.006, -0.035), X(0.246, 0.028, -0.035), 0.012, steel);
    tube(X(0.246, 0.028, -0.035), X(0.246, 0.031, -0.035), 0.006, grey, 0.006, 6);
    tube(X(0.216, 0.013, 0.004), X(0.218, 0.027, 0.004), 0.007, paint);
    reach(f);
    for (let d of [-1, 1]) {
      const x = 0.252 + d * 0.015;
      tube(X(x, 0.033, -0.006), X(x, 0.036, -0.006), 0.0028, grey, 0.0028, 6);
      tube(X(x, 0.036, -0.006), X(x, 0.0366, -0.006), 0.0015, black, 0.0015, 6);
    }
    tube(X(0.216, 0.011, -0.017), X(0.199, 0.015, -0.029), 0.0061, steel, 0.0054, 8);
    tube(X(0.2, 0.015, -0.029), X(0.189, 0.018, -0.037), 0.0056, black, 0.0041, 10);
    cable(
      [
        X(0.222, 0.01, -0.015),
        X(0.146, f > 0 ? 0.026 : 0.011, -0.07),
        X(0.03, f > 0 ? 0.012 : -0.028, -0.117),
        X(-0.079, -0.055, -0.121),
        X(-0.071, -0.23, -0.066),
      ],
      0.0038,
      black,
      30,
    );
    cable(
      [
        X(0.221, 0, 0.02),
        X(0.169, -0.014, -0.012),
        X(0.098, -0.045, -0.077),
        X(0.034, -0.114, -0.107),
        X(0.057, -0.218, -0.064),
      ],
      0.003,
      graphite,
      24,
    );
    tube(X(0.064, -0.087, 0.013), X(0.064, -0.039, 0.029), 0.022, black, 0.022, 18);
    tube(X(0.064, -0.042, 0.029), X(0.064, -0.033, 0.029), 0.017, f === 1 ? 0x188dda : 0x167ecb, 0.017, 14);
    tube(X(0.064, -0.033, 0.029), X(0.064, -0.029, 0.029), 0.007, grey, 0.007, 7);
    tube(X(0.064, -0.085, 0.013), X(0.064, -0.27, -0.074), 0.019, 0xcc8940, 0.019, 16, SILK);
    tube(X(0, -0.071, 0.018), X(0.065, -0.066, 0.018), 0.024, graphite);
    for (let i = 0; i < 12; i++) {
      let t = (2 * PI * i) / 12;
      const x = 0.064 + 0.015 * Math.sin(t),
        z = 0.029 + 0.015 * Math.cos(t);
      tube(X(x, -0.041, z), X(x, -0.032, z), 0.0016, f > 0 ? 0x419ed5 : 0x2c9bdf, 0.0016, 5);
    }
    for (let j of [0, 1]) {
      let x = 0.274 + 0.132 * j;
      tube(X(x, 0.024, 0.027 + j * 0.021), X(x + 0.006, 0.024, 0.029 + j * 0.021), 0.0202, paint, 0.0202, 16);
    }
    tube(X(0.064, -0.029, 0.029), X(0.064, -0.026, 0.029), 0.005, graphite, 0.005, 6);
    for (let j = 0; j < 3; j++) {
      const x = 0.122 + 0.004 * j;
      tube(X(x, 0.008, 0.004), X(x + 0.00135, 0.008, 0.004), 0.0161, j === 1 ? paint : grey, 0.0161, 16);
    }
    // The wrist is the joint between the moving sleeve and the planted glove.
    const wrist = X(0.387, 0.05, 0.124),
      sleeve = new T.Group();
    group.add(sleeve);
    sleeves.push(sleeve);
    sleeve.position.set(...wrist);
    const arm = craft(sleeve, WEAVE),
      pt = (x, y, z) => [x * f, y, z];
    const point = (k) => pt(0.249 * k, -0.173 * k, 0.326 * k);
    const shape = (t, a, b) => [...point(t), a, b];
    arm.shell(
      [
        shape(-0.06, 0.043, 0.047),
        shape(0.05, 0.046, 0.049),
        shape(0.115, 0.052, 0.051),
        shape(0.2, 0.053, 0.055),
        shape(0.27, 0.061, 0.056),
        shape(0.295, 0.057, 0.057),
        shape(0.339, 0.064, 0.062),
        shape(0.41, 0.061, 0.065),
        shape(0.511, 0.069, 0.067),
        shape(0.54, 0.066, 0.064),
        shape(0.63, 0.077, 0.074),
        shape(0.82, 0.077, 0.076),
        shape(1.17, 0.082, 0.088),
      ],
      0xb9b8b4,
      WEAVE,
      18,
      0.047,
    );
    arm.shell(
      [
        shape(-0.044, 0.045, 0.05),
        shape(0, 0.048, 0.051),
        shape(0.084, 0.053, 0.056),
        shape(0.128, 0.055, 0.054),
        shape(0.165, 0.055, 0.058),
        shape(0.238, 0.061, 0.061),
        shape(0.251, 0.062, 0.061),
      ],
      0x1d2229,
      WEAVE,
      20,
      0.031,
    );
    arm.shell(
      [shape(0.104, 0.056, 0.057), shape(0.118, 0.057, 0.058), shape(0.141, 0.057, 0.059)],
      paint,
      WEAVE,
      19,
      0.028,
    );
    arm.shell(
      [shape(0.37, 0.063, 0.067), shape(0.389, 0.064, 0.069), shape(0.4, 0.064, 0.068)],
      0x343a41,
      WEAVE,
      19,
      0.05,
    );
    for (let i = 0; i < 4; i++) {
      let u = 0.052 + i * 0.012;
      arm.tube(point(u), point(u + 0.005), 0.054, i === 3 ? steel : 0x292d36, 0.054, 16);
    }
    arm.cable(
      [
        pt(-0.014, 0.039, 0.011),
        pt(0.019, 0.037, 0.06),
        pt(0.046, 0.02, 0.106),
        pt(0.082, 0.002, 0.154),
        pt(0.148, -0.038, 0.247),
        pt(0.205, -0.073, 0.326),
      ],
      0.002,
      0x595e60,
      14,
    );
    arm.finish();
    // Reinforced palm, thumb passing under the bar, narrow fingers curling
    // over it. The separate forefinger follows the lever blade above.
    const glove = craft(group, WEAVE);
    const section = (x, y, z, w, h) => [...X(x, y, z), w, h];
    glove.shell(
      [
        section(0.346, 0.05, 0.008, 0.035, 0.02),
        section(0.35, 0.055, 0.029, 0.049, 0.026),
        section(0.353, 0.054, 0.057, 0.056, 0.031),
        section(0.362, 0.05, 0.083, 0.054, 0.029),
        section(0.374, 0.048, 0.108, 0.046, 0.03),
        section(0.389, 0.047, 0.136, 0.045, 0.041),
        section(0.404, 0.039, 0.147, 0.046, 0.044),
      ],
      0x242933,
      WEAVE,
      18,
    );
    glove.cable(
      [
        X(0.353, 0.049, 0.107),
        X(0.316, 0.03, 0.085),
        X(0.306, 0.005, 0.048),
        X(0.321, -0.004, 0.025),
        X(0.334, 0.005, 0.023),
      ],
      0.016,
      0x13161c,
      16,
      TREAD,
    );
    glove.oval(X(0.326, 0.034, 0.075), [0.021, 0.023, 0.035], 0x1b2026, [0.18, -0.58 * f, 0]);
    for (let i = 0; i < 3; i++) {
      const u = 0.3285 + i * 0.0235,
        z = 0.032 + 0.004 * i,
        y = 0.064 - i * 0.0019;
      glove.shell(
        [
          section(u + 0.004, y - 0.003, z + 0.034, 0.012, 0.013),
          section(u, y + 0.002, z + 0.009, 0.0124, 0.015),
          section(u, y, z - 0.01, 0.0118, 0.014),
          section(u, y - 0.011, z - 0.024, 0.011, 0.013),
          section(u, 0.033, z - 0.029, 0.0115, 0.0124),
          section(u, 0.011, z - 0.025, 0.0118, 0.012),
          section(u, 0.003, z - 0.009, 0.011, 0.011),
          section(u, 0.004, z + 0.01, 0.008, 0.008),
        ],
        0x151a20,
        WEAVE,
        12,
      );
      glove.oval(X(u, y + 0.013, z + 0.004), [0.0104, 0.004, 0.016], 0x353a42, [0.25, -f * 0.04, 0]);
      glove.oval(X(u, y + 0.002, z - 0.02), [0.009, 0.005, 0.008], 0x2d3339, [0.93, 0, 0]);
      for (let j = 0; j < 3; j++)
        glove.tube(
          X(u - 0.007, y + 0.016, z - 0.003 + j * 0.003),
          X(u + 0.007, y + 0.016, z - 0.003 + j * 0.003),
          0.00082,
          0x61646a,
          0.00082,
          5,
          TREAD,
        );
    }
    // Stitched logo panels, gussets, perforations and a wraparound closure.
    glove.oval(X(0.36, 0.078, 0.068), [0.045, 0.011, 0.053], 0x303640, [0.04, -f * 0.39, 0.01], 20);
    for (let j of [-1, 1]) {
      const x = 0.36 + j * 0.032;
      glove.cable(
        [
          X(x - 0.015, 0.081, 0.039),
          X(x - 0.004, 0.086, 0.062),
          X(x + 0.007, 0.083, 0.09),
          X(x + 0.01, 0.079, 0.103),
        ],
        0.0016,
        0x10141a,
        11,
      );
      for (let i = 0; i < 7; i++) {
        const u = i / 7;
        glove.tube(
          X(x - 0.007 + 0.016 * u, 0.086 - 0.004 * u, 0.054 + 0.041 * u),
          X(x - 0.005 + 0.016 * u, 0.086 - 0.004 * u, 0.057 + 0.041 * u),
          0.00078,
          0x8a8c87,
          0.0007,
          4,
        );
      }
    }
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 3; j++) {
        const x = 0.342 + i * 0.009 + j * 0.002;
        glove.oval(
          X(x, 0.0888 - 0.0007 * Math.abs(i - 2), 0.054 + j * 0.005),
          [0.0016, 0.001, 0.0016],
          0x0c1015,
          undefined,
          6,
        );
      }
    for (let j = 0; j < 3; j++)
      glove.box(
        X(0.36 + j * 0.008, 0.089 - j * 0.0003, 0.079),
        [0.005, 0.002, 0.019],
        j === 0 ? paint : 0xe0e1df,
        [0.09, f * 0.68, 0],
        COAT,
      );
    glove.oval(X(0.396, 0.077, 0.137), [0.042, 0.015, 0.022], 0x111419, [0.27, -f * 0.25, 0]);
    glove.box(X(0.406, 0.091, 0.138), [0.031, 0.004, 0.014], 0x343840, [0.24, -f * 0.23, 0]);
    glove.box(X(0.398, 0.093, 0.139), [0.008, 0.003, 0.012], paint, [0.24, -f * 0.23, 0]);
    glove.finish();
    for (let j of [-1, 1]) {
      tube(
        X(0.064 + j * 0.013, -0.032, 0.03),
        X(0.064 + j * 0.013, -0.027, 0.03),
        0.0018,
        grey,
        0.0018,
        5,
        SILK,
      );
    }
    // Knurled lock rings, shifter paddle and hose clips.
    box(X(0.237, -0.005, 0.04), [0.037, 0.007, 0.026], black, [0.29, -f * 0.38, 0]);
    tube(X(0.215, 0.016, 0.022), X(0.257, -0.018, 0.062), 0.0056, steel, 0.0056, 7);
    oval(X(0.259, -0.016, 0.064), [0.021, 0.005, 0.013], graphite, [0.23, f * 0.2, 0]);
    for (let i = 0; i < 7; i++) {
      let u = 0.284 + i * 0.0032;
      tube(
        X(u, 0.025, 0.03 + i * 0.0005),
        X(u + 0.0014, 0.025, 0.03 + i * 0.0005),
        0.019,
        i % 2 ? setup.grips : 0x111419,
        0.019,
        14,
        TREAD,
      );
    }
    tube(X(0.276, 0.026, 0.025), X(0.276, 0.045, 0.024), 0.0041, 0x909297, 0.0038, 6, SILK);
    for (let i = 0; i < 2; i++) {
      const x = 0.16 + i * 0.0075;
      tube(X(x, 0.014, 0.008), X(x + 0.003, 0.0145, 0.008), 0.0156, i ? 0xeeeae8 : paint, 0.0155, 18);
    }
  }
  finish();
  // The head tube belongs to the front triangle, not the steering assembly.
  const frame = new T.Group();
  group.add(frame);
  const top = craft(frame, COAT);
  top.shell(
    [
      [0, -0.132, 0.004, 0.042, 0.041],
      [0, -0.138, 0.067, 0.043, 0.045],
      [0, -0.158, 0.136, 0.034, 0.038],
      [0, -0.189, 0.237, 0.029, 0.036],
      [0, -0.241, 0.382, 0.026, 0.032],
    ],
    paint,
    COAT,
    22,
  );
  top.shell(
    [
      [0, -0.149, 0.011, 0.044, 0.042],
      [0, -0.146, 0.053, 0.045, 0.046],
      [0, -0.14, 0.072, 0.044, 0.046],
    ],
    graphite,
    METAL,
    20,
  );
  if (setup.decal)
    for (let i = 0; i < 3; i++) {
      const z = 0.119 + i * 0.016;
      top.box(
        [0, -0.113 - i * 0.005, z],
        [0.036, 0.005, 0.009],
        setup.decal === 2 ? steel : 0xe6e7e5,
        [0.31, 0, -0.014],
      );
    }
  top.finish();
  label(group, 'D S C N T', [-0.094, 0.016, 0.011], [0.059, 0.013], [-0.98, 0.04, -0.155]);
  label(group, 'Ø 35   /   820', [0.094, 0.016, 0.011], [0.064, 0.012], [-0.98, -0.05, 0.155]);
  label(group, 'AIR', [-0.064, -0.027, 0.029], [0.02, 0.007], [-PI / 2, 0, 0]);
  label(group, '+    −', [0.064, -0.026, 0.029], [0.024, 0.009], [-PI / 2, 0, 0]);
  const leg = craft(fork);
  for (let d of [-1, 1]) {
    leg.tube([d * 0.063, -0.189, -0.036], [d * 0.063, -0.584, -0.204], 0.027, black, 0.024, 18);
    leg.tube([d * 0.063, -0.19, -0.037], [d * 0.063, -0.209, -0.043], 0.028, paint, 0.028, 16);
  }
  leg.cable(
    [
      [-0.062, -0.227, -0.049],
      [-0.042, -0.186, -0.056],
      [0, -0.18, -0.057],
      [0.042, -0.186, -0.056],
      [0.062, -0.227, -0.049],
    ],
    0.012,
    paint,
  );
  for (let f of [-1, 1]) {
    leg.tube([0.063 * f, -0.179, -0.031], [0.063 * f, -0.196, -0.038], 0.03, steel, 0.029, 14, SILK);
    leg.tube([0.063 * f, -0.175, -0.029], [0.063 * f, -0.181, -0.031], 0.028, black, 0.03, 14, TREAD);
  }
  leg.finish();
  let front = wheel(fork, setup, true);
  front.position.set(0, -0.587, -0.214);
  return {
    group,
    front,
    fork,
    flex(brake, sag, lean, whip, table, hit, manual, crank, bar) {
      frame.rotation.y = bar * 0.93 - 0.54 * whip;
      frame.rotation.z = 0.21 * table;
      for (let i = 0; i < 2; i++) {
        const side = i ? 1 : -1;
        sleeves[i].rotation.set(
          0.11 * brake + 0.41 * (sag - 0.04) + 0.09 * hit - 0.07 * manual + 0.026 * crank * side,
          -0.14 * lean - 0.36 * whip + 0.52 * bar,
          side * 0.045 * brake + 0.27 * table + 0.09 * lean,
          'YXZ',
        );
      }
    },
    pull(force) {
      blades.forEach((blade, i) => (blade.rotation.y = (i ? -0.31 : 0.31) * force));
    },
  };
}
// One kinematic assembly, used for the garage, rivals, PB and highlights.
// Local Z points back. Wheel carriers travel with the fork lowers and stays.
// Both crank and steering are the attachment frame of the limb constraints.
export function completeBike(setup, ghost = false) {
  const team = setup.model === 'TEAM',
    simple = team || ghost;
  const node = (parent, p) => {
    const obj = new T.Group();
    if (parent) parent.add(obj);
    if (p) obj.position.set(...p);
    return obj;
  };
  const group = node(),
    body = node(group),
    tubeSet = craft(body, COAT),
    paint = setup.paint,
    length = setup.base * 0.5,
    barZ = -length + 0.209,
    axle = 0.369,
    crank = [0, 0.353, 0.135],
    post = [0, 0.75, 0.226],
    hinge = [0, 0.437, 0.136],
    top = [0, 0.987, barZ + 0.005],
    bottom = [0, 0.85, barZ - 0.041],
    rear = wheel(group, setup, false, ghost, team);
  const { tube, oval, shell, box, cable, add } = tubeSet;
  const dark = 0x181c23,
    gun = 0x454f5d;
  const end = (m) => m.finish(0x89ddff, ghost);
  const tubeLine = (s, w) => [0, 0.393 + s * 0.474, 0.112 + s * (barZ - 0.142), w, w * 0.93];
  shell(
    [
      tubeLine(-0.05, 0.044),
      tubeLine(0.12, 0.053),
      tubeLine(0.52, 0.046),
      tubeLine(0.85, 0.049),
      tubeLine(1, 0.056),
      [0, 0.925, barZ - 0.018, 0.044, 0.049],
    ],
    paint,
    COAT,
  );
  shell(
    [
      [0, 0.72, 0.232, 0.038, 0.031],
      [0, 0.766, 0.135, 0.033, 0.025],
      [0, 0.896, barZ + 0.212, 0.028, 0.026],
      [0, 0.957, barZ + 0.009, 0.045, 0.04],
    ],
    paint,
    COAT,
  );
  tube(bottom, top, 0.049, paint, 0.041, 18);
  tube(top, [0, 1.036, barZ + 0.019], 0.033, black, 0.029, 14, METAL);
  tube(crank, post, 0.034, paint, 0.028, 16);
  tube(post, [0, 0.889, 0.26], 0.019, steel, 0.019, 10, SILK);
  tube([0, 0.745, 0.226], [0, 0.782, 0.235], 0.032, graphite, 0.03, 14, METAL);
  tube([-0.086, 0.353, 0.135], [0.086, 0.353, 0.135], 0.043, dark, 0.043, 14, METAL);
  tube([-0.057, 0.437, 0.136], [0.057, 0.437, 0.136], 0.038, paint, 0.038, 12);
  shell(
    [
      [0, 0.903, 0.108, 0.022, 0.009],
      [0, 0.91, 0.166, 0.034, 0.018],
      [0, 0.91, 0.266, 0.073, 0.022],
      [0, 0.914, 0.331, 0.078, 0.021],
      [0, 0.922, 0.378, 0.056, 0.009],
    ],
    setup.saddle || black,
    TREAD,
  );
  for (let f of [-1, 1]) {
    cable(
      [
        [f * 0.014, 0.899, 0.155],
        [f * 0.018, 0.876, 0.253],
        [f * 0.049, 0.902, 0.344],
      ],
      0.0045,
      steel,
      7,
      SILK,
    );
    tube([f * 0.016, 0.574, 0.191], [f * 0.021, 0.748, 0.131], 0.013, paint);
    tube([f * 0.048, 0.437, 0.136], [f * 0.061, 0.437, 0.136], 0.023, steel, 0.023, 8, SILK);
    tube([f * 0.06, 0.437, 0.136], [f * 0.063, 0.437, 0.136], 0.011, black, 0.011, 6);
    if (!simple)
      cable(
        [
          [f * 0.025, 0.978, barZ],
          [f * 0.036, 0.812, barZ + 0.057],
          [f * 0.035, 0.565, -0.111],
          [f * 0.05, 0.421, 0.112],
          [f * 0.048, 0.408, 0.287],
        ],
        0.0039,
        dark,
        10,
        TREAD,
      );
  }
  if (setup.decal)
    for (let i = 0; i < 3; i++) {
      const s = 0.43 + i * 0.069;
      tube(
        tubeLine(s, 0.05).slice(0, 3),
        tubeLine(s + 0.034, 0.05).slice(0, 3),
        0.049,
        setup.decal === 2 ? grey : 0xf4f3ed,
        0.049,
        14,
        COAT,
      );
    }
  // Counter-wound spring, damper shaft and shock reservoir.
  const shockPoint = (k) => [0, 0.518 + 0.245 * k, 0.129 - 0.223 * k];
  tube(shockPoint(0), shockPoint(0.94), 0.024, steel, 0.026, 12, SILK);
  tube(shockPoint(0.63), shockPoint(1), 0.034, dark, 0.03, 10, METAL);
  tube([0, 0.711, -0.02], [0, 0.818, -0.116], 0.024, graphite, 0.024, 10, METAL);
  if (!simple) {
    const coil = [];
    for (let k = 0; k < 66; k++) {
      const a = (k * PI) / 4,
        pt = shockPoint(0.05 + k * 0.009);
      coil.push([0.032 * Math.cos(a), pt[1] + 0.022 * Math.sin(a), pt[2] + 0.024 * Math.sin(a)]);
    }
    cable(coil, 0.006, black, 85, METAL);
  } else
    for (let k = 0; k < 6; k++)
      tube(shockPoint(0.08 + k * 0.089), shockPoint(0.123 + k * 0.089), 0.036, black, 0.036, 7, METAL);
  end(tubeSet);
  const swing = node(body, hinge),
    stays = craft(swing);
  for (let f of [-1, 1]) {
    const hub = [f * 0.073, axle - hinge[1], length - hinge[2]];
    stays.shell(
      [
        [f * 0.04, 0, 0, 0.022, 0.024],
        [f * 0.05, -0.022, 0.086, 0.019, 0.026],
        [f * 0.068, -0.04, 0.26, 0.016, 0.018],
        [...hub, 0.014, 0.021],
      ],
      dark,
      METAL,
      9,
    );
    stays.tube([f * 0.027, 0.236, 0.015], hub, 0.019, paint, 0.013, 8, COAT);
    stays.tube([0, 0.185, 0.052], [f * 0.028, 0.237, 0.018], 0.026, dark, 0.022, 7);
    stays.tube([f * 0.028, 0.237, 0.018], [f * 0.027, 0.195, -0.022], 0.018, steel);
    stays.tube([f * 0.063, hub[1], hub[2]], [f * 0.083, hub[1], hub[2]], 0.023, steel, 0.021, 8, SILK);
  }
  stays.box([-0.056, 0.011, length - 0.181], [0.042, 0.062, 0.06], black, [-0.45, 0, 0]);
  stays.tube([0.025, -0.068, length - 0.136], [0.071, -0.068, length - 0.136], 0.078, steel, 0.034, 16, SILK);
  for (let j = 0; j < 5; j++) {
    const x = 0.035 + 0.007 * j;
    stays.tube(
      [x, -0.068, length - 0.136],
      [x + 0.0028, -0.068, length - 0.136],
      0.074 - j * 0.007,
      graphite,
      0.074 - j * 0.007,
      12,
      METAL,
    );
  }
  stays.cable(
    [
      [0.077, -0.069, length - 0.128],
      [0.089, -0.124, length - 0.137],
      [0.091, -0.211, length - 0.224],
    ],
    0.012,
    graphite,
    6,
  );
  stays.tube([0.071, -0.213, length - 0.226], [0.093, -0.213, length - 0.226], 0.026, steel);
  end(stays);
  const chain = node(body, crank),
    links = craft(chain);
  links.tube([0.071, 0.072, 0], [0.063, 0.062, length - 0.135], 0.0044, grey, 0.0044, 5, SILK);
  links.tube([0.071, -0.072, 0], [0.083, -0.128, length - 0.222], 0.0044, steel, 0.0044, 5, SILK);
  links.tube([0.083, -0.128, length - 0.222], [0.064, 0.007, length - 0.084], 0.0044, grey, 0.0044, 5, SILK);
  end(links);
  const drive = node(body, crank),
    ring = craft(drive);
  ring.add(new T.TorusGeometry(0.071, 0.0078, 5, 26), steel, [0.07, 0, 0], [1, 1, 1], [0, PI / 2, 0], SILK);
  for (let k = 0; k < 5; k++)
    ring.tube(
      [0.07, 0, 0],
      [0.07, 0.069 * Math.sin(k * PI * 0.4), 0.069 * Math.cos(k * PI * 0.4)],
      0.013,
      graphite,
      0.009,
      5,
    );
  const pedals = [];
  for (let f of [-1, 1]) {
    ring.tube([f * 0.077, 0, 0], [f * 0.097, f * 0.16, 0], 0.015, graphite, 0.012, 8);
    ring.tube([f * 0.087, f * 0.16, 0], [f * 0.148, f * 0.16, 0], 0.011, steel, 0.012, 8, SILK);
    let pedal = node(drive, [f * 0.134, f * 0.16, 0]),
      flat = craft(pedal);
    for (let j of [-1, 1]) {
      flat.box([j * 0.047, 0, 0], [0.012, 0.018, 0.103], setup.pedals || orange);
      flat.box([0, 0, 0.05 * j], [0.095, 0.018, 0.012], setup.pedals || orange);
      if (!simple)
        for (let k of [-1, 0, 1])
          flat.tube([k * 0.043, 0.009, 0.047 * j], [k * 0.043, 0.013, 0.047 * j], 0.0028, steel, 0.002, 4);
    }
    flat.box([0, 0, 0], [0.096, 0.017, 0.02], setup.pedals || orange);
    end(flat);
    pedals.push(pedal);
  }
  end(ring);
  const steering = node(body, [0, 1.036, barZ]),
    crown = craft(steering),
    lowers = node(steering),
    leg = craft(lowers);
  const front = wheel(lowers, setup, false, ghost, team);
  front.position.set(0, axle - 1.036, -0.209);
  crown.box([0, 0, -0.019], [0.06, 0.042, 0.078], graphite);
  crown.tube([-0.082, 0, -0.045], [0.082, 0, -0.045], 0.019, setup.bars || graphite, 0.019, 14);
  for (let f of [-1, 1]) {
    const X = (x, y, z) => [x * f, y, z],
      strut = (k) => X(0.067, axle - 1.036 + 0.644 * k, -0.209 + 0.205 * k);
    crown.cable(
      [X(0.062, 0, -0.045), X(0.126, 0.009, -0.038), X(0.191, 0.021, -0.027), X(0.404, 0.028, 0.009)],
      0.014,
      setup.bars || graphite,
      9,
    );
    crown.tube(X(0.273, 0.024, -0.012), X(0.413, 0.029, 0.01), 0.0195, setup.grips, 0.0195, 12, TREAD);
    crown.tube(X(0.272, 0.024, -0.012), X(0.282, 0.024, -0.011), 0.022, paint, 0.022, 12, COAT);
    crown.box(X(0.251, 0.014, -0.036), [0.054, 0.022, 0.047], black);
    crown.cable(
      [X(0.242, 0.009, -0.047), X(0.256, -0.003, -0.082), X(0.311, -0.003, -0.082), X(0.343, -0.002, -0.072)],
      0.006,
      grey,
      7,
      SILK,
    );
    crown.cable(
      [X(0.239, 0.017, -0.052), X(0.157, -0.006, -0.143), X(0.023, -0.048, -0.173), X(-0.056, -0.285, -0.11)],
      0.0041,
      black,
      12,
      TREAD,
    );
    crown.tube(strut(0.41), strut(1), 0.0197, 0xcb8a38, 0.0197, 12, SILK);
    for (let i of [0.84, 0.968])
      crown.tube([0, strut(i)[1], strut(i)[2]], strut(i), 0.022, graphite, 0.026, 9);
    crown.tube(strut(0.976), strut(1.014), 0.021, 0x2878b3, 0.019, 12, SILK);
    leg.tube(strut(0), strut(0.61), 0.024, 0x171b21, 0.028, 12);
    leg.tube(strut(0.55), strut(0.625), 0.028, paint, 0.029, 12, COAT);
    leg.tube(strut(0.62), strut(0.64), 0.029, graphite, 0.029, 12);
    leg.tube(strut(0.14), strut(0.37), 0.0265, 0x292e34, 0.027, 12);
    leg.tube([f * 0.067, -0.667, -0.209], [f * 0.084, -0.667, -0.209], 0.018, steel, 0.015, 8, SILK);
    if (!simple)
      for (let j = 0; j < 3; j++)
        leg.tube(strut(0.37 + 0.042 * j), strut(0.389 + 0.042 * j), 0.0276, j ? grey : paint, 0.0277, 10);
  }
  leg.cable(
    [
      [-0.067, -0.324, -0.1],
      [-0.046, -0.263, -0.123],
      [0, -0.252, -0.141],
      [0.046, -0.263, -0.123],
      [0.067, -0.324, -0.1],
    ],
    0.017,
    black,
    10,
  );
  leg.box([-0.054, -0.612, -0.146], [0.035, 0.079, 0.053], graphite, [0.76, 0, 0]);
  end(leg);
  end(crown);
  const rider = node(body),
    jersey = craft(rider, WEAVE);
  // Hip is the pivot of the fitted jersey. Point positions are anatomical,
  // relative to the pelvis rather than vertex offsets from the ground.
  const suit = 0x222935,
    glove = 0x151921,
    light = 0xe5e3d9;
  const strip = team ? paint : 0x38434e;
  jersey.shell(
    [
      [0, -0.099, 0.026, 0.13, 0.092],
      [0, -0.056, 0.008, 0.165, 0.123],
      [0, 0.024, -0.024, 0.168, 0.137],
      [0, 0.069, -0.056, 0.146, 0.12],
      [0, 0.113, -0.102, 0.15, 0.126],
      [0, 0.176, -0.163, 0.164, 0.143],
      [0, 0.25, -0.237, 0.19, 0.153],
      [0, 0.32, -0.289, 0.206, 0.132],
      [0, 0.361, -0.323, 0.183, 0.106],
      [0, 0.38, -0.35, 0.109, 0.068],
    ],
    suit,
    WEAVE,
    16,
    0.025,
  );
  jersey.shell(
    [
      [0, 0.226, -0.222, 0.19, 0.156],
      [0, 0.254, -0.238, 0.198, 0.149],
      [0, 0.282, -0.26, 0.208, 0.155],
      [0, 0.325, -0.307, 0.216, 0.134],
      [0, 0.357, -0.34, 0.188, 0.11],
      [0, 0.39, -0.377, 0.077, 0.077],
    ],
    paint,
    WEAVE,
    16,
    0.035,
  );
  jersey.oval([0, -0.011, 0.03], [0.172, 0.126, 0.129], suit, [-0.4, 0, 0], 12);
  jersey.tube([0, 0.355, -0.334], [0, 0.456, -0.402], 0.083, black, 0.071, 12, TREAD);
  jersey.box([0, 0.293, -0.133], [0.148, 0.18, 0.014], light, [-0.75, 0, 0]);
  for (let j of [-1, 1]) jersey.box([0.026 * j, 0.297, -0.124], [0.027, 0.124, 0.009], dark, [-0.75, 0, 0]);
  for (let j of [-1, 1])
    jersey.cable(
      [
        [0.12 * j, 0.112, -0.039],
        [0.15 * j, 0.176, -0.102],
        [0.166 * j, 0.245, -0.157],
      ],
      0.009,
      strip,
      6,
    );
  end(jersey);
  const head = node(rider, [0, 0.496, -0.415]),
    helm = craft(head);
  helm.shell(
    [
      [0, -0.092, 0.02, 0.094, 0.11],
      [0, -0.046, 0.016, 0.125, 0.148],
      [0, 0.027, 0.007, 0.143, 0.17],
      [0, 0.092, 0.012, 0.133, 0.15],
      [0, 0.143, 0.019, 0.091, 0.105],
      [0, 0.159, 0.019, 0.046, 0.061],
      [0, 0.165, 0.018, 0.003, 0.006],
    ],
    0x232a34,
    METAL,
    18,
  );
  helm.shell(
    [
      [0, 0.041, 0.012, 0.145, 0.164],
      [0, 0.1, 0.016, 0.126, 0.151],
      [0, 0.136, 0.023, 0.102, 0.114],
      [0, 0.162, 0.02, 0.053, 0.065],
      [0, 0.168, 0.019, 0.014, 0.02],
    ],
    paint,
    COAT,
    18,
  );
  helm.oval([0, 0.006, -0.142], [0.126, 0.062, 0.049], black, undefined, 16);
  helm.oval([0, 0.002, -0.155], [0.119, 0.048, 0.046], team ? 0x397582 : 0x437080, undefined, 16, LENS);
  helm.box([0, 0.075, -0.163], [0.256, 0.014, 0.169], dark, [-0.09, 0, 0]);
  helm.box([0, 0.086, -0.184], [0.227, 0.009, 0.101], paint, [-0.09, 0, 0], COAT);
  helm.box([0, -0.099, -0.174], [0.138, 0.052, 0.052], dark, [0.21, 0, 0]);
  for (let f of [-1, 1]) {
    helm.oval([0.113 * f, -0.026, -0.048], [0.028, 0.073, 0.085], dark, undefined, 9);
    helm.tube([0.117 * f, -0.045, -0.073], [0.063 * f, -0.1, -0.184], 0.019, paint, 0.023, 7, COAT);
    helm.oval([0.058 * f, 0.138, 0.033], [0.019, 0.017, 0.078], graphite, [0.04, 0.22 * f, 0], 9);
    helm.cable(
      [
        [0.114 * f, 0.01, -0.119],
        [0.142 * f, 0.007, 0.013],
        [0.11 * f, 0.008, 0.107],
        [0, 0.008, 0.176],
      ],
      0.016,
      team ? light : paint,
      10,
      WEAVE,
    );
    helm.oval([0.133 * f, 0.041, -0.057], [0.014, 0.014, 0.015], grey, undefined, 8, SILK);
    for (let j = 0; j < 3; j++)
      helm.box([f * (0.014 + 0.016 * j), -0.095, -0.201], [0.009, 0.033, 0.008], black, [0.21, 0, 0.09 * f]);
  }
  end(helm);
  const limbs = [],
    hands = [],
    boots = [];
  function joint(f, isArm, distal) {
    const pivot = node(body),
      shape = craft(pivot, WEAVE);
    if (isArm) {
      if (!distal) {
        shape.shell(
          [
            [0, -0.129, 0, 0.06],
            [0, 0.012, 0, 0.078],
            [0, 0.201, 0.002, 0.08],
            [0, 0.48, 0, 0.068],
            [0, 0.527, 0, 0.071],
            [0, 0.674, 0, 0.063],
            [0, 1, 0, 0.054],
          ],
          paint,
          WEAVE,
          10,
          0.05,
        );
        shape.tube([0, 0.5, 0], [0, 0.743, 0], 0.071, suit, 0.066, 11);
        shape.oval([0, 0.943, 0], [0.063, 0.192, 0.064], glove, undefined, 10, TREAD);
      } else {
        shape.shell(
          [
            [0, -0.135, 0, 0.045],
            [0, 0.059, 0, 0.061],
            [0, 0.213, 0, 0.066],
            [0, 0.403, 0, 0.064],
            [0, 0.691, 0, 0.048],
            [0, 0.869, 0, 0.047],
            [0, 1.02, 0, 0.038],
          ],
          light,
          WEAVE,
          10,
          0.047,
        );
        shape.tube([0, 0.69, 0], [0, 1.03, 0], 0.051, glove, 0.041, 11);
        shape.tube([0, 0.734, 0], [0, 0.799, 0], 0.052, paint, 0.05, 11);
      }
    } else if (!distal) {
      shape.shell(
        [
          [0, -0.121, 0, 0.081],
          [0, 0.13, 0, 0.103],
          [0, 0.35, 0, 0.105],
          [0, 0.51, 0, 0.092],
          [0, 0.63, 0, 0.092],
          [0, 0.699, 0, 0.085],
          [0, 0.87, 0, 0.069],
          [0, 1, 0, 0.063],
        ],
        suit,
        WEAVE,
        12,
        0.047,
      );
      shape.tube([0, 0.47, 0], [0, 0.555, 0], 0.101, strip, 0.098, 12);
      shape.oval([0, 0.954, 0], [0.078, 0.223, 0.082], glove, undefined, 12, TREAD);
    } else {
      shape.shell(
        [
          [0, 0, 0, 0.067],
          [0, 0.156, 0, 0.062],
          [0, 0.36, 0, 0.069],
          [0, 0.46, 0, 0.066],
          [0, 0.73, 0, 0.045],
          [0, 0.85, 0, 0.043],
          [0, 1.04, 0, 0.044],
        ],
        0x2b333b,
        WEAVE,
        10,
        0.023,
      );
      shape.tube([0, 0, 0], [0, 0.26, 0], 0.073, glove, 0.069, 12, TREAD);
      shape.tube([0, 0.16, 0], [0, 0.205, 0], 0.073, strip, 0.072, 11);
    }
    end(shape);
    limbs.push(pivot);
  }
  for (let f of [-1, 1]) {
    joint(f, true, false);
    joint(f, true, true);
    joint(f, false, false);
    joint(f, false, true);
    const hand = node(steering, [0.348 * f, 0.033, 0]),
      palm = craft(hand, WEAVE);
    palm.oval([0, 0.012, 0.023], [0.052, 0.032, 0.059], glove, [0, -0.25 * f, 0]);
    for (let i = 0; i < 4; i++) {
      let x = (i - 1.5) * f * 0.022;
      palm.cable(
        [
          [x, 0.031, 0.011],
          [x, 0.02, -0.022],
          [x, -0.006, -0.031],
          [x, -0.025, -0.006],
        ],
        0.011,
        graphite,
        6,
        TREAD,
      );
    }
    palm.oval([0, 0.034, 0.022], [0.039, 0.013, 0.029], gun);
    end(palm);
    hands.push(hand);
    let shoe = node(pedals[f === 1 ? 1 : 0]),
      boot = craft(shoe, WEAVE);
    boot.oval([0, 0.044, 0.018], [0.058, 0.039, 0.137], dark, [0, 0.022 * f, 0]);
    boot.oval([0, 0.022, 0.019], [0.061, 0.014, 0.139], 0x777675, undefined, 11, TREAD);
    boot.oval([0, 0.075, 0.078], [0.052, 0.051, 0.064], glove, undefined, 10);
    for (let j = 0; j < 4; j++)
      boot.box([0, 0.076, 0.015 - j * 0.014], [0.073, 0.004, 0.007], steel, [0.16, 0.22 * j * f, 0]);
    end(boot);
    boots.push(shoe);
  }
  const from = V(),
    to = V(),
    axis = V(),
    bend = V(),
    mid = V(),
    direction = V(),
    Y = V(0, 1, 0);
  function segment(obj, a, b) {
    direction.copy(b).sub(a);
    const l = direction.length();
    obj.position.copy(a);
    obj.scale.y = l;
    obj.quaternion.setFromUnitVectors(Y, direction.normalize());
  }
  function twoBone(start, pole, length) {
    axis.copy(to).sub(from);
    let d = axis.length();
    axis.normalize();
    pole.addScaledVector(axis, -pole.dot(axis)).normalize();
    mid
      .copy(from)
      .lerp(to, 0.5)
      .addScaledVector(pole, Math.sqrt(Math.max(0.0021, length * length - 0.25 * d * d)));
    segment(limbs[start], from, mid);
    segment(limbs[start + 1], mid, to);
  }
  function pose(b, unmounted = false) {
    const C = b.crank,
      compress = clamp((b.front + b.rear - 0.09) * 3.5, -0.29, 0.69),
      brake = b.brake;
    const tuck = b.airborne
      ? clamp(0.23 + Math.abs(Math.sin((b.flip || b.twist) * 0.5)) * 0.8 + 0.21 * Math.abs(b.table))
      : 0;
    const drop = Math.max(0, Math.sin(clamp((b.fall - 0.035) / 0.81) * PI)),
      sway = b.power * Math.sin(C);
    const df = unmounted ? 0 : b.front - 0.04,
      dr = unmounted ? 0 : b.rear - 0.05;
    body.position.y = -(df + dr) * 0.5;
    body.rotation.x = (df - dr) / (2 * length);
    rear.position.set(0, axle, length);
    front.rotation.x = rear.rotation.x = -b.spin;
    drive.rotation.x = -C;
    steering.rotation.y = -b.bar;
    lowers.position.set(0, df, 0.31 * df);
    swing.rotation.x = -dr / (length - 0.136);
    chain.rotation.x = swing.rotation.x;
    rider.visible = head.visible = !unmounted;
    rider.position.set(
      0.112 * b.table - 0.095 * b.lean + 0.102 * b.whip + 0.019 * sway,
      0.995 - 0.065 * brake - 0.053 * compress - 0.074 * b.hit - 0.073 * tuck - 0.28 * drop,
      0.16 + 0.122 * b.manual + 0.04 * brake - 0.046 * tuck + 0.04 * compress + 0.148 * drop,
    );
    rider.rotation.set(
      0.164 * brake - 0.175 * b.manual + 0.138 * tuck + 0.31 * drop,
      -b.whip * 0.5 - 0.22 * b.bar,
      0.72 * b.table + 0.39 * b.lean - 0.105 * sway,
      'YXZ',
    );
    head.rotation.set(
      -0.55 * b.pitch - 0.11 * brake - 0.27 * drop,
      -0.58 * b.bar - 0.24 * b.whip,
      0.35 * b.lean,
      'YXZ',
    );
    for (let i = 0; i < 2; i++) {
      const f = i ? 1 : -1;
      pedals[i].rotation.x = C + 0.135 * Math.sin(C) * f - 0.043 * b.brake;
      hands[i].visible = boots[i].visible = !unmounted;
      for (let j = 0; j < 4; j++) limbs[i * 4 + j].visible = !unmounted;
      if (unmounted) continue;
      from
        .set(0.182 * f, 0.313, -0.299)
        .applyQuaternion(rider.quaternion)
        .add(rider.position);
      to.set(0.369 * f, 0.041, 0.049)
        .applyQuaternion(steering.quaternion)
        .add(steering.position);
      twoBone(i * 4, bend.set(1.04 * f, -0.44, 0.95), 0.316);
      from
        .set(f * 0.091, -0.021, 0.019)
        .applyQuaternion(rider.quaternion)
        .add(rider.position);
      to.set(0, 0.093, 0.069)
        .applyQuaternion(pedals[i].quaternion)
        .add(pedals[i].position)
        .applyQuaternion(drive.quaternion)
        .add(drive.position);
      twoBone(i * 4 + 2, bend.set(0.16 * f - 0.21 * b.lean, 0.09, -1), 0.425);
    }
  }
  return { group, pose };
}
// One mesh at distance, with the full articulated rider reserved for the
// foreground. Once made, each team member reuses both LODs across starts.
export function distantBike(paint) {
  const group = new T.Group(),
    b = craft(group),
    suit = 0x181e26;
  for (const side of [-1, 1]) {
    b.add(
      new T.TorusGeometry(0.332, 0.044, 4, 18),
      black,
      [0, 0.368, 0.64 * side],
      [1, 1, 1],
      [0, PI / 2, 0],
      TREAD,
    );
    b.tube([0, 0.362, side * 0.64], [0, 0.385, 0.093], 0.031, paint, 0.037, 5);
    b.tube([0, 0.362, side * 0.64], [0, 0.927, side * 0.347], 0.035, paint, 0.025, 5);
    b.tube([0, 0.919, side * 0.347], [0, 0.368, 0.092], 0.037, paint, 0.042, 5);
    b.tube([0, 1.34, -0.16], [side * 0.39, 1.23, -0.26], 0.092, paint, 0.055, 5);
    b.tube([side * 0.39, 1.23, -0.26], [side * 0.35, 1.04, -0.435], 0.062, 0xc2bfb8, 0.04, 5);
    b.tube([side * 0.08, 0.98, 0.14], [side * 0.148, 0.73, -0.098], 0.097, suit, 0.081, 5);
    b.tube([side * 0.148, 0.73, -0.098], [side * 0.146, 0.328 + 0.114 * side, 0.128], 0.081, suit, 0.046, 5);
    b.box([side * 0.141, 0.328 + 0.114 * side, 0.111], [0.095, 0.077, 0.237], black);
  }
  b.tube([0, 0.923, 0.225], [0, 0.93, -0.443], 0.031, paint, 0.042, 5);
  b.tube([-0.406, 1.027, -0.436], [0.406, 1.027, -0.436], 0.025, black, 0.025, 5);
  b.tube([0, 0.984, 0.141], [0, 1.251, -0.11], 0.157, suit, 0.19, 7, WEAVE);
  b.tube([0, 1.239, -0.104], [0, 1.353, -0.21], 0.195, paint, 0.135, 7, WEAVE);
  b.oval([0, 1.497, -0.272], [0.15, 0.17, 0.18], paint, undefined, 8, COAT);
  b.box([0, 1.478, -0.383], [0.238, 0.116, 0.215], black);
  b.finish();
  return group;
}

export function release(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose();
    o.material?.map?.dispose();
    o.material?.dispose();
  });
  obj.removeFromParent();
}

// The second pair of articulated sleeves is visible only after the rider lets go.
export function brace(paint) {
  const group = new T.Group(),
    arms = [];
  for (const j of [-1, 1]) {
    let pivot = new T.Group(),
      hand = new T.Group();
    group.add(pivot, hand);
    let g = craft(pivot, WEAVE);
    g.tube([0, 0, 0], [0, 0.96, 0], 0.097, 0x333945, 0.052, 14);
    g.tube([0, 0.72, 0], [0, 0.78, 0], 0.066, paint, 0.062, 14);
    g.tube([0, 0.86, 0], [0, 1, 0], 0.062, black, 0.046, 14);
    g.finish();
    let h = craft(hand, WEAVE);
    h.oval([0, 0, -0.045], [0.063, 0.032, 0.078], graphite);
    h.oval([0, 0.014, -0.052], [0.06, 0.023, 0.065], black);
    for (let i = 0; i < 4; i++) {
      let x = (i - 1.5) * j * 0.027,
        z = -0.165 + 0.009 * Math.abs(i - 1);
      h.tube([x, 0, -0.068], [x * 1.29, 0.002, z], 0.017, black, 0.013, 8);
      h.oval([x * 1.29, 0, z], [0.013, 0.014, 0.014], black);
      h.oval([x, 0.019, -0.095], [0.011, 0.009, 0.017], steel);
    }
    for (let i = -1; i <= 1; i++)
      h.box([i * 0.015, 0.037, -0.054], [0.006, 0.002, 0.047], i === 0 ? paint : grey, [0, -0.32 * j, 0]);
    for (let k = 0; k < 4; k++) {
      const x = j * (k - 1.5) * 0.027;
      h.tube([x, 0.017, -0.084], [x * 1.13, 0.016, -0.118], 0.009, 0x303740, 0.007, 7, TREAD);
      h.tube([x * 1.19, 0, -0.128], [x * 1.22, -0.012, -0.155], 0.013, graphite, 0.013, 7);
    }
    h.oval([-0.056 * j, 0, -0.05], [0.026, 0.023, 0.049], black, [0, 0.54 * j, 0]);
    h.finish();
    arms.push({ hand, pivot, j });
  }
  function pose(f, side) {
    for (let { hand, pivot, j } of arms) {
      const lead = side === j,
        t = f - (lead ? 0 : 0.035);
      const reach = clamp((t - 0.08) * 10),
        push = clamp((t - 0.33) * 4),
        lift = clamp((t - 0.54) * 5),
        stand = clamp((t - 0.72) * 6);
      const start = V(0.565 * j, -0.54, 0.09);
      let tip = V(
        j * (0.315 - 0.089 * lift + 0.085 * stand),
        -0.61 + reach * 0.46 - 0.198 * push + 0.138 * lift - 0.34 * stand,
        -0.36 - 0.22 * reach + 0.146 * push - 0.246 * lift + 0.18 * stand,
      );
      hand.position.copy(tip);
      hand.rotation.set(
        -0.53 + 0.51 * push - 0.54 * lift,
        -j * (0.34 - 0.18 * lift),
        -0.28 * j + 0.71 * j * lift,
      );
      let q = tip.clone().sub(start);
      pivot.position.copy(start);
      pivot.scale.y = q.length();
      pivot.quaternion.setFromUnitVectors(V(0, 1, 0), q.normalize());
    }
  }
  return { group, pose };
}
