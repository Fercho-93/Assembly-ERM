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
    wall: '#c3cedc', wallTop: '#a9b7c9', stripe: '#3b82c4',
    tileA: '#f7f9fc', tileB: '#e6ecf3', grout: '#d3dce7',
    plat: '#5fa8d3', platB: '#4e97c4', platEdge: '#1e3a5f',
    pit: '#0d1726', ink: '#1e3a5f',
  };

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
    return lines.slice(0, 3);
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
      ctx.fillRect(Math.round(sx(x)), Math.round(sy(y)), Math.ceil(w * U), Math.ceil(h * U));
    }
    function text(str, x, y, size, color, align = 'center', outline = null) {
      ctx.font = `${Math.round(size * U)}px 'Press Start 2P', monospace`;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      if (outline) {
        ctx.lineWidth = Math.max(2, U * 0.9);
        ctx.strokeStyle = outline;
        ctx.lineJoin = 'round';
        ctx.strokeText(str, sx(x), sy(y));
      }
      ctx.fillStyle = color;
      ctx.fillText(str, sx(x), sy(y));
    }

    function drawRoom(now, S, t) {
      ctx.fillStyle = '#d7dfea';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      rect(0, 0, W, H, COLORS.wall);
      rect(0, 0, W, FLOOR.y, COLORS.wallTop);
      rect(0, FLOOR.y - 4, W, 2, COLORS.stripe);
      for (let x = 20; x < W; x += 40) rect(x, 3, 14, 6, '#dbe8f5');
      rect(MID.x - 10, H - 6, 20, 6, '#9fb0c6');

      const showAnswer = S && ['reveal', 'results'].includes(S.phase);
      const opens = showAnswer && !S.lastRound?.spared ? (zone) => zone !== S.correct : null;

      if (opens) for (const tl of tiles) if (opens(tl.zone)) rect(tl.x, tl.y, tl.w, tl.h, COLORS.pit);

      for (const [k, r] of Object.entries(CORNERS)) {
        if (opens && opens(k)) continue;
        const ok = showAnswer && S.correct === k;
        rect(r.x, r.y, r.w, r.h, COLORS.platEdge);
        rect(r.x + 2, r.y + 2, r.w - 4, r.h - 4, ok && Math.floor(now / 250) % 2 ? '#8cc4e8' : COLORS.plat);
        for (let i = 0; i < r.w - 4; i += 8) rect(r.x + 2 + i, r.y + 2, 4, r.h - 4, COLORS.platB);
      }

      for (const tl of tiles) {
        const o = opens && opens(tl.zone);
        if (tl.zone && !o) continue;
        const p = o ? clamp((t - tl.delay) / TILE_FALL_MS, 0, 1) : 0;
        if (p >= 1) continue;
        const s = 1 - p;
        const cx = tl.x + tl.w / 2, cy = tl.y + tl.h / 2 + p * 6;
        const w = tl.w * s, h = tl.h * s;
        if (tl.zone) rect(cx - w / 2, cy - h / 2, w, h, p ? '#3d6f99' : COLORS.plat);
        else {
          rect(cx - w / 2, cy - h / 2, w, h, COLORS.grout);
          rect(cx - w / 2 + 0.5 * s, cy - h / 2 + 0.5 * s, w - s, h - s, p ? '#b9c6d6' : tl.odd ? COLORS.tileB : COLORS.tileA);
        }
      }

      // Letra y respuesta en cada bloque
      for (const [k, r] of Object.entries(CORNERS)) {
        if (opens && opens(k) && t > 900) continue;
        const left = k === 'A' || k === 'C';
        const top = r.y < MID.y;
        // Letra y respuesta pegadas al lado que da al centro, para verlas al acercarse.
        const cx = left ? r.x + r.w - 26 : r.x + 26;
        const lines = S?.question && S.phase !== 'finished' ? wrap(S.question.options[k], 11) : [];
        const blockH = 14 + lines.length * 6;
        const y0 = top ? r.y + r.h - 6 - blockH : r.y + 8;
        text(k, cx, y0 + 6, 12, '#ffffff', 'center', COLORS.platEdge);
        lines.forEach((ln, i) => text(ln, cx, y0 + 17 + i * 6, 4.2, '#ffffff', 'center', COLORS.platEdge));
      }
    }

    function drawPlayers(now, S, sprites, t, meId) {
      const eliminated = new Set(S.phase === 'reveal' ? S.lastRound?.eliminated || [] : []);
      const list = [...sprites.values()].filter((sp) => sp.player.alive || eliminated.has(sp.player.id));
      list.sort((a, b) => a.y - b.y);
      for (const sp of list) {
        const p = sp.player;
        let s = 1, alpha = 1, yOff = 0;
        const falling = eliminated.has(p.id);
        if (falling) {
          const f = (t - openDelay(sp.x, sp.y) - TILE_FALL_MS * 0.6) / 900;
          if (f >= 1) continue;
          if (f > 0) {
            s = 1 - f * 0.85;
            yOff = f * f * 22;
            alpha = 1 - f;
          }
        }
        const moving = sp.moving && !falling;
        const frame = moving ? 1 + (Math.floor(now / 140) % 2) : 0;
        const bob = !moving && !falling && Math.sin(now / 250 + sp.x) > 0.5 ? -0.5 : 0;
        const x0 = sp.x - 5 * s, y0 = sp.y - 12 * s + yOff + bob;
        if (!falling) {
          ctx.fillStyle = 'rgba(30,58,95,.2)';
          ctx.fillRect(sx(sp.x - 4), sy(sp.y - 0.6), 8 * U, 1.4 * U);
        }
        Avatar.draw(ctx, p.seed, sx(x0), sy(y0), U * s, frame, alpha);
        if (alpha > 0.5) {
          const me = p.id === meId;
          text(p.name, sp.x, sp.y - 15 + bob, 3.4, me ? '#ffffff' : p.connected ? COLORS.ink : '#8a97a8', 'center', me ? COLORS.stripe : '#ffffff');
          if (me) {
            const ay = sp.y - 20 + Math.sin(now / 200);
            ctx.fillStyle = COLORS.stripe;
            ctx.beginPath();
            ctx.moveTo(sx(sp.x - 2.5), sy(ay));
            ctx.lineTo(sx(sp.x + 2.5), sy(ay));
            ctx.lineTo(sx(sp.x), sy(ay + 3));
            ctx.fill();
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

  return { W, H, FLOOR, CORNERS, CENTER, MID, SPEED, zoneAt, clampFeet, centerSlots, randomSpawn, track, createView };
})();
