// Pantalla grande: la sala en directo, el QR y los controles del administrador.
// Además hace de "servidor" de la partida para los móviles.
const $ = (id) => document.getElementById(id);
const view = Room.createView($('room'));

let S = null;
let revealStart = 0;
let prevPhase = null;
let clockOffset = 0;
const sprites = new Map();

let prevCount = 0;
Game.onState((s) => {
  if (s.phase === 'reveal' && prevPhase !== 'reveal') {
    revealStart = performance.now();
    setTimeout(() => Sfx.open(), 300);
    if (s.lastRound?.fell.length) Sfx.fall(1.0);
    if (s.lastRound?.correctCount) setTimeout(() => Sfx.win(), 2300);
  }
  if (s.players.length > prevCount && s.phase === 'lobby') Sfx.pop();
  prevCount = s.players.length;
  prevPhase = s.phase;
  S = s;
  renderUi();
});

// ---------- Interfaz HTML ----------
function renderUi() {
  $('nPlayers').textContent = S.players.length;
  renderBoard();

  const inGame = S.phase !== 'lobby';
  $('qnum').textContent = inGame && S.question ? `PREGUNTA ${S.questionIndex + 1} / ${S.totalQuestions}` : '';
  $('question').textContent = S.question && S.phase !== 'finished'
    ? S.question.text
    : S.phase === 'finished' ? 'FIN DE LA PARTIDA' : 'Escanea el QR para entrar';
  $('joinBox').classList.toggle('hidden', inGame && S.phase !== 'finished');

  const opts = $('options');
  opts.classList.toggle('hidden', !S.question || S.phase === 'finished');
  if (S.question) {
    opts.innerHTML = '';
    for (const k of ['A', 'B', 'C', 'D']) {
      const d = document.createElement('div');
      d.innerHTML = `<b>${k}</b>`;
      d.append(S.question.options[k]);
      if (S.correct === k) d.className = 'correct';
      opts.append(d);
    }
  }

  const next = $('btnNext');
  next.textContent = S.phase === 'lobby' ? 'EMPEZAR' : 'SIGUIENTE PREGUNTA';
  next.disabled = !['lobby', 'results'].includes(S.phase) || (S.phase === 'lobby' && !S.players.length);
  next.classList.toggle('hidden', S.phase === 'finished');
  $('btnSkip').classList.toggle('hidden', S.phase !== 'question');
}

const ranking = () => [...S.players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

// Clasificación siempre visible para el administrador.
function renderBoard() {
  const gained = S.lastRound?.gained || {};
  $('boardList').innerHTML = ranking().map((p, i) =>
    `<li><span>${i + 1}. ${esc(p.name)}</span>${gained[p.id] && S.phase !== 'question' ? `<em>+${gained[p.id]}</em>` : ''}<b>${p.score}</b></li>`
  ).join('') || '<li><span>Sin jugadores</span></li>';
}

function bannerText() {
  if (!S) return '';
  const t = performance.now() - revealStart;
  if (S.phase === 'lobby') return S.players.length ? '' : 'Esperando jugadores…';
  if (S.phase === 'reveal' && t > 2200 || S.phase === 'results') {
    const ans = `Respuesta correcta: ${S.correct} — ${S.question.options[S.correct]}`;
    const n = S.lastRound?.correctCount || 0;
    return `${ans}<br><br>${n ? `${n} ${n === 1 ? 'acierto' : 'aciertos'} · +${S.lastRound.points} puntos` : 'Nadie ha acertado'}`;
  }
  if (S.phase === 'finished') {
    const r = ranking();
    if (!r.length) return 'Fin de la partida';
    const top = r.filter((p) => p.score === r[0].score);
    const head = top.length === 1 ? '🏆 ¡GANADOR/A!' : '🏆 ¡EMPATE!';
    const list = r.slice(0, 5).map((p, i) => `${i + 1}. ${esc(p.name)} — ${p.score}`).join('<br>');
    return `${head}<br>${top.map((p) => esc(p.name)).join(', ')}<div class="rank">${list}</div>`;
  }
  return '';
}

function esc(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- Controles ----------
// El navegador solo deja sonar el audio después de un toque o una tecla.
addEventListener('pointerdown', () => Sfx.unlock(), { once: true });
addEventListener('keydown', () => Sfx.unlock(), { once: true });
const soundBtn = $('sound');
const paintSound = () => (soundBtn.textContent = Sfx.muted ? '🔇' : '🔊');
soundBtn.onclick = () => {
  Sfx.toggle();
  paintSound();
};
paintSound();

const act = (a) => Game.action(a);
$('btnNext').onclick = () => act('next');
$('btnSkip').onclick = () => act('skip');
$('btnReset').onclick = () => confirm('¿Reiniciar la partida? Se ponen a cero los puntos.') && act('reset');
$('btnKick').onclick = () => confirm('¿Vaciar la sala? Se expulsa a todos los jugadores.') && act('kickAll');
addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !$('admin').classList.contains('hidden') && !$('btnNext').disabled) {
    e.preventDefault();
    act('next');
  }
});

