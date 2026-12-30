import { Field, sky, skill, cups, caps, judgeMode, categories, roster, rating } from './field.js';
import { path, trail, names, grades, band, spans, flanks, lineTitle, difficulty } from './events.js';
import { blank, clips, logRide } from './book.js';
import { parts, gesture, keys, signs, trickList } from './rider.js';
import { groundType } from './lines.js';
import { personal, defaults, handling, modes, spawn, clamp, dt } from './physics.js';
import { cities, tracks } from './routes.js';
import { Run, highlights, stamp, pretty, playback, playbackCache, storage } from './session.js';
import { Controls } from './input.js';
import { Renderer } from './view.js';
import { Sound } from './sound.js';
const $ = (id) => document.getElementById(id);
const menu = $('menu'),
  panel = $('controls'),
  banner = $('banner'),
  boot = $('boot');
let noteTimer;
function notify(t) {
  clearTimeout(noteTimer);
  $('toast').textContent = t;
  $('toast').hidden = false;
  noteTimer = setTimeout(() => ($('toast').hidden = true), 2700);
}
const framesPool = playbackCache();
const db = storage(notify);
let prefs = db.get('options', {}),
  opt = { ...defaults, count: 2, skill: 1, weather: 0, light: 0, format: 0, ...prefs },
  build = personal(db.get('personal', null) || db.get('tunes', [])[opt.bike], opt.bike),
  selected = db.get('city', 0),
  city = selected;
delete opt.cam;
opt.bike = 0;
db.put('personal', build);
const stages = db.get('stages', []),
  completion = Object.assign(Array(cities.length).fill(0), db.get('finishes', []));
const record = (i, summary = true) => db.get('best' + i, null, summary);
let offline = 'Caching files',
  page = 'home',
  mode = selected >= 14 ? 6 : 5,
  sector = 0,
  view,
  run,
  loaded = false,
  phase = 'menu',
  pausePane = false,
  returnPage = 'home';
let clock = 0,
  acc = 0,
  then = 0,
  frames = 0,
  frameTotal = 0,
  runSeconds = 0,
  average = 0,
  freeze = false;
const sound = new Sound(opt, journalEntry);
const input = new Controls(panel, opt, action, notify);
const int = (n) => String(n).padStart(2, '0');
const speed = (v) => Math.round(v * (opt.units ? 2.236936 : 3.6));
const unit = () => (opt.units ? 'MPH' : 'KM/H');
const bike = () => build;
const current = () => (mode === 3 ? stages.length : selected);
const svg = (n) => `<svg class="${n}" aria-hidden="true"><use href="#${n}"/></svg>`;
const button = (id, text, primary = false, icon = '') =>
  `<button class="${primary ? 'go' : 'button'}" data-act="${id}">${text}${icon ? svg(icon) : ''}</button>`;
const routeInfo = (i, small = false) =>
  `<div class="facts"><div><label>Distance</label><strong>${(tracks[i].end / 1000).toFixed(2)} km</strong></div><div><label>Drop</label><strong>${Math.round(tracks[i].drop)} m</strong></div>${small ? '' : `<div><label>Best time</label><strong>${record(i) ? stamp(record(i).time) : '—'}</strong></div>`}</div>`;
const quiet = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let ghostRequest = 0;
let field = null,
  cup = -1,
  cupEnd = false,
  cupBoard = [],
  ranks = [],
  ghostKind = 0,
  extraGhost = null,
  school = false,
  station = 0,
  loadingGhost = false;
const choices = ['Clear', 'Cloud', 'Rain', 'Fog', 'Changing'],
  day = ['Daylight', 'Late sun'];
const progress = db.get('tours', {}),
  stats = db.get('stats', blank()),
  archive = db.get('tapeIndex', {}),
  preset = db.get('preset', null);
