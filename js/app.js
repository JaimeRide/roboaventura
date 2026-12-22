'use strict';

const $ = (s) => document.querySelector(s);
const STORE = 'roboaventura.v1';
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const STOP = { stop: true };

// ---------------------------------------------------------------------------
// Estado persistente
const state = Object.assign({ done: {}, programs: {}, quarterMs: 550, unlockAll: false },
  JSON.parse(localStorage.getItem(STORE) || '{}'));
const save = () => localStorage.setItem(STORE, JSON.stringify(state));

const isDone = (li, ci) => !!state.done[`${li}-${ci}`];
const levelComplete = (li) => LEVELS[li].challenges.every((_, ci) => isDone(li, ci));
const levelUnlocked = (li) => state.unlockAll || li === 0 || levelComplete(li - 1);

// ---------------------------------------------------------------------------
// Robots
const sim = new Robots.SimRobot($('#sim'));
let robot = null; // mBot real conectado (o null => simulador)
const target = () => robot || sim;

function setConnected(r) {
  robot = r;
  if (r) r.quarterMs = state.quarterMs;
  document.body.classList.toggle('connected', !!r);
  document.querySelectorAll('#btn-connect, #btn-connect-home').forEach((b) => (b.textContent = r ? `🤖 ${r.name}` : '🔌 Conectar robot'));
  if (r) closeSim();
}

async function connect(anyDevice) {
  if (robot) { robot.disconnect(); setConnected(null); return; }
  let r;
  if (Robots.BridgeRobot.available()) r = new Robots.BridgeRobot();
  else if (Robots.BleRobot.available()) r = new Robots.BleRobot();
  else {
    toast('Este navegador no puede usar Bluetooth. Abre la app en Chrome (Android u ordenador).', 6000);
    return;
  }
  $('#btn-connect').textContent = '⏳ Buscando…';
  try {
    await r.connect(anyDevice);
    r.onDisconnect = () => { if (robot === r) { setConnected(null); toast('Se ha desconectado el robot'); } };
    setConnected(r);
    await r.rgb(0, 0, 120, 0); await r.tone(523, 120);
    setTimeout(() => r.rgb(0, 0, 0, 0), 400);
    toast('¡Robot conectado! 🎉');
  } catch (e) {
    setConnected(null);
    if (e && e.name !== 'NotFoundError') toast('No se pudo conectar: ' + (e.message || e), 5000);
  }
}

// ---------------------------------------------------------------------------
// Ejecución de programas
let running = false, stopRequested = false;

function sleep(ms) {
  return new Promise((resolve, reject) => {
    const end = performance.now() + ms;
    const tick = () => {
      if (stopRequested) return reject(STOP);
      const left = end - performance.now();
      if (left <= 0) return resolve();
      setTimeout(tick, Math.min(left, 40));
    };
    tick();
  });
}

function makeApi(r, ws) {
  let speed = RoboBlocks.SPEEDS.normal;
  const check = () => { if (stopRequested) throw STOP; };
  const drive = (dir, s) => {
    const m = { fwd: [-s, s], back: [s, -s], left: [s, s], right: [-s, -s] }[dir];
    return r.motors(m[0], m[1]);
  };
  let lastDist = 400;
  return {
    async step(id) { check(); ws.highlightBlock(id); await sleep(r.kind === 'sim' ? 60 : 20); },
    async tick() { check(); await sleep(15); },
    setSpeed(s) { speed = s; },
    async go(dir) { check(); await drive(dir, speed); },
    async stop() { await r.motors(0, 0); },
    async move(dir, secs) { await drive(dir, speed); try { await sleep(Number(secs) * 1000); } finally { await r.motors(0, 0); } },
    async turn(dir, quarters) {
      await drive(dir, Robots.TURN_SPEED);
      try { await sleep(quarters * r.quarterTurnMs()); } finally { await r.motors(0, 0); }
    },
    async wait(secs) { await sleep(Number(secs) * 1000); },
    async led(which, rgb) { check(); await r.rgb(which, rgb[0], rgb[1], rgb[2]); },
    async tone(hz, ms) {
      check();
      hz = Math.max(30, Math.min(5000, Number(hz) || 0)); ms = Math.max(20, Math.min(5000, Number(ms) || 0));
      await r.tone(hz, ms); await sleep(ms + 20);
    },
    async distance() {
      check();
      const v = await r.readUltrasonic();
      if (typeof v === 'number' && v > 0) lastDist = Math.min(400, Math.round(v));
      return lastDist;
    },
    async line() { check(); const v = await r.readLine(); return v == null ? 3 : Math.round(v); },
    async light() { check(); const v = await r.readLight(); return v == null ? 0 : Math.round(v); },
    async button() { check(); return (await r.readButton()) === 1; },
    async say(text) { check(); bubble(String(text)); },
  };
}

