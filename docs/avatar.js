// Generador de avatares pixelados a partir de una semilla.
// Cada sprite mide 10 x 12 "píxeles"; se dibuja con fillRect para que quede nítido.
(function (global) {
  const SKIN = ['#f5d0b5', '#e8b48f', '#c68a5e', '#8d5a3b', '#f2c9a0', '#5c3a24'];
  const HAIR = ['#2b2118', '#5a3a1e', '#c9a04a', '#a33a1e', '#1f2a44', '#e6e6e6', '#6b4f9c', '#2f6f8f'];
  const SHIRT = ['#3b82c4', '#1e3a5f', '#5fa8d3', '#7b8fa6', '#2563eb', '#94b8d8', '#4a5a70', '#0e7490', '#d94f4f', '#e0a030'];
  const PANTS = ['#2d3748', '#4a5568', '#1e3a5f', '#3f3f46', '#6b7280'];
  const SHOES = ['#1a1a1a', '#4b3621', '#f0f0f0'];

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (r, list) => list[Math.floor(r() * list.length)];

  const HAIRSTYLES = {
    short: ['...hhhh...', '..hhhhhh..', '..hssssh..'],
    long: ['...hhhh...', '..hhhhhh..', '.hhssssh..'],
    spiky: ['..h.hh.h..', '..hhhhhh..', '..hssssh..'],
    cap: ['...cccc...', '..cccccccc', '..hssssh..'],
    bald: ['..........', '...ssss...', '..ssssss..'],
    bun: ['....hh....', '..hhhhhh..', '..hssssh..'],
  };

  function build(seed) {
    const r = rng(seed);
    const look = {
      s: pick(r, SKIN),
      h: pick(r, HAIR),
      t: pick(r, SHIRT),
      p: pick(r, PANTS),
      b: pick(r, SHOES),
      c: pick(r, SHIRT),
      e: '#1a1a2e',
      g: '#1a1a2e',
      w: '#ffffff',
    };
    const style = pick(r, Object.keys(HAIRSTYLES));
    const glasses = r() < 0.25;
    const longSides = style === 'long';
    const head = [
      ...HAIRSTYLES[style],
      glasses ? '..gwggwg..' : '..sesses..',
      '..ssssss..',
      '...ssss...',
    ];
    if (longSides) {
      head[3] = '.h' + head[3].slice(2);
      head[4] = '.h' + head[4].slice(2);
    }
    // torso con brazos y manos a los lados
    const body = ['.tttttttt.', 'tttttttttt', 'stttttttts', '..pppppp..'];
    const legs = [
      ['..pp..pp..', '..bb..bb..'], // quieto
      ['..pp...pp.', '.bb....bb.'], // paso 1
      ['...pp.pp..', '...bbbb...'], // paso 2
    ];
    return { look, rows: head.concat(body), legs };
  }

  const cache = new Map();
  function get(seed) {
    if (!cache.has(seed)) cache.set(seed, build(seed));
    return cache.get(seed);
  }

  // Dibuja el avatar con su esquina superior izquierda en (x, y); u = tamaño de un píxel.
  function draw(ctx, seed, x, y, u, frame = 0, alpha = 1) {
    const { look, rows, legs } = get(seed);
    const all = rows.concat(legs[frame % 3]);
    ctx.save();
    ctx.globalAlpha = alpha;
    for (let j = 0; j < all.length; j++) {
      const row = all[j];
      for (let i = 0; i < row.length; i++) {
        const col = look[row[i]];
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(Math.round(x + i * u), Math.round(y + j * u), Math.ceil(u), Math.ceil(u));
      }
    }
    ctx.restore();
  }

  global.Avatar = { draw, W: 10, H: 12 };
})(window);

