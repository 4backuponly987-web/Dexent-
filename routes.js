import { trackModel } from './physics.js';
import { setPieces } from './lines.js';
import { mountains, basin } from './events.js';
// Each line starts a recoverable sector. Distances are projected metres, slopes in %.
// Radius comes from arc length and deflection. Negative branch lengths split left.
const profiles = [];
function place(name, nation, code, title, difficulty, terrain, note, survey) {
  profiles.push({ name, nation, code, title, difficulty, terrain, note, survey });
}
const skins = {
  c: 'concrete',
  s: 'steps',
  a: 'street',
  p: 'stone',
  d: 'dirt',
  r: 'rock',
  m: 'mud',
  g: 'gravel',
  w: 'deck',
  t: 'dust',
};
// Signed lateral excursions of the paired streets. Negative values
// form linked bends around two smaller blocks.
const turns = [
  [8, -11],
  [-10, 13],
  [13, -12],
  [-14, 9],
  [16, -13],
  [-12, 8],
  [11, -14],
  [17, -18],
  [-16, 19],
  [18, -16],
  [-20, 21],
  [-22, 16],
  [16, -18],
  [22, -16],
];
function lay(city, index) {
  const wild = index >= 7,
    parts = [];
  let stairs = 0,
    intersection = 0;
  for (const row of city.survey.trim().split('\n')) {
    let [section, style, legs] = row.split('|');
    for (const token of legs.trim().split(/\s+/)) {
      if (token[0] === '@') {
        style = token.slice(1);
        continue;
      }
      const [tag, ...params] = token.split(':');
      let code = tag[0],
        len = Number(tag.slice(1));
      let [W, G, A, B, H, J, O, S] = params.map(Number);
      function add(type, l, w, g, extra = {}) {
        const p = { section, style, wild, type, len: l, w, g: g * 0.01, ...extra };
        parts.push(p);
        section = null;
        return p;
      }
      if (code === 'j') {
        // Curved transition, free flight, then a steep bank easing to a run-out.
        let lip = add('ramp', len, W, (-G * 100) / len, {
          drop: A,
          gap: B,
          exp: O || 1.75,
          skin: params[7] || 'deck',
        });
        lip.target = +(params[8] || (wild ? 16 : 13));
        let ground = wild
          ? style === 'quarry'
            ? 'gravel'
            : 'dirt'
          : style === 'roof'
            ? 'deck'
            : index === 2 || index === 5
              ? 'stone'
              : 'concrete';
        let approach = Math.ceil(Math.max(14, B + 6, H * 0.47));
        add(ground, approach, W + 0.35, J, {
          void: B,
          landing: true,
          catchBank: wild ? Math.min(A * 0.8 + 1.4, approach * 0.1) : 0.62,
        });
        add(ground, H - approach, W + 0.56, J * 0.36, { landing: true });
      } else if (code === 'f') {
        const side = Math.sign(len),
          kind = params[3],
          name = params[4].replaceAll('_', ' ');
        len = Math.abs(len);
        const start = wild ? 34 : 28,
          end = len - (wild ? 34 : 29),
          length = end - start;
        const half = kind === 'steps' ? 1.67 : kind === 'deck' ? 1.76 : wild ? 2.35 : 2.02;
        const fork = {
          start,
          end,
          length,
          side,
          kind,
          name,
          arc: A,
          half,
          wall: W - 0.05,
          bend: turns[index][intersection++],
          offset: (((index + intersection) % 3) - 1) * 0.13,
          curl: (((index + parts.length) % 3) - 1) * 0.116,
          plaza: !wild && kind === 'deck',
          amplitude: (kind === 'steps' ? -1 : 1) * (wild ? 2.12 : 1.68),
        };
        add(skins[params[5]] || (wild ? 'dirt' : 'concrete'), len, W, G, { fork });
      } else {
        const p = add(skins[code], len, W, G, { turn: A || 0 });
        if (code === 's') {
          p.spacing = [0.377, 0.334, 0.422, 0.35, 0.392][(stairs++ + index) % 5];
          if (len > 20) {
            p.shelf = len > 38 ? 3.3 : 1.85;
            p.shelfAt = len * (0.34 + 0.09 * (stairs % 4));
          }
        }
        if (wild && A) p.bank = -Math.sign(A) * Math.min(0.32, 0.1 + Math.abs(A / len) * 0.09);
        if (wild && !A && len >= 29 && code !== 'w') {
          p.roots = code === 'm' || code === 'r' || style === 'cloud';
          p.swell = (p.roots ? 0.22 : 0.46) * Math.sign(Math.sin(len * 17 + index));
        }
        if (code === 'w') p.bow = -Math.min(0.72, len * 0.013);
        if (B) {
          const side = Math.sign(B),
            d = Math.abs(B);
          if (H > 0)
            p.hit = {
              side,
              lip: d,
              len: Math.min(8, d * 0.42),
              rise: H,
              type: wild ? 'dirt' : 'deck',
              exp: 1.84,
              inner: Math.max(0.54, W * 0.31),
            };
          else
            p.obstacle = [
              d,
              side * W * 0.43,
              0.48,
              wild ? 0.64 : 0.88,
              wild ? 'rock' : params[5] || 'planter',
            ];
        }
      }
    }
  }
  const t = setPieces(trackModel(parts), index);
  t.wild = wild;
  return t;
}
place(
  'Valparaíso',
  'Chile',
  'CL',
  'Puerto Abajo',
  'Advanced',
  'Stairs · rooftops',
  'Drop from the painted hill to the port. Stay high on the blue stairs or cut through the fish market.',
  `
El balcón|vista|c29:2.53:21 s34:1.66:43 c32:2.6:8 c30:3:7:42 @pueblo c48:2.52:15:0:22:.82 c24:3.1:5:-58
Pescadores|market|p31:3.1:12 f-196:2.2:21:19:steps:Escala_Azul:a @rail c38:2.03:12 c25:3.2:5:69
Los techos|roof|c49:2.37:16 j6:2.34:.79:1.66:6:48:14 w28:2.2:15 j5:2.21:.55:2.2:5:55:18 @pueblo a33:3.33:6:-82
La quebrada|alley|c24:1.68:17 s19:1.5:46 c8:1.57:8 s29:1.49:39 c41:2.7:6 c31:3:4:-62 @wall a62:3.5:14:0:-37:0:crate
Ascensor|garden|c32:2.84:13 f221:2.08:17:24:deck:Funicular:p @rail s22:1.85:34 c33:3.14:4 a39:3.42:6:77
Muelle|vista|a56:3.35:13:0:-24:.65 c39:2.9:9:32 s21:1.72:38 c31:3:7 @finish j6:3.33:.87:1.35:0:54:9 a55:4.5:4`,
);
place(
  'Medellín',
  'Colombia',
  'CO',
  'La Comuna',
  'Expert',
  'Brick alleys · switchbacks',
  'Brake between steep flights under the cableway. Dive down the drainage cut or stay on the concrete lane.',
  `
Metrocable|vista|c35:2.67:24 s26:1.65:45 c38:2.86:6 c39:3.05:9:-93 @pueblo a52:3.26:15:0:31:.84 c35:3:6:53
Canal|wall|c26:2.83:18 f209:2.11:23:22:drop:Canal:c c57:3.18:5:-46 @alley c39:2.04:16 s23:1.58:42 c38:2.63:8
Cancha|pueblo|a56:3.15:11:0:-24:0:crate a36:3.72:3:114 @market c62:3.51:13 j5:2.97:.77:1.3:6:54:17 c39:2.92:4:-121
Ladrillos|alley|c32:1.67:15 s38:1.58:44 c18:1.77:8 s14:1.63:38 @rail c54:2.68:5 c34:3.41:8:58 a59:2.86:19:0:31:.88
Los patios|garden|a44:2.97:11:-37 f-194:2.04:19:18:court:El_Patio:p c36:2.65:9 @wall a29:3.18:2:75
Bajo el metro|vista|c31:2.34:16 s27:1.86:41 c40:2.68:8 c27:3.11:4:-49 @pueblo a58:2.56:14 j5:2.59:.67:1.59:0:55:16 @finish a52:3.97:5`,
);
place(
  'Lisbon',
  'Portugal',
  'PT',
  'Sete Colinas',
  'Sport',
  'Calçada · tram lanes',
  'Carve the sunlit calçada. Pick between the riverside arcade and a shaded stair cut beside tiled houses.',
  `
Miradouro|azulejo|p46:2.88:16 p48:3.24:12:38 @rail s32:2.01:34 p37:3.24:8 p43:3.73:6:-66 @garden p48:3.15:14:0:-21:.69
Bica|vista|a40:3.37:12 f232:2.55:16:26:steps:Rua_da_Bica:p p45:2.87:6:42
Travessa|alley|p37:1.8:18 s19:1.64:40 p25:2.12:17 p40:3.14:4:-53 @market p72:4.12:8:0:42:0:planter p43:4.26:6:51
Convento|arches|p48:2.5:13 j6:2.39:.69:1.27:0:55:13 p33:3.48:4:37 @azulejo c46:2.01:16 c32:2.67:5:-92 a57:3.22:18
Alfama|garden|p29:2.52:14 f-201:2.19:15:19:court:Claustro:a @alley p36:2.05:13 s26:1.66:37 p44:2.69:3
Ribeira|azulejo|p42:3.3:8:66 a76:3.4:13:0:-43:.77 a52:3.8:7:-37 @vista a58:3:12 p35:3.82:8:18 @finish p65:4.16:6`,
);
place(
  'Genoa',
  'Italy',
  'IT',
  'Le Mura',
  'Expert',
  'Caruggi · loggias',
  'Roofline launches and deep stone passageways lead to the old port. Choose a fast outer loggia or the cobbles.',
  `
Castelletto|vista|p31:2.6:21 s38:1.74:42 p32:2.4:6 @wall p37:3.18:8:68 p52:2.2:13:0:27:.75 @caruggi p29:2.61:5:-61
Le logge|arches|p27:2.11:11 f-228:1.9:18:23:deck:Loggia:p p42:2.72:8:53 p35:2.12:15
Sopraelevata|roof|c57:2.13:19 j7:2.31:1.18:2.12:9:62:21:1.62:deck:14.6 @rail p34:3:4:-74 @caruggi p42:1.73:18 p31:2.73:4:48 p28:2.2:11
San Luca|caruggi|p39:1.55:16 s24:1.44:39 p38:2.24:7 p34:2.85:5:-82 @market p44:3.28:9:0:23:0:crate p46:3.54:7:75
Archivolti|arches|c42:2.5:16 f201:2.04:19:18:steps:Scala_del_Mare:c @caruggi p47:2.12:6:-49 p39:1.69:12
Porto antico|wall|p49:2.62:14 p32:3:5:62 @vista a68:3.56:14:0:-32:.78 a41:3.62:5:-40 @finish j6:3.61:.73:1.43:0:61:15 a51:3.99:4`,
);
place(
  'Bogotá',
  'Colombia',
  'BO',
  'Monserrate',
  'Expert',
  'Pilgrim steps · cloud forest',
  'Chain stone stair flights between yellow rails. A green detour skirts the chapel on the upper slope.',
  `
Santuario|garden|p31:2.75:16 s46:1.9:46 p31:2.71:8 @stairs s25:1.56:42 p28:2.35:5 p37:2.86:12:-62 p36:2:19
Las cruces|stairs|p27:2.32:15 f203:1.96:24:19:roots:El_Bosque:p @rail s35:1.69:41 c39:2.9:6
Piedras|cloud|d53:2.25:21:37 r33:1.87:21 m27:2.09:16 @bridge w28:1.85:9 @stairs p32:2.58:5:64 s37:1.82:44 p39:2.66:9
Capilla|wall|p48:2.69:11:-72 p26:2:19 s16:1.54:44 p11:1.56:7 s28:1.61:39 @garden p55:3.23:4 p39:3.45:6:74
La cascada|stairs|p48:2.02:17 f-222:1.97:23:23:steps:Los_Cien:p @vista c31:2.85:7 c43:3.31:7:-54
Pie del cerro|rail|s32:1.72:45 c44:2.29:8 @garden c48:3:12:43 p49:2.87:17:0:-24:.74 p40:3.28:4:-22 @finish j5:3.49:.71:1.64:0:48:14 p47:4.24:5`,
);
place(
  'Taxco',
  'Mexico',
  'MX',
  'Plata Blanca',
  'Advanced',
  'Rooftops · plazas',
  'White walls, red roof tiles and short cobbled alleys. Transfer across the silver quarter to a crowded plaza.',
  `
La cruz|vista|p48:2.55:18 p32:2.96:7:-48 c32:1.74:17 s24:1.56:39 p32:2.38:7 @roof c51:2.45:19 j6:2.49:.74:2.44:7:64:21
Plateros|pueblo|p37:2.97:6:59 p46:2.44:14 f217:2.21:18:22:court:Patio_Plata:p
Campanas|arches|p36:2.91:6:61 p43:2.14:17 @market p52:3.38:13:0:-26:0:planter p47:3.61:5:-101 @alley c22:1.67:13 s17:1.43:41 c31:2.55:6
Tejados|roof|p52:2.28:14 j5:2.07:.83:1.84:7:46:19 c39:2.05:14 j7:2.36:1.15:2.06:9:63:22 @wall p36:3.1:6:46
El arco|arches|p40:2.26:15 f-212:2.12:19:20:booter:El_Vuelo:c @garden p48:2.73:5:-63
Zócalo|pueblo|p58:2.74:18:0:-27:.71 p37:3.09:6:68 @rail s32:1.69:38 p41:2.52:5 @market p47:3.67:9:-21 @finish p72:4.31:8`,
);
place(
  'Guanajuato',
  'Mexico',
  'GJ',
  'Bajo Tierra',
  'Advanced',
  'Mine tunnels · terraces',
  'Cut into the hillside through vaulted mine roads. Surface in a painted canyon of plazas and narrow stairs.',
  `
Pípila|vista|c39:2.44:23 s30:1.65:40 p48:2.76:7 p46:3.4:9:61 @pueblo p57:2.35:19:0:26:.91 a45:3.24:6:-45
La mina|tunnel|a63:2.9:17 a57:3.26:9:-44 a48:2.65:16 @arches p38:2.42:9:43 @garden p57:3:13
Callejón|alley|p34:1.68:15 f188:1.93:22:16:steps:Las_Flores:p s15:1.68:35 p35:2.63:5
Subterránea|market|p42:3.36:8:78 c55:2.84:15:0:-26:0:crate @tunnel a64:3.2:17 a49:3.33:7:-65 a58:2.58:13 j6:2.67:.72:1.57:0:49:14
Colorines|pueblo|p49:3.01:9:42 f-246:2.28:18:28:court:Los_Arcos:a @wall p32:2.82:6:-54
Teatro|arches|p53:2.68:14 p42:2.92:7:33 @rail c27:1.95:16 s25:1.69:38 c42:2.84:6 @market c56:3.25:11:0:28:.84 @finish p79:4.37:5`,
);
place(
  'Dyfi',
  'Wales',
  'GB',
  'Slate & Steel',
  'Extreme',
  'Road gaps · quarry',
  'Cut across wet slate and a deep spruce hollow before the exposed road gap and steep timber drop.',
  `
Wind farm|ridge|g68:3.21:23 g52:3:18:-34 r47:2.21:28 d45:2.95:9 d39:3:11:49 d54:2.5:21 @quarry j9:3:1.64:2.15:13:77:25:1.74:deck:16
The hollow|pine|d63:2.64:23:-39 m43:2.47:25 f-251:2.34:19:25:roots:Black_Root:d d62:3.18:12:53
Haul road|quarry|g52:2.4:21:0:24:1.29 r34:2.23:12 g46:3:6:-69 d73:2.78:23 j11:3.31:2.28:3.25:19:91:31:1.68:deck:18.2 g66:3:7:31
Spruce chute|cloud|m41:1.92:33 r32:2.12:23 d39:3.26:7:68 d34:2.32:15 s14:2.01:33 @bridge w31:1.84:16 @pine d58:2.98:11 d51:3.28:13:-58
Rock roll|ridge|r50:2.13:24 f276:2.39:21:29:booter:Air_Shaft:r d48:2.7:15:22 @quarry g63:2.62:14 j8:2.77:1.17:2.8:10:72:27:1.64:dirt:16
Lower falls|pine|d49:2.45:15:-62 r48:2.07:27 d63:2.8:8:45 @bridge w35:2.04:17 j7:2.19:.82:3.3:8:63:28:1.52:deck:15 @arena d85:4:8`,
);
place(
  'Maydena',
  'Tasmania',
  'AU',
  'Derwent Drop',
  'Extreme',
  'Tall timber · canyon gap',
  'Thread wet eucalypts before a road transfer, a suspended creek crossing and a long open landing.',
  `
Tall trees|cloud|d46:2.69:25 d54:2.74:15:54 m63:1.98:29 r38:2.17:19 d48:2.86:7:-66 d48:2.32:13 @bridge w37:2.03:17
Old logging|pine|d57:2.7:18:36 f256:2.25:22:24:deck:The_Trestle:m d62:2.87:8:-62 d34:2.5:16
Road crossing|quarry|r57:2.23:22 d48:3.34:12:47 d86:3.25:26 j12:3.41:2.35:3.2:21:97:29:1.82:dirt:18.7 @meadow d65:3.54:8:52
Tree ferns|cloud|m62:2.11:24 r47:2.04:19:-53 d33:2.35:26 m48:2.6:8:-74 d43:2.23:13 @bridge w31:1.87:9 @cloud d64:2.91:12:67
The split|pine|d46:2.68:16:0:-24:1.25 f-283:2.29:19:31:pump:The_Backbone:r g64:3.13:9:48 d61:2.94:16 j9:2.8:1.71:2.62:13:69:27:1.75:dirt:16.8
Riverside|cloud|d48:2.53:16:-62 m43:2.26:24 d41:2.85:9:47 d58:2.72:17 @bridge w34:2.3:17 j7:2.46:.88:2.87:8:61:23:1.56:deck:15.3 @arena d66:4:6`,
);
place(
  'Fort William',
  'Scotland',
  'SC',
  'Aonach Mòr',
  'Expert',
  'Granite · open moor',
  'Start above the trees. Skip the rock trench on a wet timber line, then carry speed down the motorway.',
  `
Gondola|ridge|g73:2.83:18 g49:2.8:16:-48 r62:2.37:24 d42:2.63:13:56 @bridge w34:2.04:19 @ridge r62:2.24:14
The slabs|quarry|r65:2.12:29 r46:2.57:9:-45 g49:2.81:18 f241:2.09:18:21:deck:Peat_Walk:r d57:2.86:6:57
Deer fence|ridge|g78:2.42:23:0:43:1.07 g73:2.88:14:-68 @bridge w47:1.9:14 @meadow d61:2.78:16:48 r43:2.13:26 d53:2.7:5:-39
The woods|pine|m58:2.12:24 r38:1.94:22 d37:2.49:8:65 m56:2.34:19 d54:3.08:7:-76 r52:2.07:16
River gap|cloud|m42:2.23:17 f-267:2.25:18:28:roots:The_Sump:g @bridge w39:2.25:21 j8:2.57:1.12:2.59:11:68:26:1.68:deck:16
Motorway|meadow|d79:3.28:12:32 g102:3.36:15:0:42:1.6 j9:3.21:1.47:1.86:0:78:19:1.64:dirt:17 d68:3.44:9:-35 @arena d89:4.12:9 j7:3.28:1.12:1.34:0:76:15:1.71:dirt:16`,
);
place(
  'Whistler',
  'Canada',
  'BC',
  'Coast Gravity',
  'Sport',
  'Berms · jump lines',
  'Launch four abreast into wide sculpted berms. Pick the cedar bypass or fly over the mid-mountain rollers.',
  `
The gate|meadow|d81:5.01:16 d64:4.72:12:49 d51:4.16:15 j8:3.96:1.49:1.72:0:69:21:1.81:dirt:15.5 @pine d61:3.42:10:-73
Cedar bowl|pine|d62:3.21:19 f-269:2.8:17:26:deck:Cedar_Line:d d55:3.32:8:61 d48:3.2:17 j8:3.24:1.62:1.9:0:72:22:1.72:dirt:15.6
Roller coaster|pine|d67:3.34:12:48 g58:3.07:17:0:-29:1.26 d64:3.9:12:-86 d74:3.43:16 j10:3.48:1.9:2.44:13:86:24:1.83:dirt:17.6
Machine works|quarry|g66:3.02:11:-48 d51:3:15 f294:2.76:16:31:booter:Express:d d66:3.37:13:72
North shore|pine|d67:2.92:16 @bridge w45:2.41:16 j8:2.83:1.53:2.08:9:68:24:1.76:deck:15.6 @cloud d58:3.16:8:-51 d59:2.82:19:0:33:1.31 d68:3.21:11:58
Village|meadow|d62:3.22:17 j9:3.33:1.77:2.22:0:72:22:1.78:dirt:16.4 d69:3.65:8:-38 @arena d87:3.59:17 j11:3.61:2.04:2.21:0:93:26:1.85:dirt:17.4 d62:4.22:4`,
);
place(
  'Les Gets',
  'France',
  'LG',
  'Mont Chéry',
  'Advanced',
  'Pasture · off camber',
  'Carry speed through alpine pasture and braking bumps. A hillside traverse skirts the root field.',
  `
Crête|ridge|g54:3.17:19 d63:2.89:13:46 @meadow d66:2.34:22:0:-29:1.04 d72:3.24:11:-69 d65:2.63:17
Alpage|meadow|d54:2.97:19:32 f284:2.41:16:30:pump:La_Vague:m d58:3.02:9:-55
Sous-bois|pine|r55:2.13:28 d38:2.56:12:51 m59:1.94:24 @cloud r41:2.18:15:-38 d49:2.35:19 j7:2.53:1.06:2.05:8:61:24:1.68:deck:14.4
Retour|meadow|g71:2.56:13:69 d84:2.68:18:0:36:1.4 d49:3.16:6:-88 @bridge w41:1.87:12 @pine m57:2.39:18 d46:2.78:6:48
Le bois|pine|d41:2.46:17 f-245:2.31:19:22:roots:La_Racine:d r54:2.07:23 d45:3.06:7:-48
Le stade|meadow|d84:2.93:18 j10:3.32:1.72:2.25:12:85:25:1.68:dirt:17.4 g68:3.24:10:51 d57:3.32:8:-43 @arena d76:3.8:12:0:-35:1.42 d64:4.28:6`,
);
place(
  'Val di Sole',
  'Italy',
  'VS',
  'Bosco Nero',
  'Expert',
  'Roots · rock gardens',
  'Ride a steep lattice of exposed roots, a boulder chute and two lines either side of a wooded ravine.',
  `
Larch line|pine|d43:2.62:24 r49:1.97:32 d41:2.76:12:-51 m52:1.89:22 d37:2.72:6:72 r43:2.12:26 d38:2.54:8
Serpente|cloud|m41:2.13:21 f-244:2.08:23:21:roots:La_Buca:d d51:2.88:7:55 r45:2.04:29
Pietraia|quarry|r59:2.26:27:0:28:0:rock d38:2.78:6:-73 r34:1.94:22 @bridge w29:1.87:15 @pine m32:2.19:21 d47:2.86:7:59
Rio|pine|r51:2.11:26 m47:2.33:14:-52 d51:2.5:19 j7:2.41:.86:2.61:9:67:26:1.71:deck:15.1 @cloud d42:2.66:9:51 m39:2.19:26
Il salto|pine|d56:2.39:15 f265:2.2:21:24:drop:Il_Salto:r m42:2.05:27 d48:2.68:8:-62
Ponte|bridge|w37:2.04:17 @cloud r51:1.95:25 d43:2.84:8:58 @meadow g67:2.92:17:0:-38:1.02 d48:3.16:6:-49 @arena j9:3.39:1.25:1.85:0:74:19:1.75:dirt:15.5 d52:4.03:6`,
);
place(
  'Leogang',
  'Austria',
  'AT',
  'Steinberg',
  'Advanced',
  'Ski pistes · wet woods',
  'Push through fast piste turns, then pick a line through the dark mud chute to the final timber drop.',
  `
Bergstation|meadow|d83:3.19:21 d72:3.16:13:-56 g63:2.88:17 j9:2.97:1.64:1.86:0:71:23:1.78:dirt:16.1 d61:3.02:8:61
Alm|meadow|g57:2.78:17 f-274:2.51:18:27:pump:Almwelle:d @pine d49:2.68:12:42 d58:2.49:21:0:27:1.25
Wurzel|cloud|m43:2.09:27 d39:2.64:6:-75 m59:2.03:23 r36:2.18:19 d48:2.72:8:71 m53:2.1:19
Schuss|ridge|g69:2.62:13:-43 d84:2.85:24 j11:3.33:2.03:2.7:15:87:28:1.73:dirt:17.4 @meadow d63:3.48:8:59
Schwarz|cloud|m49:2.07:23 f247:2.27:22:23:deck:Holzweg:m m57:2.16:26 @pine d48:2.91:7:-64
Zielsprung|pine|d58:2.42:21 d62:2.94:12:42 @bridge w42:2.23:17 j8:2.62:1.24:3.01:10:69:27:1.57:deck:15.3 @arena g59:3.25:9:-39 d93:4.18:10`,
);
export const cities = profiles.concat(mountains);
export const tracks = profiles.map(lay).concat(mountains.map((_, i) => basin(i)));
