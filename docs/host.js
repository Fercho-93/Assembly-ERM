// Pantalla grande: dibuja la sala, los avatares, el foso y los controles del administrador.
const $ = (id) => document.getElementById(id);
const canvas = $('room');
const ctx = canvas.getContext('2d');

// ---------- Mundo (unidades lógicas, 320 x 180) ----------
const W = 320, H = 180;
const FLOOR = { x: 6, y: 16, w: 308, h: 158 };
const CW = 86, CH = 52; // tamaño de cada esquina
const CORNERS = {
  A: { x: FLOOR.x, y: FLOOR.y, w: CW, h: CH },
  B: { x: FLOOR.x + FLOOR.w - CW, y: FLOOR.y, w: CW, h: CH },
  C: { x: FLOOR.x, y: FLOOR.y + FLOOR.h - CH, w: CW, h: CH },
  D: { x: FLOOR.x + FLOOR.w - CW, y: FLOOR.y + FLOOR.h - CH, w: CW, h: CH },
};
const CENTER = { x: 104, y: 52, w: 112, h: 88 }; // zona de espera en el centro
const ROOM_MID = { x: FLOOR.x + FLOOR.w / 2, y: FLOOR.y + FLOOR.h / 2 };
const TILE = 8;

const COLORS = {
  wall: '#c3cedc', wallTop: '#a9b7c9', stripe: '#3b82c4',
  tileA: '#f7f9fc', tileB: '#e6ecf3', grout: '#d3dce7',
  plat: '#5fa8d3', platB: '#4e97c4', platEdge: '#1e3a5f', platOk: '#ffffff',
  pit: '#0d1726', pitEdge: '#1e3a5f',
};

function zoneOf(px, py) {
  for (const [k, r] of Object.entries(CORNERS)) {
    if (px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h) return k;
  }
  return null;
}

// Baldosas del suelo, cada una sabe a qué zona pertenece y su distancia al centro.
const tiles = [];
for (let y = FLOOR.y; y < FLOOR.y + FLOOR.h; y += TILE) {
  for (let x = FLOOR.x; x < FLOOR.x + FLOOR.w; x += TILE) {
    const w = Math.min(TILE, FLOOR.x + FLOOR.w - x);
    const h = Math.min(TILE, FLOOR.y + FLOOR.h - y);
    const zone = zoneOf(x + w / 2, y + h / 2);
    const dist = Math.hypot(x + w / 2 - ROOM_MID.x, y + h / 2 - ROOM_MID.y);
    tiles.push({ x, y, w, h, zone, dist, odd: ((x - FLOOR.x) / TILE + (y - FLOOR.y) / TILE) % 2 });
  }
}

// ---------- Estado ----------
let S = null;
let clockOffset = 0;
let revealStart = 0;
let prevPhase = null;
const sprites = new Map(); // id -> { x, y, tx, ty, scale, fall }

Game.onState((s) => {
  clockOffset = s.now - Date.now();
  if (s.phase === 'reveal' && prevPhase !== 'reveal') revealStart = performance.now();
  prevPhase = s.phase;
  S = s;
  layoutPlayers();
  renderUi();
});

function openZones() {
  // Qué partes del suelo se abren: el centro y las esquinas equivocadas.
  if (!S || !['reveal', 'results'].includes(S.phase) || S.lastRound?.spared) return null;
  return (zone) => zone !== S.correct;
}

function layoutPlayers() {
  const groups = { center: [], A: [], B: [], C: [], D: [] };
  const eliminatedNow = new Set(S.phase === 'reveal' ? S.lastRound?.eliminated || [] : []);
  for (const p of S.players) {
    if (!p.alive && !eliminatedNow.has(p.id)) {
      sprites.delete(p.id);
      continue;
    }
    groups[p.zone || 'center'].push(p);
  }
  for (const [zone, list] of Object.entries(groups)) {
    const rect = zone === 'center' ? CENTER : inset(CORNERS[zone], 6, 16, 6, 4);
    const n = list.length;
    if (!n) continue;
    const cols = Math.max(1, Math.ceil(Math.sqrt((n * rect.w) / rect.h)));
    const rows = Math.ceil(n / cols);
    const cw = rect.w / cols, ch = rect.h / rows;
    const scale = Math.max(0.45, Math.min(1, cw / 14, ch / 18));
    list.forEach((p, i) => {
      const tx = rect.x + ((i % cols) + 0.5) * cw - (5 * scale);
      const ty = rect.y + (Math.floor(i / cols) + 0.5) * ch - (6 * scale);
      let sp = sprites.get(p.id);
      if (!sp) {
        // Aparece desde la puerta (abajo en el centro).
        sp = { x: ROOM_MID.x - 5, y: FLOOR.y + FLOOR.h - 2, scale, fall: null };
        sprites.set(p.id, sp);
      }
      Object.assign(sp, { tx, ty, scale, player: p });
      sp.fall = eliminatedNow.has(p.id) ? (sp.fall ?? 900 + Math.hypot(tx - ROOM_MID.x, ty - ROOM_MID.y) * 4) : null;
    });
  }
}

