// Vista del jugador en el móvil: la sala en directo y un joystick para mover tu avatar.
const $ = (id) => document.getElementById(id);
const KEY_ID = 'sala.playerId', KEY_NAME = 'sala.name';

let myId = localStorage.getItem(KEY_ID);
let joined = false;
let S = null;
let clockOffset = 0;
let revealStart = 0;
let prevPhase = null;
let revealMsgShown = false;
const positions = new Map(); // id -> { x, y, m } (lo último recibido de la sala)
const sprites = new Map();
const me = { x: 0, y: 0, tp: -1, moving: false }; // nuestra posición, calculada aquí

// ---------- Conexión con la pantalla principal (PeerJS) ----------
const ROOM = (new URLSearchParams(location.search).get('sala') || '').toUpperCase();
let peer = null, conn = null, retryTimer = null;

function status(text) {
  $('conn').classList.toggle('hidden', !text);
  $('conn').textContent = text || '';
}

function send(msg) {
  if (conn?.open) conn.send(msg);
}

function scheduleRetry() {
  clearTimeout(retryTimer);
  retryTimer = setTimeout(connect, 2000);
}

function connect() {
  clearTimeout(retryTimer);
  if (!peer || peer.destroyed) {
    peer = new Peer(peerOptions());
    peer.on('open', connect);
    peer.on('error', (err) => {
      if (err.type === 'peer-unavailable') status('No encuentro la sala. ¿Está abierta la pantalla principal? Reintentando…');
      else status('Problema de conexión. Reintentando…');
      scheduleRetry();
    });
    peer.on('disconnected', () => !peer.destroyed && peer.reconnect());
    return;
  }
  if (!peer.open) return;
  if (conn) conn.close();
  status(S ? 'Reconectando…' : 'Conectando con la sala…');
  const c = (conn = peer.connect(`lasala-v1-${ROOM}`, { reliable: true }));
  const giveUp = setTimeout(() => !c.open && scheduleRetry(), 8000);
  c.on('open', () => {
    clearTimeout(giveUp);
    status('');
    joined = false; // hasta que la sala confirme quiénes somos
    const name = localStorage.getItem(KEY_NAME);
    if (myId && name) join(name);
    else showForm();
  });
  c.on('data', onMessage);
  c.on('close', () => c === conn && (status('Conexión perdida. Reconectando…'), scheduleRetry()));
  c.on('error', () => c === conn && scheduleRetry());
}

function onMessage(msg) {
  if (msg?.t === 'state') onState(msg.s);
  else if (msg?.t === 'pos') {
    for (const [id, x, y, m] of msg.a) positions.set(id, { x, y, m });
  } else if (msg?.t === 'joined') {
    if (msg.error) {
      $('err').textContent = msg.error;
      return showForm();
    }
    myId = msg.id;
    joined = true;
    localStorage.setItem(KEY_ID, myId);
    render();
  }
}

// Al volver a la app tras bloquear el móvil, la conexión suele haberse cortado.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !conn?.open) connect();
});

function join(name) {
  send({ t: 'join', name, playerId: myId });
}

function showForm() {
  joined = false;
  $('joinScreen').classList.remove('hidden');
  $('joinForm').classList.remove('hidden');
  $('gameScreen').classList.add('hidden');
  $('name').value = localStorage.getItem(KEY_NAME) || '';
}

$('joinForm').onsubmit = (e) => {
  e.preventDefault();
  const name = $('name').value.trim();
  if (!name) return;
  localStorage.setItem(KEY_NAME, name);
  myId = null;
  join(name);
};

function onState(s) {
  clockOffset = s.now - Date.now();
  if (s.phase === 'reveal' && prevPhase !== 'reveal') {
    revealStart = performance.now();
    revealMsgShown = false;
  }
  prevPhase = s.phase;
  S = s;
  for (const p of s.players) positions.set(p.id, { x: p.x, y: p.y, m: p.m });
  if (joined && !s.players.some((p) => p.id === myId)) {
    // Nos han sacado de la sala (sala vaciada): volver a pedir nombre.
    localStorage.removeItem(KEY_ID);
    myId = null;
    return showForm();
  }
  render();
}

const mine = () => S?.players.find((p) => p.id === myId);
const canMove = (p) => p && p.alive && ['lobby', 'question'].includes(S.phase);

// ---------- Interfaz ----------
let drawnSeed = null;
function render() {
  const p = mine();
  if (!joined || !p) return;
  const wasHidden = $('gameScreen').classList.contains('hidden');
  $('joinScreen').classList.add('hidden');
  $('gameScreen').classList.remove('hidden');

  // La sala manda nuestra posición cuando nos recoloca (al empezar cada pregunta).
  if (p.tp !== me.tp) Object.assign(me, { x: p.x, y: p.y, tp: p.tp });

  if (drawnSeed !== p.seed) {
    const c = $('me').getContext('2d');
    c.clearRect(0, 0, 30, 36);
    Avatar.draw(c, p.seed, 0, 0, 3);
    drawnSeed = p.seed;
  }
  $('myName').textContent = p.name;
  $('myStatus').textContent = p.alive ? 'En pie' : 'Eliminado · espectador';

  const showQ = S.question && ['question', 'reveal', 'results'].includes(S.phase);
  $('qcard').classList.toggle('hidden', !showQ);
  if (showQ) {
    $('q').textContent = S.question.text;
    const box = $('opts');
    box.innerHTML = '';
    for (const k of ['A', 'B', 'C', 'D']) {
      const d = document.createElement('div');
      d.innerHTML = `<b>${k}</b> `;
      d.append(S.question.options[k]);
      if (S.correct === k) d.className = 'correct';
      box.append(d);
    }
  }
  const m = messageFor(p);
  $('msg').classList.toggle('hidden', !m);
  $('msg').innerHTML = m;
  $('hint').classList.toggle('hidden', !canMove(p) || hintDone);
  if (wasHidden || showQ) view.resize(); // el tamaño de la sala depende de lo que hay encima
}