function generateCode(ws) {
  const G = javascript.javascriptGenerator;
  const start = ws.getTopBlocks(true).find((b) => b.type === 'mbot_start');
  if (!start) return null;
  G.init(ws);
  const code = G.blockToCode(start);
  return G.finish(code);
}

async function run() {
  if (running) return;
  const ws = editor.ws;
  const code = generateCode(ws);
  if (!code) { toast('Falta el bloque «▶️ Al pulsar ¡Vamos!»'); return; }
  console.log(code);
  const r = target();
  if (r === sim) { sim.reset(); openSim(); }
  running = true; stopRequested = false;
  document.body.classList.add('running');
  try {
    await new AsyncFunction('api', code)(makeApi(r, ws));
  } catch (e) {
    if (e !== STOP) { console.error(e); toast('¡Ups! Algo ha fallado: ' + e.message, 5000); }
  } finally {
    stopRequested = false;
    try { await r.stopAll(); } catch (e) { /* nada */ }
    ws.highlightBlock(null);
    running = false;
    document.body.classList.remove('running');
  }
}

function stop() { if (running) stopRequested = true; else target().stopAll(); }

// ---------------------------------------------------------------------------
// Interfaz
function toast(msg, ms = 2500) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms);
}

function bubble(text) {
  const b = $('#bubble');
  b.textContent = text; b.classList.add('show');
  clearTimeout(bubble.t); bubble.t = setTimeout(() => b.classList.remove('show'), 3000);
}

function confetti() {
  const box = $('#confetti');
  box.innerHTML = '';
  for (let i = 0; i < 30; i++) {
    const s = document.createElement('span');
    s.textContent = ['⭐', '🎉', '✨', '🌟'][i % 4];
    s.style.left = Math.random() * 100 + 'vw';
    s.style.animationDelay = Math.random() * 0.5 + 's';
    box.appendChild(s);
  }
  setTimeout(() => (box.innerHTML = ''), 2500);
}

// ---------------------------------------------------------------------------
// Mapa de progreso: un camino que serpentea en horizontal (de izquierda a
// derecha, gira y vuelve) con una parada por fase y el trofeo al final.
const MBOT_SVG = `<svg viewBox="0 0 64 60" aria-hidden="true">
  <rect x="2" y="30" width="12" height="24" rx="4" fill="#222"/><rect x="50" y="30" width="12" height="24" rx="4" fill="#222"/>
  <rect x="8" y="10" width="48" height="38" rx="8" fill="#2f7de1" stroke="#174a91" stroke-width="2.5"/>
  <rect x="14" y="4" width="36" height="10" rx="3" fill="#6fa8f5" stroke="#174a91" stroke-width="2"/>
  <circle cx="22" cy="32" r="8" fill="#e8ecf3" stroke="#174a91" stroke-width="2"/><circle cx="42" cy="32" r="8" fill="#e8ecf3" stroke="#174a91" stroke-width="2"/>
  <circle cx="22" cy="32" r="3.5" fill="#23304d"/><circle cx="42" cy="32" r="3.5" fill="#23304d"/>
  <circle cx="14" cy="16" r="2.5" fill="#ff5d5d"/><circle cx="50" cy="16" r="2.5" fill="#3cc35c"/></svg>`;
const DECOR = ['🌳', '🌲', '🌳', '🌷', '🌼', '🪨', '🌳', '🍄', '🌲', '🌻'];