let saved = preset;
const hasField = () => mode === 5 || judgeMode(mode);
const cupMode = (i) => (i >= 14 ? 6 : 5);
const activeTitle = () => (school ? 'Jump lab' : categories[mode]);
const groups = ['Urban', 'Downhill', 'Freeride'];
const discipline = (i) => (i < 7 ? 0 : i < 14 ? 1 : 2);
let category = discipline(selected);
function cupStage(i) {
  cup = i;
  let data = progress[i] || { points: [0, 0, 0], leg: 0 };
  selected = cups[i][1][data.leg];
  mode = cupMode(selected);
  if (data.skill !== undefined) opt.skill = data.skill;
  sector = 0;
  school = false;
  station = 0;
}
function competition() {
  let list = cups
    .map(([title, legs], i) => {
      let stage = progress[i]?.leg || 0;
      return `<button class="tour" data-act="cup-${i}"><span class="tag">${int(legs.length)} rounds &nbsp; / &nbsp; ${stage ? 'Resume ' + int(stage + 1) : 'Enter'}</span><h3>${title}</h3><p>${legs.map((j) => cities[j].name).join(' · ')}</p><i style="width:${(stage * 100) / legs.length}%"></i></button>`;
    })
    .join('');
  return `${nav(0)}<div class="head between"><h2>Championships</h2><span class="tag">Points &nbsp; / &nbsp; 10 · 6 · 3</span></div><div class="tourgrid scroll">${list}<button class="tour" data-act="mode-3"><span class="tag">Original · ${stages.length}/3</span><h3>Against the clock</h3><p>Valparaíso · Medellín · Lisbon. Lowest total time wins.</p></button></div>`;
}
function area() {
  const park = tracks[selected].park,
    L = spans[park],
    starts = [0, L, 2 * L],
    scale = 132 / L,
    sideScale = 96 / tracks[selected].radius;
  const inside = phase === 'paused';
  const s = inside ? run.b.s : starts[station],
    x = inside ? run.b.x : 0;
  const poly = (z, i) =>
    Array.from({ length: 61 }, (_, k) => [
      22 + (z + k / 60) * 132,
      99 + path(L * (z + k / 60), i, park) * sideScale,
    ]).join(' ');
  const colors = ['#64cd83', '#40a8ff', '#ff7332'];
  return dialog(
    cities[selected].name + ' / ' + cities[selected].nation,
    'Mountain lines',
    `
 <div class="atlas"><div><svg viewBox="0 0 440 204" style="width:100%;height:auto;stroke:none">${[0, 1, 2].map((z) => [-3, 3, -2, 2, -1, 0, 1].map((i) => `<polyline points="${poly(z, i)}" fill="none" stroke="${colors[difficulty(i, z + 3 * park)]}" stroke-width="${Math.abs(i) === 3 ? 1.35 : 3.5}" stroke-dasharray="${Math.abs(i) === 3 ? '4 3' : 'none'}"/>`).join('')).join('')}${starts.map((v, i) => `<circle cx="${22 + scale * v}" cy="99" r="7" fill="#fff"/><text x="${21 + scale * v}" y="20" fill="#ddd" font-size="14">${['01', '02', '03'][i]}</text>`).join('')}<circle cx="${22 + scale * s}" cy="${99 + Math.max(-90, Math.min(90, sideScale * x))}" r="9" stroke="white" stroke-width="3" fill="#fc5612"/></svg></div>
 <div>${[0, 1, 2]
   .map((z) => {
     let n = z + park * 3;
     return `<h4>${int(z + 1)} &nbsp;${tracks[selected].sections[z].name}</h4><p>${names[n].map((l, i) => `<b style="color:${colors[grades[n][i]]}">${l}</b>`).join(' · ')}</p>`;
   })
   .join(
     '',
   )}<p>${flanks[park].join(' · ')} on the outer ridges. Dashed lines mark traverses. Ride anywhere between the ropes.</p></div></div>
 <div class="btns">${button(inside ? 'resume' : 'home', inside ? 'Resume' : 'Back')}${mode === 8 ? ['Summit', 'Lookout', 'Ranger hut'].map((n, i) => button('lift-' + i, n, i === 0)).join('') : inside ? '' : button('ride', 'Ride', true, 'arrow')}</div>`,
    true,
  );
}
function records() {
  let fav = Object.keys(stats.visits).sort((a, b) => stats.visits[b] - stats.visits[a])[0];
  let vals = [
    ['Distance', (stats.dist / 1000).toFixed(1) + ' km'],
    ['Ride time', Math.floor(stats.time / 60) + ' min'],
    ['Top speed', speed(stats.peak) + ' ' + unit()],
    ['Average', speed(stats.dist / Math.max(1, stats.time)) + ' ' + unit()],
    ['Wins', stats.wins],
    ['Cups', stats.cups],
    ['Clean', stats.clean],
    ['Crashes', stats.crashes],
    ['Longest jump', stats.span.toFixed(1) + ' m'],
    ['Highest', stats.height.toFixed(1) + ' m'],
    ['Longest air', stats.air.toFixed(2) + ' s'],
    ['Tricks', stats.moves],
    ['Combo', stats.combo],
    ['Best jam', stats.jam],

    ['Favourite', cities[fav]?.name || '—'],
  ];
  return `${nav(3)}<div class="head between"><h2>Statistics</h2>${button('archive', 'Records', false, 'arrow')}</div><div class="scroll"><div class="numbers">${vals.map(([k, v]) => `<div><label>${k}</label><h3>${v}</h3></div>`).join('')}</div><h4 class="recent">Recent rides</h4>${stats.recent.map((a) => `<div class="rank"><span>${cities[a.city].name}</span><span>${categories[a.mode]}</span><span>${a.crashes} falls</span><b>${a.score !== null ? a.score + ' pts' : stamp(a.time)}</b></div>`).join('') || '<p>Your next full descent will appear here.</p>'}</div>`;
}
function resultsPro() {
  const judged = judgeMode(mode),
    ratingNow = rating(run),
    place = ranks.findIndex((x) => x.name === 'You') + 1;
  const series = cup >= 0;
  const rows = (list, pts = false) =>
    list
      .map(
        (x, i) =>
          `<div class="rank ${x.name === 'You' ? 'me' : ''}"><strong>${int(i + 1)}</strong><b>${x.name}</b><span>${pts ? 'Cup points' : x.name === 'You' ? 'Local rider' : 'Simulated'}</span><strong>${pts ? x.points : x.dnf ? 'DNF' : judged ? x.score.toFixed(1) : stamp(x.time)}</strong></div>`,
      )
      .join('');
  return dialog(
    (series ? cups[cup][0] : categories[mode]) + ' / ' + cities[city].name,
    cupEnd ? 'Final podium' : place === 1 ? 'Victory' : 'Place ' + place + ' / ' + ranks.length,
    `
 <div class="classification"><div>${cupEnd ? `<div class="podium">${[1, 0, 2].map((i) => `<div style="--place:${i}"><b>${cupBoard[i].name}</b><div><strong>${int(i + 1)}</strong><span>${cupBoard[i].points} pts</span></div></div>`).join('')}</div>` : rows(ranks)}</div><div>
 ${cupEnd ? rows(ranks) : series ? rows(cupBoard, true) : `<span class="result">${judged ? ratingNow.total.toFixed(1) + ' pts' : stamp(run.time)}</span><p>${speed(run.peak)} ${unit()} peak &nbsp; · &nbsp; ${run.crashes} falls &nbsp; · &nbsp; ${judged ? run.moves + ' tricks' : field.passes + ' passes'}</p>`}</div></div>
 ${judged ? `<div class="scores">${ratingNow.parts.map(([key, v]) => `<span>${key}<b>${v.toFixed(1)}</b></span>`).join('')}</div>` : `<p>${run.loss.toFixed(0)} s penalties · ${run.longest.toFixed(2)} s longest air · ${run.lines} alternate lines</p>`}
 <div class="btns">${button('home', 'Menu')}${button('replay', 'Highlights')}${button('pin', 'Save reel')}${button(series ? (cupEnd ? 'cups' : 'advance') : 'again', series ? (cupEnd ? 'Cups' : 'Next stage') : 'Race again', true, 'arrow')}</div>`,
    true,
  );
}
function startActivity(i, k, where = 'ride') {
  cup = -1;
  school = false;
  sector = 0;
  station = 0;
  mode = k;
  selected = i;
  ghostKind = 0;
  extraGhost = null;
  save();
  display(where);
}
function endLog() {
  if (!run || run.logged || run.ticks < 2) return;
  run.logged = true;
  logRide(stats, run, run.done && ranks[0]?.name === 'You', cupEnd && cupBoard[0]?.name === 'You');
  db.put('stats', stats);
}
function archiveRun() {
  const i = run.city;
  if (!run.timed) return;
  const tape = run.result(),
    clean = !run.crashes && (!archive['clean' + i] || archive['clean' + i] > run.time);
  for (let k of clean ? ['last', 'clean'] : ['last']) {
    const key = k + i;
    clips(key, tape)
      .then(() => {
        archive[key] = tape.time;
        db.put('tapeIndex', archive);
      })
      .catch(() => notify('Extra ghost storage unavailable'));
  }
}
function streak(dir = 1) {
  if (quiet()) return;
  const w = $('sweep');
  w.hidden = false;
  w.getAnimations().forEach((a) => a.cancel());
  const a = w.animate(
    [
      { transform: `translateX(${-dir * 110}%) skewX(-19deg)` },
      { transform: `translateX(${dir * 120}%) skewX(-19deg)` },
    ],
    { duration: 440, easing: 'cubic-bezier(.68,.02,.25,.98)' },
  );
  a.onfinish = () => (w.hidden = true);
}
function transit(from, to, keep) {
  if (quiet() || !loaded) return;
  const backward =
    to === 'home' ||
    to === 'paused' ||
    (from === 'ride' && to === 'modes') ||
    (from === 'archive' && to === 'records');
  const dir = backward ? -1 : 1;
  const ease = 'cubic-bezier(.19,.78,.22,1)';
  const items = [...menu.children].filter((e) => e.tagName !== 'NAV');
  for (let el of items)
    el.animate(
      [
        {
          transform: `translate3d(${dir * (keep ? 14 : Math.min(innerWidth * 0.19, 190))}px,0,0) scale(.953)`,
          opacity: 0.06,
        },
        { transform: 'none', opacity: 1 },
      ],
      { duration: keep ? 190 : 320, easing: ease },
    );
  menu
    .querySelectorAll('.course,.tour,.rank,.numbers>div,.discipline,.mode-list button,.cols>section')
    .forEach((el, i) =>
      el.animate(
        [
          { transform: 'translate3d(32px,24px,0) scale(.95)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 338, delay: Math.min(6, i) * 42, fill: 'backwards', easing: ease },
      ),
    );
  if (!keep && to === 'results')
    menu.querySelectorAll('.podium>div').forEach((el, i) =>
      el.animate(
        [
          { transform: 'translateY(100%)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 440, delay: i === 1 ? 335 : 205, easing: ease, fill: 'backwards' },
      ),
    );
  if (!keep && from && from !== to && ['courses', 'garage', 'ride', 'results', 'cups'].includes(to))
    streak(dir);
}

function nav(active) {
  return `<nav><button class="brand" data-act="home" aria-label="Descent home">${svg('logo')}<b>DESCENT</b></button>
 <div class="tabs">${['Ride', 'Courses', 'Garage', 'Records', 'Settings'].map((name, i) => `<button data-act="${i ? name.toLowerCase() : 'home'}" class="${active === i ? 'active' : ''}">${i === 3 ? 'Stats' : name}</button>`).join('')}</div>
 <span class="hint"><i class="dot ${offline === 'Offline ready' ? 'ready' : ''}"></i><span id="cache">${offline}</span></span></nav>`;
}
function home() {
  const i = current(),
    c = cities[i];
  return `${nav(0)}<section class="launch"><div class="main">
 <div class="eyebrow"><i class="stripes"></i>V5.1 &nbsp; / &nbsp; Redefined</div>
 <h1>DESCENT</h1>
 <div class="location"><span class="code">${c.code}</span><strong>${c.name}</strong><span>${mode === 4 ? tracks[i].sections[sector].name : c.title}</span></div>
 <div class="quick"><button data-act="modes" class="pick"><span><label>Event</label>${activeTitle()}</span>${svg('down')}</button>${button('ride', mode === 3 && i ? 'Continue' : 'Ride', true, 'arrow')}</div>
 </div><aside class="discip">${[
   ['group-0', 'Urban', 'City streets · 07'],
   ['group-1', 'Downhill', 'Mountain trails · 07'],
   ['group-2', 'Freeride', 'Open faces · 05'],
   ['cups', 'Championships', 'Five series'],
   ['lab', 'Jump lab', 'Whistler'],
 ]
   .map(
     ([id, t, s], n) =>
       `<button class="discipline ${n === discipline(i) ? 'chosen' : ''}" data-act="${id}"><label>${int(n + 1)}</label><div><h4>${t}</h4><small>${s}</small></div>${svg('arrow')}</button>`,
   )
   .join('')}</aside></section>`;
}
function dialog(heading, title, content, wide = false) {
  return `<section class="dialog ${wide ? 'wide' : ''}"><div><span class="tag">${heading}</span><h2>${title}</h2></div>${content}</section>`;
}
function homeModes() {
  const opts =
    selected >= 14
      ? [
          [6, 'Score a single descent against rivals.'],
          [8, 'Explore from three drop-in points.'],
          [1, 'Find your line without opponents.'],
          [4, 'Repeat a section of the mountain.'],
          [0, 'Set a time from summit to valley.'],
          [2, 'Chase your fastest timed ride.'],
        ]
      : [
          [0, 'Set a personal best.'],
          [5, 'Race one or more physical riders.'],
          [2, 'Compare a saved ride, with no contact.'],
          [1, 'Ride with the clock off.'],
          [4, 'Repeat a single sector.'],
          [
            3,
            stages.length
              ? 'Continue at ' + cities[stages.length].name
              : 'Three classic stages. Lowest total time.',
          ],
        ];
  return dialog(
    'Event selection / ' + cities[selected].name,
    'Choose a mode',
    `<div class="mode-list">${opts.map(([i, d]) => `<button ${i === 2 && !record(selected) ? 'disabled' : ''} class="${mode === i ? 'on' : ''}" data-act="mode-${i}"><h4>${categories[i]}</h4><p>${i === 2 && !record(selected) ? 'Finish a timed run here first.' : d}</p>${svg('arrow')}</button>`).join('')}</div>
 <div class="btns">${button('home', 'Back')}${stages.length ? button('abandon', 'Reset series') : ''}${saved ? button('saved', 'Saved event') : ''}</div>`,
    true,
  );
}
function courses() {
  return `${nav(1)}<section class="stack"><div class="head between"><h2>Courses</h2>
    <div class="groups">${groups.map((name, i) => `<button data-act="group-${i}" class="${category === i ? 'current' : ''}">${name}</button>`).join('')}</div></div>
    <div class="choices scroll">${cities
      .map((c, i) =>
        discipline(i) === category
          ? `<button class="course ${selected === i ? 'on' : ''}" data-act="course-${i}" style="--photo:url('${c.code}.jpg')">
     <span class="tag">${int(i + 1)} &nbsp; / &nbsp; ${c.difficulty}</span>
     <label>${c.nation} &nbsp; · &nbsp; ${c.title}</label><h3>${c.name}</h3><div class="terrain">${c.terrain}</div>${routeInfo(i)}</button>`
          : '',
      )
      .join('')}</div>
    <div class="between lower"><p>${category === 2 ? 'Open mountain · Any line to the valley' : 'Two junctions per course · Both routes count'}</p>${button('home', 'Back')}</div></section>`;
}
function practice() {
  return dialog(
    cities[selected].name + ' / Practice',
    school ? 'Choose a jump' : 'Choose a sector',
    `<div class="mode-list">${(school ? tracks[selected].jumps : tracks[selected].sections).map((s, i) => `<button class="${i === sector ? 'on' : ''}" data-act="sector-${i}"><span class="tag">${int(i + 1)}</span><h4>${school ? ['Tablet', 'Hip', 'Creek gap', 'Timber lip', 'Meadow', 'Finish kicker'][i] : s.name}</h4><p style="text-align:right">${school ? 78 + s.len : (tracks[selected].sections[i + 1]?.s || tracks[selected].end) - s.s} m</p>${svg('arrow')}</button>`).join('')}</div><div class="btns">${button('home', 'Back')}</div>`,
  );
}
function select(key, title, values, obj = opt, desc = '') {
  return `<div class="setting"><span>${title}${desc ? `<p>${desc}</p>` : ''}</span><select aria-label="${title}" data-prop="${key}">${values.map((s, i) => `<option value="${i}" ${obj[key] === i ? 'selected' : ''}>${s}</option>`).join('')}</select></div>`;
}
function range(key, title, a, b, by = 1, format = '%', obj = opt) {
  let val = obj[key],
    v = format === '%' ? Math.round(val * 100) : Number(val.toFixed(1));
  return `<div class="setting"><span>${title}</span><input data-prop="${key}" type="range" min="${a}" max="${b}" step="${by}" value="${val}" aria-label="${title}" data-unit="${format}"><output>${v}${format}</output></div>`;
}
function paint(key, title) {
  return `<div class="setting"><span>${title}</span><div class="colors">${['#ff5914', '#1fd8bc', '#f1c431', '#24272b', '#f8f6ea', '#416ff5', '#eb2d58'].map((col, i) => `<button class="${bike()[key] === col ? 'selected' : ''}" data-col="${key}" data-value="${col}" style="--color:${col}" aria-label="${title} ${['orange', 'aqua', 'yellow', 'black', 'white', 'blue', 'red'][i]}"></button>`).join('')}</div></div>`;
}
let garageTab = 0,
  zoom = 1,
  orbit = 0.27,
  orbitY = 0;
function garage() {
  const t = bike();
  const tuning = [
    paint('paint', 'Frame') +
      select('decal', 'Frame detail', ['Solid', 'Racing bands', 'Silver trim'], t) +
      paint('grips', 'Grips') +
      paint('bars', 'Handlebar') +
      paint('saddle', 'Saddle') +
      paint('pedals', 'Pedals') +
      select('rim', 'Wheels', ['Stealth', 'Matched rims', 'Tan walls'], t),
    range('travel', 'Travel', 165, 210, 1, ' mm', t) +
      range('spring', 'Stiffness', 0.72, 1.38, 0.01, '%', t) +
      range('rebound', 'Rebound', 0.55, 1.58, 0.01, '%', t) +
      range('reach', 'Wheelbase', 1200, 1300, 5, ' mm', t) +
      range('weight', 'Bike mass', 13, 21, 0.1, ' kg', t),
    range('tyre', 'Tyre grip', 0.82, 1.16, 0.01, '%', t) +
      range('pressure', 'Pressure', 19, 34, 0.5, ' psi', t) +
      range('brake', 'Brake force', 0.71, 1.31, 0.01, '%', t) +
      '<p>Lower pressure adds grip and rolling resistance. More travel gives hard landings extra room. Tune before a run.</p>',
  ][garageTab];
  return `${nav(2)}<div class="garage stack"><div class="between"><h2>My bike</h2><span class="tag">01 &nbsp; / &nbsp; Personal</span></div>
 <div class="segment">${['Finish', 'Suspension', 'Contact'].map((k, i) => `<button data-act="tune-${i}" class="${i === garageTab ? 'selected' : ''}">${k}</button>`).join('')}</div>
 <div class="scroll" id="tuning">${tuning}</div>
 <div class="btns">${button('stock', 'Reset bike')}${button('home', 'Done', true, 'check')}</div></div>
 <div id="orbit" aria-label="Drag to rotate bike"><span>Drag to orbit &nbsp; · &nbsp; Auto-saved</span></div><div class="dolly">${button('out', '−')}${button('center', 'Centre')}${button('in', '+')}</div>`;
}
function renderInfo() {
  return `${view?.r.domElement.width} × ${view?.r.domElement.height} · ${['', 'Performance', 'Balanced', 'High', 'Ultra'][view?.quality]}${average ? ' · ' + average + ' FPS' : ''}`;
}
function settings() {
  return `${pausePane ? `<div class="between"><h3>Settings</h3>${button('paused', 'Back to pause')}</div>` : nav(4)}
 <div class="head between">${pausePane ? '' : `<h2>Settings</h2>`}<span class="hint" id="renderInfo">${renderInfo()}</span></div>
 <div class="cols scroll"><section><button class="drawer" aria-expanded="true"><h4>Handling</h4></button><div>
 ${select('level', 'Riding model', modes)}
 <p id="assistCopy" class="help">${handling[opt.level]}</p>
 <div id="assistBlock" ${opt.level ? 'hidden' : ''}>${range('assist', 'Steering help', 0, 1, 0.05)}</div>
 ${select('steer', 'Mobile steering', ['Tilt', 'Touch pad'])}
 ${range('sense', 'Sensitivity', 0.5, 1.6, 0.02)}
 ${range('dead', 'Tilt dead zone', 0, 12, 1, '°')}
 ${select('invert', 'Tilt direction', ['Normal', 'Reverse'])}
 ${range('braking', 'Brake sensitivity', 0.5, 1.6, 0.02)}
 <div class="btns lower">${button('enable', 'Enable tilt')}${button('zero', 'Calibrate', false, 'tilt')}</div>
 <p class="help">Hold the phone level in landscape for calibration. The steering pad appears if motion is unavailable.</p>
 </div></section><section><button class="drawer" aria-expanded="true"><h4>Ride, display & sound</h4></button><div>
 ${select('quality', 'Graphics', ['Automatic', 'Performance', 'Balanced', 'High', 'Ultra'])}
 ${select('shadow', 'Sun shadows', ['Off', 'On'])}
 ${select('damage', 'Damage', ['Off', 'Standard', 'Simulation'])}
 ${select('tricks', 'Air tricks', ['Off', 'On'])}
 ${select('highlights', 'Auto highlights', ['Off', 'On'])}
 ${range('fov', 'Field of view', 62, 96, 1, '°')}${range('shake', 'Camera shake', 0, 1, 0.05)}
 ${range('volume', 'Volume', 0, 1, 0.05)}${select('units', 'Speed', ['km/h', 'mph'])}
 ${select('cues', 'Corner warnings', ['Off', 'On'])}
 <div class="btns lower">${button('help', 'Controls')}${button('learn', 'Tricks')}${button('diagnostics', 'Diagnostics')}${button('defaults', 'Reset settings')}</div><p class="help">${offline}. Saves are local to this browser and installation.</p></div></section></div>`;
}
function help() {
  return dialog(
    'Rider guide',
    'Controls',
    `<p>Hold right to pedal and left to brake. Release both to coast. Tilt the phone or slide the steering pad. The double arrow hops. Hold the bike icon to lift the front or pitch back. Press PUMP to load the suspension. In flight, swipe left or right for a whip or diagonally for a tabletop. Hold to style, release early to land.</p>
 <p>Use W / S to pedal and brake, A / D to steer, or the arrow keys. Space hops, Shift lifts the front, F pumps, hold C to look back, R returns to a checkpoint, Enter starts over and Esc pauses.</p>
 <p>On a standard gamepad, use the left stick, RT / LT, A to hop, LB for a manual, X to reset, hold Y to look back and Start to pause.</p>
 <p>Brake before turning and ease off as you lean. A red cue means you are above the suggested corner speed. Cross the timber lip straight. Hop or steer around low orange blocks.</p><div class="btns">${button('settings', 'Back', true)}</div>`,
    true,
  );
}
function archivePage() {
  return `${nav(3)}<div class="between head"><h2>Records</h2><div class="btns">${archive.pinned ? button('pinned', 'Saved reel') : ''}${button('records', 'Stats')}</div></div><div class="scroll">
 ${cities
   .map((c, i) => {
     let r = record(i);
     return `<div class="record"><div><label>${c.nation} &nbsp; · &nbsp; ${completion[i]} finishes</label><h3>${c.name}</h3></div><div><label>Personal best</label><h4>${pretty(r?.time)}</h4></div>${r ? `${button('watch-' + i, 'Highlights')}${button('chase-' + i, 'Race ghost', true)}` : button('trial-' + i, 'Time trial', false, 'arrow')}</div>`;
   })
   .join('')}
 <div class="record"><div><label>Three stages</label><h3>Championship</h3></div><div><label>Best total</label><h4>${pretty(db.get('series', 0))}</h4></div>${button('mode-3', stages.length ? 'Continue' : 'Enter', false, 'arrow')}</div>
 <p class="help">Personal bests combine all setups and handling modes. Freeride and Practice are untimed.</p></div>`;
}
function ready() {
  const i = current(),
    c = cities[i],
    showAI = hasField(),
    judged = judgeMode(mode);
  const sel = (k, title, arr) => select(k, title, arr, opt);
  const ghost = mode === 2;
  const text = school
    ? 'Hold pedal. Swipe sideways or diagonally and hold. Release before landing. Tap 360° in flight to spin. Start over to repeat.'
    : judged
      ? 'One judged run. Choose varied tricks and land cleanly. Rivals ride independently.'
      : mode === 5
        ? i === 10
          ? 'Mass start. Hold your line through the opening bank.'
          : opt.format
            ? 'Five seconds between starts. Lowest individual time wins.'
            : 'Chasers start 1.2 s apart. Pass on wide sections. Lowest individual time wins.'
        : mode === 8
          ? ['Summit', 'Lookout', 'Ranger hut'][station] +
            ' start. Choose a trail. Pause for the map or lift.'
          : mode === 4
            ? tracks[i].sections[sector].name
            : mode === 1
              ? c.note
              : 'Pedal right, brake left. Falls and checkpoint resets add three seconds.';
  const st =
    cup >= 0
      ? cups[cup][0] + ' · ' + int((progress[cup]?.leg || 0) + 1) + ' / ' + int(cups[cup][1].length)
      : activeTitle() + ' / ' + c.difficulty;
  const count = Math.min(opt.count, caps(i));
  return dialog(
    st,
    c.name,
    `<div class="eventPanel"><section><p id="brief">${text}</p>${routeInfo(i, true)}<div class="btns">
 ${cup >= 0 ? button('cups', 'Series') : judged ? button('free', 'Free practice') : school ? button('lab', 'Change jump') : mode === 8 ? button('map', 'Map') : mode !== 3 ? button('courses', 'Course') : ''}
 ${i >= 14 && mode !== 8 ? button('map', 'Map') : ''}${cup < 0 && !ghost ? button('saveEvent', 'Save setup') : ''}</div></section>
 <section class="scroll setupList">${
   showAI
     ? sel('skill', 'Rider skill', skill) +
       (cup < 0
         ? select(
             'grid',
             'Opponents',
             Array.from({ length: caps(i) }, (_, k) => k + 1 + ' AI'),
             { grid: count - 1 },
           )
         : '') +
       (mode === 5 && i !== 10 ? sel('format', 'Starts', ['Chase', 'Staggered']) : '')
     : ''
 }
 ${ghost ? `<div class="setting"><span>Ghost</span><select data-prop="ghostKind">${['Best', 'Previous', 'Best clean'].map((name, n) => `<option value="${n}" ${n === ghostKind ? 'selected' : ''} ${n && !archive[(n === 1 ? 'last' : 'clean') + i] ? 'disabled' : ''}>${name}</option>`).join('')}</select></div>` : ''}
 ${sel('weather', 'Conditions', choices)}${sel('light', 'Sun', day)}${sel('level', 'Handling', modes)}
 ${sel('damage', 'Damage', ['Off', 'Standard', 'Simulation'])}${sel('tricks', 'Air tricks', ['Off', 'On'])}</section></div>
 <div class="btns">${button('home', 'Back')}${button('go', input.touch && !opt.steer ? 'Start with tilt' : 'Start ride', true, 'arrow')}${input.touch && !opt.steer ? button('pad', 'Use touch') : ''}</div>`,
    true,
  );
}
function paused() {
  return dialog(
    cities[city].name + ' &nbsp; / &nbsp; ' + activeTitle(),
    'Paused',
    `<p>${run.track.sections[run.nextSector - 1]?.name} · ${Math.floor(run.progress * 100)}% ${run.timed ? ' · ' + stamp(run.time) : ''}</p>
 <div class="btns">${button('resume', 'Resume', true, 'arrow')}${clock > 0 ? '' : button('checkpoint', run.timed ? 'Checkpoint +3s' : 'Checkpoint')}${button('restart', 'Start over')}</div>
 <div class="btns">${button('home', 'Exit ride')}${button('options', 'Settings')}${run.track.open ? button('map', 'Line map') : ''}${mode === 4 ? button('practice', 'Change sector') : ''}</div>`,
  );
}
let seriesEnd = false,
  seriesTotal = 0;
function results() {
  if (field) return resultsPro();
  let t = run.timed,
    name = cities[city].name,
    series = mode === 3;
  let headings = seriesEnd
    ? 'Series complete'
    : run.fresh
      ? 'Personal best'
      : mode === 4
        ? 'Sector complete'
        : 'Finish';
  let total = seriesEnd ? seriesTotal : run.time;
  const target = run.ghostRef || run.rec;
  let beat = mode === 2 ? (run.time < target.time ? ' · 1st of 2' : ' · 2nd of 2') : '';
  let delta = target && t ? run.time - target.time : 0;
  return dialog(
    name + ' / ' + activeTitle() + beat,
    headings,
    `<div class="between"><span class="result">${t ? stamp(total) : Math.round(run.distance) + ' m'}</span>${series ? `<p>Stage ${city + 1} · ${stamp(run.time)}<br>Total · ${stamp(seriesTotal)}</p>` : delta ? `<span class="tag">${delta > 0 ? '+' : ''}${delta.toFixed(3)} s vs ${run.ghostRef ? 'ghost' : 'best'}</span>` : ''}</div>
 <div class="facts"><div><label>Top speed</label><strong>${speed(run.peak)} ${unit()}</strong></div><div><label>Airtime</label><strong>${run.airtime.toFixed(1)} s</strong></div><div><label>Crashes</label><strong>${run.crashes}${t ? ' / +' + run.loss + ' s' : ''}</strong></div></div>
 <p class="airStats">${run.lines} alternate lines &nbsp; · &nbsp; ${run.longest.toFixed(2)} s longest flight &nbsp; · &nbsp; ${run.moves} landings with tricks &nbsp; / &nbsp; ${run.score} pts</p>
 ${t ? `<div class="details">${run.splits.map((v, i) => `<div><label>${run.track.sections[i].name}</label>${stamp(v)}</div>`).join('')}</div>` : ''}
 <div class="btns">${button('home', 'Menu')}${button('replay', 'Highlights')}${mode !== 4 ? button('pin', 'Save reel') : ''}${button(series ? 'series-next' : mode === 4 ? 'again' : 'restart', series ? (seriesEnd ? 'New series' : 'Next stage') : mode === 4 ? 'Repeat' : 'Ride again', true, 'arrow')}${mode === 4 ? button('practice', 'Sectors') : mode === 8 ? button('map', 'Lifts') : ''}</div>`,
    true,
  );
}
function learn() {
  return dialog(
    'Ride school / Air control',
    'Tricks',
    `<p>Try a swipe here or press a key. On a ride, swipe across open space just before take-off or in the air. Keep your other thumb on the controls.</p>
 <div class="lesson"><div>${trickList.map((name, i) => `<div class="lessonrow"><b>${keys[i]}</b><span>${name}</span><em>${signs[i]}</em></div>`).join('')}</div>
 <div id="trace"><svg viewBox="0 0 300 150" preserveAspectRatio="none"><polyline fill="none" stroke="#ff702c" stroke-width="3" /></svg><strong>Swipe here</strong></div></div>
 <p>Hold sideways or diagonal swipes for longer whips or tables. Release to straighten. Start a flip early on a long gap. Tuck to speed rotation. Tap 360° in flight to spin. Land straight.</p><div class="btns">${button('settings', 'Done', true)}</div>`,
    true,
  );
}
let drag = null;
menu.addEventListener(
  'wheel',
  (e) => {
    if (e.target.closest('#orbit')) {
      e.preventDefault();
      zoom = clamp(zoom - e.deltaY * 0.001, 0.72, 1.72);
    }
  },
  { passive: false },
);
function lesson(t) {
  if (!$('trace')) return;
  $('trace').querySelector('strong').textContent = t ? trickList[t.id] : 'Try a longer stroke';
  menu.querySelectorAll('.lessonrow').forEach((v, i) => {
    if (t?.id === i) v.classList.add('ok');
  });
}
function stroke(e) {
  if (drag?.id !== e.pointerId) return;
  if (drag.orbit) {
    orbit = drag.a + (e.clientX - drag.x) * 0.012;
    orbitY = clamp(drag.elev + (e.clientY - drag.y) * 0.005, -0.52, 1.5);
    return;
  }
  const bounds = drag.el.getBoundingClientRect();
  if (drag.pts.length >= 128) drag.pts.splice(1, 2);
  drag.pts.push([e.clientX, e.clientY]);
  drag.el
    .querySelector('polyline')
    .setAttribute(
      'points',
      drag.pts
        .map(([x, y]) =>
          [((x - bounds.left) * 300) / bounds.width, ((y - bounds.top) * 150) / bounds.height].join(','),
        )
        .join(' '),
    );
}
menu.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('#trace,#orbit');
  if (!el) return;
  el.setPointerCapture(e.pointerId);
  drag = {
    el,
    id: e.pointerId,
    x: e.clientX,
    orbit: el.id === 'orbit',
    a: orbit,
    y: e.clientY,
    elev: orbitY,
    pts: [],
  };
  stroke(e);
});
menu.addEventListener('pointermove', stroke);
menu.addEventListener('pointerup', (e) => {
  if (e.pointerId !== drag?.id) return;
  stroke(e);
  if (!drag.orbit) lesson(gesture(drag.pts));
  drag = null;
});
menu.addEventListener('pointercancel', () => (drag = null));
const pages = {
  learn,
  map: area,
  cups: competition,
  archive: archivePage,
  home,
  courses,
  modes: homeModes,
  practice,
  garage,
  records,
  settings,
  help,
  ride: ready,
  paused,
  results,
  abandon: () =>
    dialog(
      'Championship',
      'Reset series?',
      `<p>Clear the current stage times? Your individual records will be kept.</p><div class="btns">${button('modes', 'Cancel')}${button('clear', 'Reset series', true)}</div>`,
    ),
};
function display(name, keep = false) {
  drag = null;
  if (name === 'garage' && page !== 'garage') {
    view.orbit = orbit - (quiet() ? 0.0 : 1.15);
    view.zoom = quiet() ? zoom : 0.79;
    view.rise = orbitY;
  }
  if (name === 'courses' && page !== 'courses' && !keep) category = discipline(selected);
  const from = page;
  page = name;
  let modal = !['home', 'courses', 'garage', 'records', 'settings', 'archive', 'cups'].includes(page);
  menu.className = modal ? 'overlay' : page === 'home' ? '' : page === 'garage' ? 'bike' : 'solid';
  menu.innerHTML = pages[page]();
  menu.hidden = false;
  transit(from, name, keep);
  if (name === 'ride' && cup >= 0 && progress[cup]?.leg)
    menu.querySelector('[data-prop=skill]').disabled = true;
  panel.hidden = banner.hidden = $('review').hidden = true;
  input.enabled = false;
  input.clear();
  if (
    name === 'home' ||
    (name === 'map' && phase === 'menu') ||
    name === 'garage' ||
    name === 'ride' ||
    name === 'practice' ||
    name === 'modes'
  ) {
    backdrop(name === 'garage');
    lastIdle = performance.now();
  }
  if (!keep && page !== 'paused') menu.querySelector('.scroll')?.scrollTo(0, 0);
  if (page === 'courses') menu.querySelector('.course.on')?.scrollIntoView({ block: 'nearest' });
  if (page === 'settings' && pausePane)
    for (let prop of ['damage', 'level']) menu.querySelector('[data-prop=' + prop + ']').disabled = true;
}
function backdrop(shop = false) {
  let i = shop ? selected : current();
  view.course(i);
  let state = spawn(
    tracks[i],
    shop ? 8 : [29, 36, 57, 32, 35, 86, 20, 45, 18, 76, 23, 48, 22, 64, 27, 32, 16, 23, 30][i],
  );
  view.draw(state, { menu: !shop, garage: shop });
}
function save() {
  db.put('options', opt);
  db.put('personal', build);
  db.put('city', selected);
}
function go(touchOnly = false) {
  const restarting = !!run && !run.done && ['count', 'riding', 'paused'].includes(phase);
  if (restarting) {
    sound.stop();
    view.prepare(null);
    view.head = null;
    view.shadowAt = -1000;
    fallen = false;
    replay = null;
    average = runSeconds = frameTotal = frames = 0;
    input.lastMove = null;
    clearTimeout(noteTimer);
    $('toast').hidden = true;
  }
  if (touchOnly) {
    opt.steer = 1;
    save();
  }
  sound.start();
  if (!restarting) {
    if (input.touch && !opt.steer && !input.allowed) input.request();
    input.zero = true;
  }
  input.clear();
  input.scheme();
  endLog();
  ranks = [];
  cupEnd = false;
  cupBoard = [];
  city = current();
  view.course(city);
  view.updateBike(bike());
  seriesEnd = false;
  const best = record(city, mode !== 2);
  run = new Run(city, mode, sector, opt, bike(), best);
  if (mode === 2 && extraGhost) {
    run.ghost = extraGhost.tape;
    run.ghostRef = extraGhost;
  }
  if (mode === 8 && station > 0) {
    run.start = run.cp = run.track.sections[station].s;
    run.b = spawn(run.track, run.start);
    run.before = { ...run.b };
    run.tape = [];
    run.capture(run.b);
    run.nextSector = station + 1;
  }
  field = hasField() ? new Field(run, { ...opt, count: cup >= 0 ? 2 : opt.count }) : null;
  if (field && city === 10) {
    run.b.x = run.before.x = -0.53;
    run.tape = [];
    run.capture(run.b);
  }
  if (school) {
    run.start = run.cp = run.track.jumps[sector].start - 32;
    run.end = run.track.jumps[sector].end + 46;
    run.nextSector = run.track.sections.filter((o) => o.s <= run.start).length;
    run.launchSpeed = run.track.jumps[sector].target * 0.76;
    run.b = spawn(run.track, run.start, run.launchSpeed);
    run.before = { ...run.b };
    run.tape = [];
    run.capture(run.b);
  }
  streak();
  view.stream(run.start, true);
  nextSave = 0;
  phase = 'count';
  page = '';
  resetHUD();
  menu.hidden = true;
  banner.hidden = false;
  panel.hidden = false;
  input.enabled = true;
  $('review').hidden = true;
  clock = school ? 1.27 : 2.45;
  if (mode !== 4) sound.announce('Rider ready!');
  acc = 0;
  then = 0;
  countDigit = null;
  view.draw(run.b, { rivals: field?.states(0) });
  hud(run.b, null);
  banner.className = '';
  banner.textContent = String(Math.ceil(clock));
}
function action(cmd) {
  if (freeze || blocked) return;
  if (cmd.startsWith('group-')) {
    category = Number(cmd.slice(-1));
    display('courses', true);
    menu.querySelector('.choices').scrollTop = 0;
    return;
  }
  if (cmd === 'free') return startActivity(selected, 1);
  if (cmd === 'lab') {
    if (!opt.tricks) notify('Enable Air tricks in the event settings');
    school = true;
    cup = -1;
    selected = 10;
    sector = 0;
    mode = 4;
    save();
    display('practice');
    return;
  }
  if (cmd === 'advance') {
    cupStage(cup);
    phase = 'menu';
    run = null;
    field = null;
    save();
    display('ride');
    return;
  }
  if (cmd === 'cups') {
    phase = 'menu';
    run = null;
    field = null;
    cup = -1;
    display('cups');
    return;
  }
  if (cmd.startsWith('cup-')) {
    cupStage(+cmd.split('-')[1]);
    save();
    display('ride');
    return;
  }
  if (cmd.startsWith('lift-')) {
    station = +cmd.split('-')[1];
    if (phase === 'results') {
      go();
      return;
    }
    if (phase === 'paused') {
      endLog();
      go();
      return;
    }
    display('ride');
    return;
  }
  if (cmd === 'saveEvent') {
    saved = { selected, mode, school, sector, station };
    for (let k of ['skill', 'count', 'format', 'weather', 'light', 'damage', 'tricks', 'level'])
      saved[k] = opt[k];
    db.put('preset', saved);
    notify('Saved · Event menu');
    return;
  }
  if (cmd === 'saved' && saved) {
    cup = -1;
    ({ selected, mode, school, sector, station } = saved);
    for (let k of ['skill', 'count', 'format', 'weather', 'light', 'damage', 'tricks', 'level'])
      opt[k] = saved[k];
    save();
    display('ride');
    return;
  }
  if (cmd === 'pin') {
    clips('pinned', { city, info: { ...run.result(), rivals: field?.reel() || [] } })
      .then(() => {
        archive.pinned = city + 1;
        db.put('tapeIndex', archive);
        notify('Reel saved · Records');
      })
      .catch(() => notify('Reel storage unavailable'));
    return;
  }
  if (cmd === 'pinned') {
    clips('pinned')
      .then((x) => {
        if (page === 'archive' && x) watch(x.city, x.info, 'archive');
      })
      .catch(() => notify('Reel unavailable'));
    return;
  }
  if (cmd === 'diagnostics') {
    openLog();
    return;
  }
  if (cmd === 'pause') {
    if (phase === 'paused' && page === 'paused') action('resume');
    else if (phase === 'riding' || phase === 'count') pause();
    return;
  }
  if (cmd === 'startOver') {
    if (phase === 'riding' || phase === 'count') {
      pausePane = false;
      go();
    }
    return;
  }
  if (cmd === 'reset') {
    if (phase === 'riding') run.fail('Reset');
    return;
  }

  if (cmd === 'zero') {
    input.calibrate();
    return;
  }
  if (cmd === 'paused') {
    pausePane = false;
    display('paused');
    return;
  }
  if (cmd === 'resume' || cmd === 'checkpoint') {
    banner.hidden = clock <= 0;
    countDigit = null;
    fallen = false;
    if (cmd === 'checkpoint' && clock <= 0) run.fail('Reset');
    pausePane = false;
    phase = clock > 0 ? 'count' : 'riding';
    menu.hidden = true;
    panel.hidden = false;
    page = '';
    input.enabled = true;
    input.clear();
    sound.start();
    then = 0;
    acc = 0;
    return;
  }
  if (cmd === 'options') {
    pausePane = true;
    display('settings');
    return;
  }
  if (cmd === 'settings' && phase === 'paused') pausePane = true;
  if (cmd === 'enable') {
    opt.steer = 0;
    save();
    input.request();
    display('settings');
    return;
  }
  if (cmd === 'clear') {
    stages.splice(0);
    db.put('stages', stages);
    mode = 3;
    cmd = 'home';
  }
  if (cmd === 'defaults') {
    if (!pausePane) Object.assign(opt, { count: 2, skill: 1, weather: 0, light: 0, format: 0 });
    Object.assign(opt, defaults, {
      bike: opt.bike,
      level: pausePane ? opt.level : defaults.level,
      damage: pausePane ? opt.damage : defaults.damage,
    });
    save();
    input.scheme();
    view.settings();
    cmd = 'settings';
  }
  if (cmd === 'home') {
    ghostRequest++;
    loadingGhost = false;
    endLog();
    field = null;
    cup = -1;
    school = false;
    extraGhost = null;
    ghostKind = 0;
    if ((mode === 5 && selected >= 14) || (mode === 4 && !tracks[selected].sections[sector])) mode = 0;
    heartbeat(true);
    phase = 'menu';
    pausePane = false;
    sound.stop();
    run = null;
    if (mode === 2 && !record(selected)) mode = 0;
  }
  if (loadingGhost && (cmd === 'go' || cmd === 'pad')) {
    notify('Loading ghost');
    return;
  }
  if (cmd === 'go' || cmd === 'pad' || cmd === 'restart' || cmd === 'again') {
    pausePane = false;
    go(cmd === 'pad');
    return;
  }
  if (cmd === 'replay') {
    watch(city, { ...run.result(), rivals: field?.reel() || [] }, 'results');
    return;
  }
  if (cmd === 'series-next') {
    display('ride');
    return;
  }
  if (cmd === 'practice') {
    endLog();
    field = null;
    run = null;
    phase = 'menu';
    pausePane = false;
    sound.stop();
  }
  const [tag, index] = cmd.split('-'),
    i = Number(index);
  if (tag === 'tune') {
    garageTab = i;
    display('garage', true);
    return;
  }
  if (['in', 'out', 'center'].includes(cmd) && page === 'garage') {
    if (cmd === 'center') {
      zoom = 1;
      orbit = 0.27;
      orbitY = 0;
    } else zoom = clamp(zoom + (cmd === 'in' ? 0.16 : -0.16), 0.72, 1.72);
    return;
  }
  if (tag === 'watch') {
    watch(i, record(i, false), 'archive');
    return;
  }
  if (tag === 'mode') {
    school = false;
    cup = -1;
    extraGhost = null;
    ghostKind = 0;
    station = 0;
    mode = i;
    if (mode === 5 && selected >= 14) selected = 10;
    save();
    cmd = i === 4 ? 'practice' : 'home';
  }
  if (tag === 'sector') {
    mode = 4;
    sector = i;
    save();
    cmd = 'ride';
  }
  if (tag === 'course' || tag === 'trial' || tag === 'chase') {
    selected = i;
    extraGhost = null;
    ghostKind = 0;
    cup = -1;
    school = false;
    station = 0;
    sector = 0;
    save();
    if (tag === 'chase') mode = 2;
    else if (tag === 'trial') mode = 0;
    else if (i >= 14) mode = 6;
    else if (i === 10 || mode === 5 || mode >= 6) mode = 5;
    else if (mode === 3 || mode >= 6 || mode === 4 || (mode === 2 && !record(i))) mode = 0;
    cmd = tag === 'course' ? 'home' : 'ride';
  }
  if (cmd === 'stock') {
    build = personal();
    view.updateBike(bike());
    save();
    cmd = 'garage';
  }
  if (cmd === 'ride' && mode === 2 && !record(selected)) mode = 0;
  if (pages[cmd]) display(cmd);
}
menu.addEventListener('click', (e) => {
  let b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (b.classList.contains('drawer')) {
    const panel = b.nextElementSibling,
      expand = b.getAttribute('aria-expanded') === 'false';
    b.setAttribute('aria-expanded', String(expand));
    panel.getAnimations().forEach((a) => a.cancel());
    panel.hidden = false;
    if (quiet()) {
      panel.hidden = !expand;
      return;
    }
    const a = panel.animate(
      [
        { clipPath: 'inset(0 0 100% 0)', opacity: 0.05, transform: 'translateY(-10px)' },
        { clipPath: 'inset(0 0 0% 0)', opacity: 1, transform: 'none' },
      ],
      { direction: expand ? 'normal' : 'reverse', easing: 'ease-out', duration: 230 },
    );
    a.onfinish = () => (panel.hidden = !expand);
    return;
  }
  if (b.dataset.col) {
    bike()[b.dataset.col] = b.dataset.value;
    b.parentElement.querySelector('.selected')?.classList.remove('selected');
    b.classList.add('selected');
    save();
    view.updateBike(bike());
    backdrop(true);
    return;
  }
  if (b.dataset.act) action(b.dataset.act);
});
menu.addEventListener('input', (e) => {
  const t = e.target,
    key = t.dataset.prop;
  if (!key) return;
  let v = +t.value,
    obj = page === 'garage' ? bike() : opt;
  if (key === 'ghostKind') {
    const token = ++ghostRequest;
    loadingGhost = false;
    ghostKind = v;
    extraGhost = null;
    if (v) {
      const current = selected;
      loadingGhost = true;
      clips((v === 1 ? 'last' : 'clean') + selected)
        .then((x) => {
          if (token === ghostRequest && current === selected && ghostKind === v) {
            extraGhost = x;
            if (!x) {
              ghostKind = 0;
              t.value = 0;
              notify('Replay unavailable · best selected');
            }
          }
        })
        .catch(() => {
          if (token === ghostRequest) {
            ghostKind = 0;
            t.value = 0;
            notify('Replay unavailable');
          }
        })
        .finally(() => {
          if (token === ghostRequest) loadingGhost = false;
        });
    }
    return;
  }
  if (key === 'grid') {
    opt.count = v + 1;
    save();
    return;
  }
  obj[key] = v;
  if (key === 'format' && $('brief'))
    $('brief').textContent = v
      ? 'Five seconds between starts. Lowest individual time wins.'
      : 'Chasers start 1.2 s apart. Pass on wide sections. Lowest individual time wins.';
  if (t.type === 'range') {
    const format = t.dataset.unit;
    t.nextElementSibling.textContent = (format === '%' ? Math.round(v * 100) : v) + format;
  }
  if (key === 'level') {
    if ($('assistCopy')) $('assistCopy').textContent = handling[v];
    if ($('assistBlock')) $('assistBlock').hidden = v !== 0;
  }
  if (key === 'steer') input.scheme();
  if (key === 'quality' || key === 'shadow') {
    view.settings();
    if ($('renderInfo')) $('renderInfo').textContent = renderInfo();
    if (phase === 'paused') view.draw(run.b);
    else backdrop();
  }
  if (key === 'fov') view.resize();
  if (key === 'rim' || key === 'decal' || key === 'reach') {
    view.updateBike(bike());
    backdrop(true);
  }
  save();
});
addEventListener('keydown', (e) => {
  if (
    blocked ||
    freeze ||
    $('diagnostics').open ||
    e.defaultPrevented ||
    e.repeat ||
    !loaded ||
    input.enabled ||
    e.target.tagName === 'INPUT'
  )
    return;
  if (page === 'learn' && e.code.startsWith('Key') && keys.includes(e.code.slice(3)))
    lesson({ id: keys.indexOf(e.code.slice(3)) });
  if (e.code === 'Escape' || (e.code === 'KeyP' && phase === 'paused')) {
    if (phase === 'replay') exitReplay();
    else if (phase === 'paused') action(page === 'paused' ? 'resume' : 'paused');
    else if (page !== 'home') action('home');
  }
  if (e.code === 'Enter' && e.target === document.body) {
    if (page === 'home') action('ride');
    else if (page === 'ride') action('go');
  }
});
function pause() {
  if (phase === 'riding' || phase === 'count') {
    heartbeat(true);
    phase = 'paused';
    input.clear();
    sound.stop();
    display('paused');
  }
}
function finish() {
  stage = 'results';
  heartbeat(true);
  phase = 'results';
  input.enabled = false;
  input.clear();
  sound.stop();
  if (field) {
    ranks = field.finish();
    if (cup >= 0) {
      const ct = progress[cup] || { points: [0, 0, 0], leg: 0, skill: opt.skill };
      const names = ['You', ...roster.slice(0, 2)];
      for (let i = 0; i < ranks.length; i++)
        if (!ranks[i].dnf) ct.points[names.indexOf(ranks[i].name)] += [10, 6, 3][i];
      cupBoard = names
        .map((name, i) => ({ name, points: ct.points[i] }))
        .sort(
          (a, b) =>
            b.points - a.points ||
            ranks.findIndex((x) => x.name === a.name) - ranks.findIndex((x) => x.name === b.name),
        );
      if (++ct.leg === cups[cup][1].length) {
        delete progress[cup];
        cupEnd = true;
      } else progress[cup] = ct;
      db.put('tours', progress);
    }
  }
  endLog();
  archiveRun();
  streak(-1);
  if (mode !== 4 && !(mode === 8 && station !== 0)) {
    completion[city]++;
    db.put('finishes', completion);
  }
  if (run.fresh) db.put('best' + city, run.result());
  if (mode === 3) {
    stages.push(run.time);
    seriesTotal = stages.reduce((a, b) => a + b, 0);
    if (stages.length === 3) {
      seriesEnd = true;
      stages.splice(0);
      if (seriesTotal < db.get('series', Infinity)) db.put('series', seriesTotal);
    }
    db.put('stages', stages);
  }
  if (opt.highlights && mode !== 4) watch(city, { ...run.result(), rivals: field?.reel() || [] }, 'results');
  else display('results');
}
let replay;
function watch(i, info, from) {
  city = i;
  view.course(i);
  const id = info.bike ?? opt.bike;
  view.updateBike(info.setup || build, id);
  sound.start();
  const cuts = highlights(info);
  for (let c of cuts) {
    let b = playback(info.tape, c.at);
    c.anchor = b.s;
    c.left = b.x >= 0;
  }
  replay = {
    cuts,
    refit: tracks[i].open && !info.surfaceVersion ? tracks[i] : null,
    env: { weather: info.weather || 0, light: info.light || 0 },
    rivals: (info.rivals || []).map((o) => ({ ...o, pool: playbackCache() })),
    tape: info.tape,
    index: 0,
    time: 0,
    elapsed: 0,
    duration: cuts.reduce((s, c) => s + c.span, 0),
  };
  then = 0;
  phase = 'replay';
  streak();
  returnPage = from;
  menu.hidden = panel.hidden = banner.hidden = true;
  page = '';
  $('review').hidden = false;
  $('shotTitle').textContent = 'HIGHLIGHTS';
  $('shotBar').style.transform = 'scaleX(0)';
}
function exitReplay() {
  heartbeat(true);
  sound.stop();
  replay = null;
  streak(-1);
  view.prepare(null);
  view.updateBike(bike());
  phase = returnPage === 'results' ? 'results' : 'menu';
  if (phase === 'menu') backdrop();
  else if (run) view.draw(run.b);
  display(returnPage);
}
$('review').onclick = (e) => {
  if (e.target.dataset.review === 'again') replay.time = replay.index = replay.elapsed = 0;
  else if (e.target.dataset.review === 'exit') exitReplay();
};
function resetHUD() {
  $('unit').textContent = unit();
  $('position').textContent = mode === 2 ? 'GHOST' : '';
  $('position').hidden = mode !== 2 && !field;
  $('lineName').hidden = true;
  $('guide').hidden = $('split').hidden = true;
  $('time').textContent = run.timed
    ? '00:00.000'
    : mode === 1
      ? 'FREE'
      : mode === 8
        ? 'PARK'
        : mode === 6
          ? 'JAM'
          : 'PRACTICE';
  $('sector').textContent = '01 / ' + int(run.track.sections.length);
  $('trackbar').style.setProperty('--section', 100 / run.track.sections.length + '%');
  $('trackbar').style.setProperty('--bar', $('time').parentElement.offsetWidth + 'px');
}
function write(el, value) {
  if (el.textContent !== value) el.textContent = value;
}
function hud(b, ghost) {
  write($('speed'), String(speed(b.v)));
  write($('unit'), unit());
  if (run.timed) write($('time'), stamp(run.time));
  let t = run.track;
  let st = run.nextSector - 1;
  write(
    $('sector'),
    int(st + 1) + ' / ' + int(t.sections.length) + ' · ' + Math.floor(run.progress * 100) + '%',
  );
  $('fill').style.transform = 'scaleX(' + run.progress + ')';
  if (ghost)
    write(
      $('position'),
      (b.s >= ghost.s ? '1' : '2') + ' / 2   ·   ' + Math.abs(Math.round(b.s - ghost.s)) + ' m',
    );
  if (field) {
    if (judgeMode(mode)) write($('position'), rating(run).total.toFixed(1) + ' PTS');
    else {
      let other = field.bots
        .filter((a) => a.started && !a.dnf)
        .sort((a, c) => Math.abs(a.run.b.s - b.s) - Math.abs(c.run.b.s - b.s))[0];
      const time = other && run.lastSplit && other.run.splits[run.lastSplit.index - 1];
      const gap = time
        ? (run.lastSplit.time - time > 0 ? '+' : '') + (run.lastSplit.time - time).toFixed(2) + ' s'
        : other
          ? Math.round(b.s - other.run.b.s) + ' m'
          : 'Grid';
      write($('position'), 'P' + field.rank + ' / ' + (field.bots.length + 1) + '  ·  ' + gap);
    }
  }
  const lineName = $('lineName');
  lineName.hidden = !t.open;
  if (t.open) {
    const z = band(b.s, t.park) + 3 * t.park,
      [way, d] = trail(b.s, b.x, t.park);
    write(
      lineName,
      Math.abs(b.x) < 11 && b.s % spans[t.park] < 30
        ? names[z].join('   /   ')
        : d > 7
          ? 'Open face'
          : lineTitle(way, z),
    );
  }
  const g = $('guide');
  let hint = '',
    danger = false;
  if (opt.cues && phase === 'riding' && !run.strike) {
    const p = t.turns.find((p) => p.end - 2 > b.s);
    const jump = t.jumps.find((p) => p.end > b.s);
    const inLine = (o) => o.s + 1 > b.s && o.s < b.s + 31 && Math.abs(o.x - b.x) < o.r + 1.2;
    const obs = t.open
      ? t.at(b.s).localBlocks.find(inLine) || t.at(b.s + 31).localBlocks.find(inLine)
      : t.blocks.find((o) => o.s + 1 > b.s);
    let n = Infinity;
    if (p && p.start - b.s < Math.max(31, b.v * 3.7)) {
      n = p.start;
      let lim = Math.sqrt(5.34 / Math.abs(p.k));
      danger = b.v > lim + 1.3 && b.v * b.v - lim * lim > Math.max(0, p.start - b.s - 5) * 7.7;
      hint =
        '<b>' +
        (p.k > 0 ? '↱ RIGHT' : '↰ LEFT') +
        '</b> &nbsp; ' +
        (p.start > b.s ? Math.ceil(p.start - b.s) + ' M · ' : '') +
        speed(lim) +
        ' ' +
        unit();
    }
    if (jump && jump.start < n && jump.start - b.s < 38) {
      n = jump.start;
      hint = '<b>RAMP</b> &nbsp; ' + Math.ceil(jump.end - b.s) + ' M';
      danger = b.v > jump.target + 2.1;
      if (jump.gap) {
        hint =
          '<b>GAP ' +
          jump.gap +
          ' M</b> &nbsp; ' +
          speed(jump.target - 1.8) +
          '–' +
          speed(jump.target + 1.5) +
          ' ' +
          unit();
        danger = b.v < jump.target - 1.8 || b.v > jump.target + 1.5;
      }
    }
    const stairs = t.list.find((o) => o.type === 'steps' && o.start > b.s + 1 && o.start < b.s + 41);
    if (!hint && stairs) {
      const pace = stairs.shelf ? 12.3 : 14.5;
      hint = '<b>STAIRS</b> &nbsp; ' + Math.ceil(stairs.start - b.s) + ' M · ' + speed(pace) + ' ' + unit();
      danger = b.v > pace + 1.4;
    }
    if (obs && obs.s < n && obs.s - b.s < 31) {
      danger = Math.abs(b.x - obs.x) < obs.r + 0.38;
      hint =
        '<b>' +
        (obs.kind === 'bar' ? 'HOP OR PASS' : 'OBSTACLE') +
        '</b> &nbsp; ' +
        Math.max(0, Math.ceil(obs.s - b.s)) +
        ' M';
    }
  }
  if (opt.cues && phase === 'riding' && !run.strike && t.open && !danger) {
    const spine = t.features.find(
      (f) => f.lip > b.s && f.lip - b.s < 28 && Math.abs(f.mid - b.x) < f.w + 2.7,
    );
    if (spine)
      hint =
        '<b>' +
        (spine.gap ? 'GAP ' + spine.gap + ' M' : 'TAKE-OFF') +
        '</b> &nbsp; ' +
        Math.ceil(spine.lip - b.s) +
        ' M';
  }
  if (opt.cues && phase === 'riding' && !run.strike && !danger && !t.open) {
    const q = t.forks.find((p) => p.start + p.fork.start > b.s - 1 && p.start + p.fork.start < b.s + 31);
    const h = t.hits.find((p) => p.start + p.hit.lip > b.s && p.start + p.hit.lip < b.s + 24);
    if (q || h) {
      const side = q ? q.fork.side : h.hit.side;
      hint =
        '<b>' +
        (side === 1 ? '↗' : '↖') +
        ' ' +
        (q ? q.fork.name.toUpperCase() + ' · ' + speed(t.wild ? 12 : 10) + ' ' + unit() : 'SIDE HIT') +
        '</b> &nbsp; ' +
        Math.max(0, Math.ceil((q ? q.start + q.fork.start : h.start + h.hit.lip) - b.s)) +
        ' M';
    }
  }
  const pop = $('trick');
  pop.hidden = !run.trick || run.time - run.trick.time > 1.92 || !!run.strike;
  if (!pop.hidden) write(pop, run.trick.name + '   +' + run.trick.points);
  const damaged = $('wear'),
    worst = Math.max(...b.wear);
  damaged.hidden = worst < 0.148;
  if (!damaged.hidden)
    write(damaged, parts[b.wear.indexOf(worst)] + ' · ' + Math.round(worst * 100) + '% wear');
  g.hidden = !hint;
  g.classList.toggle('danger', danger);
  if (g.dataset.hint !== hint) {
    g.innerHTML = hint;
    g.dataset.hint = hint;
  }
}
let countDigit,
  fallen = false,
  lastIdle = 0;
function tick(now) {
  if (freeze || blocked) return;
  if (phase === 'paused') {
    input.pad();
    then = 0;
    return;
  }
  if (phase === 'menu' && ['home', 'garage', 'ride', 'modes', 'practice'].includes(page)) {
    if (page === 'garage' && now - lastIdle > 24) {
      const k = quiet() ? 1 : 1 - Math.exp(-Math.min(70, now - lastIdle) * 0.015);
      if (Math.abs(view.orbit - orbit) + Math.abs(view.zoom - zoom) + Math.abs(view.rise - orbitY) > 0.001) {
        view.orbit += (orbit - view.orbit) * k;
        view.zoom += (zoom - view.zoom) * k;
        view.rise += (orbitY - view.rise) * k;
        backdrop(true);
      }
      lastIdle = now;
    } else if (page !== 'garage' && now - lastIdle > 460) {
      backdrop(page === 'garage');
      lastIdle = now;
    }
  }
  if (phase === 'menu' || phase === 'paused' || phase === 'results') {
    then = 0;
    return;
  }
  let h = then ? (now - then) / 1000 : 0;
  then = now;
  if (h > 0.88 && phase === 'riding') {
    pause();
    notify('Ride paused after an interruption');
    return;
  }
  if (phase === 'replay') {
    const step = Math.min(h, 0.19);
    replay.elapsed += step;
    replay.time += step;
    stage = 'highlights';
    let cut = replay.cuts[replay.index];
    if (replay.time >= cut.span) {
      replay.time -= cut.span;
      cut = replay.cuts[++replay.index];
      if (!cut) {
        exitReplay();
        return;
      }
    }
    const t = cut.start + replay.time * cut.slow,
      b = playback(replay.tape, t, framesPool, replay.refit);
    if (replay.lastShot !== cut) {
      replay.lastShot = cut;
      if (!quiet())
        $('world').animate?.([{ opacity: 0.52 }, { opacity: 1 }], { duration: 165, easing: 'ease-out' });
    }
    if (b.hit > 0.41 && !(replay.lastHit > 0.41)) {
      sound.impact(b.hit, groundType(view.track.at(b.s), b.s, b.x));
      sound.react(0.84);
    }
    replay.lastHit = b.hit;
    write($('shotTitle'), int(replay.index + 1) + ' / ' + int(replay.cuts.length) + '　' + cut.label);
    $('shotBar').style.transform = 'scaleX(' + clamp(replay.elapsed / replay.duration) + ')';
    const rivals = [];
    for (const a of replay.rivals) {
      let clock = b.worldClock - a.delay;
      if (clock >= 0 && clock * 1000 <= a.tape.at(-1)[0])
        rivals.push({ id: a.id, b: playback(a.tape, clock, a.pool, replay.refit) });
    }
    replay.env.seconds = b.worldClock;
    view.draw(b, { replay: { ...cut, progress: replay.time / cut.span }, env: replay.env, rivals });
    sound.rain = sky(replay.env.weather, b.worldClock);
    if (replay.time > 0.33) view.prepare(replay.cuts[replay.index + 1]?.anchor ?? null);
    sound.tick(b, view.track.at(b.s), view.track);
    return;
  }
  stage = 'input';
  input.pad();
  if (phase === 'paused') return;
  input.scheme();
  if (phase === 'count') {
    clock -= Math.min(0.18, h);
    if (clock > 0) {
      let d = Math.ceil(clock);
      if (d !== countDigit) {
        countDigit = d;
        banner.innerHTML =
          '<strong>' + d + '</strong><em>' + cities[city].name + '　/　' + activeTitle() + '</em>';
        banner.hidden = false;
        sound.pulse(720, 0.11, 0.12, false, 0, 710);
        hud(run.b, null);
        $('trackbar').style.setProperty('--bar', $('time').parentElement.offsetWidth + 'px');
      }
      return;
    }
    phase = 'riding';
    fallen = false;
    h = -clock;
    clock = 0;
    sound.pulse(1190, 0.16, 0.27, false, 0, 1180);
    banner.hidden = true;
    frameTotal = frames = 0;
    runSeconds = 0;
  }
  if (h > 0.0001) {
    frames++;
    frameTotal += h;
    runSeconds += h;
    if (frameTotal > 2.16) {
      average = Math.round(frames / frameTotal);
      view.adjust(frameTotal / frames);
      frames = frameTotal = 0;
    }
  }
  stage = 'physics';
  acc += h;
  while (acc >= dt && phase === 'riding') {
    input.air = run.b.airborne && !run.strike;
    const u = input.read(run.b);
    const movesBefore = run.b.moves.length;
    run.tick(u);
    field?.step();
    if (u.trick) {
      const ok = run.b.moves.length > movesBefore || run.b.landedTrick;
      const latency = Math.round(performance.now() - (u.trick.at ?? performance.now()));
      input.lastMove = { move: trickList[u.trick.id], ms: latency, accepted: !!ok };
      input.feedback(
        ok
          ? run.b.moves.map((i) => trickList[i]).join(' + ') || 'Landed'
          : run.strike || (!run.b.airborne ? 'Too late' : run.b.v <= 3.4 ? 'More speed' : 'Rotation busy'),
      );
    }
    if (!Number.isFinite(run.b.s + run.b.x + run.b.y + run.b.v + run.b.angle + run.b.lean + run.b.pitch))
      throw new Error('Invalid bike state after simulation step ' + run.ticks);
    if (run.b.landedTrick && !run.strike) sound.react(1.3);
    if (run.b.rootHit === 1 && !run.strike) sound.slap(0.53);
    if (run.b.airborne && !run.before.airborne) sound.takeoff();
    if (run.b.fall >= 0.59 && run.before.fall < 0.59) sound.pickup();
    if (!run.strike && fallen && run.before.elapsed === 0) sound.slap(0.34);
    acc -= dt;
    if (run.impact) {
      sound.impact(
        clamp(run.impact / 6),
        run.track.surface
          ? run.track.surface(run.b.s, run.b.x)
          : groundType(run.track.at(run.b.s), run.b.s, run.b.x),
      );
      if (run.b.flightTime > 0.52) sound.react(0.86);
      run.impact = 0;
    }
    if (run.done) {
      finish();
      return;
    }
  }
  input.air = run.b.airborne && !run.strike;
  if (run.strike) {
    if (!fallen) {
      fallen = true;
      sound.impact(run.strike === 'Reset' ? 0.18 : 1.42);
      sound.react(0.64);
      banner.className = 'down';
      banner.hidden = false;
      banner.innerHTML =
        '<small>' +
        run.strike +
        '</small><em>' +
        (run.reset ? 'CHECKPOINT' : 'REMOUNTING') +
        (run.timed ? ' &nbsp; +3.00 s' : '') +
        '</em>';
    }
  } else if (fallen) {
    fallen = false;
    banner.className = '';
    banner.hidden = true;
  }
  let b = run.sample(acc / dt),
    ghost = playback(run.ghost, run.time, framesPool);
  stage = 'render';
  view.draw(b, { ghost, rivals: field?.states(acc / dt) });
  sound.rain = sky(opt.weather, b.worldClock);
  stage = 'HUD';
  hud(b, ghost);
  stage = 'sound';
  sound.tick(b, run.track.at(b.s), run.track);
}
function animate(now) {
  try {
    if (blocked) return;
    stage = phase;
    tick(now);
    if (!freeze && (phase === 'riding' || phase === 'replay') && now >= nextSave) {
      nextSave = now + 8000;
      heartbeat();
    }
  } catch (e) {
    if (view?.r.getContext().isContextLost()) contextLost();
    else fatal(e);
  }
  if (!blocked) requestAnimationFrame(animate);
}
function size() {
  if (!loaded || blocked || freeze) return;
  view.resize();
  if (phase === 'riding' || phase === 'count' || phase === 'paused') {
    view.draw(run.b);
    if (innerHeight > innerWidth) pause();
    if (!panel.hidden) $('trackbar').style.setProperty('--bar', $('time').parentElement.offsetWidth + 'px');
  } else if (phase === 'menu') backdrop(page === 'garage');
}
addEventListener('resize', size);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    input.clear();
    pause();
    sound.stop();
  } else {
    then = 0;
    if (!freeze && phase === 'replay') sound.start();
  }
});
addEventListener('blur', () => {
  input.clear();
  pause();
});
function contextLost(e) {
  e?.preventDefault();
  if (freeze || blocked) return;
  if (!loaded) {
    fatal(new Error('Graphics context lost while loading'), 'WebGL');
    return;
  }
  freeze = true;
  journalEntry(
    'WebGL context lost',
    e?.statusMessage || 'Browser reported context loss. Waiting for restoration.',
  );
  pause();
  sound.stop();
  input.clear();
  then = 0;
  try {
    view.lost();
  } catch (error) {
    journalEntry('WebGL cleanup', error);
  }
  showProblem(
    'Graphics interrupted',
    'Waiting for the browser to restore WebGL. Your race clock is stopped.',
    true,
  );
  recoveryTimer = setTimeout(() => {
    if (freeze)
      showProblem(
        'Graphics still unavailable',
        'You can keep waiting or reload. Reload ends the current ride.',
      );
  }, 12000);
}
$('world').addEventListener('webglcontextlost', contextLost);
function restored() {
  if (!freeze || blocked) return;
  try {
    clearTimeout(recoveryTimer);
    // Three.js has rebuilt its internal GL state by the next frame.
    view.restore();
    then = 0;
    acc = 0;
    if (phase === 'menu') backdrop(page === 'garage');
    else if (phase === 'paused' || phase === 'results') view.draw(run.b);
    else if (phase === 'replay' && !document.hidden) sound.start();
    freeze = false;
    boot.hidden = true;
    boot.classList.remove('problem');
    $('problemActions').hidden = true;
    journalEntry('WebGL restored', 'Renderer rebuilt. Race state retained.');
    notify(phase === 'paused' ? 'Graphics restored · tap Resume' : 'Graphics restored');
  } catch (e) {
    fatal(e, 'WebGL recovery');
  }
}
$('world').addEventListener('webglcontextrestored', () => requestAnimationFrame(restored));
function cacheStatus(value) {
  offline = value;
  if ($('cache')) {
    $('cache').textContent = value;
    $('cache').previousElementSibling.classList.toggle('ready', value === 'Offline ready');
  }
}
async function offlineInit() {
  if (!('serviceWorker' in navigator) || !isSecureContext) {
    cacheStatus('Online only');
    return;
  }
  try {
    const sw = navigator.serviceWorker;
    sw.addEventListener('message', (e) => {
      if (e.data?.status) cacheStatus(e.data.status);
    });
    const reg = await sw.register('./sw.js', { scope: './', updateViaCache: 'none' });
    const check = () => {
      (reg.active || sw.controller)?.postMessage('verify');
    };
    sw.addEventListener('controllerchange', check);
    sw.ready.then(check);
    function monitor() {
      const w = reg.installing;
      if (w)
        w.addEventListener('statechange', () => {
          if (w.state === 'redundant' && !reg.active) cacheStatus('Online only');
          if (w.state === 'installed' && sw.controller) cacheStatus('Update on close');
        });
    }
    if (reg.waiting) cacheStatus('Update on close');
    monitor();
    reg.addEventListener('updatefound', monitor);
    setTimeout(() => {
      if (offline === 'Caching files') cacheStatus('Cache pending');
    }, 15000);
  } catch {
    cacheStatus('Online only');
  }
}
// Local, bounded error diary. No remote reporting or tracking.
const logKey = 'descent-1:diagnostics',
  activeKey = 'descent-1:in-flight';
