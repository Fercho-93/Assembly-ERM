// Motor del juego. Se ejecuta en el navegador de la pantalla principal,
// que hace de "servidor" para los móviles (conectados por PeerJS).
const Game = (() => {
  const params = new URLSearchParams(location.search);
  const QUESTION_SECONDS = Number(params.get('segundos')) || 10;
  const REVEAL_MS = 3500; // lo que dura la animación del foso
  const ZONES = ['A', 'B', 'C', 'D'];

  let questions = [];
  let joinUrl = '';
  let timer = null;
  const listeners = [];
  const state = {
    phase: 'lobby', // lobby | question | reveal | results | finished
    questionIndex: -1,
    deadline: 0,
    correct: null,
    lastRound: null, // { eliminated: [ids], spared: bool }
    players: new Map(),
  };

  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));

  function publicState() {
    const q = questions[state.questionIndex];
    return {
      phase: state.phase,
      questionIndex: state.questionIndex,
      totalQuestions: questions.length,
      question: q && state.phase !== 'lobby' ? { text: q.text, options: q.options } : null,
      correct: ['reveal', 'results'].includes(state.phase) ? state.correct : null,
      deadline: state.deadline,
      now: Date.now(),
      lastRound: state.lastRound,
      joinUrl,
      players: [...state.players.values()].map((p) => ({ ...p })),
    };
  }

  function broadcast() {
    const s = publicState();
    listeners.forEach((f) => f(s));
  }

  const alive = () => [...state.players.values()].filter((p) => p.alive);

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
    const standing = alive();
    const losers = standing.filter((p) => p.zone !== q.answer);
    const spared = losers.length === standing.length && standing.length > 0;
    if (!spared) losers.forEach((p) => (p.alive = false));
    state.lastRound = { eliminated: spared ? [] : losers.map((p) => p.id), spared };
    broadcast();
    timer = setTimeout(() => {
      const last = state.questionIndex + 1 >= questions.length;
      if (last || (alive().length <= 1 && state.players.size > 1)) return finish();
      state.phase = 'results';
      broadcast();
    }, REVEAL_MS);
  }

  function finish() {
    clearTimeout(timer);
    state.phase = 'finished';
    broadcast();
  }

  function reset(kick) {
    clearTimeout(timer);
    Object.assign(state, { phase: 'lobby', questionIndex: -1, correct: null, lastRound: null, deadline: 0 });
    if (kick) state.players.clear();
    for (const p of state.players.values()) {
      p.alive = true;
      p.zone = null;
    }
    broadcast();
  }

  return {
    async load(url) {
      questions = await (await fetch(url, { cache: 'no-store' })).json();
    },
    setJoinUrl(url) {
      joinUrl = url;
      broadcast();
    },
    onState(f) {
      listeners.push(f);
    },
    publicState,

    join(name, existingId) {
      let p = existingId && state.players.get(existingId);
      if (!p) {
        const clean = String(name || '').trim().slice(0, 14);
        if (!clean) return { error: 'Escribe un nombre' };
        p = {
          id: uid(),
          name: clean,
          seed: Math.floor(Math.random() * 2 ** 31) + 1,
          zone: null,
          alive: state.phase === 'lobby', // quien entra con la partida empezada mira
          connected: true,
        };
        state.players.set(p.id, p);
      }
      p.connected = true;
      broadcast();
      return { id: p.id };
    },

    move(id, zone) {
      const p = state.players.get(id);
      if (!p || !p.alive || state.phase !== 'question') return;
      p.zone = ZONES.includes(zone) ? zone : null;
      broadcast();
    },

    disconnected(id) {
      const p = state.players.get(id);
      if (!p) return;
      p.connected = false;
      broadcast();
      // En el lobby, quien no vuelve en 30 s desaparece de la sala.
      setTimeout(() => {
        if (!p.connected && state.phase === 'lobby' && state.players.delete(p.id)) broadcast();
      }, 30000);
    },

    action(a) {
      if (a === 'next' && ['lobby', 'results'].includes(state.phase)) startQuestion();
      else if (a === 'skip' && state.phase === 'question') reveal();
      else if (a === 'reset') reset(false);
      else if (a === 'kickAll') reset(true);
    },
  };
})();
