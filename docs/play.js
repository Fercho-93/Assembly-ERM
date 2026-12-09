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

// ---------- Conexión con la pantalla principal (servidor de mensajes MQTT) ----------
const ROOM = (new URLSearchParams(location.search).get('sala') || '').toUpperCase();
const CID = Net.randomId(); // identifica esta pestaña ante la pantalla principal
let client = null;
let introduced = false; // ya nos hemos presentado a la sala en esta conexión
let helloTimer = null;

function status(text) {
  $('conn').classList.toggle('hidden', !text);
  $('conn').textContent = text || '';
}

function send(msg) {
  if (client?.connected) client.publish(Net.topic(ROOM, 'u'), Net.encode({ ...msg, cid: CID }), { qos: 0 });
}

function connect() {
  status('Conectando con la sala…');
  client = Net.connect(Net.brokerUrl(Net.brokerIndex()), `lasala_p_${CID}`, {
    will: { topic: Net.topic(ROOM, 'u'), payload: Net.encode({ t: 'bye', cid: CID }), qos: 0, retain: false },
  });
  client.on('connect', () => {
    introduced = false;
    client.subscribe([Net.topic(ROOM, 'h'), Net.topic(ROOM, 'p', CID)], { qos: 0 });
    // Saludamos hasta que la pantalla principal conteste con el estado de la partida.
    let tries = 0;
    const hello = () => {
      if (introduced) return;
      send({ t: 'hello' });
      if (++tries > 2) status('No encuentro la sala. ¿Está abierta la pantalla principal? Reintentando…');
      helloTimer = setTimeout(hello, 2500);
    };
    clearTimeout(helloTimer);
    hello();
  });
  client.on('reconnect', () => status(S ? 'Reconectando…' : 'Conectando con la sala…'));
  client.on('offline', () => status('Sin conexión. Reintentando…'));
  client.on('message', (_t, buf) => onMessage(Net.decode(buf)));
}

// La primera vez que la sala nos responde en esta conexión: volver a entrar o pedir nombre.
function introduce() {
  if (introduced) return;
  introduced = true;
  clearTimeout(helloTimer);
  status('');
  const name = localStorage.getItem(KEY_NAME);
  if (myId && name) {
    joined = false; // hasta que la sala confirme quiénes somos
    join(name);
  } else if (!joined) showForm();
}

// Señal de vida para que la pantalla sepa que seguimos aquí.
setInterval(() => introduced && send({ t: 'ping' }), 4000);

function onMessage(msg) {
  if (msg?.t === 'state') {
    if (S && msg.s.session !== S.session) introduced = false; // la pantalla se ha recargado
    introduce(); // antes que onState: si la sala se reinició, no confundirlo con una expulsión
    onState(msg.s);
  }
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
  if (document.visibilityState === 'visible' && client && !client.connected) client.reconnect();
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
  Sfx.unlock();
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
    setTimeout(() => Sfx.open(), 300);
    if (s.lastRound?.fell.includes(myId)) Sfx.fall(Math.max(0.5, (Room.openDelay(me.x, me.y) + 300) / 1000));
    else if (s.lastRound?.gained[myId]) setTimeout(() => Sfx.win(), 1900);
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

  if (drawnSeed !== p.skin) {
    const c = $('me').getContext('2d');
    c.clearRect(0, 0, 44, 52);
    Avatar.draw(c, p.skin, 22, 50, 2.3, { blink: false });
    drawnSeed = p.skin;
  }
  $('skinBtn').classList.toggle('hidden', S.phase !== 'lobby');
  $('myName').textContent = p.name;
  $('myStatus').textContent = `${p.score} puntos`;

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
    case 'reveal':
      if (performance.now() - revealStart < 2200) return '';
    // fallthrough
    case 'results':
      return round?.gained[p.id] ? `✔ ¡Correcto! +${round.gained[p.id]} puntos` : '💀 ¡Al pozo! 0 puntos en esta pregunta.';
    case 'finished': {
      const r = [...S.players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
      const pos = r.findIndex((x) => x.id === p.id) + 1;
      const head = pos === 1 ? '🏆 ¡Has ganado!' : `Has quedado en el puesto ${pos}`;
      const list = r.slice(0, 5).map((x, i) => `${i + 1}. ${x.id === p.id ? '<b>' : ''}${x.name.replace(/[&<>"']/g, '')}${x.id === p.id ? '</b>' : ''} — ${x.score}`).join('<br>');
      return `${head} (${p.score} puntos)<div class="rank">${list}</div>`;
    }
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
  Sfx.unlock();
  if (e.target.closest('button')) return;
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
    if (canMove(p) && key !== sentKey && now - lastSent > 100) {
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

    const left = S.phase === 'question' ? Math.max(0, Math.ceil((S.deadline - (Date.now() + clockOffset)) / 1000)) : null;
    $('timer').textContent = left ?? '';
    $('timer').classList.toggle('hurry', left !== null && left <= 4);
    Sfx.countdown(S.phase, left);
    if (S.phase === 'reveal' && !revealMsgShown && now - revealStart > 2200) {
      revealMsgShown = true;
      render(); // muestra el resultado cuando ya se ha abierto el suelo
    }
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Sonido y disfraz
addEventListener('pointerdown', () => Sfx.unlock());
const soundBtn = $('sound');
const paintSound = () => (soundBtn.textContent = Sfx.muted ? '🔇' : '🔊');
soundBtn.onclick = () => {
  Sfx.toggle();
  paintSound();
};
paintSound();
$('skinBtn').onclick = () => send({ t: 'skin' });

if (ROOM) connect();
else status('Escanea el código QR de la pantalla para entrar en una sala.');
