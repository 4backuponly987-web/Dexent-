import * as T from './three.js';
import { clamp } from './physics.js';
export function random(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d', { willReadFrequently: true });
}
const TAU = Math.PI * 2;
function pattern(id, c) {
  let r = random(id * 321424),
    w = 512;
  function rect(x, y, a, b, color) {
    c.fillStyle = color;
    c.fillRect(x, y, a, b);
  }
  function line(x, y, u, v, color, width = 4) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
  }
  function word(t, y, size, col, x = 256) {
    c.font = '800 ' + size + 'px Title, sans-serif';
    c.textAlign = 'center';
    c.fillStyle = col;
    c.fillText(t, x, y, 486);
  }
  function leaf(x, y, size, angle, color) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(size, size);
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(-0.28, -0.45, -0.25, -0.8, 0, -1);
    c.quadraticCurveTo(0.34, -0.5, 0, 0);
    c.fill();
    c.restore();
  }
  function grime(n, scale = 1) {
    for (let i = 0; i < n; i++) {
      let x = r() * w,
        y = r() * w;
      rect(x, y, r() * 3, r() * 14 * scale, r() > 0.5 ? '#dedbca23' : '#0b10151d');
    }
  }
  c.clearRect(0, 0, w, w);
  switch (id) {
    case 62:
    case 63: {
      rect(0, 0, 512, 512, id === 62 ? '#831b13' : '#16383b');
      rect(19, 10, 474, 492, '#edca89');
      rect(24, 13, 464, 486, id === 62 ? '#ad2c20' : '#245052');
      c.font = '900 109px sans-serif';
      c.textAlign = 'center';
      c.fillStyle = '#ffdfaf';
      [...(id === 62 ? '茶餐廳' : '山城冰室')].forEach((t, i) => c.fillText(t, 256, 122 + i * 114, 403));
      break;
    }
    case 16:
      rect(0, 0, w, w, '#ffffff');
      break;
    case 17:
    case 18: {
      let g = c.createLinearGradient(20, 0, 130, 512);
      g.addColorStop(0, '#0d1922');
      g.addColorStop(0.72, id === 17 ? '#405560' : '#53473b');
      g.addColorStop(1, '#2b2b2a');
      rect(0, 0, w, w, g);
      for (let i = 0; i < 12; i++) {
        let x = 50 * i,
          y = r() * 130 + 180;
        rect(x, y, 55, 512, '#091a2333');
        rect(x, y, 50, 6, '#eacaa714');
      }
      for (let i = 0; i < 3; i++) line(-4, 220 + i * 8, 515, 100 + i * 8, '#06112475', 3);
      for (let i = 0; i < 67; i++) {
        let x = i * 8;
        let end = (id === 17 ? 112 : 198) + r() * 20;
        if (x < end || x > 512 - end)
          rect(x, 2, 10 + Math.sin(x) * 5, 512, 'rgba(185,175,153,' + (0.13 + r() * 0.4) + ')');
      }
      rect(0, 0, w, 40, '#11131cb0');
      rect(0, 0, 28, w, '#14131b70');
      grime(3400);
      break;
    }
    case 19:
    case 20: {
      rect(0, 0, w, w, '#191f22');
      rect(5, 7, 502, 500, '#dad6c7');
      rect(12, 15, 488, 480, '#182129');
      for (let i = 0; i < 3; i++) {
        const x = 72 + i * 144,
          k = id === 19 ? 1 : -1,
          shift = id === 19 ? 0 : 89;
        c.lineWidth = 49;
        c.strokeStyle = i === 0 ? '#ff641e' : '#ffecce';
        c.beginPath();
        c.moveTo(x + shift, 70);
        c.lineTo(x + shift + 108 * k, 255);
        c.lineTo(x + shift, 440);
        c.stroke();
      }
      grime(2300);
      break;
    }
    case 21:
    case 22:
    case 23:
    case 24:
    case 25:
    case 26:
    case 27:
    case 28: {
      let light = id === 21 || id === 24 || id === 27;
      rect(0, 0, w, w, light ? '#fc5617' : '#11161d');
      for (let i = 0; i < 8; i++) line(i * 42 - 122, 512, i * 42 + 28, 0, '#ffffff0d', 17);
      let label = ['DESCENT', 'DESCENT', 'FINISH', 'JUMP', 'SPLIT', 'SLOW', 'START', 'HOP'][id - 21];
      word(label, 350, label.length > 5 ? 253 : 292, '#fffbec');
      rect(28, 394, 456, 12, light ? '#1b2025' : '#ff5b15');
      grime(3600);
      break;
    }
    case 29:
    case 30:
    case 31: {
      const dark = id === 30,
        cool = id === 31;
      for (let k = 0; k < 65; k++) {
        let a = r() * TAU,
          len = Math.sqrt(r()) * 198,
          xx = 256 + len * Math.cos(a),
          yy = 256 + len * Math.sin(a);
        line(256, 256, xx, yy, '#49452a', 1 + r() * 3);
        for (let j = 0; j < 27; j++) {
          let x = xx + (r() - 0.5) * 61,
            y = yy + (r() - 0.5) * 61,
            g = (1 - y / 512) * 0.5 + r() * 0.5;
          leaf(
            x,
            y,
            12 + r() * 36,
            r() * TAU,
            'hsl(' +
              (cool ? 85 + r() * 27 : 62 + r() * 27) +
              ', ' +
              (23 + r() * 24) +
              '%, ' +
              ((dark ? 9 : 10) + g * (dark ? 23 : 34)) +
              '%)',
          );
        }
      }
      break;
    }
    case 32: {
      for (let i = 0; i < 63; i++) {
        let a = (r() - 0.5) * 1.77;
        leaf(
          256 + (r() - 0.5) * 150,
          512,
          135 + r() * 245,
          a,
          'hsl(' + (65 + r() * 29) + ',36%,' + (13 + r() * 29) + '%)',
        );
      }
      break;
    }
    case 33: {
      for (let i = 0; i < 23; i++) {
        let x = i * 23;
        let g = c.createLinearGradient(0, 512, 0, 260 + r() * 242);
        g.addColorStop(0, '#24180c99');
        g.addColorStop(1, '#493b2400');
        rect(x, 0, 24, 512, g);
      }
      for (let i = 0; i < 6100; i++)
        rect(r() * 512, 512 - r() ** 2 * 152, 1 + r() * 4, 1 + r() * 8, '#2d271a46');
      break;
    }
    case 34: {
      for (let y = 0; y < 512; y += 64)
        for (let x = 0; x < 512; x += 64) {
          rect(x, y, 63, 63, '#dedbc5');
          line(x, y + 32, x + 64, y + 32, '#315387', 3);
          line(x + 32, y, x + 32, y + 64, '#315387', 3);
          for (let i = 0; i < 4; i++) leaf(x + 32, y + 32, 39, (i * TAU) / 4 + 0.7854, '#294985');
          rect(x + 25, y + 25, 14, 14, '#c69331');
        }
      grime(4600);
      break;
    }
    case 35:
    case 36:
    case 37:
    case 38: {
      const labels = ['PANADERÍA', 'MIRADOR', 'MERCADO', 'CAFÉ'];
      rect(0, 0, w, w, id === 38 ? '#27577c' : id === 35 ? '#ac3f29' : '#1c6359');
      c.strokeStyle = '#ffe8bc';
      c.lineWidth = 9;
      c.strokeRect(15, 20, 482, 472);
      word(labels[id - 35], 327, 213, '#ffeaca');
      word('•   ' + (32 + id) + '   •', 423, 66, '#ffeaca');
      grime(3400);
      break;
    }
    case 39:
    case 40:
    case 41: {
      c.save();
      c.transform(1, -0.12, -0.17, 1, 55, 15);
      let t = ['CERRO', 'VUELA', 'LIBRE'][id - 39];
      c.textAlign = 'center';
      c.font = 'italic 800 302px Title, sans-serif';
      for (let i = 0; i < 100; i++) {
        let x = 50 + r() * 412,
          y = 124 + r() * 275;
        rect(x, y, 3 + r() * 4, 18 + r() * 88, '#1114236e');
      }
      c.lineJoin = 'round';
      for (let [width, col] of [
        [56, '#f8d987'],
        [39, '#1f2030'],
        [14, '#040915'],
      ]) {
        c.strokeStyle = col;
        c.lineWidth = width;
        c.strokeText(t, 398, 257, 421);
      }
      let g = c.createLinearGradient(0, 167, 0, 423);
      g.addColorStop(0, id === 41 ? '#e9ccc3' : '#3fbcbc');
      g.addColorStop(0.55, '#ffbd5b');
      g.addColorStop(1, '#fd4f32');
      word(t, 383, 300, g);
      c.restore();
      break;
    }
    case 42: {
      rect(0, 0, w, w, '#505050');
      for (let i = 0; i < 28; i++) rect(0, i * 19, 512, 15, '#e6e2d8');
      grime(7000);
      break;
    }
    case 65: {
      // Street numbers on enamel. Tile once per entrance from a shared grid.
      for (let j = 0; j < 16; j++) {
        const x = (j % 4) * 128,
          y = (j >> 2) * 128;
        rect(x, y, 128, 128, j % 3 ? '#163a56' : '#29352d');
        rect(x + 6, y + 13, 116, 102, '#c4c2aa');
        rect(x + 9, y + 17, 110, 94, j % 3 ? '#205070' : '#214236');
        c.font = '800 75px Title,sans-serif';
        c.textAlign = 'center';
        c.fillStyle = '#ffefcd';
        c.fillText(String(12 + 17 * j), x + 64, y + 89, 97);
      }
      break;
    }
    case 66: {
      // Bracken fronds. The bases all meet the soil strip at v=1.
      for (let j = 0; j < 12; j++) {
        const side = j % 2 ? 1 : -1,
          length = 0.6 + r() * 0.42,
          spread = side * (38 + r() * 197),
          seed = r(),
          d = 211 + r() * 86;
        const frond = (t) => [
          d + spread * t,
          510 - length * (441 * t + 153 * Math.sin(t * 3.28) - 0.46 * Math.abs(spread) * t * t),
        ];
        const hue = 69 + r() * 43;
        for (let i = 1; i <= 24; i++) {
          const t = i / 24,
            [x, y] = frond(t),
            [px, py] = frond(t - 0.043);
          line(px, py, x, y, '#718347', 4.6 - 3.1 * t);
          const theta = Math.atan2(x - px, py - y);
          if (i > 3)
            for (let k of [-1, 1]) {
              const green = 'hsl(' + hue + ',39%,' + (19 + seed * 11 + 10 * t + 9 * r()) + '%)';
              leaf(
                x,
                y,
                (14 + 36 * Math.sin(t * 2.91)) * (0.63 + r() * 0.54),
                theta + k * (1.43 - 0.69 * t),
                green,
              );
            }
        }
      }
      break;
    }
    case 67: {
      rect(0, 0, 512, 512, '#574839');
      for (let k = 0; k < 85; k++) {
        let x = (k + 0.37 * r()) * 6.15;
        const h = 11 + 23 * r();
        for (let j = -2; j <= 21; j++) {
          const y = j * 25,
            u = x + 4 * Math.sin(y * 0.036 + k) + 3 * Math.sin(y * 0.096 + 18 * k);
          line(x, y - 1, u, y + 38, 'hsl(' + (19 + r() * 18) + ',16%,' + (h + r() * 9) + '%)', 4 + r() * 8);
          line(x - 3, y, u - 3, y + 33, '#281b1484', 0.5 + r() * 4);
          if (r() > 0.61) line(x + 1, y, u + 2, y + 26, '#c1ae8c6a', 0.5 + r() * 3);
        }
      }
      grime(10642, 0.6);
      break;
    }
    case 68: {
      for (let k = 0; k < 270; k++) {
        let x = 22 + r() * 468,
          y = 219 + r() * 172 + 66 * Math.sin(x * 0.04);
        line(x, 376, x, y, '#4a4a24', 3);
        leaf(x, y, 22 + r() * 67, r() * 6.28, 'hsl(' + (76 + r() * 41) + ',37%,' + (13 + 26 * r()) + '%)');
      }
      for (let k = 0; k < 52; k++) {
        const x = 44 + r() * 424,
          y = 143 + 97 * r() + 53 * Math.sin(0.04 * x),
          l = 8 + r() * 14;
        for (let i = 0; i < 6; i++)
          leaf(x, y, l, i * 1.047, 'hsl(' + (336 + 30 * r()) + ',78%,' + (41 + 29 * r()) + '%)');
        rect(x - 2, y - 2, 5, 5, '#f8b54b');
      }
      break;
    }
    case 69: {
      // Drooping needled tips, projected on the limbs of the closest pines.
      for (let j = 0; j < 22; j++) {
        const x0 = 40 + j * 18,
          y0 = 133 + (j % 3) * 34;
        line(x0 - 20, 162, x0 + 30, 162, '#413928', 6);
        const lng = 107 + r() * 173;
        for (let i = 0; i < 23; i++) {
          const s = i / 22,
            x = x0 + (x0 - 256) * 0.14 * s + Math.sin(s * 6 + j) * 10,
            y = 142 + s * lng;
          line(x0, 165, x, y, '#2e3724', 3);
          for (let k of [-1, 1])
            leaf(
              x,
              y,
              16 + r() * 29,
              3.14 + k * r() * 1.32,
              'hsl(' + (80 + r() * 34) + ',24%,' + (11 + 22 * r()) + '%)',
            );
        }
      }
      break;
    }
    case 64: {
      // Sixteen diffuse face variations wrapped around the cheek and jaw rings.
      for (let k = 0; k < 16; k++) {
        c.save();
        c.translate((k % 4) * 128, (k >> 2) * 128);
        c.scale(0.5, 0.5);
        const spot = (x, y, a, b, color) => {
          c.beginPath();
          c.ellipse(x, y, a, b, 0, 0, TAU);
          c.fillStyle = color;
          c.fill();
        };
        let light = c.createRadialGradient(136, 92, 28, 126, 86, 151);
        light.addColorStop(0, '#fffcf4');
        light.addColorStop(0.56, '#ede0da');
        light.addColorStop(1, '#978481');
        rect(0, 0, 256, 256, light);
        spot(128, 129, 55, 42, '#eed0ca4d');
        const y = 105 + r() * 9;
        for (let side of [-1, 1]) {
          const x = 128 + side * (29 + r() * 5);
          spot(x, y, 27, 18, '#491a1036');
          spot(x, y + 3, 14, 5, '#fff7f2d0');
          spot(x - 3, y + 3, 6, 6, '#39251b');
          spot(x - 3, y + 3, 3.7, 4.9, '#1b1b1b');
          spot(x - 4, y, 1.8, 1.8, 'white');
          line(x - 16, y + 1, x + 15, y - 1, '#332526', 3);
          line(x - 18 * side, y - 8, x + 7 * side, y - 15, '#4b342b', 6 + r() * 4);
          line(x + 6 * side, y - 15, x + 20 * side, y - 11, '#5c4035', 4);
          spot(x + 8 * side, y + 32, 24, 14, '#f29b8857');
          line(128 + 9 * side, 111, 128 + 14 * side, 144, '#7d4d4336', 6);
          spot(128 + side * 9, 147, 5, 2.5, '#6e4a41');
        }
        spot(127, 141, 9, 6, '#ffefe3cc');
        if (k % 4 === 2 || k === 7) {
          for (let j = 0; j < 980; j++) {
            const x = r() * 135 - 68,
              y = r() * 67 + 154;
            if (y > 190 - x * x * 0.009 || (y > 157 && y < 166 && Math.abs(x) < 31))
              spot(128 + x, y, 2, 3, '#30252769');
          }
        }
        const smile = k % 3 ? 10 : 3;
        spot(128, 176, 25, smile + 3, '#ad5c57');
        spot(128, 174, 24, smile, '#572f31');
        if (smile > 5) spot(128, 170, 21, 4, '#fef1df');
        if (k % 5 === 0 || k % 5 === 3) {
          line(59, y - 5, 198, y - 5, '#241f20', 8);
          for (let x of [93, 163]) {
            spot(x, y + 1, 29, 21, '#1c1b1a');
            spot(x, y, 25, 17, k === 5 ? '#3a454d' : '#2d3844');
            line(x - 17, y, x + 11, y - 10, '#627881', 4);
          }
        }
        c.restore();
      }
      break;
    }
    case 43: {
      let g = c.createRadialGradient(256, 256, 12, 256, 256, 256);
      g.addColorStop(0, '#0d1117bb');
      g.addColorStop(0.46, '#1318228b');
      g.addColorStop(1, '#10202000');
      rect(0, 0, 512, 512, g);
      break;
    }
  }
}
function arrayTexture(img, n, extra, scene, terrain, flora) {
  const res = n / 4,
    N = extra && matchMedia('(pointer:coarse)').matches ? 320 : res,
    layers = extra ? 70 : 24;
  const bytes = new Uint8Array(layers * N * N * 4),
    c = canvas(N);
  for (let i = 0; i < layers; i++) {
    if (i < 16) c.drawImage(img, (i % 4) * res, (i >> 2) * res, res, res, 0, 0, N, N);
    else if (i >= (extra ? 50 : 16) && i < (extra ? 58 : 24)) {
      let n = i - (extra ? 50 : 16);
      c.drawImage(terrain, (n % 4) * res, (n >> 2) * res, res, res, 0, 0, N, N);
    } else if (i >= 58 && i <= 61) {
      c.clearRect(0, 0, N, N);
      c.drawImage(flora, ((i - 58) % 2) * 512, ((i - 58) >> 1) * 512, 512, 512, 0, 0, N, N);
    } else if (i >= 44 && i < 50) {
      c.clearRect(0, 0, N, N);
      const slot = i - 44;
      c.drawImage(scene, (slot % 3) * 512, Math.floor(slot / 3) * 512, 512, 512, 0, 0, N, N);
    } else {
      c.save();
      c.scale(N / 512, N / 512);
      pattern(i, c);
      c.restore();
    }
    bytes.set(c.getImageData(0, 0, N, N).data, i * N * N * 4);
  }
  c.canvas.width = c.canvas.height = 1;
  let map = new T.DataArrayTexture(bytes, N, N, layers);
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.anisotropy = matchMedia('(pointer:coarse)').matches ? 1 : 4;
  map.needsUpdate = true;
  return map;
}
export async function resources(advance = () => {}) {
  let loader = new T.TextureLoader();
  let [surf, grain, sky, scene, trails, relief, flora] = await Promise.all(
    ['surfaces.jpg', 'grain.jpg', 'horizons.jpg', 'scene.webp', 'trails.jpg', 'relief.jpg', 'flora.webp'].map(
      (k) =>
        loader.loadAsync('./' + k).then((tex) => {
          advance();
          return tex;
        }),
    ),
  );
  await document.fonts.load('800 24px Title');
  const maps = arrayTexture(surf.image, 2048, true, scene.image, trails.image, flora.image),
    normals = arrayTexture(grain.image, 1024, false, null, relief.image);
  sky.wrapS = T.RepeatWrapping;
  for (let a of [trails, relief, flora]) a.dispose();
  scene.dispose();
  surf.dispose();
  grain.dispose();
  return { maps, normals, sky };
}
export const horizonShader = `
 uniform sampler2D sky;
 uniform vec3 skyline,air;
 uniform float elevation;
 vec3 panorama(vec3 ray){
   vec3 n=normalize(ray);
   float u=atan(n.x,-n.z)/6.2831853+.5;
   float v=asin(clamp(n.y,-1.,1.))/3.1415926;
   // Compress elevation only at the poles. Keep the true horizon just below eye level.
   float h=v+.029+elevation;
   float e=clamp(.50+h*2.38,.03,.97);
   vec3 col=texture(sky,vec2(fract(u+skyline.y),1.-(skyline.x+1.-e)/6.)).rgb;
   float fog=.12+.28*(1.-smoothstep(-.15,.017,v));
   col=mix(col,air,fog);
   col=mix(col,air*vec3(.61,.79,.98),smoothstep(.113,.19,h));
   col=mix(col,air*vec3(.57,.62,.62),1.-smoothstep(-.2,-.074,h));
   return mix(air*.74,col,skyline.z);
 }
`;
export function illumination(maps, normals) {
  const u = {
    surfaces: { value: maps },
    sky: { value: null },
    air: { value: new T.Vector3() },
    skyline: { value: new T.Vector3() },
    elevation: { value: 0 },
    basin: { value: 0 },
    grain: { value: normals },
    clock: { value: 0 },
    cheer: { value: 0 },
    moisture: { value: 0 },
    rider: { value: new T.Vector3() },
    contact: { value: Array.from({ length: 4 }, () => new T.Vector4(0, 0, 0, 0)) },
    spinPose: { value: new T.Vector4() },
    bearing: { value: new T.Vector3() },
    level: { value: 1 },
    light: { value: 1 },
    shine: { value: new T.Vector3(-0.58, 0.92, -0.27).normalize() },
    haze: { value: new T.Color(0.755, 0.832, 0.862) },
    warmth: { value: new T.Vector3(1.01, 0.987, 0.948) },
    depth: { value: null },
    matrixSun: { value: new T.Matrix4() },
    shadowStep: { value: 0 },
    normalOn: { value: 1 },
    fast: { value: 0 },
    fogRange: { value: 145 },
  };
  const material = new T.ShaderMaterial({
    glslVersion: T.GLSL3,
    side: T.DoubleSide,
    uniforms: u,
    vertexShader: `
 in vec3 tint;
 in float tile;
 out vec3 vCol,vNorm,point;
 out vec2 vUV;
 flat out float layer;
 out vec4 shadow;
 uniform mat4 matrixSun;uniform float clock,cheer;uniform vec3 rider;
 void main(){
   layer=tile; vCol=tint; vUV=uv; point=position;
   if((tile==16. || tile==64.) && uv.x>=64.){
     float ph=tile==64.?floor(uv.x-256.)/64.:uv.x-64.;
     float weight=tile==64.?.107:uv.y;
     if(tile==64.)vUV.x=fract(uv.x);
     float nearBike=1.-smoothstep(3.,20.,length(rider.xz-point.xz));
     float t=clock*(3.08+fract(ph)*3.57)+ph;
     float gain=weight*(.35+.68*nearBike+.15*cheer)*(.68+.32*sin(t*.37));
     point.xz+=vec2(cos(ph),sin(ph))*sin(t)*gain*.157;
     point.y+=cos(t*1.56)*abs(gain)*.105;
   }
   vNorm=normal;shadow=matrixSun*vec4(point,1.);
   gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
 }`,
    fragmentShader: `
 precision highp sampler2DArray;
 uniform sampler2DArray surfaces,grain;
 uniform sampler2D depth;
 uniform float shadowStep,fogRange,normalOn,fast,moisture,basin;
 ${horizonShader}
 uniform vec4 contact[4],spinPose;
 uniform vec3 shine,haze,warmth,rider,bearing; uniform float level,light;
 in vec3 vCol,vNorm,point;
 in vec2 vUV;
 in vec4 shadow;
 flat in float layer;
 out vec4 frag;
 float test(vec2 p,float z){ return step(z,texture(depth,p).x); }
 float lit(vec3 n){
   vec3 q=shadow.xyz*.5+.5;
   float border=max(abs(q.x-.5),abs(q.y-.5));
   float facing=max(0.,dot(n,shine));
   if(shadowStep<=0. ||border>.50 || q.z<=0. || q.z>1.)return 1.;
   float a=shadowStep;
   float z=q.z-.00032-(1.-facing)*a*2.1;
   vec2 t=q.xy;
   if(fast>.5)return mix(.5*(test(t+vec2(.42,.21)*a,z)+test(t-vec2(.42,.21)*a,z)),1.,smoothstep(.4,.5,border));
   float s=test(t+vec2(.73,.29)*a,z)+test(t+vec2(-.73,-.29)*a,z)+test(t+vec2(-.29,.73)*a,z)+test(t+vec2(.29,-.73)*a,z);
   if(level>2.5){
     s+=test(t+vec2(-1.28,.42)*a,z)+test(t+vec2(.42,1.28)*a,z)+test(t-vec2(-1.28,.42)*a,z)+test(t-vec2(.42,1.28)*a,z);
     s=.5*s;
   }
   return mix(.25*s,1.,smoothstep(.405,.5,border));
 }
 float limb(vec2 pt,vec2 a,vec2 b,float r){
   vec2 x=pt-a,l=b-a;
   return 1.-smoothstep(r-.025,r+.026,length(x-l*clamp(dot(x,l)/max(dot(l,l),.00001),0.,1.)));
 }
 float riderShade(vec2 pt){
   vec2 f=bearing.xy,rt=vec2(-f.y,f.x),d=-shine.xz/shine.y;
   vec2 hip=d*(.88-spinPose.y)-f*.14+rt*spinPose.x*.64;
   vec2 head=d*(1.53-spinPose.y)+f*(.24+.22*spinPose.y)+rt*spinPose.x*.87;
   vec2 bar=d*1.04+f*.41+rt*spinPose.x;

   float shape=max(limb(pt,hip,head,.214),limb(pt,head,head+d*.17,.166));
   vec2 bb=d*.35-f*.14;
   shape=max(shape,limb(pt,bb,bar,.048));
   shape=max(shape,limb(pt,hip,bar,.035));
   shape=max(shape,limb(pt,hip,bb,.036));
   shape=max(shape,limb(pt,bb,-f*.64+d*.36,.032));
   shape=max(shape,limb(pt,bar-rt*.41,bar+rt*.41,.022));
   shape=max(shape,limb(pt,bar,f*.64+d*.32,.04));
   for(int i=-1;i<=1;i+=2){
     float s=float(i);
     vec2 pedal=bb+s*(d*spinPose.z+f*spinPose.w+rt*.16);
     vec2 knee=rt*(s*.14+spinPose.x*.53)+f*(.143+.455*s*spinPose.w)+d*(.57+.615*s*spinPose.z);
     vec2 elbow=rt*(s*.49+spinPose.x*.79)+d*1.21;
     shape=max(shape,max(limb(pt,knee,hip,.12),limb(pt,knee,pedal,.079)));
     shape=max(shape,max(limb(pt,head-.17*d,elbow,.083),limb(pt,elbow,bar+rt*.34*s,.064)));
     vec2 x=pt-f*(s*.64)-d*.36;
     float t=clamp(dot(x,rt)/max(.07,abs(dot(d,rt)))*sign(dot(d,rt)),-.42,.42);
     float ring=length(vec2(dot(x-t*d,f),t));
     shape=max(shape,1.-smoothstep(.027,.062,abs(ring-.35)));
   }
   return shape;
 }
 void main(){
   vec3 n=normalize(vNorm);
   vec3 eye=cameraPosition-point;
   float dist=length(eye);
   vec2 uv=vUV;
   bool earth=layer>=50.&&layer<58.;
   bool material=layer<16.||earth;
   bool foliage=layer==66.||layer==68.||layer==69.||(layer>=44.&&layer<47.)||(layer>=58.&&layer<62.);
   if(!material && layer!=34.&&layer!=67.)uv=clamp(uv,.005,.995);
   vec4 tex=layer==16.?vec4(1.):texture(surfaces,vec3(uv,layer));
   if(tex.a<(foliage?.32:.47)) discard;
   float vis=lit(n);
   vec3 mainN=n;
   bool floorFace=n.y>.60;
   float occ=1.;
   if(floorFace && dist<23. && material){
     // Analytic soft contact footprints. Riders never get baked into the
     // district shadow map, so shadows stay with the wheels frame to frame.
     for(int i=0;i<4;i++){
       vec4 unit=contact[i];
       vec2 x=point.xz-unit.xy;
       if(dot(x,x)>7.2||dot(unit.zw,unit.zw)<.35)continue;
       vec2 local=vec2(dot(x,unit.zw),dot(x,vec2(unit.w,-unit.z)));
       vec2 patchSize=vec2((abs(local.x)-.625)*3.34,local.y*7.5);
       float axle=1.-smoothstep(.018,1.,dot(patchSize,patchSize));
       occ*=1.-.57*axle-.198*(1.-smoothstep(.02,.95,local.x*local.x+4.76*local.y*local.y));
       if(i>0||bearing.z<.01){
         vec2 d=-shine.xz/shine.y;
         vec2 q=x-d*.44;
         float outline=limb(x,d*.39-.63*unit.zw,d*.48+.63*unit.zw,.121);
         if(i>0 || bearing.z<-.5)outline=max(outline,limb(x,d*.67,d*1.59+unit.zw*.288,.26));
         vis*=1.-.83*outline;
       }
     }
   }
   if(floorFace&&bearing.z>.1&&dist<5.65&&vis>.15){
     vec3 q=point-rider;
     vec2 shadeAt=q.xz-shine.xz*q.y/shine.y;
     if(fast<.5)vis*=1.-.96*riderShade(shadeAt);
     else {
       vec2 d=-shine.xz/shine.y;
       vis*=1.-max(limb(shadeAt,.74*d,1.55*d+.25*bearing.xy,.23),limb(shadeAt,.47*bearing.xy,1.2*d,.08));
     }
   }
   if(material && normalOn>.1 && dist<44.){
     vec3 q=texture(grain,vec3(uv,earth?layer-34.:layer)).xyz*2.-1.;
     vec3 tx=abs(n.y)>.7?vec3(1.,0.,0.):normalize(cross(n,vec3(0.,1.,0.)));
     vec3 ty=cross(n,tx);
     n=normalize(n+(1.05-.72*smoothstep(8.,44.,dist))*(tx*q.x+ty*q.y));
   }
   float sun=max(0.,dot(n,shine));
   vec3 env=mix(vec3(.42,.37,.328),vec3(.493,.588,.713),mainN.y*.5+.5);
   vec3 radiant=env*(1.0+.89*(1.-light))+warmth*light*vis*(.055+.88*sun);
   if(foliage||layer>=47.&&layer<50.)radiant=vec3(.65,.728,.8)+.62*vis;
   if(layer>=29.&&layer<=32.)radiant=vec3(.53,.61,.63)+.52*vis;
   if(foliage){
     float back=clamp(dot(shine,-normalize(eye)),0.,1.);
     vec3 leafSky=vec3(.543,.631,.689)+(.46+.18*light)*vis;
     radiant=leafSky+warmth*light*(.19*back*back+.061*sun);
   }
   if(material&&floorFace){
     float shade=1.-vis;
     radiant+=vec3(.052,.044,.035)*shade*(.71+.29*light);
   }
   vec3 color=tex.rgb*vCol*radiant;
   // Open-hill trail mask. Tinted, noisy edges without boundary triangles.
   if(vCol.r<0.){
     vec3 base=tex.rgb;
     bool alpine=vCol.r< -2.5 && vCol.r> -3.5 || vCol.r< -4.5 && vCol.r> -5.5;
     vec3 shoulder=texture(surfaces,vec3(uv*.76,alpine?53.:52.)).rgb;
     float f=smoothstep(.09,.9,vCol.g+(shoulder.g-.3)*1.38+(base.r-.52)*.52);
     float flecks=texture(surfaces,vec3(uv*.41,14.)).g;
     vec3 track=alpine?base*vec3(1.35,1.32,1.22):base*vec3(1.51,1.16,.99);
     vec3 grass=alpine?shoulder*vec3(.79,1.01,.68):shoulder*vec3(1.76,1.22,.95);
     if(vCol.r< -5.5){grass=shoulder*vec3(1.27,1.37,1.46);track=base*vec3(1.15,1.16,1.2);}
     else if(vCol.r< -4.5){grass*=vec3(1.47,1.11,.76);track*=vec3(1.18,.94,.73);}
     else if(vCol.r< -3.5){grass=shoulder*vec3(.49,.46,.45);track=base*vec3(.84,.74,.67);}
     else if(vCol.r< -2.5){grass*=vec3(1.37,.94,.71);track*=vec3(1.26,1.13,.83);}
     else{grass*=vec3(1.03,.87,.76);grass*=.92+.15*smoothstep(.2,.78,fract(.48*point.y+flecks*.69));}
     float wall=smoothstep(.23,.61,1.-mainN.y+.22*(flecks-.46)+.18*(shoulder.g-.37));
     vec2 faceUV=vec2(abs(mainN.x)>.64?point.z:point.x,point.y+.087*point.x-.026*point.z);
     vec3 ledge=texture(surfaces,vec3(faceUV*.147,(vCol.r> -2.5 || (vCol.r< -4.5&&vCol.r> -5.5))?54.:57.)).rgb;
     if(vCol.r> -2.5){
       float seam=fract(faceUV.y*.297+.22*flecks+.09*ledge.g);
       ledge*=vec3(1.65,1.18,.88)*(.78+.24*smoothstep(.03,.17,seam)+.11*smoothstep(.21,.81,seam));
       track*=vec3(1.12,1.12,1.08);
     }else if(vCol.r< -5.5)ledge*=vec3(1.27,1.31,1.42);
     else if(vCol.r< -3.5 && vCol.r> -4.5)ledge*=vec3(.69,.62,.56);
     else ledge*=vec3(1.35,1.16,.96);
     float soilEdge=1.-smoothstep(.06,.23,abs(vCol.g-.38+.21*(flecks-.4)));
     float undulate=sin(.061*point.x+.153*point.z+.1*point.y+flecks*1.38);
     vec3 striation=texture(surfaces,vec3(faceUV*.055+vec2(.171,.065),54.)).rgb;
     float belt=sin(point.y*1.77+.22*point.x+2.32*flecks+.65*striation.r);
     grass*=.873+.148*striation.g+.106*undulate;
     if(!alpine){
       grass*=vec3(.967,1.029,1.068)+vec3(.065,.062,.049)*belt;
       ledge*=.963+.192*undulate+.08*belt;
     }
     float drift=vCol.b+.126*sin(point.z*.374)+.196*(base.g-.41);
     float rut=1.-smoothstep(.038,.204,abs(abs(drift)-.37));
     track*=.982+.16*(flecks-.367)+.078*undulate-(.145+.13*moisture)*rut;
     vec3 bed=mix(track,grass,f)*(1.-.168*soilEdge);
     color=mix(bed,ledge,wall)*radiant*(.71+.63*flecks);
   }
   if(material){
     if(level>1.5&&vCol.r>=0.){
       vec2 world=point.xz+vec2(.327,.42)*point.y;
       float m=texture(surfaces,vec3(world*.064,14.)).r;
       color*=.89+.31*m;
       if(earth&&layer!=54.&&layer!=57.){
         float variation=texture(surfaces,vec3(world*.141,52.)).g;
         vec3 other=texture(surfaces,vec3(world*.186,layer==53.?52.:layer==56.?55.:51.)).rgb;
         color=mix(color,other*radiant*vCol,.33*smoothstep(.19,.38,variation));
       }
       if(floorFace && (earth||layer==0.||layer==1.||layer==14.)){
         vec3 broad=texture(surfaces,vec3(world*.119,layer)).rgb;
         color=mix(color,broad*vCol*radiant,earth?.31:.22);
       }
     }
     float gray=dot(color,vec3(.285,.565,.15));
     color=mix(vec3(gray),color,earth?.90:.85);
     if(layer==0.&&floorFace)color=mix(color,vec3(gray),.45);
     if(fast<.5){
       float gloss=(layer==9.||layer==50.)?.23:layer==2.?.126:.055;
       float spec=pow(max(0.,dot(normalize(normalize(eye)+shine),n)),gloss>.1?39.:17.);
       color+=warmth*(gloss*spec*vis);
     }
   }
   if(material && dist<26.){
     float proximity=1.-smoothstep(10.,26.,dist);
     vec3 detail=texture(surfaces,vec3(uv*4.11+vec2(.16,.342),earth?55.:7.)).rgb;
     float grains=detail.g-dot(tex.rgb,vec3(.102,.14,.09));
     float rough=(layer==3.?.22:earth?.53:.35);
     color*=1.+rough*proximity*(grains-.25);
     if(floorFace && (layer==4.||layer==0.||layer==2.||layer==1.)){
       float stain=texture(surfaces,vec3(point.xz*.179,14.)).g;
       float crack=smoothstep(.353,.571,stain+(detail.r-.44)*.327);
       color*=vec3(1.016,1.013,.995)-vec3(.08,.10,.121)*crack*proximity;
       if(layer==2.)color+=vec3(.072,.069,.057)*(.55+.45*stain);
       if(layer==4.)color=mix(color,color*vec3(1.104,1.05,.986)+.056,proximity);
     }
     if(earth&&floorFace&&moisture>.01){
       float puddle=smoothstep(.322,.52,texture(surfaces,vec3(point.xz*.2,50.)).g+.132*detail.g+.11);
       vec3 ray=reflect(-normalize(eye),normalize(mainN*2.+n*.27));
       color=mix(color,haze*(.759+.22*ray.y),clamp(.41*puddle*moisture*proximity*(1.-abs(dot(normalize(eye),mainN))),0.,.38));
     }
   }
   if(layer==16.&&vUV.x<64.){
     float fresnel=1.-clamp(abs(dot(normalize(eye),mainN)),0.,1.);
     color+=warmth*light*vis*.128*pow(max(0.,dot(normalize(normalize(eye)+shine),mainN)),24.);
     color+=haze*.034*fresnel;
   }
   if(layer==64. || (layer==16.&&vUV.x>=64.)){
     float bounce=.45+.55*max(dot(mainN,shine),0.);
     vec3 soft=mix(vec3(.45,.41,.387),vec3(.708,.769,.808),.5+.5*mainN.y);
     color=tex.rgb*vCol*(soft+.58*vis*warmth*light*bounce+.185*(1.-light));
     color+=vec3(.058,.052,.04)*pow(1.-abs(dot(mainN,normalize(eye))),3.);
   }
   if(layer==17.||layer==18.){
     vec3 r=reflect(-normalize(eye),mainN);
     float strength=.07+.29*pow(1.-abs(dot(mainN,normalize(eye))),3.);
     color=mix(color,haze*(.54+.55*smoothstep(-.4,.4,r.y)),strength);
   }
   color*=occ;
   color=color/(vec3(.976)+max(color-.785,0.)*.68);
   color=clamp(1.046*color-.024,vec3(.011),vec3(1.));
   if(layer==1.)color=mix(color,vec3(.32,.31,.30),.13);
   if(layer==2.)color=mix(color,vec3(dot(color,vec3(.25,.6,.15)))*.82,.2);
   if(moisture>.01&&floorFace&&material){
       float mask=.57+.43*sin(point.x*.95+point.z*.66)*cos(point.z*.97);
       color*=1.-moisture*(.19+.22*mask);
       color+=haze*moisture*(.06+.24*mask)*pow(1.-max(0.,dot(n,normalize(eye))),3.);
   }
   if(floorFace && vCol.r>=0. && earth && layer!=53. && layer!=54. && layer!=57.){
      float v=uv.y*5.;
      float track=abs(fract(uv.x+.5+.045*sin(v*.89)+.019*cos(v*2.65))-.5);
      float wear=1.-smoothstep(.015,.056,abs(track-.064));
      float drift=abs(fract(uv.x+.44+.072*sin(v*.43)+.037*cos(v*.91))-.5);
      float rut=1.-smoothstep(.012,.236,drift);
      color*=1.-(.108+moisture*.19)*wear-(.084+moisture*.121)*rut;
      color+=vec3(.028,.019,.011)*(1.-rut);
      color+=haze*wear*.088*moisture;
    }
    float fog=dist/fogRange;
   if(basin>.5){
      float veil=clamp(fog*.245+fog*fog*.33,0.,.92);
      color=mix(color,haze*vec3(.843,.875,.94),veil);
      color+=warmth*light*.057*pow(max(0.,dot(-normalize(eye),shine)),5.)*min(fog,1.);
      if(dist>193.)color=mix(color,panorama(-eye),smoothstep(193.,332.,dist));
   }else color=mix(color,haze,clamp(fog*.24+fog*fog*.55,0.,1.));
   frag=vec4(color,1.);
 }`,
  });
  const shadowMat = new T.ShaderMaterial({
    glslVersion: T.GLSL3,
    side: T.DoubleSide,
    uniforms: u,
    vertexShader: `in float tile;out vec2 vUV;flat out float layer;
 void main(){layer=tile;vUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `precision highp sampler2DArray;uniform sampler2DArray surfaces;in vec2 vUV;flat in float layer;out vec4 frag;
 void main(){if((layer==66.||layer==68.||layer==69.||(layer>=29.&&layer<33.)||(layer>=44.&&layer<50.)||(layer>=58.&&layer<62.))&&texture(surfaces,vec3(vUV,layer)).a<.43)discard;frag=vec4(1.);}`,
  });
  return { u, material, shadowMat };
}