let historyLog = [],
  stage = 'startup',
  nextSave = 0,
  warningAt = -Infinity,
  blocked = false,
  recoveryTimer;
function journalEntry(location, error) {
  // Never let diagnostic collection mask the exception it is reporting.
  try {
    saveEvent(location, error);
  } catch {}
}
function saveEvent(location, error) {
  const msg = String(error?.message || error?.type || error || '').slice(0, 310);
  const last = historyLog[0];
  if (last && last.where === location && last.message === msg && Date.now() - last.at < 15000) return;
  let state;
  try {
    state = snapshot();
  } catch {
    state = { phase, stage };
  }
  const entry = {
    at: Date.now(),
    where: location,
    message: msg,
    name: error?.name,
    stack: error?.stack?.slice(0, 1050),
    ...state,
  };
  historyLog.unshift(entry);
  historyLog.length = Math.min(12, historyLog.length);
  try {
    localStorage.setItem(logKey, JSON.stringify(historyLog));
  } catch {}
  if (
    loaded &&
    !freeze &&
    !blocked &&
    performance.now() - warningAt > 9000 &&
    (location.startsWith('audio') || location.includes('worker') || location === 'crowd sample')
  ) {
    warningAt = performance.now();
    notify(location + ' interrupted · Settings / Diagnostics');
  }
}
function snapshot() {
  const v = view,
    r = run,
    gpu = v?.r?.info?.memory;
  let bytes = 0;
  if (v)
    for (const mesh of v.map.values()) {
      const g = mesh.geometry;
      for (const attr of Object.values(g.attributes)) bytes += attr.array.byteLength;
      bytes += g.index.array.byteLength;
    }
  return {
    build: '5.1.1',
    phase: loaded ? phase : 'loading',
    stage,
    course: cities[city]?.name,
    seconds: r && +r.time.toFixed(2),
    metres: r && Math.round(r.b.s),
    crashes: r?.crashes,
    checkpoint: r?.cp,
    wear: r?.b.wear?.map((x) => +x.toFixed(2)),
    preset: v?.quality,
    size: v && [v.el.width, v.el.height],
    fps: average,
    contextLost: v?.r.getContext().isContextLost(),
    geometries: gpu?.geometries,
    textures: gpu?.textures,
    districts: v?.map.size,
    meshKiB: Math.round(bytes / 1024),
    worker: v?.busy,
    preview: v?.onDeck?.size || 0,
    heapMiB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : undefined,
    opponents: field?.bots.length,
    weather: opt.weather,
    samples: r?.tape.length,
    events: r?.events.length,
    audio: sound?.ctx?.state,
    effects: sound?.effects.size,
    peakEffects: sound?.peak,
    lastTrick: input.lastMove,
    dropped: sound?.dropped,
  };
}
function heartbeat(end = false) {
  try {
    if (end) sessionStorage.removeItem(activeKey);
    else sessionStorage.setItem(activeKey, JSON.stringify({ ...snapshot(), at: Date.now() }));
  } catch {}
}
function openLog() {
  const el = $('diagnostics');
  $('report').value = [
    'DESCENT 5.1.1   •   ' + new Date().toISOString(),
    navigator.userAgent,
    'Current state',
    JSON.stringify(snapshot(), null, 2),
    ...historyLog.flatMap((item) => [
      new Date(item.at).toISOString() + '   ' + item.where,
      item.message,
      item.stack || '',
      JSON.stringify({ ...item, stack: undefined, message: undefined, at: undefined, where: undefined }),
    ]),
  ].join('\n');
  if (!el.open) el.showModal();
  $('report').setSelectionRange(0, 0);
  $('report').scrollTop = 0;
}
$('copyLog').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('report').value);
    $('copyLog').textContent = 'Copied';
  } catch {
    $('report').focus();
    $('report').select();
    $('copyLog').textContent = 'Select & copy';
  }
};
$('closeLog').onclick = () => {
  $('diagnostics').close();
  $('copyLog').textContent = 'Copy report';
};
function showProblem(title, description, wait = false) {
  boot.hidden = false;
  boot.classList.add('problem');
  $('status').textContent = title;
  $('problemText').textContent = description;
  $('problemActions').hidden = false;
  $('reload').hidden = wait;
}
function fatal(error, location = stage) {
  if (blocked) return;
  blocked = true;
  const title = loaded ? 'Runtime error · ' + location : 'Loading error · ' + location;
  journalEntry(location, error);
  heartbeat(true);
  input.enabled = false;
  sound.stop();
  showProblem(
    title,
    (error?.name || 'Error') +
      ' — ' +
      String(error?.message || error).slice(0, 260) +
      ' · ' +
      (cities[city]?.name || '') +
      (run ? ' · ' + Math.round(run.b.s) + ' m' : ''),
  );
  console.error(error);
}
$('showLog').onclick = openLog;
$('reload').onclick = () => location.reload();
try {
  const diary = JSON.parse(localStorage.getItem(logKey));
  if (Array.isArray(diary)) historyLog = diary.filter((e) => Number.isFinite(e?.at)).slice(0, 12);
  const prior = JSON.parse(sessionStorage.getItem(activeKey));
  if (prior?.at) {
    journalEntry(
      'Previous ride ended without a clean exit',
      'Last sample only. Reload, tab termination or interruption possible. Cause unknown. ' +
        JSON.stringify(prior),
    );
    heartbeat(true);
  }
} catch {}
window.addEventListener('error', (e) => {
  if (e.error || e.message) journalEntry('JavaScript', e.error || e.message);
});
window.addEventListener('unhandledrejection', (e) => journalEntry('Promise', e.reason));
window.addEventListener('pagehide', () => {
  heartbeat(true);
  sound.stop();
});
async function start() {
  try {
    stage = 'renderer and assets';
    $('status').textContent = 'Loading surfaces';
    view = new Renderer($('world'), opt, journalEntry);
    let files = 0;
    await view.init(() => {
      $('status').textContent = 'Surfaces · ' + ++files + ' / 7';
      $('boot').style.setProperty('--loaded', files / 7);
    });
    view.updateBike(bike());
    stage = 'initial scene';
    $('status').textContent = 'Building streets';
    await document.fonts.ready;
    requestAnimationFrame(() => {
      try {
        if (blocked) return;
        display('home');
        loaded = true;
        boot.hidden = true;
        offlineInit();
        requestAnimationFrame(animate);
      } catch (e) {
        fatal(e);
      }
    });
  } catch (e) {
    fatal(e);
  }
}
start();
