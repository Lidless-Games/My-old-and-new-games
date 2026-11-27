// Galaktikus Ellenállás – sprite-ek és vektoros alakzatok két stílusban. Tulajdonos: B ügynök.
// Pixel: karakter-térkép -> offscreen canvas (SC-szeres nagyítás). Neon: izzó körvonalak, szintén előrerenderelve.
(function (GE) {
  'use strict';
  const Art = {};
  const SC = 4;          // pixel-sprite egy cella = 4 logikai px
  const NRES = 2;        // neon sprite-ok felbontás-szorzója
  const NPAD = 16;       // neon sprite-ok körüli izzás-tartalék (logikai px)

  // ---------- színsegédek ----------
  function toRgb(hex) {
    let h = String(hex || '#ffffff').replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16) || 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function hex2(v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); }
  // f<0: sötétítés feketével felé, f>0: világosítás fehér felé
  function shade(hex, f) {
    const c = toRgb(hex);
    const t = f < 0 ? 0 : 255, a = Math.abs(f);
    return '#' + c.map((v) => hex2(v + (t - v) * a)).join('');
  }
  function rgba(hex, a) { const c = toRgb(hex); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  Art.shade = shade; Art.rgba = rgba;

  function mk(w, h) {
    const c = (typeof document !== 'undefined') ? document.createElement('canvas') : { getContext() { return null; } };
    c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
    return c;
  }
  Art.makeCanvas = mk;

  // ---------- pixel sprite-ok (fél-sprite, a közepe az utolsó oszlop; even=true: páros szélesség) ----------
  function mirror(half, even) {
    return half.map((r) => r + r.slice(0, even ? undefined : -1).split('').reverse().join(''));
  }
  const S = {};
  S.drone = { even: false, frames: [[
    'a...a.', 'aa.aab', 'abaabc', '.baaea', '..aaac', '..bbab', '...bab', '....bk', '.....k'
  ], [
    '....a.', '...aab', '..aaac', 'baabea', 'aabaac', 'a.bbab', 'a..bab', '....bk', '.....k'
  ]] };
  S.reaper = { even: true, frames: [[
    'a.....', 'aa..bb', 'aab.ac', '.aabaa', '..aaee', '..bbac', '...baa', '....ba', '....bk', '.....k'
  ], [
    '....bb', '...aac', '..aaaa', 'b.aaee', 'aaabac', 'aab.ba', 'aa..ba', 'a...bk', '....bk', '.....k'
  ]] };
  S.kamikaze = { even: true, frames: [[
    '...yo', 'b..ba', 'bb.aa', 'baaac', 'baaec', '.baac', '.baac', '..bac', '...ac', '....k'
  ], [
    '..oyy', 'b..ba', 'b..aa', 'baaac', 'baaec', '.baac', '.baac', '..bac', '...ac', '....k'
  ]] };
  S.bomber = { even: false, frames: [[
    '....cccc', '..ccaaaa', '.caaabba', 'caabbyaa', 'aaabaaaa', 'abbaoaoa', 'abkkaaaa', 'abk.kbaa', '.bk..kba', '..bk..bb', '...bkk.k'
  ], [
    '....cccc', '..ccaaaa', '.caaabba', 'caabbraa', 'aaabaaaa', 'abbaoaoa', 'abkkaaaa', 'abk.kbaa', '.bk.k.ba', '..b.k.bb', '...bkk.k'
  ]] };
  S.lancer = { even: true, frames: [[
    '..b..a', '.bab.a', 'baaabc', 'baaaac', 'aabbaa', 'abaayk', 'ab.bak', '.b..ak', '....wk', '....kk', '....kk'
  ], [
    '..b..a', '.bab.a', 'baaabc', 'baaaac', 'aabbaa', 'abaarw', 'ab.bak', '.b..ak', '....wk', '....kk', '....kk'
  ]] };
  S.bossTurret = { even: true, frames: [[
    '..bbbb', '.bccaa', 'bcaaaa', 'bcaaaa', 'baaaee', 'baaaee', 'bbaaaa', '.bbaak', '..bbkw', '....kk', '....kk', '....bk'
  ], [
    '..bbbb', '.bccaa', 'bcaaaa', 'bcaaaa', 'baaarr', 'baaarr', 'bbaaaa', '.bbaak', '..bbkw', '....kk', '....kk', '....bk'
  ]] };
  S.hull_vadasz = { even: false, frames: [[
    '.......w', '.......a', '......ac', '......ag', '.....aag', '.....aab', '....aaab', '...baaab', '..bbaaab', '.abbaaac', 'aabbaaac', 'ab.bbaab', 'a...bkab', '....b.ko', '......ko'
  ]] };
  S.hull_felderito = { even: false, frames: [[
    '.......w', '.......a', '......aa', '......ag', '......ag', 'c.....ab', 'a....aab', 'a...baab', 'ab.bbaac', 'abbbaaac', 'abkbaaac', '.ab.baab', '.a..bbab', '....bk.b', '....o.ko'
  ]] };
  S.hull_rombolo = { even: false, frames: [[
    '...w....', '...a....', '...a...b', '..ba..aa', '..ba.aac', '.bbaaaag', '.abaaaag', 'aabaaaab', 'aaabbaab', 'abaabaab', 'abbaaaac', 'ab.baabk', 'a..bbaab', '...bk.kb', '...o..ko'
  ]] };
  S.hull_ostromlo = { even: false, frames: [[
    '.w..w...', '.a..a..b', '.a..a.ab', '.ba.baac', 'abaabaag', 'aabaaaag', 'aabaaaab', 'aaabaaab', 'abbaaaac', 'abbbaaac', 'abkbbaab', '.abkbaab', '.a.bkbab', '...bk.kb', '...o.kko'
  ]] };

  // Anyahajó mag: procedurálisan épített 80x37 cellás rács
  function coreGrid(f) {
    const Wc = 80, Hc = 37, g = [];
    const hwOf = (r) => r < 6 ? 8 + r * 2 : r < 15 ? 18 + (r - 6) * 2.4 : r < 25 ? 40 : 40 - (r - 24) * 1.6;
    for (let r = 0; r < Hc; r++) {
      const row = [], hw = hwOf(r);
      for (let c = 0; c < Wc; c++) row.push(Math.abs(c + 0.5 - 40) <= hw ? 'a' : '.');
      g.push(row);
    }
    const fill = (r, c) => r >= 0 && r < Hc && c >= 0 && c < Wc && g[r][c] !== '.';
    for (let r = 0; r < Hc; r++) for (let c = 0; c < Wc; c++) {
      if (g[r][c] === '.') continue;
      if (!fill(r - 1, c)) g[r][c] = 'c';
      else if (!fill(r, c - 3) || !fill(r, c + 3)) g[r][c] = 'b';
      else if (!fill(r + 1, c)) g[r][c] = 'b';
      else if (r >= 16 && r <= 22 && c % 10 === 0) g[r][c] = 'b';
    }
    for (let c = 0; c < Wc; c++) {
      if (fill(22, c) && Math.abs(c + 0.5 - 40) <= 36) g[22][c] = 'm';
      if (fill(19, c) && c % 5 === 2) g[19][c] = ((c / 5 | 0) + f) % 2 ? 'y' : 'r';
    }
    for (let r = 1; r < 7; r++) for (let c = 0; c < Wc; c++) if (Math.abs(c + 0.5 - 40) <= 2.2 + r * 0.8 && fill(r, c)) g[r][c] = r === 2 ? 'w' : 'g';
    [[-120, 40], [-45, 60], [45, 60], [120, 40]].forEach((o) => {
      const cc = 40 + o[0] / SC, cr = 18.5 + o[1] / SC;
      for (let r = 0; r < Hc; r++) for (let c = 0; c < Wc; c++) {
        if (!fill(r, c)) continue;
        const d = Math.hypot(c + 0.5 - cc, r + 0.5 - cr);
        if (d < 2.3) g[r][c] = 'b'; else if (d < 3.6) g[r][c] = 'k';
      }
    });
    // hajtómű-fények oldalt
    for (let r = 13; r <= 17; r++) { g[r][0] = 'o'; g[r][79] = 'o'; if (fill(r, 1)) { g[r][1] = 'y'; g[r][78] = 'y'; } }
    return g.map((r) => r.join(''));
  }
  S.bossCore = { even: true, proc: true, frames: [coreGrid(0), coreGrid(1)] };

  function palette(base) {
    return { a: base, b: shade(base, -0.5), c: shade(base, 0.45), k: '#0b0b14', w: '#ffffff', e: '#ffee55',
      r: '#ff3a3a', y: '#ffd84f', o: '#ff8a2a', g: '#7fe8ff', m: '#ff4fd8' };
  }
  function paint(rows, pal) {
    const c = mk(rows[0].length * SC, rows.length * SC), g = c.getContext('2d');
    if (!g) return c;
    for (let y = 0; y < rows.length; y++) for (let x = 0; x < rows[y].length; x++) {
      const ch = rows[y][x];
      if (ch === '.' || !pal[ch]) continue;
      g.fillStyle = pal[ch]; g.fillRect(x * SC, y * SC, SC, SC);
    }
    return c;
  }

  // ---------- neon alakzatok (helyi koordináta: középpont az origó, előre = +y lefelé az ellenségeknél, -y felfelé a hajónál) ----------
  function P(g, hw, hh, pts, close) {
    g.beginPath();
    pts.forEach((p, i) => { if (i) g.lineTo(p[0] * hw, p[1] * hh); else g.moveTo(p[0] * hw, p[1] * hh); });
    if (close !== false) g.closePath();
  }
  function mir(pts) { return pts.map((p) => [-p[0], p[1]]); }
  function glowStroke(g, col, fillA, lw) {
    g.fillStyle = rgba(col, fillA == null ? 0.2 : fillA); g.fill();
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.shadowColor = col; g.shadowBlur = 10; g.lineWidth = lw || 2.4; g.strokeStyle = col; g.stroke();
    g.shadowBlur = 0; g.lineWidth = 1; g.strokeStyle = shade(col, 0.6); g.stroke();
  }
  function dot(g, x, y, r, col, glow) {
    g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fillStyle = col;
    if (glow) { g.shadowColor = col; g.shadowBlur = 8; } g.fill(); g.shadowBlur = 0;
  }
  function line(g, x1, y1, x2, y2, col, lw) {
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineWidth = lw || 1.5; g.strokeStyle = col;
    g.shadowColor = col; g.shadowBlur = 6; g.stroke(); g.shadowBlur = 0;
  }

  const N = {};
  N.drone = function (g, w, h, f, col) {
    const hw = w / 2, hh = h / 2, wy = f ? 0.25 : -0.85;
    const wing = [[0.34, -0.1], [1, wy], [0.92, wy + 0.5], [0.34, 0.45]];
    P(g, hw, hh, wing); glowStroke(g, col, 0.18); P(g, hw, hh, mir(wing)); glowStroke(g, col, 0.18);
    P(g, hw, hh, [[0, 0.95], [0.38, 0.35], [0.34, -0.55], [0, -0.8], [-0.34, -0.55], [-0.38, 0.35]]); glowStroke(g, col, 0.3);
    dot(g, -hw * 0.17, hh * 0.3, 2.6, '#fff', true); dot(g, hw * 0.17, hh * 0.3, 2.6, '#fff', true);
    line(g, 0, -hh * 0.8, 0, -hh * 0.2, shade(col, 0.4), 1.2);
  };
  N.reaper = function (g, w, h, f, col) {
    const hw = w / 2, hh = h / 2, ty = f ? 0.6 : -0.95;
    [1, -1].forEach((s) => {
      g.beginPath();
      g.moveTo(s * 0.2 * hw, -0.3 * hh);
      g.quadraticCurveTo(s * 1.12 * hw, (ty - 0.25) * hh, s * 1.0 * hw, ty * hh);
      g.quadraticCurveTo(s * 0.6 * hw, (ty + 0.15) * hh, s * 0.22 * hw, 0.35 * hh);
      g.closePath(); glowStroke(g, col, 0.22);
    });
    P(g, hw, hh, [[0, 0.95], [0.26, 0.15], [0.2, -0.7], [0, -0.45], [-0.2, -0.7], [-0.26, 0.15]]); glowStroke(g, col, 0.35);
    dot(g, -hw * 0.09, hh * 0.1, 2.4, '#ffe9ff', true); dot(g, hw * 0.09, hh * 0.1, 2.4, '#ffe9ff', true);
  };
  N.kamikaze = function (g, w, h, f, col) {
    const hw = w / 2, hh = h / 2;
    P(g, hw, hh, [[-0.15, -0.55], [0, -0.55 - (f ? 0.5 : 0.3)], [0.15, -0.55]]); glowStroke(g, '#ffb030', 0.5, 1.6);
    P(g, hw, hh, [[0, 1], [0.45, 0.1], [0.55, -0.7], [0.18, -0.45], [0, -0.7], [-0.18, -0.45], [-0.55, -0.7], [-0.45, 0.1]]); glowStroke(g, col, 0.3);
    line(g, 0, -hh * 0.4, 0, hh * 0.75, shade(col, 0.5), 1.4);
    dot(g, 0, hh * 0.15, 2.6, '#ffee66', true);
  };
  N.bomber = function (g, w, h, f, col) {
    const hw = w / 2, hh = h / 2;
    P(g, hw, hh, [[-1, -0.2], [-0.7, -0.85], [0.7, -0.85], [1, -0.2], [0.75, 0.5], [0.3, 0.95], [-0.3, 0.95], [-0.75, 0.5]]); glowStroke(g, col, 0.25);
    line(g, -0.8 * hw, -0.3 * hh, 0.8 * hw, -0.3 * hh, shade(col, 0.3), 1.2);
    line(g, -0.6 * hw, 0.1 * hh, 0.6 * hw, 0.1 * hh, shade(col, 0.3), 1.2);
    [-1, 1].forEach((s) => { g.beginPath(); g.arc(s * 0.45 * hw, 0.4 * hh, hh * 0.2, 0, 6.283); glowStroke(g, '#ff9a3a', 0.35, 1.8); });
    dot(g, 0, -0.5 * hh, 3.2, f ? '#ffee66' : '#ff4f4f', true);
  };
  N.lancer = function (g, w, h, f, col) {
    const hw = w / 2, hh = h / 2;
    const strut = [[0.5, -0.25], [0.98, -0.7], [0.92, 0.1], [0.45, 0.25]];
    P(g, hw, hh, strut); glowStroke(g, col, 0.2); P(g, hw, hh, mir(strut)); glowStroke(g, col, 0.2);
    P(g, hw, hh, [[0, -0.85], [0.5, -0.35], [0.45, 0.4], [0.14, 0.45], [0.11, 1], [-0.11, 1], [-0.14, 0.45], [-0.45, 0.4], [-0.5, -0.35]]); glowStroke(g, col, 0.3);
    dot(g, 0, hh * 0.02, 3.6, f ? '#fff4c0' : '#ff7a2a', true);
    dot(g, 0, hh * 1.0, 2.4, '#ffe0a0', true);
  };
  N.bossTurret = function (g, w, h, f, col) {
    const r = Math.min(w, h) * 0.38;
    g.beginPath(); g.rect(-w * 0.07, 0, w * 0.14, h * 0.5); glowStroke(g, col, 0.35);
    g.beginPath(); g.arc(0, -h * 0.05, r, 0, 6.283); glowStroke(g, col, 0.3);
    g.beginPath(); g.arc(0, -h * 0.05, r * 0.55, 0, 6.283); g.lineWidth = 1.2; g.strokeStyle = shade(col, 0.4); g.stroke();
    dot(g, 0, -h * 0.05, 3.6, f ? '#fff' : '#ff3030', true);
  };
  N.bossCore = function (g, w, h, f, col) {
    const hw = w / 2, hh = h / 2;
    P(g, hw, hh, [[-0.2, -0.95], [0.2, -0.95], [0.32, -0.5], [0.7, -0.35], [1, -0.05], [0.95, 0.25], [0.6, 0.55], [0.35, 0.92], [-0.35, 0.92], [-0.6, 0.55], [-0.95, 0.25], [-1, -0.05], [-0.7, -0.35], [-0.32, -0.5]]);
    glowStroke(g, col, 0.16, 3);
    g.beginPath(); g.ellipse(0, -0.62 * hh, 0.16 * hw, 0.22 * hh, 0, 0, 6.283); glowStroke(g, '#7fe8ff', 0.45, 2);
    for (let i = -6; i <= 6; i++) dot(g, i * 0.13 * hw, 0.03 * hh, 2.4, ((i + f) & 1) ? '#ff4fd8' : '#4fe8ff', true);
    line(g, -0.8 * hw, 0.3 * hh, 0.8 * hw, 0.3 * hh, shade(col, 0.2), 1.2);
    [[-120, 40], [-45, 60], [45, 60], [120, 40]].forEach((o) => {
      g.beginPath(); g.arc(o[0], o[1] - 0.0, 18, 0, 6.283); g.lineWidth = 1.5; g.strokeStyle = rgba(col, 0.7); g.stroke();
    });
  };
  function hullBase(g, hw, hh, col, body, wing, extra) {
    if (wing) { P(g, hw, hh, wing); glowStroke(g, col, 0.2); P(g, hw, hh, mir(wing)); glowStroke(g, col, 0.2); }
    P(g, hw, hh, body); glowStroke(g, col, 0.32);
    if (extra) extra(g, hw, hh);
    g.beginPath(); g.ellipse(0, -hh * 0.2, hw * 0.1, hh * 0.2, 0, 0, 6.283); glowStroke(g, '#bff6ff', 0.6, 1.5);
  }
  N.hull_vadasz = function (g, w, h, f, col) {
    hullBase(g, w / 2, h / 2, col, [[0, -1], [0.28, -0.3], [0.9, 0.5], [0.95, 0.9], [0.45, 0.55], [0.22, 0.85], [0, 0.65], [-0.22, 0.85], [-0.45, 0.55], [-0.95, 0.9], [-0.9, 0.5], [-0.28, -0.3]]);
  };
  N.hull_felderito = function (g, w, h, f, col) {
    hullBase(g, w / 2, h / 2, col, [[0, -1], [0.2, -0.4], [0.25, 0.5], [0.12, 0.9], [-0.12, 0.9], [-0.25, 0.5], [-0.2, -0.4]],
      [[0.22, -0.1], [0.95, 0.35], [0.95, 0.85], [0.25, 0.6]],
      (g2, hw, hh) => { dot(g2, hw * 0.95, hh * 0.55, 2.8, '#fff', true); dot(g2, -hw * 0.95, hh * 0.55, 2.8, '#fff', true); });
  };
  N.hull_rombolo = function (g, w, h, f, col) {
    hullBase(g, w / 2, h / 2, col, [[0, -0.7], [0.35, -0.4], [0.4, 0.6], [0, 0.85], [-0.4, 0.6], [-0.35, -0.4]],
      [[0.38, -0.1], [1, 0.2], [1, 0.8], [0.4, 0.7]],
      (g2, hw, hh) => { [-1, 1].forEach((s) => line(g2, s * 0.62 * hw, -0.95 * hh, s * 0.62 * hw, 0.2 * hh, shade(col, 0.5), 3)); });
  };
  N.hull_ostromlo = function (g, w, h, f, col) {
    hullBase(g, w / 2, h / 2, col, [[0, -0.8], [0.3, -0.5], [0.45, 0.5], [0.2, 0.9], [-0.2, 0.9], [-0.45, 0.5], [-0.3, -0.5]],
      [[0.4, -0.3], [0.7, -0.5], [1, 0.1], [0.95, 0.8], [0.6, 0.9], [0.42, 0.5]],
      (g2, hw, hh) => { [-0.78, -0.3, 0.3, 0.78].forEach((x) => line(g2, x * hw, -1 * hh, x * hw, -0.45 * hh, shade(col, 0.5), 2.6)); });
  };

  // ---------- gyorsítótár ----------
  const cache = {};
  function baseColor(key) {
    const cfg = GE.config || {};
    if (key.indexOf('hull_') === 0) { const h = cfg.hulls && cfg.hulls[key.slice(5)]; return h ? h.color : '#4fd1ff'; }
    const e = cfg.enemies && cfg.enemies[key];
    return e ? e.color : '#ffffff';
  }
  function sizeOf(key) {
    const cfg = GE.config || {};
    if (key.indexOf('hull_') === 0) return [60, 60];
    const e = cfg.enemies && cfg.enemies[key];
    return e ? [e.w, e.h] : [40, 40];
  }
  function build(style, key, frame) {
    const col = baseColor(key);
    if (style === 'pixel') {
      const def = S[key]; if (!def) return null;
      const rows = def.proc ? def.frames[frame % def.frames.length] : mirror(def.frames[frame % def.frames.length], def.even);
      const pal = palette(col);
      if (key === 'bossCore') { pal.a = shade(col, -0.35); pal.b = shade(col, -0.7); pal.c = col; }
      const c = paint(rows, pal);
      return { c, w: c.width, h: c.height };
    }
    const fn = N[key]; if (!fn) return null;
    const sz = sizeOf(key);
    const c = mk((sz[0] + NPAD * 2) * NRES, (sz[1] + NPAD * 2) * NRES), g = c.getContext('2d');
    if (g) { g.scale(NRES, NRES); g.translate(sz[0] / 2 + NPAD, sz[1] / 2 + NPAD); fn(g, sz[0], sz[1], frame % 2, col); }
    return { c, w: c.width / NRES, h: c.height / NRES };
  }
  // style, key (enemy type | 'hull_<id>'), frame 0/1, flash -> {c, w, h} (logikai méret) vagy null
  Art.entry = function (style, key, frame, flash) {
    const k = style + '|' + key + '|' + (frame & 1) + '|' + (flash ? 1 : 0);
    let e = cache[k];
    if (e !== undefined) return e;
    if (flash) {
      const b = Art.entry(style, key, frame, false);
      if (!b) return (cache[k] = null);
      const c = mk(b.c.width, b.c.height), g = c.getContext('2d');
      if (g) {
        g.drawImage(b.c, 0, 0);
        g.globalCompositeOperation = 'source-atop';
        g.fillStyle = 'rgba(255,255,255,0.88)'; g.fillRect(0, 0, c.width, c.height);
      }
      e = { c, w: b.w, h: b.h };
    } else e = build(style, key, frame);
    cache[k] = e;
    return e;
  };
  Art.draw = function (ctx, style, key, x, y, frame, flash, scale) {
    const e = Art.entry(style, key, frame, flash);
    if (!e) return false;
    const s = scale || 1;
    ctx.drawImage(e.c, x - e.w * s / 2, y - e.h * s / 2, e.w * s, e.h * s);
    return true;
  };

  // lágy izzó gömb (additív rajzoláshoz)
  const glows = {};
  Art.glow = function (col) {
    let c = glows[col];
    if (c) return c;
    c = mk(64, 64);
    const g = c.getContext('2d');
    if (g) {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, rgba(col, 1)); gr.addColorStop(0.25, rgba(col, 0.65)); gr.addColorStop(0.6, rgba(col, 0.18)); gr.addColorStop(1, rgba(col, 0));
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    }
    glows[col] = c;
    return c;
  };

  Art.SC = SC;
  GE.Art = Art;
})(globalThis.GE = globalThis.GE || {});