function seeded(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

function renderHome() {
  $('#home').hidden = false; $('#editor').hidden = true;
  const map = $('#map');
  const W = map.clientWidth, H = map.clientHeight;
  if (!W || !H) return;
  map.innerHTML = '';

  // Puntos: fases + trofeo, en filas de 5 que van y vuelven
  const n = LEVELS.length + 1, perRow = 3, rows = Math.ceil(n / perRow);
  const mx = Math.min(150, W * 0.15), top = 100, bottom = 112;
  const rowY = (r) => (rows === 1 ? H / 2 : top + (r * (H - top - bottom)) / (rows - 1));
  const pts = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / perRow), k = i % perRow;
    const t = k / (perRow - 1);
    const x = r % 2 === 0 ? mx + t * (W - 2 * mx) : W - mx - t * (W - 2 * mx);
    const wave = k === 1 ? -18 : 0; // ligera ondulación
    pts.push([x, rowY(r) + wave]);
  }
  // Trazo suave: curvas horizontales dentro de la fila y una «U» al cambiar de fila
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < n; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    if (Math.floor(i / perRow) !== Math.floor((i - 1) / perRow)) {
      const side = x1 > W / 2 ? 1 : -1, bulge = Math.min(mx * 0.95, 100) * side;
      d += ` C${x0 + bulge} ${y0} ${x1 + bulge} ${y1} ${x1} ${y1}`;
    } else {
      const cx = (x1 - x0) / 2;
      d += ` C${x0 + cx} ${y0} ${x1 - cx} ${y1} ${x1} ${y1}`;
    }
  }
  map.insertAdjacentHTML('beforeend', `<svg class="sendero" width="${W}" height="${H}">
    <path d="${d}" class="sendero-borde"/><path d="${d}" class="sendero-tierra"/><path d="${d}" class="sendero-rayas"/></svg>`);

  // Adornos en los huecos (sin tapar camino ni paradas); siempre los mismos
  const path = map.querySelector('.sendero-tierra');
  const len = path.getTotalLength(), samples = [];
  for (let l = 0; l <= len; l += 12) { const p = path.getPointAtLength(l); samples.push([p.x, p.y]); }
  const rnd = seeded(42);
  const placed = [];
  for (let tries = 0; tries < 400 && placed.length < 22; tries++) {
    const x = 20 + rnd() * (W - 40), y = 20 + rnd() * (H - 40);
    const near = (list, dist) => list.some(([px, py]) => Math.hypot(px - x, py - y) < dist);
    // fuera del camino, de otros adornos y de la caja de cada parada (círculo + estrellas + nombre)
    const inStopBox = pts.some(([px, py]) => Math.abs(px - x) < 95 && y > py - 80 && y < py + 120);
    if (near(samples, 36) || inStopBox || near(placed, 60)) continue;
    placed.push([x, y]);
    const e = document.createElement('div');
    e.className = 'adorno';
    e.textContent = DECOR[Math.floor(rnd() * DECOR.length)];
    e.style.left = x + 'px'; e.style.top = y + 'px';
    e.style.fontSize = 26 + rnd() * 16 + 'px';
    map.appendChild(e);
  }

  // Paradas
  const current = LEVELS.findIndex((_, li) => levelUnlocked(li) && !(LEVELS[li].challenges.length && levelComplete(li)));
  const allDone = LEVELS.every((l, li) => !l.challenges.length || levelComplete(li));
  LEVELS.forEach((l, li) => {
    const unlocked = levelUnlocked(li);
    const done = l.challenges.length && levelComplete(li);
    const stop = document.createElement('button');
    stop.className = 'parada' + (done ? ' hecha' : '') + (li === current && !allDone ? ' aqui' : '') + (unlocked ? '' : ' cerrada');
    const stars = l.challenges.map((_, ci) => (isDone(li, ci) ? '★' : '☆')).join('');
    stop.innerHTML = `<span class="circulo">${unlocked ? l.emoji : '🔒'}<span class="num">${li + 1}</span></span>
      <span class="estrellas">${stars || '✨'}</span><span class="nombre">${l.title}</span>`;
    if (li === current && !allDone) stop.insertAdjacentHTML('afterbegin', `<span class="avatar">${MBOT_SVG}</span>`);
    stop.style.left = pts[li][0] + 'px'; stop.style.top = pts[li][1] + 'px';
    stop.onclick = () => (unlocked ? openLevel(li) : toast('Completa la fase anterior para abrir esta 🔒'));
    map.appendChild(stop);
  });

  // Trofeo con el total de estrellas
  const total = LEVELS.reduce((a, l, li) => a + l.challenges.filter((_, ci) => isDone(li, ci)).length, 0);
  const max = LEVELS.reduce((a, l) => a + l.challenges.length, 0);
  const trophy = document.createElement('div');
  trophy.className = 'trofeo' + (allDone ? ' ganado' : '');
  trophy.innerHTML = `<span class="copa">🏆</span><span class="total">★ ${total} / ${max}</span>`;
  if (allDone) trophy.insertAdjacentHTML('afterbegin', `<span class="avatar celebra">${MBOT_SVG}</span>`);
  const [tx, ty] = pts[n - 1];
  trophy.style.left = tx + 'px'; trophy.style.top = ty + 'px';
  map.appendChild(trophy);
}
window.addEventListener('resize', () => { if (!$('#home').hidden) renderHome(); });