function inset(r, l, t, rr, b) {
  return { x: r.x + l, y: r.y + t, w: r.w - l - rr, h: r.h - t - b };
}

// ---------- Interfaz HTML ----------
function renderUi() {
  const alive = S.players.filter((p) => p.alive).length;
  $('nPlayers').textContent = S.players.length;
  $('nAlive').textContent = S.phase === 'lobby' ? S.players.length : alive;

  const inGame = S.phase !== 'lobby';
  $('qnum').textContent = inGame && S.question ? `PREGUNTA ${S.questionIndex + 1} / ${S.totalQuestions}` : '';
  $('question').textContent = S.question && S.phase !== 'finished'
    ? S.question.text
    : S.phase === 'finished' ? 'FIN DE LA PARTIDA' : 'Escanea el QR para entrar';
  $('joinBox').classList.toggle('hidden', inGame && S.phase !== 'finished');

  const opts = $('options');
  opts.classList.toggle('hidden', !S.question || S.phase === 'finished');
  if (S.question) {
    opts.innerHTML = '';
    for (const k of ['A', 'B', 'C', 'D']) {
      const d = document.createElement('div');
      d.innerHTML = `<b>${k}</b>`;
      d.append(S.question.options[k]);
      if (S.correct === k) d.className = 'correct';
      opts.append(d);
    }
  }

  const next = $('btnNext');
  next.textContent = S.phase === 'lobby' ? 'EMPEZAR' : 'SIGUIENTE PREGUNTA';
  next.disabled = !['lobby', 'results'].includes(S.phase) || (S.phase === 'lobby' && !S.players.length);
  next.classList.toggle('hidden', S.phase === 'finished');
  $('btnSkip').classList.toggle('hidden', S.phase !== 'question');
}

function bannerText() {
  if (!S) return '';
  const t = performance.now() - revealStart;
  if (S.phase === 'lobby') return S.players.length ? '' : 'Esperando jugadores…';
  if (S.phase === 'reveal' && t > 2200 || S.phase === 'results') {
    const ans = `Respuesta correcta: ${S.correct} — ${S.question.options[S.correct]}`;
    if (S.lastRound?.spared) return `${ans}<br><br>¡Nadie acertó! Esta vez se salva todo el mundo.`;
    const n = S.lastRound?.eliminated.length || 0;
    const left = S.players.filter((p) => p.alive).length;
    return `${ans}<br><br>${n ? `${n} al foso` : '¡Nadie ha caído!'} · ${left} en pie`;
  }
  if (S.phase === 'finished') {
    const winners = S.players.filter((p) => p.alive);
    if (!winners.length) return 'Nadie ha sobrevivido…';
    return `${winners.length === 1 ? '¡GANADOR!' : '¡GANADORES!'}<br><br>${winners.map((p) => esc(p.name)).join(', ')}`;
  }
  return '';
}

function esc(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- Controles ----------
const act = (a) => Game.action(a);
$('btnNext').onclick = () => act('next');
$('btnSkip').onclick = () => act('skip');
$('btnReset').onclick = () => confirm('¿Reiniciar la partida? Todos vuelven a estar en pie.') && act('reset');
$('btnKick').onclick = () => confirm('¿Vaciar la sala? Se expulsa a todos los jugadores.') && act('kickAll');
addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !$('admin').classList.contains('hidden') && !$('btnNext').disabled) {
    e.preventDefault();
    act('next');
  }
});

// ---------- Dibujo ----------
let U = 1, OX = 0, OY = 0;
function resize() {
  const r = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(r.width * dpr);
  canvas.height = Math.round(r.height * dpr);
  U = Math.min(canvas.width / W, canvas.height / H);
  OX = (canvas.width - W * U) / 2;
  OY = (canvas.height - H * U) / 2;
}
addEventListener('resize', resize);

const rect = (x, y, w, h, c) => {
  ctx.fillStyle = c;
  ctx.fillRect(Math.round(OX + x * U), Math.round(OY + y * U), Math.ceil(w * U), Math.ceil(h * U));
};

