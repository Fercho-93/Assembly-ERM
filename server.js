// Servidor del juego "La Sala": preguntas A/B/C/D con eliminación por foso.
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || crypto.randomBytes(3).toString('hex');
const QUESTION_SECONDS = Number(process.env.QUESTION_SECONDS) || 10;
const REVEAL_MS = 3500; // tiempo que dura la animación del foso
const ZONES = ['A', 'B', 'C', 'D'];

const questions = JSON.parse(fs.readFileSync(path.join(__dirname, 'questions.json'), 'utf8'));

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) {
      if (i.family === 'IPv4' && !i.internal) return i.address;
    }
  }
  return 'localhost';
}

const PUBLIC_URL = (process.env.PUBLIC_URL || `http://${lanAddress()}:${PORT}`).replace(/\/$/, '');
const JOIN_URL = `${PUBLIC_URL}/play`;

// ---------- Estado del juego ----------
const state = {
  phase: 'lobby', // lobby | question | reveal | results | finished
  questionIndex: -1,
  deadline: 0,
  correct: null,
  lastRound: null, // { eliminated: [...ids], spared: bool }
  players: new Map(), // id -> player
};
let timer = null;

function newPlayer(name) {
  return {
    id: crypto.randomUUID(),
    name,
    seed: crypto.randomInt(1, 2 ** 31),
    zone: null, // null = centro
    alive: state.phase === 'lobby', // quien entra con la partida empezada mira
    connected: true,
  };
}

function publicState() {
  const q = questions[state.questionIndex];
  return {
    phase: state.phase,
    questionIndex: state.questionIndex,
    totalQuestions: questions.length,
    question: q && state.phase !== 'lobby' ? { text: q.text, options: q.options } : null,
    correct: state.phase === 'reveal' || state.phase === 'results' ? state.correct : null,
    deadline: state.deadline,
    now: Date.now(),
    lastRound: state.lastRound,
    joinUrl: JOIN_URL,
    players: [...state.players.values()].map(({ id, name, seed, zone, alive, connected }) => ({
      id, name, seed, zone, alive, connected,
    })),
  };
}

function broadcast() {
  io.emit('state', publicState());
}

function alivePlayers() {
  return [...state.players.values()].filter((p) => p.alive);
}

function startQuestion() {
  if (state.questionIndex + 1 >= questions.length) return finish();
  state.questionIndex += 1;
  state.correct = null;
  state.lastRound = null;
  for (const p of state.players.values()) p.zone = null; // todos vuelven al centro
  state.phase = 'question';
  state.deadline = Date.now() + QUESTION_SECONDS * 1000;
  clearTimeout(timer);
  timer = setTimeout(reveal, QUESTION_SECONDS * 1000);
  broadcast();
}

function reveal() {
  clearTimeout(timer);
  const q = questions[state.questionIndex];
  state.correct = q.answer;
  state.phase = 'reveal';
  const alive = alivePlayers();
  const losers = alive.filter((p) => p.zone !== q.answer);
  const spared = losers.length === alive.length && alive.length > 0;
  if (!spared) losers.forEach((p) => (p.alive = false));
  state.lastRound = { eliminated: spared ? [] : losers.map((p) => p.id), spared };
  broadcast();
  timer = setTimeout(() => {
    const left = alivePlayers().length;
    const last = state.questionIndex + 1 >= questions.length;
    if (last || (left <= 1 && state.players.size > 1)) return finish();
    state.phase = 'results';
    broadcast();
  }, REVEAL_MS);
}

function finish() {
  clearTimeout(timer);
  state.phase = 'finished';
  broadcast();
}

function reset({ kick = false } = {}) {
  clearTimeout(timer);
  state.phase = 'lobby';
  state.questionIndex = -1;
  state.correct = null;
  state.lastRound = null;
  state.deadline = 0;
  if (kick) state.players.clear();
  for (const p of state.players.values()) {
    p.alive = true;
    p.zone = null;
  }
  broadcast();
}

// ---------- HTTP ----------
const app = express();
app.use(express.static(path.join(__dirname, 'public')));
app.get('/play', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'play.html')));
app.get('/host', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'host.html')));
app.get('/qr.svg', async (_req, res) => {
  const svg = await QRCode.toString(JOIN_URL, {
    type: 'svg', margin: 1, color: { dark: '#1e3a5f', light: '#ffffff' },
  });
  res.type('image/svg+xml').send(svg);
});

const server = http.createServer(app);
const io = new Server(server);

io.on('connection', (socket) => {
  let playerId = null;
  let isAdmin = false;

  socket.emit('state', publicState());

  socket.on('admin:hello', (key, ack) => {
    isAdmin = key === ADMIN_KEY;
    if (typeof ack === 'function') ack(isAdmin);
  });

  socket.on('admin:action', (action) => {
    if (!isAdmin) return;
    if (action === 'next' && ['lobby', 'results'].includes(state.phase)) startQuestion();
    else if (action === 'skip' && state.phase === 'question') reveal();
    else if (action === 'reset') reset();
    else if (action === 'kickAll') reset({ kick: true });
  });

  socket.on('join', ({ name, playerId: existing } = {}, ack) => {
    let p = existing && state.players.get(existing);
    if (!p) {
      const clean = String(name || '').trim().slice(0, 14);
      if (!clean) return typeof ack === 'function' && ack({ error: 'Escribe un nombre' });
      p = newPlayer(clean);
      state.players.set(p.id, p);
    }
    p.connected = true;
    playerId = p.id;
    if (typeof ack === 'function') ack({ id: p.id });
    broadcast();
  });

  socket.on('move', (zone) => {
    const p = playerId && state.players.get(playerId);
    if (!p || !p.alive || state.phase !== 'question') return;
    p.zone = ZONES.includes(zone) ? zone : null;
    broadcast();
  });

  socket.on('disconnect', () => {
    const p = playerId && state.players.get(playerId);
    if (!p) return;
    p.connected = false;
    broadcast();
    // En el lobby, quien no vuelve en 30 s desaparece de la sala.
    setTimeout(() => {
      if (!p.connected && state.phase === 'lobby' && state.players.delete(p.id)) broadcast();
    }, 30000);
  });
});

server.listen(PORT, () => {
  console.log(`\n  La Sala está en marcha`);
  console.log(`  Pantalla del administrador: http://localhost:${PORT}/host?key=${ADMIN_KEY}`);
  console.log(`  Los jugadores entran en:    ${JOIN_URL}  (o con el QR)\n`);
});