const editor = { ws: null, li: 0 };

function openLevel(li) {
  const l = LEVELS[li];
  editor.li = li;
  $('#home').hidden = true; $('#editor').hidden = false;
  $('#lv-title').textContent = `${l.emoji} Fase ${li + 1}: ${l.title}`;
  $('#intro-emoji').textContent = l.emoji;
  $('#intro-title').textContent = `Fase ${li + 1}: ${l.title}`;
  $('#intro-text').textContent = l.intro;
  closeSim(true);
  editor.ci = Math.max(0, l.challenges.findIndex((_, i) => !isDone(li, i)));
  renderChallenges();
  sim.setScene(l.scene);
  $('#sim-extra').hidden = !l.blocks.includes('mbot_button') && !l.blocks.includes('mbot_light');

  if (editor.ws) editor.ws.dispose();
  const types = l.blocks.slice().sort((a, b) => catOrder(a) - catOrder(b));
  editor.types = types;
  editor.cats = RoboBlocks.CATEGORIES.filter((c) => (c.id === 'var' ? l.variables : types.some((t) => RoboBlocks.catOf(t) === c.id)));
  editor.tab = editor.cats[0].id;
  const ws = Blockly.inject('blockly', {
    toolbox: { kind: 'flyoutToolbox', contents: [] },
    renderer: 'robo', theme: RoboBlocks.ROBO_THEME, plugins: { flyoutsVerticalToolbox: RoboBlocks.FixedFlyout }, media: 'vendor/media/',
    trashcan: true, sounds: false,
    zoom: { controls: true, wheel: true, startScale: 0.85, maxScale: 2, minScale: 0.4 },
    move: { scrollbars: true, drag: true, wheel: false },
    grid: { spacing: 32, length: 2, colour: '#d6def5', snap: false },
  });
  editor.ws = ws;
  const saved = state.programs[li];
  try {
    if (saved) Blockly.serialization.workspaces.load(saved, ws);
  } catch (e) { console.warn('programa guardado inválido', e); ws.clear(); }
  if (!ws.getTopBlocks(false).some((b) => b.type === 'mbot_start')) {
    const b = ws.newBlock('mbot_start');
    b.initSvg(); b.render(); b.moveBy(40, 40);
  }
  ws.getTopBlocks(false).forEach((b) => { if (b.type === 'mbot_start') b.setDeletable(false); });
  ws.addChangeListener(Blockly.Events.disableOrphans);
  ws.registerButtonCallback('CREATE_VARIABLE', (b) => Blockly.Variables.createVariableButtonHandler(b.getTargetWorkspace()));
  let lastScale = ws.scale;
  ws.addChangeListener((e) => {
    // al crear/borrar variables o cambiar el zoom, rehacer la pestaña actual
    if ((editor.tab === 'var' && (e.type === Blockly.Events.VAR_CREATE || e.type === Blockly.Events.VAR_DELETE || e.type === Blockly.Events.VAR_RENAME))
      || (e.type === Blockly.Events.VIEWPORT_CHANGE && ws.scale !== lastScale)) {
      lastScale = ws.scale;
      showTab(editor.tab);
    }
  });
  renderTabs();
  showTab(editor.tab);
  ws.addChangeListener((e) => {
    if (e.isUiEvent) return;
    state.programs[li] = Blockly.serialization.workspaces.save(ws);
    save();
  });
  setTimeout(() => { Blockly.svgResize(ws); $('#intro').showModal(); }, 0);
}

