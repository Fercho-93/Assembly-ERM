// Efectos de sonido sintetizados con Web Audio (no hace falta ningún archivo).
// En iPhone el sonido solo se activa tras tocar la pantalla: llamar a Sfx.unlock() en un toque.
const Sfx = (() => {
  const KEY = 'sala.sound';
  let ctx = null;
  let muted = localStorage.getItem(KEY) === 'off';

  function unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume();
    // Un sonido vacío desbloquea el audio en iOS.
    const b = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.connect(ctx.destination);
    src.start(0);
  }

  const ready = () => ctx && !muted && ctx.state === 'running';

  function tone(freq, dur, { type = 'sine', vol = 0.25, at = 0, to = null, attack = 0.005 } = {}) {
    const t0 = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  function noise(dur, { vol = 0.3, at = 0, from = 2000, to = 200, q = 1 } = {}) {
    const t0 = ctx.currentTime + at;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t0);
    f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t0);
  }

  let lastLeft = null;

  return {
    unlock,

    // Llamar en cada fotograma con la fase y los segundos que quedan: pita a partir de 4.
    countdown(phase, left) {
      if (phase === 'question') {
        if (left === lastLeft) return;
        lastLeft = left;
        if (left <= 4) this.tick(left);
      } else {
        if (lastLeft !== null && lastLeft > 0 && lastLeft <= 4) this.tick(0);
        lastLeft = null;
      }
    },
    get muted() {
      return muted;
    },
    toggle() {
      muted = !muted;
      localStorage.setItem(KEY, muted ? 'off' : 'on');
      if (!muted) unlock();
      return muted;
    },

    // Pitido de la cuenta atrás (4, 3, 2, 1) y bocina final (0).
    tick(n) {
      if (!ready()) return;
      if (n > 0) {
        tone(n === 1 ? 990 : 740, 0.16, { type: 'square', vol: 0.18 });
        tone(n === 1 ? 1980 : 1480, 0.08, { type: 'sine', vol: 0.06 });
      } else {
        tone(520, 0.55, { type: 'sawtooth', vol: 0.2 });
        tone(260, 0.55, { type: 'square', vol: 0.12 });
      }
    },

    // El suelo se abre: crujido y retumbe.
    open() {
      if (!ready()) return;
      noise(0.5, { vol: 0.35, from: 900, to: 120, q: 0.7 });
      tone(110, 0.6, { type: 'triangle', vol: 0.3, to: 45 });
    },

    // Caída al foso: silbido que baja y un "chof" en la gelatina.
    fall(delay = 0) {
      if (!ready()) return;
      tone(1400, 0.9, { type: 'sine', vol: 0.16, at: delay, to: 160 });
      tone(1420, 0.9, { type: 'triangle', vol: 0.06, at: delay, to: 170 });
      noise(0.35, { vol: 0.35, at: delay + 0.9, from: 500, to: 80, q: 2 });
      tone(180, 0.3, { type: 'sine', vol: 0.25, at: delay + 0.9, to: 60 });
    },

    // Has acertado.
    win() {
      if (!ready()) return;
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, { type: 'triangle', vol: 0.18, at: i * 0.11 }));
    },

    // Alguien entra en la sala.
    pop() {
      if (!ready()) return;
      tone(600, 0.12, { type: 'sine', vol: 0.15, to: 1200 });
    },
  };
})();
