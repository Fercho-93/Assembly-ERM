// Vista del jugador en el móvil.
const $ = (id) => document.getElementById(id);
const KEY_ID = 'sala.playerId', KEY_NAME = 'sala.name';

let myId = localStorage.getItem(KEY_ID);
let joined = false;
let S = null;
let clockOffset = 0;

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
    else if (!joined) showForm();
  });
  c.on('data', onMessage);
  c.on('close', () => c === conn && (status('Conexión perdida. Reconectando…'), scheduleRetry()));
  c.on('error', () => c === conn && scheduleRetry());
}

function onMessage(msg) {
  if (msg?.t === 'state') onState(msg.s);
  else if (msg?.t === 'joined') {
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
  $('joinForm').classList.remove('hidden');
  $('game').classList.add('hidden');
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
  S = s;
  if (joined && !s.players.some((p) => p.id === myId)) {
    // Nos han sacado de la sala (sala vaciada): volver a pedir nombre.
    localStorage.removeItem(KEY_ID);
    myId = null;
    return showForm();
  }
  render();
}

function me() {
  return S?.players.find((p) => p.id === myId);
}

let drawnSeed = null;
function render() {
  const p = me();
  if (!joined || !p) return;
  $('joinForm').classList.add('hidden');
  $('game').classList.remove('hidden');

  if (drawnSeed !== p.seed) {
    const c = $('me').getContext('2d');
    c.clearRect(0, 0, 60, 72);
    Avatar.draw(c, p.seed, 0, 0, 6);
    drawnSeed = p.seed;
  }
  $('myName').textContent = p.name;
  $('myStatus').textContent = p.alive ? 'En pie' : 'Eliminado · modo espectador';

  const showQ = S.question && ['question', 'reveal', 'results'].includes(S.phase);
  $('questionBox').classList.toggle('hidden', !showQ);
  const msg = waitText(p);
  $('wait').classList.toggle('hidden', !msg);
  $('wait').innerHTML = msg;

  if (showQ) {
    $('q').textContent = S.question.text;
    const box = $('answers');
    box.innerHTML = '';
    for (const k of ['A', 'B', 'C', 'D']) {
      const b = document.createElement('button');
      b.innerHTML = `<span class="l">${k}</span><span class="t"></span>`;
      b.querySelector('.t').textContent = S.question.options[k];
      if (p.zone === k) b.classList.add('sel');
      if (S.correct === k) b.classList.add('right');
      b.disabled = !p.alive || S.phase !== 'question';
      b.onclick = () => send({ t: 'move', zone: k });
      box.append(b);
    }
    $('toCenter').disabled = !p.alive || S.phase !== 'question' || !p.zone;
  }
}

function waitText(p) {
  const round = S.lastRound;
  switch (S.phase) {
    case 'lobby':
      return '¡Ya estás en la sala!<br>Mira la pantalla: esperamos a que empiece la partida.';
    case 'question':
      return p.alive ? '' : 'Estás fuera, pero puedes seguir mirando.';
    case 'reveal':
    case 'results':
      if (round?.eliminated.includes(p.id)) return '<div class="big">💀</div>¡Al foso! Has quedado eliminado.';
      if (!p.alive) return 'Estás fuera, pero puedes seguir mirando.';
      if (round?.spared) return 'Nadie acertó… ¡te salvas por esta vez!';
      return '<div class="big">✔</div>¡Correcto! Sigues en pie.';
    case 'finished':
      return p.alive ? '<div class="big">🏆</div>¡Has sobrevivido hasta el final!' : 'Fin de la partida. ¡Gracias por jugar!';
    default:
      return '';
  }
}

$('toCenter').onclick = () => send({ t: 'move', zone: null });

// Cuenta atrás
setInterval(() => {
  $('timer').style.fontSize = S?.phase === 'question' ? '' : '16px';
  if (S?.phase === 'question') {
    $('timer').textContent = Math.max(0, Math.ceil((S.deadline - (Date.now() + clockOffset)) / 1000));
  } else if (S) {
    $('timer').textContent = S.phase === 'reveal' || S.phase === 'results' ? `Respuesta correcta: ${S.correct}` : '';
  }
}, 200);

if (ROOM) connect();
else status('Escanea el código QR de la pantalla para entrar en una sala.');
