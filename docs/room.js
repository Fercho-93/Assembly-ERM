// La sala: geometría compartida y dibujo. La usan la pantalla principal y los móviles.
// Coordenadas del mundo en unidades lógicas (320 x 180). La posición de cada jugador
// es la de sus pies (centro abajo del sprite).
const Room = (() => {
  const W = 320, H = 180;
  const FLOOR = { x: 6, y: 16, w: 308, h: 158 };
  const CW = 86, CH = 52; // tamaño de cada bloque de respuesta
  const CORNERS = {
    A: { x: FLOOR.x, y: FLOOR.y, w: CW, h: CH },
    B: { x: FLOOR.x + FLOOR.w - CW, y: FLOOR.y, w: CW, h: CH },
    C: { x: FLOOR.x, y: FLOOR.y + FLOOR.h - CH, w: CW, h: CH },
    D: { x: FLOOR.x + FLOOR.w - CW, y: FLOOR.y + FLOOR.h - CH, w: CW, h: CH },
  };
  const CENTER = { x: 110, y: 66, w: 100, h: 76 }; // donde aparecen todos al empezar cada pregunta
  const MID = { x: FLOOR.x + FLOOR.w / 2, y: FLOOR.y + FLOOR.h / 2 };
  const TILE = 8;
  const SPEED = 62; // unidades por segundo

  const COLORS = {
    skyTop: '#6fd0ff', skyBottom: '#c7a8ff',
    gooTop: '#b04cff', gooBottom: '#5a1fa8',
    platSide: '#ff8fc4',
    tileA: '#fff7fb', tileB: '#ffe6f2', tileEdge: '#f2a9cc', tileFall: '#ffc2df',
    out: '#2b1d52', me: '#ff3f8e',
  };
  // Color de cada bloque: [cara, canto]
  const BLOCK = { A: ['#ff5fa8', '#c2357a'], B: ['#ffc21a', '#c98f00'], C: ['#36d6a0', '#1f9a71'], D: ['#4c9dff', '#2b63c4'] };
  const CLOUDS = [[20, 40, 9, 0.002], [140, 20, 7, 0.0013], [260, 60, 10, 0.0017], [90, 150, 8, 0.0011], [220, 160, 9, 0.0015]];

  function zoneAt(x, y) {
    for (const [k, r] of Object.entries(CORNERS)) {
      if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return k;
    }
    return null;
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function clampFeet(x, y) {
    return [clamp(x, FLOOR.x + 4, FLOOR.x + FLOOR.w - 4), clamp(y, FLOOR.y + 8, FLOOR.y + FLOOR.h - 1)];
  }

  function centerSlots(n) {
    const cols = Math.max(1, Math.ceil(Math.sqrt((n * CENTER.w) / CENTER.h)));
    const rows = Math.ceil(n / cols);
    const cw = CENTER.w / cols, ch = CENTER.h / rows;
    return Array.from({ length: n }, (_, i) => [
      CENTER.x + ((i % cols) + 0.5) * cw,
      CENTER.y + (Math.floor(i / cols) + 0.5) * ch + 6,
    ]);
  }

  function randomSpawn() {
    return [CENTER.x + Math.random() * CENTER.w, CENTER.y + 8 + Math.random() * (CENTER.h - 8)];
  }

  // Momento (ms desde que se revela la respuesta) en que se abre el suelo en un punto.
  const openDelay = (x, y) => 300 + Math.hypot(x - MID.x, y - MID.y) * 4;
  const TILE_FALL_MS = 450;

  const tiles = [];
  for (let y = FLOOR.y; y < FLOOR.y + FLOOR.h; y += TILE) {
    for (let x = FLOOR.x; x < FLOOR.x + FLOOR.w; x += TILE) {
      const w = Math.min(TILE, FLOOR.x + FLOOR.w - x);
      const h = Math.min(TILE, FLOOR.y + FLOOR.h - y);
      tiles.push({
        x, y, w, h,
        zone: zoneAt(x + w / 2, y + h / 2),
        delay: openDelay(x + w / 2, y + h / 2),
        odd: ((x - FLOOR.x) / TILE + (y - FLOOR.y) / TILE) % 2,
      });
    }
  }

  // Suaviza el movimiento de los demás jugadores entre actualizaciones de red.
  function track(sprites, p, dt) {
    let sp = sprites.get(p.id);
    if (!sp || sp.tp !== p.tp) {
      sp = { x: p.x, y: p.y, tp: p.tp };
      sprites.set(p.id, sp);
    }
    const k = 1 - Math.exp(-dt * 14);
    const dx = p.x - sp.x, dy = p.y - sp.y;
    sp.x += dx * k;
    sp.y += dy * k;
    sp.moving = p.m || Math.hypot(dx, dy) > 0.6;
    sp.player = p;
    sp.seen = true;
    return sp;
  }

  function wrap(str, maxChars) {
    const lines = [''];
    for (const w of String(str).split(' ')) {
      const cur = lines[lines.length - 1];
      if ((cur + ' ' + w).trim().length > maxChars && cur) lines.push(w);
      else lines[lines.length - 1] = (cur + ' ' + w).trim();
    }
    return lines.slice(0, 4);
  }

  function createView(canvas) {
    const ctx = canvas.getContext('2d');
    let U = 1, VX = 0, VY = 0;

    function resize() {
      const r = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
    }

    // cam = null: se ve la sala entera. cam = {x, y, w, h}: sigue a un punto mostrando
    // al menos w x h unidades (sin salirse de la sala).
    function setCamera(cam) {
      const cw = canvas.width, ch = canvas.height;
      const fit = Math.min(cw / W, ch / H);
      // Con cámara se acerca hasta llenar el alto (móvil en vertical) sin mostrar menos de cam.w de ancho.
      U = cam ? Math.max(fit, Math.min(cw / cam.w, ch / Math.min(cam.h, H))) : fit;
      const vw = cw / U, vh = ch / U;
      VX = vw >= W || !cam ? -(vw - W) / 2 : clamp(cam.x - vw / 2, 0, W - vw);
      VY = vh >= H || !cam ? -(vh - H) / 2 : clamp(cam.y - vh / 2, 0, H - vh);
    }

    const sx = (x) => (x - VX) * U;
    const sy = (y) => (y - VY) * U;
    function rect(x, y, w, h, c) {
      ctx.fillStyle = c;
      ctx.fillRect(sx(x), sy(y), w * U, h * U);
    }
    function rrect(x, y, w, h, r, fill, stroke = null, lw = 0.8) {
      ctx.beginPath();
      const R = Math.min(r * U, (w * U) / 2, (h * U) / 2);
      if (ctx.roundRect) ctx.roundRect(sx(x), sy(y), w * U, h * U, R);
      else ctx.rect(sx(x), sy(y), w * U, h * U);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.lineWidth = lw * U;
        ctx.strokeStyle = stroke;
        ctx.stroke();
      }
    }
    function text(str, x, y, size, color, align = 'center', outline = null) {
      ctx.font = `${Math.round(size * U)}px 'Titan One', 'Arial Rounded MT Bold', system-ui, sans-serif`;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      if (outline) {
        ctx.lineWidth = Math.max(2, size * U * 0.22);
        ctx.strokeStyle = outline;
        ctx.lineJoin = 'round';
        ctx.strokeText(str, sx(x), sy(y));
      }
      ctx.fillStyle = color;
      ctx.fillText(str, sx(x), sy(y));
    }

    function drawSky(now) {
      const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
      g.addColorStop(0, COLORS.skyTop);
      g.addColorStop(1, COLORS.skyBottom);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // Nubes que se mueven despacio
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      for (const [cx, cy, r, sp] of CLOUDS) {
        const x = ((cx + now * sp) % (W + 80)) - 40;
        for (const [dx, dy, k] of [[0, 0, 1], [r * 0.9, r * 0.2, 0.8], [-r * 0.9, r * 0.25, 0.75], [r * 0.3, -r * 0.45, 0.8]]) {
          ctx.beginPath();
          ctx.arc(sx(x + dx), sy(cy + dy), r * k * U, 0, 7);
          ctx.fill();
        }
      }
      // Banderines de colores arriba
      const flags = ['#ff5fa8', '#ffd23f', '#4cc3ff', '#36e0a3', '#9b6bff', '#ff8a3d'];
      ctx.strokeStyle = COLORS.out;
      ctx.lineWidth = 0.4 * U;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 4) ctx.lineTo(sx(x), sy(4 + Math.sin((x / W) * Math.PI * 4) * 1.2));
      ctx.stroke();
      for (let i = 0, x = 6; x < W; x += 12, i++) {
        const y = 4 + Math.sin((x / W) * Math.PI * 4) * 1.2;
        const sway = Math.sin(now / 400 + i) * 0.6;
        ctx.fillStyle = flags[i % flags.length];
        ctx.beginPath();
        ctx.moveTo(sx(x - 3), sy(y));
        ctx.lineTo(sx(x + 3), sy(y));
        ctx.lineTo(sx(x + sway), sy(y + 6));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    function drawGoo(now) {
      // El foso: gelatina morada con burbujas
      const g = ctx.createLinearGradient(0, sy(FLOOR.y), 0, sy(FLOOR.y + FLOOR.h));
      g.addColorStop(0, COLORS.gooTop);
      g.addColorStop(1, COLORS.gooBottom);
      ctx.fillStyle = g;
      ctx.fillRect(sx(FLOOR.x), sy(FLOOR.y), FLOOR.w * U, FLOOR.h * U);
      ctx.fillStyle = 'rgba(255,255,255,.25)';
      for (let i = 0; i < 26; i++) {
        const bx = FLOOR.x + ((i * 53) % FLOOR.w);
        const period = 2400 + (i % 5) * 500;
        const ph = ((now + i * 777) % period) / period;
        const by = FLOOR.y + FLOOR.h - ph * FLOOR.h;
        ctx.beginPath();
        ctx.arc(sx(bx + Math.sin(ph * 9 + i) * 2), sy(by), (0.8 + (i % 3) * 0.5) * U, 0, 7);
        ctx.fill();
      }
    }

    function drawBlock(k, r, now, ok, p) {
      const s = 1 - p;
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2 + p * 10;
      const w = r.w * s, h = r.h * s;
      const x = cx - w / 2, y = cy - h / 2;
      const col = BLOCK[k];
      const glow = ok ? 0.5 + 0.5 * Math.sin(now / 150) : 0;
      if (glow) rrect(x - 2 - glow * 1.5, y - 2 - glow * 1.5, w + 4 + glow * 3, h + 4 + glow * 3, 8, `rgba(255,255,255,${0.5 + glow * 0.4})`);
      rrect(x, y + 2.5, w, h, 6, col[1]); // canto inferior (relieve)
      rrect(x, y, w, h, 6, col[0], COLORS.out, 1);
      ctx.save();
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(sx(x), sy(y), w * U, h * U, 6 * U);
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,.18)';
      for (let i = -h; i < w; i += 10) {
        ctx.beginPath();
        ctx.moveTo(sx(x + i), sy(y + h));
        ctx.lineTo(sx(x + i + 5), sy(y + h));
        ctx.lineTo(sx(x + i + 5 + h), sy(y));
        ctx.lineTo(sx(x + i + h), sy(y));
        ctx.fill();
      }
      ctx.restore();
      rrect(x, y, w, h, 6, null, COLORS.out, 1);
    }

    function drawRoom(now, S, t) {
      drawSky(now);
      const showAnswer = S && ['reveal', 'results'].includes(S.phase);
      const opens = showAnswer ? (zone) => zone !== S.correct : null; // se abre todo el suelo salvo la respuesta correcta

      // Base de la plataforma (canto con relieve) y el foso debajo
      rrect(FLOOR.x - 2, FLOOR.y + 1, FLOOR.w + 4, FLOOR.h + 5, 8, COLORS.platSide, COLORS.out, 1);
      drawGoo(now);

      // Baldosas del centro
      for (const tl of tiles) {
        if (tl.zone) continue;
        const p = opens ? clamp((t - tl.delay) / TILE_FALL_MS, 0, 1) : 0;
        if (p >= 1) continue;
        const s = 1 - p;
        const cx = tl.x + tl.w / 2, cy = tl.y + tl.h / 2 + p * 8;
        const w = (tl.w - 0.8) * s, h = (tl.h - 0.8) * s;
        rrect(cx - w / 2, cy - h / 2 + 0.8 * s, w, h, 1.6, COLORS.tileEdge);
        rrect(cx - w / 2, cy - h / 2, w, h, 1.6, p ? COLORS.tileFall : tl.odd ? COLORS.tileB : COLORS.tileA);
      }

      // Bloques de respuesta
      for (const [k, r] of Object.entries(CORNERS)) {
        const falls = opens && opens(k);
        const p = falls ? clamp((t - openDelay(r.x + r.w / 2, r.y + r.h / 2) - 200) / 700, 0, 1) : 0;
        if (p >= 1) continue;
        drawBlock(k, r, now, showAnswer && S.correct === k, p);
      }

      // Letra y respuesta en cada bloque
      for (const [k, r] of Object.entries(CORNERS)) {
        if (opens && opens(k) && t > openDelay(r.x + r.w / 2, r.y + r.h / 2)) continue;
        const left = k === 'A' || k === 'C';
        const top = r.y < MID.y;
        // Pegadas al lado que da al centro, para verlas al acercarse.
        const cx = left ? r.x + r.w - 26 : r.x + 26;
        const lines = S?.question && S.phase !== 'finished' ? wrap(S.question.options[k], 13) : [];
        const blockH = 15 + lines.length * 5.6;
        const y0 = top ? r.y + r.h - 6 - blockH : r.y + 7;
        const bounce = Math.sin(now / 300 + k.charCodeAt(0)) * 0.8;
        text(k, cx, y0 + 7 + bounce, 15, '#ffffff', 'center', COLORS.out);
        lines.forEach((ln, i) => text(ln, cx, y0 + 18.5 + i * 5.6, 4.4, '#ffffff', 'center', COLORS.out));
      }
    }

    function drawPlayers(now, S, sprites, t, meId) {
      const eliminated = new Set(S.phase === 'reveal' || S.phase === 'results' ? S.lastRound?.fell || [] : []);
      const list = [...sprites.values()].filter((sp) => sp.player.alive || eliminated.has(sp.player.id));
      list.sort((a, b) => a.y - b.y);
      const secs = now / 1000;
      for (const sp of list) {
        const p = sp.player;
        let k = 1, alpha = 1, yOff = 0, rot = 0;
        const falling = eliminated.has(p.id);
        let f = 0;
        if (falling) {
          f = (t - openDelay(sp.x, sp.y) - TILE_FALL_MS * 0.6) / 1000;
          if (f >= 1) continue;
          if (f > 0) {
            k = 1 - f * 0.8;
            yOff = f * f * 26;
            alpha = 1 - f * f;
            rot = f * 6 * (p.id.charCodeAt(0) % 2 ? 1 : -1);
          }
        }
        if (f <= 0) {
          ctx.fillStyle = 'rgba(43,29,82,.22)';
          ctx.beginPath();
          ctx.ellipse(sx(sp.x), sy(sp.y), 4.5 * U, 1.3 * U, 0, 0, 7);
          ctx.fill();
        }
        Avatar.draw(ctx, p.skin ?? 0, sx(sp.x), sy(sp.y + yOff), U, {
          t: secs + (p.skin || 0) * 0.37,
          moving: sp.moving && !falling,
          alpha,
          rot,
          scaleK: k,
          blink: falling && f > 0 ? true : undefined,
        });
        if (alpha > 0.6 && f <= 0) {
          const me = p.id === meId;
          const ny = sp.y - 21;
          ctx.font = `${Math.round(3.4 * U)}px 'Titan One', system-ui, sans-serif`;
          const tw = ctx.measureText(p.name).width / U + 4;
          rrect(sp.x - tw / 2, ny - 2.6, tw, 5.2, 2.6, me ? COLORS.me : p.connected ? 'rgba(255,255,255,.92)' : 'rgba(220,220,235,.8)', COLORS.out, 0.4);
          text(p.name, sp.x, ny + 0.2, 3.4, me ? '#ffffff' : p.connected ? COLORS.out : '#8a86a8');
          if (me) {
            const ay = ny - 7 + Math.sin(now / 180) * 0.8;
            ctx.fillStyle = COLORS.me;
            ctx.strokeStyle = COLORS.out;
            ctx.lineWidth = 0.5 * U;
            ctx.beginPath();
            ctx.moveTo(sx(sp.x - 2.8), sy(ay));
            ctx.lineTo(sx(sp.x + 2.8), sy(ay));
            ctx.lineTo(sx(sp.x), sy(ay + 3.4));
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
        }
      }
    }

    return {
      resize,
      // Dibuja un fotograma. S = estado público; sprites = Map(id -> sprite).
      draw(now, S, sprites, revealStart, { camera = null, meId = null } = {}) {
        setCamera(camera);
        const t = now - revealStart;
        drawRoom(now, S, t);
        if (S) drawPlayers(now, S, sprites, t, meId);
      },
    };
  }

  return { W, H, FLOOR, CORNERS, CENTER, MID, SPEED, openDelay, zoneAt, clampFeet, centerSlots, randomSpawn, track, createView };
})();
