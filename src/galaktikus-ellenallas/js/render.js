// Galaktikus Ellenállás – rajzolás (pixel / neon), HUD, részecskék. Tulajdonos: B ügynök.
(function (GE) {
  'use strict';
  const R = {};
  const PCAP = 600;
  let canvas = null, ctx = null, style = 'pixel';
  let W = 720, H = 1280;
  let time = 0, starSpeed = 1, warned = false;
  const parts = [], floaters = [], blasts = [], pillars = [];
  let shake = 0, vignette = 0, whiteFlash = 0, smokeAcc = 0;
  const ov = { intro: null, introQ: [], wave: null, boss: 0, bonus: 0 };
  let stars = [];
  let bgNeon = null, vigGrad = null;
  const lastMode = { v: null };

  const cfg = () => GE.config || {};
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const isPixel = () => style === 'pixel';
  const rgba = (c, a) => GE.Art.rgba(c, a);
  const shade = (c, f) => GE.Art.shade(c, f);

  // ---------- init / stílus ----------
  R.init = function (cv) {
    canvas = cv; W = cfg().W || 720; H = cfg().H || 1280;
    canvas.width = W; canvas.height = H;
    ctx = canvas.getContext('2d');
    const layers = [{ n: 70, spd: 22, sz: 2, a: 0.45 }, { n: 45, spd: 60, sz: 3, a: 0.7 }, { n: 25, spd: 130, sz: 4, a: 1 }];
    stars = [];
    layers.forEach((L, li) => {
      for (let i = 0; i < L.n; i++) stars.push({ x: Math.random() * W, y: Math.random() * H, spd: L.spd * rnd(0.85, 1.2), li, sz: L.sz, a: L.a, ph: Math.random() * 6.28, tw: rnd(1.5, 4.5),
        tint: ['#ffffff', '#bfd8ff', '#ffe9b0', '#ffc0c0'][(Math.random() * 4) | 0] });
    });
    buildBg();
    vigGrad = ctx.createRadialGradient(W / 2, H / 2, H * 0.28, W / 2, H / 2, H * 0.72);
    vigGrad.addColorStop(0, 'rgba(255,0,0,0)'); vigGrad.addColorStop(1, 'rgba(255,0,0,0.85)');
  };
  function buildBg() {
    bgNeon = GE.Art.makeCanvas(W, H);
    const g = bgNeon.getContext('2d'); if (!g) return;
    const lg = g.createLinearGradient(0, 0, 0, H);
    lg.addColorStop(0, '#04061a'); lg.addColorStop(0.5, '#070a26'); lg.addColorStop(1, '#0a0620');
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
    [[140, 260, 380, '#1a2f8a', 0.35], [600, 520, 340, '#5a1a8a', 0.28], [260, 900, 420, '#0f4a8a', 0.26], [620, 1100, 300, '#7a1a5a', 0.2]].forEach((b) => {
      const rg = g.createRadialGradient(b[0], b[1], 0, b[0], b[1], b[2]);
      rg.addColorStop(0, rgba(b[3], b[4])); rg.addColorStop(1, rgba(b[3], 0));
      g.fillStyle = rg; g.fillRect(0, 0, W, H);
    });
  }
  R.setStyle = function (s) { style = s === 'neon' ? 'neon' : 'pixel'; };

  // ---------- szöveg ----------
  function txt(s, x, y, size, color, align, raw) {
    s = String(s);
    if (isPixel() && !raw) s = s.toUpperCase();
    ctx.font = 'bold ' + size + 'px monospace';
    ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
    if (isPixel()) {
      ctx.fillStyle = '#000'; ctx.fillText(s, x + 2, y + 2);
      ctx.fillStyle = color; ctx.fillText(s, x, y);
    } else {
      ctx.shadowColor = color; ctx.shadowBlur = 10; ctx.fillStyle = color; ctx.fillText(s, x, y);
      ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillText(s, x, y);
    }
  }
  function panel(x, y, w, h, col, a) {
    ctx.fillStyle = rgba('#05081c', a == null ? 0.94 : a); ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = col; ctx.lineWidth = isPixel() ? 4 : 2;
    if (!isPixel()) { ctx.shadowColor = col; ctx.shadowBlur = 12; }
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2); ctx.shadowBlur = 0;
  }

  // ---------- részecskék ----------
  function addP(p) { if (parts.length < PCAP) parts.push(p); }
  function burst(x, y, n, o) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, sp = rnd(o.s0 || 60, o.s1 || 260);
      addP({ t: o.type || 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rnd(0.35, 0.8) * (o.life || 1), max: 1, sz: rnd(o.z0 || 3, o.z1 || 7), col: o.cols ? o.cols[(Math.random() * o.cols.length) | 0] : '#fff', g: o.g || 0, drag: o.drag == null ? 1.5 : o.drag });
    }
  }
  function ring(x, y, r1, col, life, lw) { addP({ t: 'ring', x, y, vx: 0, vy: 0, life: life || 0.5, max: 1, sz: r1, col, g: 0, drag: 0, lw: lw || 5 }); }
  function explode(x, y, size, color) {
    const base = color || '#ff9a3a';
    const fire = ['#fff6c0', '#ffd84f', '#ff9a3a', '#ff5a2a', base];
    const N = { s: 9, m: 20, l: 38, xl: 70 }[size] || 12;
    const z = { s: 0.8, m: 1.1, l: 1.5, xl: 2 }[size] || 1;
    burst(x, y, N, { cols: fire, s0: 50 * z, s1: 240 * z, z0: 3 * z, z1: 8 * z, life: z });
    burst(x, y, Math.ceil(N / 3), { type: 'smoke', cols: ['#556'], s0: 20, s1: 90 * z, z0: 8 * z, z1: 16 * z, life: 1.6, drag: 1 });
    if (size === 'm' || size === 'l' || size === 'xl') ring(x, y, 40 * z, '#ffe9a0', 0.45);
    if (size === 'l' || size === 'xl') ring(x, y, 80 * z, base, 0.7, 7);
    if (size === 'l') shake = Math.max(shake, 5);
    if (size === 'xl') {
      shake = Math.max(shake, 22); whiteFlash = 0.7;
      for (let i = 0; i < 9; i++) blasts.push({ t: 0.12 + i * 0.16, x: x + rnd(-150, 150), y: y + rnd(-70, 70), size: i === 8 ? 'xl2' : (i % 3 === 0 ? 'l' : 'm'), color: base });
    }
  }

  // ---------- események ----------
  R.handleEvents = function (events) {
    if (!events || !events.length) return;
    const cf = cfg();
    for (let i = 0; i < events.length; i++) {
      const e = events[i]; if (!e) continue;
      const x = e.x, y = e.y;
      try {
        switch (e.type) {
          case 'explosion': explode(x, y, e.size || 'm', e.color); break;
          case 'enemyHit': burst(x, y, 5, { cols: ['#fff', '#ffe066'], s0: 60, s1: 180, z0: 2, z1: 4, life: 0.6 }); break;
          case 'deflect': burst(x, y, 6, { cols: ['#bfeaff', '#fff'], s0: 80, s1: 220, z0: 2, z1: 4, life: 0.6 }); ring(x, y, 20, '#9fdcff', 0.25, 3); break;
          case 'shieldBlock': ring(x, y, 34, '#7fe8ff', 0.35, 4); burst(x, y, 8, { cols: ['#7fe8ff', '#fff'], s0: 80, s1: 220, z0: 2, z1: 5, life: 0.7 }); break;
          case 'playerHit': vignette = 0.75; shake = Math.max(shake, 12); burst(x, y, 14, { cols: ['#ff4f4f', '#ffa04f', '#fff'], s0: 80, s1: 300, z0: 3, z1: 7 }); break;
          case 'missileExplode': ring(x, y, e.r || 70, '#ffb050', 0.4, 6); explode(x, y, 'm', '#ff8a2a'); break;
          case 'strikeHit': pillars.push({ x, y, r: e.r || 70, t: 0.45 }); shake = Math.max(shake, 8); burst(x, y, 24, { cols: ['#fff', '#ff9ae8', '#9ff'], s0: 80, s1: 360, z0: 3, z1: 8 }); ring(x, y, (e.r || 70) * 1.2, '#ff9ae8', 0.5, 6); break;
          case 'emp': whiteFlash = Math.max(whiteFlash, 0.18); break;
          case 'credits': floaters.push({ x, y: y - 10, vy: -70, t: 1.1, max: 1.1, s: '+' + e.amount, col: '#ffe04a', sz: 24 }); break;
          case 'pickup': {
            let s, col = '#fff';
            if (e.dropType === 'part') { const p = cf.parts && cf.parts[e.partId]; s = 'ALKATRÉSZ: ' + (p ? p.name : '?') + (e.tier ? ' ' + (cf.tierLabels[e.tier] || '') : ''); col = '#ffd84f'; }
            else { const t = cf.temps && cf.temps[e.temp]; s = t ? t.name : 'ERŐSÍTÉS'; col = t ? t.color : '#fff'; }
            floaters.push({ x: clamp(x, 200, W - 200), y: y - 30, vy: -55, t: 1.8, max: 1.8, s, col, sz: 22 });
            burst(x, y, 12, { cols: [col, '#fff'], s0: 60, s1: 200, z0: 2, z1: 5 }); break;
          }
          case 'waveStart': ov.wave = { t: 2.2, max: 2.2, s: 'SZEKTOR ' + e.sector + ' – ' + e.screen + '. KÖTELÉK' }; break;
          case 'newEnemyType': ov.introQ.push(e.enemyType); break;
          case 'waveClear': ov.bonus = e.bonus || 0; break;
          case 'bossAppear': ov.boss = 2.8; break;
          case 'bossDie': explode(x, y, 'xl', '#c0c8ff'); break;
          case 'playerDie': explode(x, y, 'xl', '#ff6040'); break;
          case 'retreatStart': case 'returnStart': break;
          default: break;
        }
      } catch (err) { if (!warned) { warned = true; if (typeof console !== 'undefined') console.warn('Render event', err); } }
    }
  };

  // ---------- háttér ----------
  function drawStars(dt, mult) {
    if (isPixel()) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); }
    else if (bgNeon) ctx.drawImage(bgNeon, 0, 0);
    else { ctx.fillStyle = '#05081c'; ctx.fillRect(0, 0, W, H); }
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      s.y += s.spd * mult * dt;
      if (s.y > H + 6) { s.y -= H + 12; s.x = Math.random() * W; }
      const tw = 0.55 + 0.45 * Math.sin(time * s.tw + s.ph);
      const a = s.a * tw;
      const streak = mult > 2.5 ? Math.min(60, s.spd * mult * 0.05) : 0;
      if (isPixel()) {
        ctx.fillStyle = rgba(s.tint, a);
        const sz = s.li === 0 ? 2 : 4;
        ctx.fillRect(Math.round(s.x / 2) * 2, Math.round(s.y / 2) * 2, sz, sz + streak);
      } else {
        ctx.fillStyle = rgba(s.tint, a);
        const r = s.sz * 0.42;
        if (streak) ctx.fillRect(s.x - r * 0.6, s.y - streak, r * 1.2, streak);
        ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 6.283); ctx.fill();
        if (s.li === 2 && tw > 0.8) { ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(GE.Art.glow('#8fb8ff'), s.x - 9, s.y - 9, 18, 18); ctx.globalCompositeOperation = 'source-over'; }
      }
    }
  }

  // ---------- játékos ----------
  function drawPlayer(g) {
    const p = g.player; if (!p || p.alive === false) return;
    const hull = 'hull_' + (p.hullId || 'vadasz'), col = p.color || '#4fd1ff';
    const blink = p.invuln > 0 && (Math.floor(time * 14) % 2 === 0);
    const retreat = g.mode === 'retreat' || g.mode === 'return';
    ctx.save();
    ctx.translate(p.x, p.y);
    if (!isPixel() && p.vx) ctx.rotate(clamp(p.vx / 2600, -0.2, 0.2));
    // hajtómű-láng
    const fl = (retreat ? 26 : 12) + Math.random() * 12;
    if (isPixel()) {
      ctx.fillStyle = '#ff6a1a'; ctx.fillRect(-6, 28, 12, Math.round(fl / 4) * 4);
      ctx.fillStyle = '#ffd84f'; ctx.fillRect(-3, 28, 6, Math.round(fl * 0.6 / 4) * 4);
    } else {
      ctx.globalCompositeOperation = 'lighter';
      const gr = ctx.createLinearGradient(0, 26, 0, 26 + fl + 10);
      gr.addColorStop(0, 'rgba(255,255,220,0.95)'); gr.addColorStop(0.4, rgba(col, 0.7)); gr.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(-8, 26); ctx.lineTo(8, 26); ctx.lineTo(0, 26 + fl + 10); ctx.closePath(); ctx.fill();
      ctx.drawImage(GE.Art.glow(col), -22, 10, 44, 44);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = blink ? 0.3 : 1;
    if (!GE.Art.draw(ctx, style, hull, 0, 0, 0, false)) { ctx.fillStyle = col; ctx.fillRect(-20, -25, 40, 50); }
    ctx.globalAlpha = 1;
    // pajzs-buborék
    if (p.shieldOn) {
      const f = clamp((p.shieldEnergy == null ? 1 : p.shieldEnergy) / (p.shieldMax || 1), 0, 1);
      let a = 0.25 + 0.6 * f; if (f < 0.25) a *= 0.6 + 0.4 * Math.sin(time * 30);
      const rad = 48 + Math.sin(time * 8) * 1.5;
      if (isPixel()) {
        ctx.strokeStyle = rgba('#7fe8ff', a); ctx.lineWidth = 4; ctx.setLineDash([10, 6]);
        ctx.beginPath(); ctx.arc(0, 0, rad, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = rgba('#4fb8ff', a * 0.25); ctx.fill();
      } else {
        const gr = ctx.createRadialGradient(0, 0, rad * 0.5, 0, 0, rad);
        gr.addColorStop(0, rgba('#4fd1ff', 0)); gr.addColorStop(1, rgba('#7fe8ff', a * 0.55));
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, rad, 0, 6.283); ctx.fill();
        ctx.shadowColor = '#4fd1ff'; ctx.shadowBlur = 14; ctx.strokeStyle = rgba('#bff6ff', a); ctx.lineWidth = 2.5; ctx.stroke(); ctx.shadowBlur = 0;
      }
    }
    ctx.restore();
  }

  // ---------- ellenségek ----------
  function crackle(e) {
    const seed = Math.floor(time * 18);
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.strokeStyle = '#9fe0ff'; ctx.lineWidth = isPixel() ? 3 : 2;
    if (!isPixel()) { ctx.shadowColor = '#4fb8ff'; ctx.shadowBlur = 8; }
    for (let k = 0; k < 3; k++) {
      let a = ((seed * 37 + k * 113) % 360) * Math.PI / 180, px = Math.cos(a) * e.w * 0.5, py = Math.sin(a) * e.h * 0.5;
      ctx.beginPath(); ctx.moveTo(px, py);
      for (let j = 0; j < 4; j++) {
        a += ((seed * 13 + k * 7 + j * 29) % 7 - 3) * 0.4;
        px += Math.cos(a + 2.5) * 9 - px * 0.15; py += Math.sin(a + 2.5) * 9 - py * 0.15;
        ctx.lineTo(isPixel() ? Math.round(px / 4) * 4 : px, isPixel() ? Math.round(py / 4) * 4 : py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawEnemy(g, e) {
    if (e.hp != null && e.hp <= 0) return;
    const type = e.type;
    const stunned = e.stun > 0;
    const frame = stunned ? 0 : Math.floor(g.time * 6 + (e.id || 0) * 0.37) & 1;
    const flash = e.flash > 0;
    ctx.save();
    ctx.translate(e.x, e.y);
    if (e.state === 'dive' && !e.attachedTo && type !== 'bossCore' && type !== 'bossTurret') {
      const vx = e.vx || 0, vy = e.vy || 0;
      if (vx * vx + vy * vy > 100) ctx.rotate(clamp(Math.atan2(-vx, Math.max(vy, 20)), -1.1, 1.1));
    }
    if (e.state === 'retreat' || (e.state === 'return' && (e.vy || 0) < 0)) ctx.globalAlpha = 0.85;
    if (e.data && e.data.final) { const k = (cfg().finalBoss && cfg().finalBoss.scale) || 1.3; ctx.scale(k, k); }
    if (!GE.Art.draw(ctx, style, type, 0, 0, frame, flash)) { ctx.fillStyle = e.flash > 0 ? '#fff' : (cfg().enemies && cfg().enemies[type] ? cfg().enemies[type].color : '#f0f'); ctx.fillRect(-e.w / 2, -e.h / 2, e.w, e.h); }
    ctx.globalAlpha = 1;
    ctx.restore();
    if (type === 'bossCore' && e.invuln) {
      const a = 0.25 + 0.2 * Math.sin(time * 9);
      ctx.save(); ctx.translate(e.x, e.y);
      if (isPixel()) { ctx.strokeStyle = rgba('#7fe8ff', a + 0.3); ctx.lineWidth = 4; ctx.setLineDash([12, 8]); ctx.lineDashOffset = -time * 40; }
      else { ctx.strokeStyle = rgba('#9fe8ff', a + 0.3); ctx.lineWidth = 2; ctx.shadowColor = '#4fb8ff'; ctx.shadowBlur = 16; ctx.fillStyle = rgba('#4fb8ff', a * 0.35); }
      ctx.beginPath(); ctx.ellipse(0, 0, e.w * 0.55, e.h * 0.62, 0, 0, 6.283); if (!isPixel()) ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    if (stunned) crackle(e);
  }

  // ---------- lövedékek ----------
  function playerBullet(b) {
    ctx.save(); ctx.translate(b.x, b.y);
    const ang = Math.atan2(b.vy || -1, b.vx || 0) + Math.PI / 2;
    if (b.kind === 'plasma') {
      const r = Math.max(6, b.r || 10);
      if (isPixel()) {
        const q = Math.round(r / 4) * 4 || 4, f = Math.floor(time * 12) & 1;
        ctx.fillStyle = '#2f6bff'; ctx.fillRect(-q - 4, -q, 2 * q + 8, 2 * q); ctx.fillRect(-q, -q - 4, 2 * q, 2 * q + 8);
        ctx.fillStyle = '#5fe0ff'; ctx.fillRect(-q, -q + 4, 2 * q, 2 * q - 8); ctx.fillRect(-q + 4, -q, 2 * q - 8, 2 * q);
        ctx.fillStyle = f ? '#fff' : '#bff6ff'; ctx.fillRect(-4, -4, 8, 8);
      } else {
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(GE.Art.glow('#4fb8ff'), -r * 2.4, -r * 2.4, r * 4.8, r * 4.8);
        ctx.drawImage(GE.Art.glow('#ffffff'), -r * 0.9, -r * 0.9, r * 1.8, r * 1.8);
        ctx.globalCompositeOperation = 'source-over';
      }
    } else if (b.kind === 'rocket' || b.kind === 'homing') {
      ctx.rotate(ang);
      const big = b.kind === 'rocket', L = big ? 24 : 15, Wd = big ? 8 : 5;
      const fl = 8 + Math.random() * 8;
      if (isPixel()) {
        ctx.fillStyle = '#ff8a2a'; ctx.fillRect(-Wd / 2 + 1, L / 2, Wd - 2, fl);
        ctx.fillStyle = '#ffee66'; ctx.fillRect(-1, L / 2, 2, fl * 0.6);
        ctx.fillStyle = big ? '#c8ccd8' : '#9ff0a0'; ctx.fillRect(-Wd / 2, -L / 2, Wd, L);
        ctx.fillStyle = '#ff3a3a'; ctx.fillRect(-Wd / 2, -L / 2 - 4, Wd, 6);
        ctx.fillStyle = '#6a6f80'; ctx.fillRect(-Wd / 2 - 3, L / 2 - 6, 3, 6); ctx.fillRect(Wd / 2, L / 2 - 6, 3, 6);
      } else {
        const col = big ? '#ffb050' : '#8fffa0';
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(GE.Art.glow(col), -14, L / 2 - 4, 28, 28 + fl);
        ctx.globalCompositeOperation = 'source-over';
        ctx.beginPath(); ctx.moveTo(0, -L / 2 - 4); ctx.lineTo(Wd / 2 + 1, -L / 4); ctx.lineTo(Wd / 2 + 4, L / 2); ctx.lineTo(-Wd / 2 - 4, L / 2); ctx.lineTo(-Wd / 2 - 1, -L / 4); ctx.closePath();
        ctx.fillStyle = rgba(col, 0.35); ctx.fill(); ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.strokeStyle = shade(col, 0.4); ctx.lineWidth = 1.8; ctx.stroke(); ctx.shadowBlur = 0;
      }
    } else { // laser
      ctx.rotate(ang);
      const hi = (b.dmg || 1) >= 1.3, L = 30, Wd = Math.max(3, (b.r || 4));
      if (isPixel()) {
        ctx.fillStyle = hi ? '#4fe8ff' : '#ffe84a'; ctx.fillRect(-2, -L / 2, 4, L);
        ctx.fillStyle = '#fff'; ctx.fillRect(-1, -L / 2, 2, L * 0.6);
      } else {
        const col = hi ? '#4fe8ff' : '#ffe84a';
        ctx.globalCompositeOperation = 'lighter';
        const gr = ctx.createLinearGradient(0, -L / 2, 0, L * 0.9);
        gr.addColorStop(0, '#fff'); gr.addColorStop(0.3, col); gr.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = gr; ctx.fillRect(-Wd / 2, -L / 2, Wd, L * 1.4);
        ctx.drawImage(GE.Art.glow(col), -Wd * 2.2, -Wd * 2.2 - 8, Wd * 4.4, Wd * 4.4);
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.restore();
  }
  function enemyBullet(b) {
    ctx.save(); ctx.translate(b.x, b.y);
    if (b.kind === 'bomb') {
      const r = Math.max(10, (b.r || 6) * 1.7), blink = Math.floor(time * 8) & 1;
      if (isPixel()) {
        ctx.fillStyle = '#3a2a5a'; ctx.fillRect(-r, -r + 4, 2 * r, 2 * r - 8); ctx.fillRect(-r + 4, -r, 2 * r - 8, 2 * r);
        ctx.fillStyle = '#6a50a0'; ctx.fillRect(-r + 4, -r + 4, 6, 6);
        ctx.fillStyle = blink ? '#ff3a3a' : '#ffd84f'; ctx.fillRect(-2, -2, 6, 6);
      } else {
        ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(GE.Art.glow('#ff6a2a'), -r * 2, -r * 2, r * 4, r * 4);
        ctx.globalCompositeOperation = 'source-over';
        ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, 6.283); ctx.fillStyle = '#2a1030'; ctx.fill();
        ctx.shadowColor = '#ff6a2a'; ctx.shadowBlur = 10; ctx.strokeStyle = '#ff9a5a'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.shadowBlur = 0;
        dot(0, 0, 3, blink ? '#ff3a3a' : '#ffe066');
      }
    } else {
      const r = Math.max(5, b.r || 6), f = Math.floor(time * 10 + b.x) & 1;
      if (isPixel()) {
        ctx.fillStyle = '#ff3a3a'; ctx.fillRect(-r, -r + (f ? 2 : 0), 2 * r, 2 * r - (f ? 4 : 0)); ctx.fillRect(-r + (f ? 2 : 0), -r, 2 * r - (f ? 4 : 0), 2 * r);
        ctx.fillStyle = '#ff9a2a'; ctx.fillRect(-r / 2, -r / 2, r, r);
        ctx.fillStyle = '#ffee88'; ctx.fillRect(-2, -2, 4, 4);
      } else {
        ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(GE.Art.glow('#ff4a3a'), -r * 2.6, -r * 2.6, r * 5.2, r * 5.2);
        ctx.drawImage(GE.Art.glow('#ffd070'), -r, -r, r * 2, r * 2); ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.restore();
  }
  function dot(x, y, r, col) { ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fillStyle = col; ctx.fill(); }

  function drawBeam(b) {
    const top = b.top != null ? b.top : 0, bot = b.bottom != null ? b.bottom : H, w = b.w || 26, x = b.x;
    if (b.warn) {
      const blink = Math.floor(time * 14) & 1;
      ctx.save();
      ctx.strokeStyle = blink ? '#ff5a3a' : '#ffd070'; ctx.globalAlpha = blink ? 0.9 : 0.55;
      ctx.lineWidth = isPixel() ? 4 : 2; ctx.setLineDash(isPixel() ? [16, 12] : [14, 10]); ctx.lineDashOffset = -time * 120;
      if (!isPixel()) { ctx.shadowColor = '#ff5a3a'; ctx.shadowBlur = 8; }
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bot); ctx.stroke(); ctx.restore();
      // növekvő előjelző pont a lövegnél
      const p = b.warnTime ? clamp((b.t || 0) / b.warnTime, 0, 1) : 0.5;
      ctx.fillStyle = rgba('#ff7a3a', 0.4 + 0.5 * p); ctx.fillRect(x - 3 - p * 6, top - 2, 6 + p * 12, 6);
    } else {
      const j = isPixel() ? 0 : Math.sin(time * 60) * 1.5;
      ctx.save();
      if (isPixel()) {
        ctx.fillStyle = '#ff7a2a'; ctx.fillRect(x - w / 2, top, w, bot - top);
        ctx.fillStyle = '#ffd84f'; ctx.fillRect(x - w * 0.3, top, w * 0.6, bot - top);
        ctx.fillStyle = '#fff'; ctx.fillRect(x - w * 0.12, top, w * 0.24, bot - top);
      } else {
        ctx.globalCompositeOperation = 'lighter';
        const gr = ctx.createLinearGradient(x - w * 1.6, 0, x + w * 1.6, 0);
        gr.addColorStop(0, 'rgba(255,90,40,0)'); gr.addColorStop(0.5, 'rgba(255,140,60,0.7)'); gr.addColorStop(1, 'rgba(255,90,40,0)');
        ctx.fillStyle = gr; ctx.fillRect(x - w * 1.6 + j, top, w * 3.2, bot - top);
        ctx.fillStyle = 'rgba(255,220,140,0.9)'; ctx.fillRect(x - w / 2 + j, top, w, bot - top);
        ctx.fillStyle = '#fff'; ctx.fillRect(x - w * 0.18, top, w * 0.36, bot - top);
      }
      ctx.restore();
    }
  }

  // ---------- leeső tárgyak ----------
  function drawDrop(d) {
    const cf = cfg(), by = Math.sin(time * 4 + d.x * 0.05) * 3;
    ctx.save(); ctx.translate(d.x, d.y + by);
    if (d.type === 'part') {
      const ang = time * 3, cw = Math.max(0.15, Math.abs(Math.cos(ang))), sw = 34 * cw;
      if (!isPixel()) { ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(GE.Art.glow('#ffd84f'), -34, -34, 68, 68); ctx.globalCompositeOperation = 'source-over'; }
      ctx.fillStyle = '#b8860b'; ctx.fillRect(-sw / 2, -17, sw, 34);
      ctx.fillStyle = '#ffd84f'; ctx.fillRect(-sw / 2 + 3, -14, sw - 6, 28);
      ctx.fillStyle = '#fff2a0'; ctx.fillRect(-sw / 2 + 3, -14, sw - 6, 5);
      ctx.fillStyle = '#7a5a00'; ctx.fillRect(-sw / 2, -2, sw, 4);
      ctx.strokeStyle = '#5a4000'; ctx.lineWidth = 2; ctx.strokeRect(-sw / 2, -17, sw, 34);
      const t = d.tier || 1;
      for (let i = 0; i < t; i++) { ctx.fillStyle = '#4a2a00'; ctx.fillRect(-(t * 8 - 3) / 2 + i * 8, 6, 5, 5); }
    } else {
      const t = (cf.temps && cf.temps[d.temp]) || { color: '#fff', icon: '?' };
      if (!isPixel()) { ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(GE.Art.glow(t.color), -34, -34, 68, 68); ctx.globalCompositeOperation = 'source-over'; }
      if (isPixel()) {
        ctx.fillStyle = '#000'; ctx.fillRect(-20, -14, 40, 28);
        ctx.fillStyle = t.color; ctx.fillRect(-18, -16, 36, 32); ctx.fillRect(-20, -12, 40, 24);
        ctx.fillStyle = shade(t.color, -0.55); ctx.fillRect(-14, -12, 28, 24);
      } else {
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-19, -14, 38, 28, 12) : ctx.rect(-19, -14, 38, 28);
        ctx.fillStyle = rgba(t.color, 0.28); ctx.fill(); ctx.shadowColor = t.color; ctx.shadowBlur = 10; ctx.strokeStyle = t.color; ctx.lineWidth = 2.5; ctx.stroke(); ctx.shadowBlur = 0;
      }
      ctx.font = 'bold 22px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff'; ctx.fillText(t.icon || '?', 0, 2);
    }
    ctx.restore();
  }

  // ---------- jelölők, hullámok ----------
  function drawStrike(s) {
    if (s.done) return;
    const p = clamp((s.t || 0) / (s.delay || 1), 0, 1), r = s.r || 60;
    const outer = r * (1 + 1.6 * (1 - p)), rem = Math.max(0, (s.delay || 1) - (s.t || 0));
    ctx.save(); ctx.translate(s.x, s.y);
    const col = p > 0.7 ? '#ffffff' : '#ff4fd8';
    ctx.strokeStyle = col; ctx.lineWidth = isPixel() ? 4 : 2.5;
    if (!isPixel()) { ctx.shadowColor = '#ff4fd8'; ctx.shadowBlur = 12; }
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.setLineDash([8, 6]); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(0, 0, outer, 0, 6.283); ctx.stroke();
    ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-r - 10, 0); ctx.lineTo(-r * 0.4, 0); ctx.moveTo(r + 10, 0); ctx.lineTo(r * 0.4, 0);
    ctx.moveTo(0, -r - 10); ctx.lineTo(0, -r * 0.4); ctx.moveTo(0, r + 10); ctx.lineTo(0, r * 0.4); ctx.stroke();
    ctx.shadowBlur = 0; ctx.fillStyle = rgba('#ff4fd8', 0.1 + 0.2 * p); ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fill();
    txt(rem.toFixed(1), 0, 0, 22, '#fff', 'center', true);
    ctx.restore();
  }
  function drawPillars(dt) {
    for (let i = pillars.length - 1; i >= 0; i--) {
      const p = pillars[i]; p.t -= dt; if (p.t <= 0) { pillars.splice(i, 1); continue; }
      const k = p.t / 0.45, w = p.r * 2 * (0.4 + 0.6 * k);
      ctx.save();
      if (!isPixel()) {
        ctx.globalCompositeOperation = 'lighter';
        const gr = ctx.createLinearGradient(p.x - w, 0, p.x + w, 0);
        gr.addColorStop(0, 'rgba(255,79,216,0)'); gr.addColorStop(0.5, 'rgba(255,220,255,' + (0.9 * k) + ')'); gr.addColorStop(1, 'rgba(255,79,216,0)');
        ctx.fillStyle = gr; ctx.fillRect(p.x - w, 0, w * 2, p.y + 40);
      } else {
        ctx.fillStyle = rgba('#ff9ae8', 0.8 * k); ctx.fillRect(p.x - w / 2, 0, w, p.y + 20);
        ctx.fillStyle = rgba('#ffffff', 0.9 * k); ctx.fillRect(p.x - w / 6, 0, w / 3, p.y + 20);
      }
      ctx.restore();
    }
  }
  function drawEmp(w) {
    const k = clamp(1 - w.r / (w.maxR || 400), 0, 1);
    ctx.save(); ctx.translate(w.x, w.y);
    if (isPixel()) {
      ctx.strokeStyle = rgba('#7fe8ff', 0.3 + 0.7 * k); ctx.lineWidth = 8; ctx.setLineDash([14, 10]); ctx.lineDashOffset = time * 60;
      ctx.beginPath(); ctx.arc(0, 0, w.r, 0, 6.283); ctx.stroke();
    } else {
      ctx.globalCompositeOperation = 'lighter';
      const gr = ctx.createRadialGradient(0, 0, Math.max(0, w.r - 30), 0, 0, w.r + 4);
      gr.addColorStop(0, 'rgba(79,209,255,0)'); gr.addColorStop(0.85, 'rgba(120,220,255,' + (0.5 * k + 0.1) + ')'); gr.addColorStop(1, 'rgba(255,255,255,' + (0.8 * k) + ')');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, w.r + 4, 0, 6.283); ctx.fill();
    }
    ctx.restore();
  }

  // ---------- részecskék frissítés/rajz ----------
  function stepParticles(dt) {
    for (let i = blasts.length - 1; i >= 0; i--) {
      const b = blasts[i]; b.t -= dt;
      if (b.t <= 0) {
        blasts.splice(i, 1);
        if (b.size === 'xl2') { explode(b.x, b.y, 'l', b.color); whiteFlash = 0.8; shake = 26; burst(b.x, b.y, 60, { cols: ['#fff', '#ffe066', b.color], s0: 100, s1: 520, z0: 3, z1: 9, life: 1.4 }); ring(b.x, b.y, 220, '#fff', 0.9, 8); }
        else explode(b.x, b.y, b.size, b.color);
      }
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.life -= dt;
      if (p.life <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
      if (p.t !== 'ring') {
        const d = Math.max(0, 1 - p.drag * dt); p.vx *= d; p.vy = p.vy * d + p.g * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
      if (!p.m) p.m = p.life;
    }
  }
  function drawParticles() {
    const px = isPixel();
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i], k = clamp(p.life / (p.m || 1), 0, 1);
      if (p.t === 'ring') {
        const r = p.sz * (1 - k * k) + 4;
        ctx.strokeStyle = rgba(p.col, k); ctx.lineWidth = (p.lw || 5) * (0.4 + k);
        if (!px) ctx.globalCompositeOperation = 'lighter';
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.283); ctx.stroke(); ctx.globalCompositeOperation = 'source-over';
      } else if (p.t === 'smoke') {
        const sz = p.sz * (1.6 - k * 0.6);
        if (px) { const q = Math.round(sz / 4) * 4 || 4; ctx.fillStyle = rgba('#667', k * 0.55); ctx.fillRect(Math.round(p.x / 4) * 4 - q / 2, Math.round(p.y / 4) * 4 - q / 2, q, q); }
        else { ctx.fillStyle = rgba(p.col === '#556' ? '#6a6f90' : p.col, k * 0.35); ctx.beginPath(); ctx.arc(p.x, p.y, sz, 0, 6.283); ctx.fill(); }
      } else {
        const sz = p.sz * (0.4 + 0.6 * k);
        if (px) { const q = Math.max(2, Math.round(sz / 2) * 2); ctx.fillStyle = p.col; ctx.globalAlpha = k > 0.2 ? 1 : 0.5; ctx.fillRect(Math.round(p.x / 2) * 2 - q / 2, Math.round(p.y / 2) * 2 - q / 2, q, q); ctx.globalAlpha = 1; }
        else { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = k; ctx.drawImage(GE.Art.glow(p.col), p.x - sz * 1.6, p.y - sz * 1.6, sz * 3.2, sz * 3.2); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
      }
    }
  }
  function drawFloaters(dt) {
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i]; f.t -= dt; if (f.t <= 0) { floaters.splice(i, 1); continue; }
      f.y += f.vy * dt; f.vy *= (1 - 0.8 * dt);
      ctx.globalAlpha = clamp(f.t / (f.max * 0.45), 0, 1);
      txt(f.s, f.x, f.y, f.sz, f.col, 'center');
      ctx.globalAlpha = 1;
    }
  }

  // ---------- HUD ----------
  function bar(x, y, w, h, frac, col, bg) {
    frac = clamp(frac, 0, 1);
    if (isPixel()) {
      ctx.fillStyle = '#000'; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
      ctx.fillStyle = bg || '#1a1a2a'; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = col; const fw = Math.round(w * frac / 4) * 4; ctx.fillRect(x, y, fw, h);
    } else {
      ctx.fillStyle = bg || 'rgba(255,255,255,0.08)'; ctx.fillRect(x, y, w, h);
      ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.fillStyle = col; ctx.fillRect(x, y, w * frac, h); ctx.shadowBlur = 0;
      ctx.strokeStyle = rgba(col, 0.6); ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
  }
  function secIcon(kind, cx, cy, s, col) {
    ctx.save(); ctx.translate(cx, cy); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
    if (kind === 'rocket') { ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.35, -s * 0.2); ctx.lineTo(s * 0.35, s * 0.6); ctx.lineTo(-s * 0.35, s * 0.6); ctx.lineTo(-s * 0.35, -s * 0.2); ctx.closePath(); ctx.stroke(); ctx.fillRect(-s * 0.15, s * 0.7, s * 0.3, s * 0.3); }
    else if (kind === 'homing') { [-0.55, 0, 0.55].forEach((o) => { ctx.beginPath(); ctx.moveTo(o * s, -s * 0.7); ctx.lineTo(o * s + s * 0.18, s * 0.2); ctx.lineTo(o * s - s * 0.18, s * 0.2); ctx.closePath(); ctx.fill(); }); ctx.beginPath(); ctx.moveTo(-s * 0.8, s * 0.75); ctx.quadraticCurveTo(0, s * 0.3, s * 0.8, s * 0.75); ctx.stroke(); }
    else if (kind === 'emp') { [0.3, 0.62, 0.95].forEach((r) => { ctx.beginPath(); ctx.arc(0, 0, r * s, 0, 6.283); ctx.stroke(); }); ctx.fillRect(-2, -2, 4, 4); }
    else if (kind === 'strike') { ctx.beginPath(); ctx.arc(0, s * 0.45, s * 0.5, 0, 6.283); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(0, s * 0.45); ctx.lineWidth = 4; ctx.stroke(); }
    else { ctx.beginPath(); ctx.arc(0, 0, s * 0.6, 0, 6.283); ctx.stroke(); }
    ctx.restore();
  }
  function drawHud(g, view) {
    const cf = cfg(), p = g.player || {}, st = g.stats || {};
    // sávok
    const tg = ctx.createLinearGradient(0, 0, 0, 62); tg.addColorStop(0, 'rgba(0,0,10,0.85)'); tg.addColorStop(1, 'rgba(0,0,10,0)');
    ctx.fillStyle = tg; ctx.fillRect(0, 0, W, 62);
    const bg = ctx.createLinearGradient(0, H - 70, 0, H); bg.addColorStop(0, 'rgba(0,0,10,0)'); bg.addColorStop(0.35, 'rgba(0,0,10,0.85)'); bg.addColorStop(1, 'rgba(0,0,10,0.95)');
    ctx.fillStyle = bg; ctx.fillRect(0, H - 70, W, 70);
    // felső sor
    const pc = view && view.pilotCredits;
    if (pc != null) { txt('KREDIT ' + pc, 16, 22, 22, '#ffe04a', 'left'); txt('FUTÁS +' + (g.runCredits || 0), 16, 46, 15, '#d8c070', 'left'); }
    else txt('KREDIT ' + (g.runCredits || 0), 16, 28, 22, '#ffe04a', 'left');
    txt('SZEKTOR ' + (g.sector || 1) + ' · ' + (g.screen || 1) + '/6', W / 2, 28, 22, '#9fe8ff', 'center');
    if ((view && view.paused) || !(view && view.touch)) txt(view && view.paused ? 'SZÜNETEL' : 'P: SZÜNET', W - 16, 28, view && view.paused ? 22 : 15, view && view.paused ? '#ff9a4a' : '#8899bb', 'right');
    // boss HP
    if (g.boss) {
      let core = null; const es = g.enemies || [];
      for (let i = 0; i < es.length; i++) if (es[i].id === g.boss.coreId || es[i].type === 'bossCore') { core = es[i]; break; }
      if (core) {
        let tur = 0; for (let i = 0; i < es.length; i++) if (es[i].type === 'bossTurret' && es[i].hp > 0) tur++;
        const bw = 440, bx = (W - bw) / 2, frac = core.hp / Math.max(1, core.maxHp || core.hp);
        const bn = g.boss.final ? 'FŐANYAHAJÓ' : 'ANYAHAJÓ';
        txt(core.invuln ? bn + ' – VÉDŐPAJZS (' + tur + ' TORONY)' : bn, W / 2, 68, 16, core.invuln ? '#7fe8ff' : '#ff6a6a', 'center');
        bar(bx, 80, bw, 14, frac, core.invuln ? '#4f8aff' : '#ff4f4f');
        if (core.invuln) { ctx.fillStyle = 'rgba(255,255,255,0.12)'; for (let i = 0; i < bw; i += 16) ctx.fillRect(bx + i, 80, 8, 14); }
      }
    }
    // alsó sor: HP
    const by = H - 58;
    txt('HP', 16, by + 8, 16, '#ff7a7a', 'left');
    const hp = Math.max(0, Math.ceil(p.hp || 0)), mhp = Math.max(1, p.maxHp || 1);
    if (mhp <= 12) {
      for (let i = 0; i < mhp; i++) {
        const x = 48 + i * 18, on = i < hp;
        if (isPixel()) { ctx.fillStyle = '#000'; ctx.fillRect(x - 1, by - 1, 16, 18); ctx.fillStyle = on ? '#ff4f4f' : '#3a1a1a'; ctx.fillRect(x, by, 14, 16); if (on) { ctx.fillStyle = '#ffa0a0'; ctx.fillRect(x + 2, by + 2, 4, 4); } }
        else { ctx.fillStyle = on ? '#ff4f6a' : 'rgba(255,79,106,0.15)'; if (on) { ctx.shadowColor = '#ff4f6a'; ctx.shadowBlur = 8; } ctx.fillRect(x, by, 14, 16); ctx.shadowBlur = 0; }
      }
    } else bar(48, by, 216, 16, hp / mhp, '#ff4f4f');
    // pajzs
    txt('PZS', 16, by + 36, 14, '#7fe8ff', 'left');
    const sf = clamp((p.shieldEnergy || 0) / (p.shieldMax || 1), 0, 1);
    bar(56, by + 28, 208, 12, sf, p.shieldOn ? '#bff6ff' : '#4fb8ff');
    // aktív erősítések
    let k = 0;
    const order = cf.tempOrder || ['spread', 'rapid', 'dmg2', 'slowmo'];
    for (let i = 0; i < order.length; i++) {
      const key = order[i], left = p.temps && p.temps[key], t = cf.temps && cf.temps[key];
      if (!(left > 0) || !t) continue;
      const x = 292 + k * 50, frac = clamp(left / (t.duration || 10), 0, 1);
      txt(t.icon, x + 20, by + 8, 20, t.color, 'center');
      bar(x, by + 24, 40, 8, frac, t.color);
      txt(Math.ceil(left) + 's', x + 20, by + 44, 12, '#ccd', 'center');
      k++;
    }
    // másodlagos fegyverek
    const secs = st.secondaries || [];
    for (let i = 0; i < secs.length; i++) {
      const sc = secs[i], x = W - 16 - (secs.length - i) * 60, sel = !(p.secCd && p.secCd[i] > 0);
      const cd = (p.secCd && p.secCd[i]) || 0, frac = sc.cooldown ? clamp(cd / sc.cooldown, 0, 1) : 0;
      const col = sel ? '#ffe04a' : '#7f8aa8';
      ctx.fillStyle = 'rgba(10,14,40,0.85)'; ctx.fillRect(x, by - 6, 52, 52);
      secIcon(sc.kind, x + 26, by + 20, 15, frac > 0 ? shade(col, -0.35) : col);
      if (frac > 0) { // cooldown-sweep
        ctx.save(); ctx.beginPath(); ctx.rect(x, by - 6, 52, 52); ctx.clip();
        ctx.fillStyle = 'rgba(0,0,0,0.62)'; ctx.beginPath(); ctx.moveTo(x + 26, by + 20);
        ctx.arc(x + 26, by + 20, 50, -Math.PI / 2, -Math.PI / 2 + frac * 6.283, false); ctx.closePath(); ctx.fill(); ctx.restore();
      }
      ctx.strokeStyle = col; ctx.lineWidth = sel ? 4 : 2;
      if (sel && !isPixel()) { ctx.shadowColor = col; ctx.shadowBlur = 10; }
      ctx.strokeRect(x + 1, by - 5, 50, 50); ctx.shadowBlur = 0;
      if (sel) { ctx.fillStyle = col; ctx.fillRect(x + 12, by + 44, 28, 4); }
    }
  }

  function drawCrosshair(g, view) {
    const m = view && view.mouse; if (!m || !m.visible || view.touch) return;
    // a célzó kör a legnagyobb sugarú célzott (nem EMP) másodlagos fegyverhez igazodik
    const st = g.stats || {}, secs = st.secondaries || [];
    let si = -1;
    secs.forEach((x, i) => { if (x.kind !== 'emp' && (si < 0 || (x.radius || 0) > (secs[si].radius || 0))) si = i; });
    if (si < 0) si = 0;
    const sec = secs[si];
    let rad = 0, col = '#ff4fd8';
    if (sec) {
      if (sec.kind === 'rocket' || sec.kind === 'strike') rad = sec.radius || 70;
      else if (sec.kind === 'homing') rad = 130;
      const cd = g.player && g.player.secCd && g.player.secCd[si];
      col = cd > 0 ? '#8a8aa0' : (sec.kind === 'strike' ? '#ff4fd8' : '#ffb050');
    }
    ctx.save(); ctx.translate(m.x, m.y);
    if (rad) {
      ctx.strokeStyle = rgba(col, 0.9); ctx.lineWidth = 3; ctx.setLineDash([10, 8]); ctx.lineDashOffset = -time * 30;
      if (!isPixel()) { ctx.shadowColor = col; ctx.shadowBlur = 8; }
      ctx.beginPath(); ctx.arc(0, 0, rad, 0, 6.283); ctx.stroke(); ctx.setLineDash([]); ctx.shadowBlur = 0;
      ctx.fillStyle = rgba(col, 0.08); ctx.fill();
    }
    const draw = (c, lw) => {
      ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.arc(0, 0, 13, 0, 6.283); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-26, 0); ctx.lineTo(-8, 0); ctx.moveTo(26, 0); ctx.lineTo(8, 0); ctx.moveTo(0, -26); ctx.lineTo(0, -8); ctx.moveTo(0, 26); ctx.lineTo(0, 8); ctx.stroke();
    };
    draw('rgba(0,0,0,0.85)', 8); draw('#ffffff', 4);
    ctx.fillStyle = col; ctx.fillRect(-2, -2, 4, 4);
    ctx.restore();
  }

  // ---------- átfedések ----------
  function drawOverlays(g, dt) {
    const cf = cfg(), cx = W / 2;
    // bossAppear figyelmeztetés
    if (ov.boss > 0) {
      ov.boss -= dt;
      const blink = Math.floor(time * 5) & 1, a = clamp(ov.boss / 0.5, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = blink ? 'rgba(255,0,0,0.35)' : 'rgba(255,0,0,0.15)'; ctx.fillRect(0, 400, W, 150);
      ctx.fillStyle = '#ff3a3a'; ctx.fillRect(0, 400, W, 6); ctx.fillRect(0, 544, W, 6);
      txt('FIGYELEM!', cx, 446, 44, blink ? '#ffffff' : '#ff4f4f', 'center');
      const fin = g && g.boss && g.boss.final;
      txt(fin ? 'INVÁZIÓS FŐANYAHAJÓ' : 'ANYAHAJÓ', cx, 504, fin ? 34 : 44, blink ? '#ff4f4f' : '#ffffff', 'center');
      ctx.globalAlpha = 1;
    }
    // szektor/kötelék szalag
    if (ov.wave) {
      const w = ov.wave; w.t -= dt;
      if (w.t <= 0) ov.wave = null;
      else {
        const a = Math.min(1, (w.max - w.t) / 0.25, w.t / 0.5);
        ctx.globalAlpha = clamp(a, 0, 1); txt(w.s, cx, 560, 32, '#ffffff', 'center'); ctx.globalAlpha = 1;
      }
    }
    // új ellenség kártya
    if (!ov.intro && ov.introQ.length) ov.intro = { type: ov.introQ.shift(), t: cf.introTime || 2.6, max: cf.introTime || 2.6 };
    if (ov.intro) {
      const c = ov.intro; c.t -= dt;
      if (c.t <= 0) ov.intro = null;
      else {
        const en = cf.enemies && cf.enemies[c.type] || { name: c.type, desc: '', color: '#fff' };
        const k = Math.min(1, (c.max - c.t) / 0.25, c.t / 0.35), ph = Math.floor(time * 6) & 1;
        ctx.save(); ctx.globalAlpha = clamp(k, 0, 1);
        ctx.translate(0, (1 - clamp(k, 0, 1)) * 30);
        const bx = 90, by = 650, bw = 540, bh = 220;
        panel(bx, by, bw, bh, en.color);
        ctx.imageSmoothingEnabled = !isPixel();
        const sc = Math.min(110 / en.w, 110 / en.h) * 1.0;
        GE.Art.draw(ctx, style, c.type, bx + 100, by + 110, ph, false, Math.max(1, isPixel() ? Math.floor(sc * 2) / 2 : sc));
        txt('ÚJ ELLENFÉL:', bx + 200, by + 50, 18, '#ffd84f', 'left');
        txt(en.name, bx + 200, by + 92, 34, en.color, 'left');
        // leírás tördelése
        const words = String(en.desc).split(' '); let line = '', ly = by + 138;
        ctx.font = 'bold 17px monospace';
        words.forEach((wd) => { const t2 = line ? line + ' ' + wd : wd; if (ctx.measureText(t2).width > 310 && line) { txt(line, bx + 200, ly, 17, '#dde6ff', 'left', true); ly += 24; line = wd; } else line = t2; });
        if (line) txt(line, bx + 200, ly, 17, '#dde6ff', 'left', true);
        ctx.restore();
      }
    }
    // mód-szövegek
    if (g.mode === 'clear') {
      const mt = g.modeTime || 0, a = Math.min(1, mt / 0.25);
      ctx.globalAlpha = a;
      txt('KÖTELÉK MEGSEMMISÍTVE', cx, 560, 36, '#7dff8a', 'center');
      if (ov.bonus) txt('BÓNUSZ +' + ov.bonus, cx, 616, 28, '#ffe04a', 'center');
      ctx.globalAlpha = 1;
    } else if (g.mode === 'retreat' || g.mode === 'hangar') {
      const blink = (Math.floor(time * 3) & 1) ? 1 : 0.55;
      ctx.globalAlpha = blink; txt('VISSZAVONULÁS A HANGÁRBA…', cx, 600, 32, '#ffb050', 'center'); ctx.globalAlpha = 1;
    }
    if (g.mode === 'dying' || g.mode === 'gameover') {
      const t = g.mode === 'gameover' ? 1 : clamp((g.modeTime || 0) / (cf.player ? cf.player.dyingTime : 2.2), 0, 1);
      ctx.fillStyle = 'rgba(30,0,0,' + (0.7 * t * t) + ')'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(0,0,0,' + (0.55 * t) + ')'; ctx.fillRect(0, 0, W, H);
    }
  }

  // ---------- fő rajzolás ----------
  function safe(fn) {
    ctx.save();
    try { fn(); } catch (err) { if (!warned) { warned = true; if (typeof console !== 'undefined') console.warn('Render error', err); } }
    ctx.restore();
  }
  R.draw = function (game, dt, view) {
    if (!ctx) return;
    dt = clamp(dt || 0, 0, 0.05); time += dt;
    view = view || {};
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0; ctx.setLineDash([]);
    ctx.imageSmoothingEnabled = !isPixel();
    const mode = game && game.mode;
    const target = (mode === 'retreat' || mode === 'hangar') ? 7 : 1;
    starSpeed += (target - starSpeed) * Math.min(1, dt * 4);
    safe(() => drawStars(dt, starSpeed));
    if (!game) return;
    safe(() => stepParticles(dt));
    shake = Math.max(0, shake - dt * 28); vignette = Math.max(0, vignette - dt * 1.1); whiteFlash = Math.max(0, whiteFlash - dt * 1.6);
    // lövedékek füstje
    smokeAcc += dt;
    if (smokeAcc > 0.03) {
      smokeAcc = 0;
      const bs = game.bullets || [];
      for (let i = 0; i < bs.length && parts.length < PCAP - 80; i++) {
        const b = bs[i];
        if (b.kind === 'rocket' || b.kind === 'homing') {
          const l = Math.hypot(b.vx || 0, b.vy || 1) || 1;
          addP({ t: 'smoke', x: b.x - (b.vx || 0) / l * 12, y: b.y - (b.vy || 0) / l * 12, vx: rnd(-12, 12), vy: rnd(-12, 12), life: b.kind === 'rocket' ? 0.7 : 0.45, max: 1, sz: b.kind === 'rocket' ? 7 : 4, col: b.kind === 'rocket' ? '#ffb070' : '#a0ffb0', g: 0, drag: 1 });
        }
      }
    }
    ctx.save();
    if (shake > 0.2) ctx.translate(rnd(-shake, shake), rnd(-shake, shake));
    safe(() => (game.strikes || []).forEach(drawStrike));
    safe(() => drawPillars(dt));
    safe(() => (game.empWaves || []).forEach(drawEmp));
    safe(() => (game.enemyBullets || []).forEach((b) => { if (b.kind === 'beam') drawBeam(b); }));
    safe(() => (game.drops || []).forEach(drawDrop));
    safe(() => { // boss mag előbb, hogy a tornyok fölé kerüljenek
      const es = game.enemies || [];
      for (let i = 0; i < es.length; i++) if (es[i].type === 'bossCore') drawEnemy(game, es[i]);
      for (let i = 0; i < es.length; i++) if (es[i].type !== 'bossCore') drawEnemy(game, es[i]);
    });
    safe(() => (game.bullets || []).forEach((b) => {
      if (b.kind === 'rocket' && b.tx != null) {
        ctx.strokeStyle = 'rgba(255,176,80,0.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(b.tx, b.ty, 16, 0, 6.283); ctx.stroke();
      }
    }));
    safe(() => (game.bullets || []).forEach(playerBullet));
    safe(() => (game.enemyBullets || []).forEach((b) => { if (b.kind !== 'beam') enemyBullet(b); }));
    safe(() => drawPlayer(game));
    safe(drawParticles);
    safe(() => drawFloaters(dt));
    ctx.restore();
    if (vignette > 0.01) safe(() => { ctx.globalAlpha = clamp(vignette, 0, 1); ctx.fillStyle = vigGrad; ctx.fillRect(0, 0, W, H); });
    if (whiteFlash > 0.01) safe(() => { ctx.globalAlpha = clamp(whiteFlash * 0.5, 0, 0.6); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); });
    safe(() => drawHud(game, view));
    safe(() => drawOverlays(game, dt));
    safe(() => drawCrosshair(game, view));
  };

  GE.Render = R;
})(globalThis.GE = globalThis.GE || {});