// ---------------------------------------------------------------------------
// Pestañas de la paleta
const TAB_BAR_H = 50;
function renderTabs() {
  const bar = $('#tabs');
  bar.innerHTML = '';
  bar.hidden = editor.cats.length < 2;
  editor.cats.forEach((c) => {
    const b = document.createElement('button');
    b.className = 'tab';
    b.dataset.cat = c.id;
    b.textContent = c.icon;
    b.style.setProperty('--c', c.colour);
    b.onclick = () => showTab(c.id);
    bar.appendChild(b);
  });
}
function showTab(id) {
  const ws = editor.ws;
  editor.tab = id;
  const cat = editor.cats.find((c) => c.id === id);
  const tabs = editor.cats.length > 1;
  ws.updateToolbox(RoboBlocks.flyoutFor(editor.types, id, ws, tabs ? (TAB_BAR_H + 4) / ws.scale : 0));
  document.querySelectorAll('#tabs .tab').forEach((b) => b.classList.toggle('active', b.dataset.cat === id));
  // color suave de la pestaña activa como fondo de la paleta
  $('.ed-main').style.setProperty('--flyout-bg', tabs ? tint(cat.colour, 0.82) : '#e4ebff');
  const w = ws.getFlyout() ? ws.getFlyout().getWidth() : 0;
  $('#tabs').style.width = Math.max(w, editor.cats.length * 46 + 12) + 'px';
}
function tint(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v) => Math.round(v + (255 - v) * k);
  return `rgb(${ch(n >> 16)}, ${ch((n >> 8) & 255)}, ${ch(n & 255)})`;
}

function catOrder(t) {
  return ['move', 'look', 'sound', 'control', 'sense', 'math'].indexOf(RoboBlocks.catOf(t));
}

// Barra de retos: un reto cada vez, con flechas para cambiar.
function renderChallenges() {
  const li = editor.li, l = LEVELS[li], n = l.challenges.length;
  const bar = document.querySelector('.ch-bar');
  bar.classList.toggle('free', !n);
  if (!n) { $('#ch-num').textContent = '✨'; $('#ch-text').textContent = 'Sin retos: ¡inventa tu propio programa!'; return; }
  const ci = editor.ci, c = l.challenges[ci], done = isDone(li, ci);
  $('#ch-num').textContent = `Reto ${ci + 1}/${n}`;
  $('#ch-text').textContent = c.text;
  $('#ch-star').textContent = done ? '⭐' : '☆';
  $('#ch-star').classList.toggle('done', done);
  bar.classList.toggle('done', done);
  $('#ch-prev').disabled = ci === 0;
  $('#ch-next').disabled = ci === n - 1;
}
$('#ch-prev').onclick = () => { if (editor.ci > 0) { editor.ci--; renderChallenges(); } };
$('#ch-next').onclick = () => { if (editor.ci < LEVELS[editor.li].challenges.length - 1) { editor.ci++; renderChallenges(); } };
$('#ch-hint').onclick = () => toast('💡 ' + LEVELS[editor.li].challenges[editor.ci].hint, 6000);
$('#ch-star').onclick = () => {
  const li = editor.li, ci = editor.ci, done = isDone(li, ci), was = levelComplete(li);
  state.done[`${li}-${ci}`] = !done; save();
  renderChallenges();
  if (done) return;
  confetti();
  if (!was && levelComplete(li) && LEVELS[li + 1]) {
    toast(`🎉 ¡Fase superada! Se ha abierto la fase ${li + 2}: ${LEVELS[li + 1].title}`, 5000);
  } else {
    // pasa solo al siguiente reto pendiente
    const next = LEVELS[li].challenges.findIndex((_, i) => !isDone(li, i));
    if (next >= 0) setTimeout(() => { editor.ci = next; renderChallenges(); }, 900);
  }
};

