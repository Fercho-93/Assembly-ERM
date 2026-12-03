// Vista del jugador en el móvil.
const socket = io();
const $ = (id) => document.getElementById(id);
const KEY_ID = 'sala.playerId', KEY_NAME = 'sala.name';

let myId = localStorage.getItem(KEY_ID);
let joined = false;
let S = null;
let clockOffset = 0;

function join(name) {
  socket.emit('join', { name, playerId: myId }, (res) => {
    if (res.error) {
      $('err').textContent = res.error;
      return showForm();
    }
    myId = res.id;
    joined = true;
    localStorage.setItem(KEY_ID, myId);
    render();
  });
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

socket.on('connect', () => {
  const name = localStorage.getItem(KEY_NAME);
  if (myId && name) join(name);
  else showForm();
});

socket.on('state', (s) => {
  clockOffset = s.now - Date.now();
  S = s;
  if (joined && !s.players.some((p) => p.id === myId)) {
    // Nos han sacado de la sala (sala vaciada): volver a pedir nombre.
    localStorage.removeItem(KEY_ID);
    myId = null;
    return showForm();
  }
  render();
});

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
      b.onclick = () => socket.emit('move', k);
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

$('toCenter').onclick = () => socket.emit('move', null);

// Cuenta atrás
setInterval(() => {
  $('timer').style.fontSize = S?.phase === 'question' ? '' : '16px';
  if (S?.phase === 'question') {
    $('timer').textContent = Math.max(0, Math.ceil((S.deadline - (Date.now() + clockOffset)) / 1000));
  } else if (S) {
    $('timer').textContent = S.phase === 'reveal' || S.phase === 'results' ? `Respuesta correcta: ${S.correct}` : '';
  }
}, 200);
