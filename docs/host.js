// Pantalla grande: la sala en directo, el QR y los controles del administrador.
// Además hace de "servidor" de la partida para los móviles.
const $ = (id) => document.getElementById(id);
const view = Room.createView($('room'));

let S = null;
let revealStart = 0;
let prevPhase = null;
let clockOffset = 0;
const sprites = new Map();

Game.onState((s) => {
  if (s.phase === 'reveal' && prevPhase !== 'reveal') revealStart = performance.now();
  prevPhase = s.phase;
  S = s;
  renderUi();
});

// ---------- Interfaz HTML ----------
function renderUi() {
  const alive = S.players.filter((p) => p.alive).length;
  $('nPlayers').textContent = S.players.length;
  $('nAlive').textContent = S.phase === 'lobby' ? S.players.length : alive;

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

function bannerText() {
  if (!S) return '';
  const t = performance.now() - revealStart;
  if (S.phase === 'lobby') return S.players.length ? '' : 'Esperando jugadores…';
  if (S.phase === 'reveal' && t > 2200 || S.phase === 'results') {
    const ans = `Respuesta correcta: ${S.correct} — ${S.question.options[S.correct]}`;
    if (S.lastRound?.spared) return `${ans}<br><br>¡Nadie acertó! Esta vez se salva todo el mundo.`;
    const n = S.lastRound?.eliminated.length || 0;
    const left = S.players.filter((p) => p.alive).length;
    return `${ans}<br><br>${n ? `${n} al foso` : '¡Nadie ha caído!'} · ${left} en pie`;
  }
  if (S.phase === 'finished') {
    const winners = S.players.filter((p) => p.alive);
    if (!winners.length) return 'Nadie ha sobrevivido…';
    return `${winners.length === 1 ? '¡GANADOR!' : '¡GANADORES!'}<br><br>${winners.map((p) => esc(p.name)).join(', ')}`;
  }
  return '';
}

function esc(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- Controles ----------
const act = (a) => Game.action(a);
$('btnNext').onclick = () => act('next');
$('btnSkip').onclick = () => act('skip');
$('btnReset').onclick = () => confirm('¿Reiniciar la partida? Todos vuelven a estar en pie.') && act('reset');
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
  if (S?.phase === 'question') {
    const left = Math.max(0, Math.ceil((S.deadline - (Date.now() + clockOffset)) / 1000));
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
const peerId = (code) => `lasala-v1-${code}`;
const conns = new Set();

Game.onState((s) => {
  for (const c of conns) if (c.open) c.send({ t: 'state', s });
});

// Posiciones en directo, unas 15 veces por segundo.
setInterval(() => {
  const a = Game.takePositions();
  if (a) for (const c of conns) if (c.open) c.send({ t: 'pos', a });
}, 66);

function drawQr(url) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount(), m = 2, cell = 8;
  const c = $('qr');
  c.width = c.height = (n + m * 2) * cell;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#1e3a5f';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) g.fillRect((k + m) * cell, (r + m) * cell, cell, cell);
}

function openRoom(code) {
  $('joinUrl').textContent = 'Abriendo la sala…';
  const peer = new Peer(peerId(code), peerOptions());
  peer.on('open', () => {
    localStorage.setItem(ROOM_KEY, code);
    const url = new URL(`play.html?sala=${code}${peerQuery()}`, location.href).href;
    drawQr(url);
    $('joinUrl').innerHTML = `Sala <b>${code}</b><br>`;
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.textContent = url;
    $('joinUrl').append(a);
    Game.setJoinUrl(url);
  });
  peer.on('error', (err) => {
    if (err.type === 'unavailable-id') {
      // Ese código lo tiene otra pestaña abierta (o aún no se ha liberado): usamos otro.
      peer.destroy();
      openRoom(newRoomCode());
    } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) {
      $('joinUrl').textContent = 'Sin conexión con el servidor de salas. Reintentando…';
      peer.destroy();
      setTimeout(() => openRoom(code), 3000);
    } else {
      console.warn('PeerJS:', err.type, err);
    }
  });
  peer.on('disconnected', () => setTimeout(() => !peer.destroyed && peer.reconnect(), 2000));
  peer.on('connection', (conn) => {
    let playerId = null;
    conns.add(conn);
    conn.on('open', () => conn.send({ t: 'state', s: Game.publicState() }));
    conn.on('data', (msg) => {
      if (msg?.t === 'join') {
        const res = Game.join(msg.name, msg.playerId);
        if (res.id) playerId = res.id;
        conn.send({ t: 'joined', ...res });
        conn.send({ t: 'state', s: Game.publicState() });
      } else if (msg?.t === 'pos' && playerId) {
        Game.setPos(playerId, msg.x, msg.y, msg.m, msg.tp);
      }
    });
    const gone = () => {
      if (!conns.delete(conn)) return;
      // Solo se marca como desconectado si no ha vuelto por otra conexión.
      if (playerId && ![...conns].some((c) => c.playerId === playerId)) Game.disconnected(playerId);
    };
    conn.on('close', gone);
    conn.on('error', gone);
    Object.defineProperty(conn, 'playerId', { get: () => playerId });
  });
}

Game.load('questions.json').then(() => {
  S = Game.publicState();
  renderUi();
  openRoom(new URLSearchParams(location.search).get('sala') || localStorage.getItem(ROOM_KEY) || newRoomCode());
});