// ---------- Bucle de dibujo ----------
function drawHud() {
  const cd = $('countdown');
  const left = S?.phase === 'question' ? Math.max(0, Math.ceil((S.deadline - (Date.now() + clockOffset)) / 1000)) : null;
  Sfx.countdown(S?.phase, left);
  if (S?.phase === 'question') {
    cd.textContent = left;
    cd.classList.toggle('hurry', left <= 3);
  } else {
    cd.textContent = '';
    cd.classList.remove('hurry');
  }
  const b = bannerText();
  const el = $('banner');
  if (el.innerHTML !== b) el.innerHTML = b;
  el.classList.toggle('hidden', !b);
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (S) {
    for (const sp of sprites.values()) sp.seen = false;
    for (const p of Game.players().values()) Room.track(sprites, { ...p, connected: p.connected }, dt);
    for (const [id, sp] of sprites) if (!sp.seen) sprites.delete(id);
    view.draw(now, S, sprites, revealStart);
    drawHud();
  }
  requestAnimationFrame(loop);
}
addEventListener('resize', view.resize);
view.resize();
document.fonts?.ready.then(view.resize);
requestAnimationFrame(loop);

// ---------- Red: esta pantalla hace de servidor para los móviles ----------
const ROOM_KEY = 'sala.room';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newRoomCode = () => Array.from({ length: 5 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
let client = null;
let ROOM = null;
const clients = new Map(); // cid del móvil -> { playerId, lastSeen, gone }

function publish(t, msg) {
  if (client?.connected) client.publish(t, Net.encode(msg), { qos: 0 });
}
const toAll = (msg) => publish(Net.topic(ROOM, 'h'), msg);
const toOne = (cid, msg) => publish(Net.topic(ROOM, 'p', cid), msg);

Game.onState((s) => toAll({ t: 'state', s }));

// Posiciones en directo, 10 veces por segundo.
setInterval(() => {
  const a = Game.takePositions();
  if (a) toAll({ t: 'pos', a });
}, 100);

// Quien deja de dar señales durante 12 s se marca como desconectado.
setInterval(() => {
  const now = Date.now();
  for (const c of clients.values()) {
    if (!c.gone && c.playerId && now - c.lastSeen > 12000) {
      c.gone = true;
      Game.disconnected(c.playerId);
    }
  }
}, 3000);

function onPlayerMessage(msg) {
  if (!msg || typeof msg.cid !== 'string') return;
  let c = clients.get(msg.cid);
  if (!c) clients.set(msg.cid, (c = { playerId: null, lastSeen: 0, gone: false }));
  c.lastSeen = Date.now();
  if (c.gone && c.playerId && msg.t !== 'bye') {
    c.gone = false;
    Game.seen(c.playerId);
  }
  switch (msg.t) {
    case 'hello':
      toOne(msg.cid, { t: 'state', s: Game.publicState() });
      break;
    case 'join': {
      const res = Game.join(msg.name, msg.playerId);
      if (res.id) c.playerId = res.id;
      toOne(msg.cid, { t: 'joined', ...res });
      toOne(msg.cid, { t: 'state', s: Game.publicState() });
      break;
    }
    case 'skin':
      if (c.playerId) Game.nextSkin(c.playerId);
      break;
    case 'pos':
      if (c.playerId) Game.setPos(c.playerId, msg.x, msg.y, msg.m, msg.tp);
      break;
    case 'bye':
      if (c.playerId && !c.gone) {
        c.gone = true;
        Game.disconnected(c.playerId);
      }
      break;
  }
}

function showLink(code, brokerIdx) {
  const url = new URL(`play.html?sala=${code}${Net.linkParams(brokerIdx)}`, location.href).href;
  drawQr(url);
  $('joinUrl').innerHTML = `Sala <b>${code}</b><br>`;
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.textContent = url;
  $('joinUrl').append(a);
  Game.setJoinUrl(url);
}

function openRoom(code, brokerIdx = 0) {
  ROOM = code;
  localStorage.setItem(ROOM_KEY, code);
  $('joinUrl').textContent = 'Abriendo la sala…';
  const c = (client = Net.connect(Net.brokerUrl(brokerIdx), `lasala_h_${Net.randomId()}`));
  let everConnected = false;
  // Si este servidor de mensajes no responde, probamos el siguiente.
  const fallback = setTimeout(() => {
    if (everConnected || Net.brokerCount < 2) return;
    c.end(true);
    openRoom(code, brokerIdx + 1);
  }, 10000);
  c.on('connect', () => {
    clearTimeout(fallback);
    if (!everConnected) showLink(code, brokerIdx);
    everConnected = true;
    c.subscribe(Net.topic(code, 'u'), { qos: 0 });
    toAll({ t: 'state', s: Game.publicState() });
  });
  c.on('reconnect', () => everConnected && ($('joinUrl').firstChild.textContent = 'Reconectando… '));
  c.on('message', (_t, buf) => onPlayerMessage(Net.decode(buf)));
}

let qrUrl = '';
function paintQr(c, url, cell) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount(), m = 2;
  c.width = c.height = (n + m * 2) * cell;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#1e3a5f';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) g.fillRect((k + m) * cell, (r + m) * cell, cell, cell);
}
function drawQr(url) {
  qrUrl = url;
  paintQr($('qr'), url, 8);
}

function setQrBig(on) {
  if (on && !qrUrl) return;
  if (on) paintQr($('qrBig'), qrUrl, 16);
  $('qrOverlay').classList.toggle('hidden', !on);
}
$('btnQrBig').onclick = () => setQrBig(true);
$('btnQrSmall').onclick = () => setQrBig(false);
document.addEventListener('keydown', e => { if (e.key === 'Escape') setQrBig(false); });

Game.load('questions.json').then(() => {
  S = Game.publicState();
  renderUi();
  openRoom((new URLSearchParams(location.search).get('sala') || localStorage.getItem(ROOM_KEY) || newRoomCode()).toUpperCase());
});