function messageFor(p) {
  const round = S.lastRound;
  switch (S.phase) {
    case 'lobby':
      return 'Esperando a que empiece la partida…';
    case 'question':
      return p.alive ? '' : 'Estás fuera: sigue mirando.';
    case 'reveal':
      if (performance.now() - revealStart < 1800) return '';
    // fallthrough
    case 'results':
      if (round?.eliminated.includes(p.id)) return '💀 ¡Al foso! Has quedado eliminado.';
      if (!p.alive) return 'Estás fuera: sigue mirando.';
      if (round?.spared) return 'Nadie acertó… ¡te salvas por esta vez!';
      return '✔ ¡Correcto! Sigues en pie.';
    case 'finished':
      return p.alive ? '🏆 ¡Has sobrevivido hasta el final!' : 'Fin de la partida. ¡Gracias por jugar!';
    default:
      return '';
  }
}

// ---------- Joystick (aparece donde pongas el dedo) ----------
const input = { x: 0, y: 0 };
let hintDone = false;
const joy = { id: null, ox: 0, oy: 0 };
const JOY_R = 48;
const stage = $('stage');

stage.addEventListener('pointerdown', (e) => {
  if (joy.id !== null) return;
  joy.id = e.pointerId;
  stage.setPointerCapture(e.pointerId);
  const r = stage.getBoundingClientRect();
  joy.ox = e.clientX - r.left;
  joy.oy = e.clientY - r.top;
  $('joy').style.left = `${joy.ox}px`;
  $('joy').style.top = `${joy.oy}px`;
  $('knob').style.transform = 'translate(-50%, -50%)';
  $('joy').classList.remove('hidden');
  hintDone = true;
  $('hint').classList.add('hidden');
});
stage.addEventListener('pointermove', (e) => {
  if (e.pointerId !== joy.id) return;
  const r = stage.getBoundingClientRect();
  let dx = e.clientX - r.left - joy.ox, dy = e.clientY - r.top - joy.oy;
  const d = Math.hypot(dx, dy);
  if (d > JOY_R) {
    dx = (dx / d) * JOY_R;
    dy = (dy / d) * JOY_R;
  }
  $('knob').style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  const k = d < 6 ? 0 : 1 / JOY_R;
  input.x = dx * k;
  input.y = dy * k;
});
const endJoy = (e) => {
  if (e.pointerId !== joy.id) return;
  joy.id = null;
  input.x = input.y = 0;
  $('joy').classList.add('hidden');
};
stage.addEventListener('pointerup', endJoy);
stage.addEventListener('pointercancel', endJoy);

// Teclado (para probar desde el ordenador): flechas o WASD.
const keys = new Set();
addEventListener('keydown', (e) => keys.add(e.key.toLowerCase()));
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
function keyboardInput() {
  const kx = (keys.has('arrowright') || keys.has('d')) - (keys.has('arrowleft') || keys.has('a'));
  const ky = (keys.has('arrowdown') || keys.has('s')) - (keys.has('arrowup') || keys.has('w'));
  const d = Math.hypot(kx, ky) || 1;
  return [kx / d, ky / d];
}

// ---------- Bucle: mover, enviar y dibujar ----------
const view = Room.createView($('room'));
addEventListener('resize', () => view.resize());
document.fonts?.ready.then(() => view.resize());

const H_VIEW = Room.H; // en vertical se ve la sala de arriba abajo
let last = performance.now(), lastSent = 0, sentKey = '';
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const p = joined && mine();
  if (p && S) {
    let [ix, iy] = keyboardInput();
    if (!ix && !iy) [ix, iy] = [input.x, input.y];
    me.moving = canMove(p) && (ix !== 0 || iy !== 0);
    if (me.moving) {
      [me.x, me.y] = Room.clampFeet(me.x + ix * Room.SPEED * dt, me.y + iy * Room.SPEED * dt);
    }
    const key = `${me.x.toFixed(1)},${me.y.toFixed(1)},${me.moving}`;
    if (canMove(p) && key !== sentKey && now - lastSent > 66) {
      send({ t: 'pos', x: me.x, y: me.y, m: me.moving, tp: me.tp });
      sentKey = key;
      lastSent = now;
    }

    for (const sp of sprites.values()) sp.seen = false;
    for (const pl of S.players) {
      if (pl.id === myId) {
        const sp = Room.track(sprites, { ...pl, x: me.x, y: me.y, tp: me.tp }, dt);
        Object.assign(sp, { x: me.x, y: me.y, moving: me.moving });
      } else {
        const pos = positions.get(pl.id) || pl;
        Room.track(sprites, { ...pl, x: pos.x, y: pos.y, m: pos.m }, dt);
      }
    }
    for (const [id, sp] of sprites) if (!sp.seen) sprites.delete(id);

    // Cámara: sigue a tu avatar; si estás eliminado, ves la sala entera.
    const camera = p.alive || S.phase === 'reveal' ? { x: me.x, y: me.y - 6, w: 150, h: H_VIEW } : null;
    view.draw(now, S, sprites, revealStart, { camera, meId: myId });

    $('timer').textContent = S.phase === 'question'
      ? Math.max(0, Math.ceil((S.deadline - (Date.now() + clockOffset)) / 1000))
      : '';
    if (S.phase === 'reveal' && !revealMsgShown && now - revealStart > 1800) {
      revealMsgShown = true;
      render(); // muestra el resultado cuando ya se ha abierto el suelo
    }
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

if (ROOM) connect();
else status('Escanea el código QR de la pantalla para entrar en una sala.');