// ---------------------------------------------------------------------------
// Panel del simulador. Al abrirlo desplaza el área de trabajo para que el
// programa quede a la derecha del panel; al cerrarlo lo devuelve a su sitio.
let simShift = 0;
function openSim() {
  if (document.body.classList.contains('sim-open')) return;
  document.body.classList.add('sim-open');
  const ws = editor.ws;
  if (!ws) return;
  const panelRight = $('#sim-panel').offsetWidth + $('.ed-main').getBoundingClientRect().left;
  const codeLeft = ws.getCanvas().getBoundingClientRect().left;
  simShift = Math.max(0, panelRight + 24 - codeLeft);
  if (simShift) ws.scroll(ws.scrollX + simShift, ws.scrollY);
}
function closeSim(skipScroll) {
  if (!document.body.classList.contains('sim-open')) return;
  document.body.classList.remove('sim-open');
  if (!skipScroll && simShift && editor.ws) editor.ws.scroll(editor.ws.scrollX - simShift, editor.ws.scrollY);
  simShift = 0;
}
$('#btn-sim').onclick = () => (document.body.classList.contains('sim-open') ? closeSim() : openSim());
$('#sim-close').onclick = () => closeSim();
$('#intro-ok').onclick = () => $('#intro').close();

// ---------------------------------------------------------------------------
// Ajustes
function openSettings() {
  $('#set-quarter').value = state.quarterMs;
  $('#set-unlock').checked = state.unlockAll;
  $('#settings').showModal();
}
$('#set-quarter').oninput = (e) => { state.quarterMs = Number(e.target.value) || 550; $('#set-quarter-val').textContent = state.quarterMs + ' ms'; if (robot) robot.quarterMs = state.quarterMs; save(); };
$('#set-test-turn').onclick = async () => {
  const r = target();
  await r.motors(Robots.TURN_SPEED, Robots.TURN_SPEED);
  await new Promise((res) => setTimeout(res, r.quarterTurnMs()));
  await r.motors(0, 0);
};
$('#set-unlock').onchange = (e) => { state.unlockAll = e.target.checked; save(); renderHome(); };
$('#set-reset').onclick = () => {
  if ($('#set-reset').dataset.armed) {
    state.done = {}; state.programs = {}; save(); renderHome();
    $('#set-reset').textContent = 'Borrar progreso'; delete $('#set-reset').dataset.armed;
    toast('Progreso borrado');
  } else { $('#set-reset').dataset.armed = 1; $('#set-reset').textContent = '¿Seguro? Pulsa otra vez'; }
};
$('#set-any').onclick = () => { $('#settings').close(); connect(true); };
$('#set-close').onclick = () => $('#settings').close();
$('#set-quarter-val').textContent = state.quarterMs + ' ms';

// Botones principales
$('#btn-run').onclick = run;
$('#btn-stop').onclick = stop;
$('#btn-back').onclick = () => { stop(); if (updateReady && !robot) location.reload(); else renderHome(); };
$('#btn-connect').onclick = () => connect(false);
$('#btn-connect-home').onclick = () => connect(false);
document.querySelectorAll('.btn-settings').forEach((b) => (b.onclick = openSettings));
const pressBtn = $('#sim-button');
pressBtn.onpointerdown = () => { sim.buttonDown = true; pressBtn.classList.add('down'); };
pressBtn.onpointerup = pressBtn.onpointerleave = () => { sim.buttonDown = false; pressBtn.classList.remove('down'); };
$('#sim-light').onclick = () => { sim.lightOn = !sim.lightOn; $('#sim-light').textContent = sim.lightOn ? '☀️ Es de día' : '🌙 Es de noche'; };
window.addEventListener('resize', () => editor.ws && Blockly.svgResize(editor.ws));

// En tabletas: pantalla completa y bloqueo en horizontal al primer toque
// (Chrome Android solo permite bloquear la orientación en pantalla completa).
if (matchMedia('(pointer: coarse)').matches) {
  const goFull = async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await screen.orientation.lock('landscape');
    } catch (e) { /* no soportado: queda el aviso de girar */ }
  };
  document.addEventListener('pointerup', goFull);
}

RoboBlocks.computeCommonWidth();
setConnected(null);
renderHome();

// Versión publicada: funciona sin internet (sw.js) y se actualiza sola. Cuando llega una
// versión nueva se recarga, pero solo estando en el mapa, para no cortar el Bluetooth.
// En local (localhost) no se usa, para ver los cambios al momento mientras desarrollamos.
let updateReady = false;
if ('serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(location.hostname)) {
  const hadVersion = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadVersion) return;
    if (!$('#home').hidden && !robot) location.reload();
    else updateReady = true;
  });
  navigator.serviceWorker.register('sw.js').then((r) => r.update());
}

// Para pruebas desde la consola
window.__app = { state, sim, run, stop, openLevel, generateCode: () => generateCode(editor.ws), editor };
