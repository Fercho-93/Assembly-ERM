// Motor del juego. Se ejecuta en el navegador de la pantalla principal,
// que hace de "servidor" para los móviles (a través de un servidor MQTT público).
const Game = (() => {
  const params = new URLSearchParams(location.search);
  const QUESTION_SECONDS = Number(params.get('segundos')) || 15;
  const REVEAL_MS = 3500; // pausa para ver la respuesta correcta
  const POINTS_PER_LEVEL = 100; // pregunta n vale 100·n puntos

  let questions = [];
  let joinUrl = '';
  let timer = null;
  const listeners = [];
  const session = Math.random().toString(36).slice(2, 10); // cambia si se recarga la pantalla
  const state = {
    phase: 'lobby', // lobby | question | reveal | results | finished
    questionIndex: -1,
    deadline: 0,
    correct: null,
    lastRound: null, // { gained: { id: puntos }, points, correctCount }
    players: new Map(),
  };

  const uid = () => Math.random().toString(36).slice(2, 10);

  // Cada jugador lleva un disfraz distinto mientras queden libres.
  function freeSkin(after = -1) {
    const used = new Set([...state.players.values()].map((p) => p.skin));
    const n = Avatar.COUNT;
    if (after < 0) {
      const free = [...Array(n).keys()].filter((i) => !used.has(i));
      return free.length ? free[Math.floor(Math.random() * free.length)] : Math.floor(Math.random() * n);
    }
    for (let k = 1; k <= n; k++) if (!used.has((after + k) % n)) return (after + k) % n;
    return (after + 1) % n;
  }
  let posDirty = false;

  // Coloca a los jugadores en pie en el centro de la sala (al empezar cada pregunta).
  function gatherInCenter() {
    const list = alive();
    Room.centerSlots(list.length).forEach(([x, y], i) => {
      Object.assign(list[i], { x, y, m: false });
      list[i].tp += 1;
    });
    posDirty = true;
  }

  function publicState() {
    const q = questions[state.questionIndex];
    return {
      session,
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
    gatherInCenter();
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
    // Sin eliminaciones: cada acierto suma puntos y la pregunta vale más cuanto más avanzada.
    const points = POINTS_PER_LEVEL * (state.questionIndex + 1);
    const gained = {};
    const fell = []; // quien no está en la respuesta correcta cae al pozo y no suma
    for (const p of state.players.values()) {
      p.zone = Room.zoneAt(p.x, p.y);
      if (p.zone === q.answer) {
        p.score += points;
        gained[p.id] = points;
      } else fell.push(p.id);
    }
    state.lastRound = { gained, fell, points, correctCount: Object.keys(gained).length };
    broadcast();
    timer = setTimeout(() => {
      const last = state.questionIndex + 1 >= questions.length;
      if (last) return finish();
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
      p.score = 0;
      p.zone = null;
    }
    gatherInCenter();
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
        const [x, y] = Room.randomSpawn();
        const clean = String(name || '').trim().slice(0, 14);
        if (!clean) return { error: 'Escribe un nombre' };
        p = {
          id: uid(),
          name: clean,
          skin: freeSkin(),
          zone: null,
          x, y, m: false, tp: 0,
          alive: true,
          score: 0,
          connected: true,
        };
        state.players.set(p.id, p);
      }
      p.connected = true;
      broadcast();
      return { id: p.id };
    },

    // Posición enviada por el móvil. Se ignora si es de antes de un "teletransporte".
    setPos(id, x, y, m, tp) {
      const p = state.players.get(id);
      if (!p || !p.alive || tp !== p.tp || !['lobby', 'question'].includes(state.phase)) return;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      [p.x, p.y] = Room.clampFeet(x, y);
      p.m = !!m;
      posDirty = true;
    },

    // Posiciones compactas para enviar a los móviles; null si nada ha cambiado.
    takePositions() {
      if (!posDirty) return null;
      posDirty = false;
      return [...state.players.values()].filter((p) => p.alive)
        .map((p) => [p.id, Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, p.m ? 1 : 0]);
    },

    players: () => state.players,

    // Cambiar de disfraz (solo antes de empezar): pasa al siguiente libre.
    nextSkin(id) {
      const p = state.players.get(id);
      if (!p || state.phase !== 'lobby') return;
      p.skin = freeSkin(p.skin);
      broadcast();
    },

    seen(id) {
      const p = state.players.get(id);
      if (p && !p.connected) {
        p.connected = true;
        broadcast();
      }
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