function text(str, x, y, size, color, align = 'center', outline = null) {
  ctx.font = `${Math.round(size * U)}px 'Press Start 2P', monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  const px = OX + x * U, py = OY + y * U;
  if (outline) {
    ctx.lineWidth = Math.max(2, U * 0.8);
    ctx.strokeStyle = outline;
    ctx.lineJoin = 'round';
    ctx.strokeText(str, px, py);
  }
  ctx.fillStyle = color;
  ctx.fillText(str, px, py);
}

function wrap(str, maxChars) {
  const words = str.split(' ');
  const lines = [''];
  for (const w of words) {
    const cur = lines[lines.length - 1];
    if ((cur + ' ' + w).trim().length > maxChars && cur) lines.push(w);
    else lines[lines.length - 1] = (cur + ' ' + w).trim();
  }
  return lines.slice(0, 2);
}

function drawRoom(now) {
  ctx.fillStyle = '#d7dfea';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Paredes
  rect(0, 0, W, H, COLORS.wall);
  rect(0, 0, W, FLOOR.y, COLORS.wallTop);
  rect(0, FLOOR.y - 4, W, 2, COLORS.stripe);
  for (let x = 20; x < W; x += 40) rect(x, 3, 14, 6, '#dbe8f5'); // ventanitas
  rect(ROOM_MID.x - 10, H - 6, 20, 6, '#9fb0c6'); // puerta

  const open = openZones();
  const t = now - revealStart;

  // Foso (debajo de todo)
  if (open) {
    for (const tl of tiles) if (open(tl.zone)) rect(tl.x, tl.y, tl.w, tl.h, COLORS.pit);
  }

  // Plataformas de las esquinas
  for (const [k, r] of Object.entries(CORNERS)) {
    const isOk = S && ['reveal', 'results'].includes(S.phase) && S.correct === k;
    if (open && open(k)) continue; // se dibuja como baldosas que caen
    rect(r.x, r.y, r.w, r.h, COLORS.platEdge);
    rect(r.x + 2, r.y + 2, r.w - 4, r.h - 4, isOk && Math.floor(now / 250) % 2 ? '#8cc4e8' : COLORS.plat);
    for (let i = 0; i < r.w - 4; i += 8) rect(r.x + 2 + i, r.y + 2, 4, r.h - 4, COLORS.platB);
  }

  // Baldosas
  for (const tl of tiles) {
    const opens = open && open(tl.zone);
    let p = 0;
    if (opens) p = Math.min(1, Math.max(0, (t - 300 - tl.dist * 4) / 450));
    if (p >= 1) continue;
    if (tl.zone && !opens) continue; // esquinas intactas ya dibujadas
    const s = 1 - p;
    const cx = tl.x + tl.w / 2, cy = tl.y + tl.h / 2 + p * 6;
    const w = tl.w * s, h = tl.h * s;
    if (tl.zone) {
      rect(cx - w / 2, cy - h / 2, w, h, p ? '#3d6f99' : COLORS.plat);
    } else {
      rect(cx - w / 2, cy - h / 2, w, h, COLORS.grout);
      rect(cx - w / 2 + 0.5 * s, cy - h / 2 + 0.5 * s, w - 1 * s, h - 1 * s, p ? '#b9c6d6' : tl.odd ? COLORS.tileB : COLORS.tileA);
    }
  }

  // Letras y textos de cada esquina
  for (const [k, r] of Object.entries(CORNERS)) {
    const top = r.y < ROOM_MID.y;
    const fallen = open && open(k) && t > 900;
    if (fallen) continue;
    const lx = k === 'A' || k === 'C' ? r.x + 12 : r.x + r.w - 12;
    const ly = top ? r.y + 10 : r.y + r.h - 10;
    text(k, lx, ly, 11, '#ffffff', 'center', COLORS.platEdge);
    if (S?.question && S.phase !== 'finished') {
      const lines = wrap(S.question.options[k], 14);
      const ox = k === 'A' || k === 'C' ? r.x + 22 : r.x + r.w - 22;
      lines.forEach((ln, i) => text(ln, ox, ly - 3 + i * 6, 3.6, '#ffffff', k === 'A' || k === 'C' ? 'left' : 'right', COLORS.platEdge));
    }
  }
}

let last = performance.now();
function drawPlayers(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = now - revealStart;
  const list = [...sprites.values()].sort((a, b) => a.y - b.y);
  for (const sp of list) {
    const dx = sp.tx - sp.x, dy = sp.ty - sp.y;
    const d = Math.hypot(dx, dy);
    const speed = 90 * dt;
    const moving = d > 0.3 && sp.fall == null;
    if (moving) {
      const k = Math.min(1, speed / d);
      sp.x += dx * k;
      sp.y += dy * k;
    }
    let s = sp.scale, alpha = 1, yOff = 0;
    if (sp.fall != null && S.phase === 'reveal') {
      const f = Math.max(0, (t - sp.fall) / 900);
      if (f >= 1) continue;
      s *= 1 - f * 0.85;
      yOff = f * f * 22;
      alpha = 1 - f;
    }
    const frame = moving ? 1 + (Math.floor(now / 140) % 2) : 0;
    const bob = !moving && sp.fall == null && S.phase !== 'reveal' ? (Math.sin(now / 250 + sp.x) > 0.5 ? -0.5 : 0) : 0;
    const u = U * s;
    const px = OX + (sp.x + 5 * (sp.scale - s)) * U;
    const py = OY + (sp.y + bob + yOff + 6 * (sp.scale - s)) * U;
    // sombra
    if (sp.fall == null) {
      ctx.fillStyle = 'rgba(30,58,95,.18)';
      ctx.fillRect(px + u, py + 11.5 * u, 8 * u, 1.2 * u);
    }
    Avatar.draw(ctx, sp.player.seed, px, py, u, frame, alpha);
    if (alpha > 0.5) {
      const name = sp.player.name;
      text(name, sp.x + 5 * sp.scale, sp.y + bob - 2.5, Math.max(2.6, 3.4 * sp.scale), sp.player.connected ? COLORS.platEdge : '#8a97a8', 'center', '#ffffff');
    }
  }
}

function drawHud(now) {
  const cd = $('countdown');
  if (S?.phase === 'question') {
    const left = Math.max(0, Math.ceil((S.deadline - (Date.now() + clockOffset)) / 1000));
    cd.textContent = left;
    cd.classList.toggle('hurry', left <= 3);
  } else {
    cd.textContent = '';
    cd.classList.remove('hurry');
  }
  const b = bannerText();
  const el = $('banner');
  if (el.innerHTML !== b) el.innerHTML = b;
  el.classList.toggle('hidden', !b);
}

function loop(now) {
  if (S) {
    drawRoom(now);
    drawPlayers(now);
    drawHud(now);
  }
  requestAnimationFrame(loop);
}
resize();
document.fonts?.ready.then(resize);
requestAnimationFrame(loop);

// ---------- Red: esta pantalla hace de servidor para los móviles ----------
const ROOM_KEY = 'sala.room';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newRoomCode = () => Array.from({ length: 5 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
const peerId = (code) => `lasala-v1-${code}`;
const conns = new Set();

Game.onState((s) => {
  for (const c of conns) if (c.open) c.send({ t: 'state', s });
});

function drawQr(url) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount(), m = 2, cell = 8;
  const c = $('qr');
  c.width = c.height = (n + m * 2) * cell;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#1e3a5f';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) g.fillRect((k + m) * cell, (r + m) * cell, cell, cell);
}

function openRoom(code) {
  $('joinUrl').textContent = 'Abriendo la sala…';
  const peer = new Peer(peerId(code), peerOptions());
  peer.on('open', () => {
    localStorage.setItem(ROOM_KEY, code);
    const url = new URL(`play.html?sala=${code}${peerQuery()}`, location.href).href;
    drawQr(url);
    $('joinUrl').innerHTML = `Sala <b>${code}</b><br>`;
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.textContent = url;
    $('joinUrl').append(a);
    Game.setJoinUrl(url);
  });
  peer.on('error', (err) => {
    if (err.type === 'unavailable-id') {
      // Ese código lo tiene otra pestaña abierta (o aún no se ha liberado): usamos otro.
      peer.destroy();
      openRoom(newRoomCode());
    } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) {
      $('joinUrl').textContent = 'Sin conexión con el servidor de salas. Reintentando…';
      peer.destroy();
      setTimeout(() => openRoom(code), 3000);
    } else {
      console.warn('PeerJS:', err.type, err);
    }
  });
  peer.on('disconnected', () => setTimeout(() => !peer.destroyed && peer.reconnect(), 2000));
  peer.on('connection', (conn) => {
    let playerId = null;
    conns.add(conn);
    conn.on('open', () => conn.send({ t: 'state', s: Game.publicState() }));
    conn.on('data', (msg) => {
      if (msg?.t === 'join') {
        const res = Game.join(msg.name, msg.playerId);
        if (res.id) playerId = res.id;
        conn.send({ t: 'joined', ...res });
        conn.send({ t: 'state', s: Game.publicState() });
      } else if (msg?.t === 'move' && playerId) {
        Game.move(playerId, msg.zone);
      }
    });
    const gone = () => {
      if (!conns.delete(conn)) return;
      // Solo se marca como desconectado si no ha vuelto por otra conexión.
      if (playerId && ![...conns].some((c) => c.playerId === playerId)) Game.disconnected(playerId);
    };
    conn.on('close', gone);
    conn.on('error', gone);
    Object.defineProperty(conn, 'playerId', { get: () => playerId });
  });
}

Game.load('questions.json').then(() => {
  S = Game.publicState();
  renderUi();
  openRoom(new URLSearchParams(location.search).get('sala') || localStorage.getItem(ROOM_KEY) || newRoomCode());
});
