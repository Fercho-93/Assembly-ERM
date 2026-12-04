// Personajes con forma de gominola. Hay 36 disfraces distintos (color + estampado + accesorio).
// Se dibujan con trazos vectoriales: s = píxeles por unidad del mundo; (cx, by) = centro de los pies.
(function (global) {
  const C = {
    pink: ['#ff5fa8', '#ffd1e6'], yellow: ['#ffd23f', '#fff3b8'], sky: ['#4cc3ff', '#d4f1ff'],
    purple: ['#9b6bff', '#e3d6ff'], mint: ['#36e0a3', '#d0fbe9'], orange: ['#ff8a3d', '#ffe0c7'],
    red: ['#ff4d5e', '#ffd0d5'], lime: ['#a6e22e', '#ecfbc8'], teal: ['#1fc7c7', '#c9f6f6'],
    lavender: ['#c9a0ff', '#f1e6ff'], peach: ['#ffab85', '#fff0e8'], blue: ['#3d6bff', '#d3defe'],
  };
  const OUT = '#2b1d52';
  const colorNames = Object.keys(C);
  const PATTERNS = ['solid', 'stripes', 'dots', 'belly', 'twotone', 'zigzag'];
  const ACCS = ['crown', 'cap', 'bow', 'horns', 'antenna', 'halo', 'party', 'phones', 'flower', 'propeller', 'shades', 'bunny'];

  // 36 combinaciones elegidas a mano para que no se repitan ni se parezcan demasiado.
  const SKINS = [];
  for (let i = 0; i < 36; i++) {
    const c = colorNames[i % 12];
    const round = Math.floor(i / 12);
    const alt = colorNames[(i * 5 + 3 + round * 2) % 12];
    SKINS.push({
      body: C[c][0],
      light: C[c][1],
      second: round === 0 ? C[c][1] : C[alt][0],
      pattern: PATTERNS[(i + round * 2) % PATTERNS.length],
      acc: ACCS[(i * 7 + round * 5) % ACCS.length],
    });
  }

  function capsule(ctx, x, y, w, h) {
    const r = w / 2;
    ctx.beginPath();
    ctx.moveTo(x, y + r);
    ctx.arc(x + r, y + r, r, Math.PI, 0);
    ctx.lineTo(x + w, y + h - r);
    ctx.arc(x + r, y + h - r, r, 0, Math.PI);
    ctx.closePath();
  }

  function pattern(ctx, sk, x, y, w, h, s) {
    ctx.fillStyle = sk.second;
    switch (sk.pattern) {
      case 'stripes':
        for (let yy = y + 1.5 * s; yy < y + h; yy += 3 * s) ctx.fillRect(x, yy, w, 1.3 * s);
        break;
      case 'dots':
        for (const [dx, dy] of [[2, 5], [7.5, 6], [4.5, 9], [1.5, 11], [8, 10.5], [5, 2.6]]) {
          ctx.beginPath();
          ctx.arc(x + dx * s, y + dy * s, 0.9 * s, 0, 7);
          ctx.fill();
        }
        break;
      case 'belly':
        ctx.beginPath();
        ctx.ellipse(x + w / 2, y + h * 0.72, w * 0.32, h * 0.22, 0, 0, 7);
        ctx.fill();
        break;
      case 'twotone':
        ctx.fillRect(x, y + h * 0.58, w, h);
        break;
      case 'zigzag': {
        ctx.beginPath();
        const yy = y + h * 0.55;
        ctx.moveTo(x, yy);
        for (let i = 0; i <= 5; i++) ctx.lineTo(x + (i * w) / 5, yy + (i % 2 ? -1.4 : 0.6) * s);
        ctx.lineTo(x + w, y + h);
        ctx.lineTo(x, y + h);
        ctx.fill();
        break;
      }
    }
  }

  function accessory(ctx, sk, cx, top, s) {
    ctx.lineWidth = 0.5 * s;
    ctx.strokeStyle = OUT;
    const fillStroke = () => { ctx.fill(); ctx.stroke(); };
    switch (sk.acc) {
      case 'crown':
        ctx.fillStyle = '#ffd23f';
        ctx.beginPath();
        ctx.moveTo(cx - 3 * s, top + 0.8 * s);
        ctx.lineTo(cx - 3 * s, top - 2 * s);
        ctx.lineTo(cx - 1.5 * s, top - 0.6 * s);
        ctx.lineTo(cx, top - 2.6 * s);
        ctx.lineTo(cx + 1.5 * s, top - 0.6 * s);
        ctx.lineTo(cx + 3 * s, top - 2 * s);
        ctx.lineTo(cx + 3 * s, top + 0.8 * s);
        ctx.closePath();
        fillStroke();
        break;
      case 'cap':
        ctx.fillStyle = sk.second;
        ctx.beginPath();
        ctx.arc(cx, top + 1.6 * s, 3.6 * s, Math.PI, 0);
        ctx.closePath();
        fillStroke();
        ctx.beginPath();
        ctx.ellipse(cx + 3.2 * s, top + 1.5 * s, 2.4 * s, 0.7 * s, 0, 0, 7);
        fillStroke();
        break;
      case 'bow':
        ctx.fillStyle = '#ff5fa8';
        for (const d of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(cx + 1.5 * s, top);
          ctx.lineTo(cx + 1.5 * s + d * 2.4 * s, top - 1.4 * s);
          ctx.lineTo(cx + 1.5 * s + d * 2.4 * s, top + 1.4 * s);
          ctx.closePath();
          fillStroke();
        }
        ctx.beginPath();
        ctx.arc(cx + 1.5 * s, top, 0.8 * s, 0, 7);
        fillStroke();
        break;
      case 'horns':
        ctx.fillStyle = '#fff6e0';
        for (const d of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(cx + d * 1.6 * s, top + 0.6 * s);
          ctx.lineTo(cx + d * 3.4 * s, top - 2.4 * s);
          ctx.lineTo(cx + d * 3.4 * s, top + 1.4 * s);
          ctx.closePath();
          fillStroke();
        }
        break;
      case 'antenna':
        ctx.beginPath();
        ctx.moveTo(cx, top + 0.5 * s);
        ctx.lineTo(cx + 0.8 * s, top - 2.6 * s);
        ctx.stroke();
        ctx.fillStyle = '#ffd23f';
        ctx.beginPath();
        ctx.arc(cx + 0.8 * s, top - 3 * s, 1 * s, 0, 7);
        fillStroke();
        break;
      case 'halo':
        ctx.strokeStyle = '#ffd23f';
        ctx.lineWidth = 0.8 * s;
        ctx.beginPath();
        ctx.ellipse(cx, top - 1.6 * s, 3 * s, 0.9 * s, 0, 0, 7);
        ctx.stroke();
        break;
      case 'party':
        ctx.fillStyle = sk.second;
        ctx.beginPath();
        ctx.moveTo(cx - 2.2 * s, top + 1 * s);
        ctx.lineTo(cx + 0.4 * s, top - 4 * s);
        ctx.lineTo(cx + 2.4 * s, top + 1 * s);
        ctx.closePath();
        fillStroke();
        ctx.fillStyle = '#ffd23f';
        ctx.beginPath();
        ctx.arc(cx + 0.4 * s, top - 4 * s, 0.8 * s, 0, 7);
        fillStroke();
        break;
      case 'phones':
        ctx.lineWidth = 0.9 * s;
        ctx.beginPath();
        ctx.arc(cx, top + 3 * s, 4.6 * s, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
        ctx.lineWidth = 0.5 * s;
        ctx.fillStyle = sk.second;
        for (const d of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(cx + d * 4.6 * s, top + 3.6 * s, 1 * s, 1.6 * s, 0, 0, 7);
          fillStroke();
        }
        break;
      case 'flower':
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(cx + 2 * s + Math.cos(a) * 1.1 * s, top - 0.2 * s + Math.sin(a) * 1.1 * s, 0.8 * s, 0, 7);
          fillStroke();
        }
        ctx.fillStyle = '#ffd23f';
        ctx.beginPath();
        ctx.arc(cx + 2 * s, top - 0.2 * s, 0.7 * s, 0, 7);
        ctx.fill();
        break;
      case 'propeller':
        ctx.fillStyle = sk.second;
        ctx.beginPath();
        ctx.arc(cx, top + 1.4 * s, 3 * s, Math.PI, 0);
        ctx.closePath();
        fillStroke();
        ctx.beginPath();
        ctx.moveTo(cx, top - 1.4 * s);
        ctx.lineTo(cx, top - 0.2 * s);
        ctx.stroke();
        ctx.fillStyle = '#ff4d5e';
        ctx.beginPath();
        ctx.ellipse(cx, top - 1.6 * s, 3 * s, 0.6 * s, 0, 0, 7);
        fillStroke();
        break;
      case 'bunny':
        ctx.fillStyle = sk.light;
        for (const d of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(cx + d * 1.8 * s, top - 2 * s, 1 * s, 2.8 * s, d * 0.2, 0, 7);
          fillStroke();
        }
        break;
      // 'shades' se dibuja sobre la cara
    }
  }

  // opts: { t (segundos), moving, alpha, rot, scaleK, blink }
  function draw(ctx, skinIndex, cx, by, s, opts = {}) {
    const sk = SKINS[((skinIndex % SKINS.length) + SKINS.length) % SKINS.length];
    const t = opts.t || 0;
    const moving = !!opts.moving;
    const k = opts.scaleK ?? 1;
    ctx.save();
    ctx.globalAlpha = opts.alpha ?? 1;
    ctx.translate(cx, by);
    const waddle = moving ? Math.sin(t * 16) * 0.14 : 0;
    ctx.rotate((opts.rot || 0) + waddle);
    const squash = moving ? 1 + Math.abs(Math.sin(t * 16)) * 0.06 : 1 + Math.sin(t * 3 + skinIndex) * 0.025;
    ctx.scale(k / Math.sqrt(squash), k * squash);
    const w = 10 * s, h = 13 * s, x = -w / 2, y = -h - 1.2 * s;

    // Pies
    ctx.fillStyle = OUT;
    const step = moving ? Math.sin(t * 16) * 1.2 * s : 0;
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(d * 2.4 * s + (d === 1 ? step : -step) * 0.4, -1 * s - Math.max(0, d * step) * 0.5, 1.7 * s, 1.1 * s, 0, 0, 7);
      ctx.fill();
    }
    // Brazos
    ctx.fillStyle = sk.body;
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 0.55 * s;
    const swing = moving ? Math.sin(t * 16) * 0.6 : Math.sin(t * 2 + skinIndex) * 0.1;
    for (const d of [-1, 1]) {
      ctx.save();
      ctx.translate(d * 4.8 * s, y + 7.5 * s);
      ctx.rotate(d * (0.5 + swing * d));
      ctx.beginPath();
      ctx.ellipse(0, 1.4 * s, 1.1 * s, 2 * s, 0, 0, 7);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    // Cuerpo
    capsule(ctx, x, y, w, h);
    ctx.fillStyle = sk.body;
    ctx.fill();
    ctx.save();
    ctx.clip();
    pattern(ctx, sk, x, y, w, h, s);
    // brillo
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.beginPath();
    ctx.ellipse(x + 2.6 * s, y + 3.4 * s, 1.2 * s, 2.2 * s, 0.3, 0, 7);
    ctx.fill();
    ctx.restore();
    capsule(ctx, x, y, w, h);
    ctx.lineWidth = 0.7 * s;
    ctx.strokeStyle = OUT;
    ctx.stroke();

    // Visor y ojos
    const fy = y + 4.6 * s;
    ctx.fillStyle = '#fffaf2';
    ctx.beginPath();
    ctx.ellipse(0, fy, 3.9 * s, 2.3 * s, 0, 0, 7);
    ctx.fill();
    ctx.lineWidth = 0.45 * s;
    ctx.stroke();
    if (sk.acc === 'shades') {
      ctx.fillStyle = OUT;
      ctx.beginPath();
      ctx.ellipse(-1.6 * s, fy, 1.6 * s, 1.1 * s, 0, 0, 7);
      ctx.ellipse(1.6 * s, fy, 1.6 * s, 1.1 * s, 0, 0, 7);
      ctx.fill();
      ctx.fillRect(-1.6 * s, fy - 0.9 * s, 3.2 * s, 0.5 * s);
    } else {
      const blink = opts.blink ?? (Math.sin(t * 1.3 + skinIndex * 2.1) > 0.985);
      ctx.fillStyle = OUT;
      for (const d of [-1, 1]) {
        ctx.beginPath();
        if (blink) ctx.ellipse(d * 1.5 * s, fy, 0.9 * s, 0.25 * s, 0, 0, 7);
        else ctx.ellipse(d * 1.5 * s, fy, 0.75 * s, 1.15 * s, 0, 0, 7);
        ctx.fill();
      }
      if (!blink) {
        ctx.fillStyle = '#fff';
        for (const d of [-1, 1]) {
          ctx.beginPath();
          ctx.arc(d * 1.5 * s + 0.25 * s, fy - 0.45 * s, 0.3 * s, 0, 7);
          ctx.fill();
        }
      }
    }
    accessory(ctx, sk, 0, y, s);
    ctx.restore();
  }

  global.Avatar = { draw, COUNT: SKINS.length };
})(window);
