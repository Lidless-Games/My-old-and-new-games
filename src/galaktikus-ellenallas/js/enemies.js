// Galaktikus Ellenállás – ellenségek: raj, lecsapások, lövések, nyalábok, anyahajó.
// Tulajdonos: A2 ügynök. DOM nélkül fut, véletlen: game.rng().
(function (GE) {
  'use strict';
  const CFG = GE.config;
  const W = CFG.W, H = CFG.H;
  const CE = CFG.enemies, EB = CFG.enemyBullet, FM = CFG.formation, BS = CFG.boss;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const emit = (g, ev) => { (g.events || (g.events = [])).push(ev); };
  const spdMul = (g) => g.diff.enemySpeed * g.scale.speed;
  const fireMul = (g) => g.diff.enemyFire * g.scale.fire;
  const isBossPart = (e) => e.type === 'bossCore' || e.type === 'bossTurret';

  function mk(game, type) {
    const c = CE[type];
    const hp = Math.max(1, Math.ceil(c.hp * game.scale.hp - 1e-9));
    game._eid = (game._eid || 0) + 1;
    return { id: game._eid, type, x: 0, y: -100, w: c.w, h: c.h, hp, maxHp: hp, state: 'enter',
      col: 0, row: 0, t: 0, vx: 0, vy: 0, stun: 0, flash: 0, invuln: false, attachedTo: null, data: {} };
  }

  // A 9. szektorban (C.finalSector) erősebb, nagyobb főanyahajó jön.
  function bossCfg(game) {
    return (game.sector === CFG.finalSector) ? Object.assign({}, BS, CFG.finalBoss) : BS;
  }

  // ---------- raj ----------
  function slotPos(game, e) {
    const f = game.formation;
    const breath = 1 + FM.breathAmp * Math.sin(f.t * FM.breathSpeed * 2 * Math.PI);
    return { x: f.x + e.data.bx * breath, y: f.y + e.data.by * (1 + (breath - 1) * 0.5) };
  }

  function updateFormationBase(game) {
    const f = game.formation;
    f.x = W / 2 + f.swayAmp * Math.sin(f.t * FM.swaySpeed * 2 * Math.PI);
  }

  function spawnWave(game) {
    const scr = CFG.screens[game.screen - 1];
    if (!game.enemies) game.enemies = [];
    if (!game.enemyBullets) game.enemyBullets = [];
    if (!game.events) game.events = [];
    const isBoss = !!scr.boss;
    const yOff = isBoss ? bossCfg(game).y + 175 - FM.top : 0;   // a boss alatt sorakozik a drónsor
    let maxBx = 0;
    const list = [];
    scr.rows.forEach((row, ri) => {
      const type = row[0], n = row[1];
      for (let ci = 0; ci < n; ci++) {
        const e = mk(game, type);
        e.row = ri; e.col = ci;
        e.data.bx = (ci - (n - 1) / 2) * FM.colGap;
        e.data.by = ri * FM.rowGap;
        e.data.fcd = 0.5 + game.rng() * 2;
        maxBx = Math.max(maxBx, Math.abs(e.data.bx));
        list.push(e);
      }
    });
    const swayAmp = clamp(W / 2 - 26 - maxBx * (1 + FM.breathAmp), 0, FM.swayAmp);
    const maxDivers = CFG.dives.maxDivers[game.screen - 1];
    game.formation = { x: W / 2, y: FM.top + yOff, t: 0, swayAmp, maxBx, maxDivers,
      diveTimer: FM.enterTime + CFG.dives.interval * 0.6, retreating: false };
    updateFormationBase(game);

    // belépés: ívben fölülről, lépcsőzve (Galaga-szerű patakok)
    const N = list.length, gsize = 4, groups = Math.ceil(N / gsize);
    const dur = FM.enterTime * 0.5, maxDelay = FM.enterTime - dur;
    const within = 0.06 * (gsize - 1);
    const step = groups > 1 ? (maxDelay - within) / (groups - 1) : 0;
    list.forEach((e, i) => {
      const g = Math.floor(i / gsize);
      e.data.delay = g * step + (i % gsize) * 0.06;
      e.data.dur = dur;
      e.data.side = g % 2 === 0 ? -1 : 1;
      const s = slotPos(game, e);
      e.x = W / 2 + e.data.side * 300; e.y = -80;
      e.state = 'enter';
      e.data.sx = s.x; e.data.sy = s.y;
      game.enemies.push(e);
    });

    emit(game, { type: 'waveStart', sector: game.sector, screen: game.screen });
    if (game.sector === 1 && game.screen >= 1 && game.screen <= 5) {
      emit(game, { type: 'newEnemyType', enemyType: CFG.enemyIntroOrder[game.screen - 1] });
    }

    if (isBoss) {
      const BC = bossCfg(game), fin = game.sector === CFG.finalSector;
      const core = mk(game, 'bossCore');
      if (fin) {
        core.hp = core.maxHp = Math.ceil(core.hp * BC.hpMul);
        core.w = Math.round(core.w * BC.scale); core.h = Math.round(core.h * BC.scale);
        core.data.final = true;
      }
      core.x = W / 2; core.y = -170; core.invuln = true; core.state = 'enter';
      core.data.ph = 0; core.data.A = 190;
      game.enemies.push(core);
      bossCfg(game).turretOffsets.forEach((off, i) => {
        const t = mk(game, 'bossTurret');
        if (fin) t.hp = t.maxHp = Math.ceil(t.hp * BC.turretHpMul);
        t.attachedTo = core.id; t.state = 'formation';
        t.data.idx = i; t.data.cd = 1.5 + game.rng() * 1.5;
        t.x = core.x + off[0]; t.y = core.y + off[1];
        game.enemies.push(t);
      });
      game.boss = { coreId: core.id, phase: 1, final: fin };
      emit(game, { type: 'bossAppear' });
    } else {
      game.boss = null;
    }
  }

  // ---------- lövések ----------
  function pushBullet(game, x, y, vx, vy, kind, r) {
    game.enemyBullets.push({ x, y, vx, vy, r: r || EB.r, dmg: EB.dmg, kind: kind || 'bullet' });
  }
  function aimDir(game, x, y) {
    const p = game.player;
    let dx = p.x - x, dy = p.y - y;
    if (dy < 30) { dx = 0; dy = 1; }
    const l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
  }
  function fireEnemy(game, e, pattern) {
    const sp = spdMul(game);
    const bs = EB.speed * sp, x = e.x, y = e.y + e.h / 2;
    if (pattern === 'single') {
      pushBullet(game, x, y, 0, bs);
    } else if (pattern === 'aimed2') {
      const d = aimDir(game, x, y);
      pushBullet(game, x, y, d[0] * bs, d[1] * bs);
      e.data.burstT = 0.16;
    } else if (pattern === 'fan5') {
      const bb = EB.bombSpeed * sp;
      for (let i = -2; i <= 2; i++) {
        const a = i * 0.26;
        pushBullet(game, x, y, Math.sin(a) * bb, Math.cos(a) * bb, 'bomb', EB.r * 1.4);
      }
    } else return;
    emit(game, { type: 'enemyShot', kind: pattern, x, y });
  }
  function fireRate(game, e) { return CE[e.type].fireRate * fireMul(game); }

  function createBeam(game, owner, w, warnTime, fireTime, topOff) {
    const b = { kind: 'beam', x: owner.x, top: owner.y + topOff, bottom: H, w, warn: true, t: 0,
      warnTime, fireTime, ownerId: owner.id, dmg: EB.dmg, topOff };
    game.enemyBullets.push(b);
    emit(game, { type: 'beamWarn', x: owner.x });
    return b;
  }

  // ---------- lecsapások ----------
  function startDive(game, e) {
    const c = CE[e.type], p = game.player, d = e.data, rng = game.rng;
    d.started = true; d.t = 0; d.ph = rng() * 6.28;
    const rate = fireRate(game, e);
    d.fcd = rate > 0 ? (0.3 + 0.7 * rng()) / rate : 1e9;
    if (c.dive === 'straight') d.tx = clamp(p.x + (rng() - 0.5) * 120, 40, W - 40);
    else if (c.dive === 'arc') { d.dir = e.x < W / 2 ? 1 : -1; if (Math.abs(e.x - W / 2) < 80 && rng() < 0.5) d.dir = -d.dir; d.amp = 240 + rng() * 80; }
    else if (c.dive === 'homing') { d.ang = Math.PI / 2; d.s = c.speed * spdMul(game); d.passed = false; }
    else if (c.dive === 'slow') { d.phase = 'down'; d.ty = 540 + rng() * 100; d.hold = 0; }
    else if (c.dive === 'hover') { d.phase = 'go'; d.tx = clamp(p.x + (rng() - 0.5) * 60, 40, W - 40); d.ty = 550 + rng() * 150; }
    emit(game, { type: 'dive', x: e.x, y: e.y, enemyType: e.type });
  }

  function exitBottom(game, e) {
    if (e.data.summoned) { e.dead = true; return; }
    const s = slotPos(game, e);
    e.state = 'return'; e.x = s.x; e.y = -70; e.vx = 0; e.vy = 0;
  }

  function updateDive(game, e, dt) {
    const c = CE[e.type], p = game.player, d = e.data, sp = c.speed * spdMul(game);
    if (!d.started) {
      d.wait -= dt;
      const s = slotPos(game, e);
      e.x = s.x; e.y = s.y; e.vx = 0; e.vy = 0;
      if (d.wait > 0) return;
      startDive(game, e);
    }
    d.t += dt;
    let canFire = true;
    switch (c.dive) {
      case 'straight':
        e.vx = clamp((d.tx - e.x) * 1.5, -150, 150) + Math.sin(d.t * 3 + d.ph) * 35;
        e.vy = sp * Math.min(1, 0.5 + d.t);
        break;
      case 'arc':
        e.vx = d.dir * d.amp * Math.cos(d.t * 2.2 + d.ph * 0.1);
        e.vy = sp * 0.95;
        break;
      case 'homing': {
        canFire = false;
        if (!d.passed && e.y > p.y + 10) d.passed = true;
        if (!d.passed) {
          const want = Math.atan2(p.y - e.y, p.x - e.x);
          let df = want - d.ang;
          while (df > Math.PI) df -= 2 * Math.PI;
          while (df < -Math.PI) df += 2 * Math.PI;
          const turn = 1.5 * dt;
          d.ang += clamp(df, -turn, turn);
        }
        d.s = Math.min(d.s + c.accel * spdMul(game) * dt, c.speed * spdMul(game) * 2.6);
        e.vx = Math.cos(d.ang) * d.s; e.vy = Math.sin(d.ang) * d.s;
        break;
      }
      case 'slow':
        if (d.phase === 'down') {
          e.vy = sp; e.vx = Math.sin(d.t * 1.3 + d.ph) * 50;
          if (e.y >= d.ty) d.phase = 'hold';
        } else {
          d.hold += dt; e.vy = 0; e.vx = Math.sin(d.t * 1.3 + d.ph) * 80;
          if (d.hold > 3) { e.state = 'return'; e.vx = e.vy = 0; return; }
        }
        break;
      case 'hover': {
        canFire = false;
        if (d.phase === 'go') {
          const dx = d.tx - e.x, dy = d.ty - e.y, dist = Math.hypot(dx, dy);
          if (dist < 12) {
            d.phase = 'beam'; e.vx = e.vy = 0;
            d.beam = createBeam(game, e, c.beamWidth, c.beamWarn, c.beamTime, e.h / 2);
          } else {
            const v = sp * (Math.min(1, dist / 80) * 0.85 + 0.15);
            e.vx = dx / dist * v; e.vy = dy / dist * v;
          }
        } else if (d.phase === 'beam') {
          e.vx = e.vy = 0;
          if (game.enemyBullets.indexOf(d.beam) < 0) { d.phase = 'out'; e.state = 'return'; return; }
        }
        break;
      }
    }
    e.x += e.vx * dt; e.y += e.vy * dt;
    if (c.dive !== 'homing') e.x = clamp(e.x, 24, W - 24);
    if (canFire && c.fire !== 'none') {
      d.fcd -= dt;
      if (d.fcd <= 0) {
        if (e.y > 20 && e.y < p.y - 60) fireEnemy(game, e, c.fire);
        d.fcd = (0.7 + 0.6 * game.rng()) / Math.max(0.01, fireRate(game, e));
      }
    }
    if (e.y > H + 60 || e.x < -100 || e.x > W + 100) exitBottom(game, e);
  }

  function updateReturn(game, e, dt) {
    const s = slotPos(game, e);
    const dx = s.x - e.x, dy = s.y - e.y, dist = Math.hypot(dx, dy);
    if (dist < 10) { e.state = 'formation'; e.x = s.x; e.y = s.y; e.vx = e.vy = 0; e.data.started = false; e.data.fcd = 1 + game.rng() * 2; return; }
    const v = clamp(dist * 3.5, 140, 480);
    const k = Math.min(v * dt, dist) / dist;
    e.vx = dx / dist * v; e.vy = dy / dist * v;
    e.x += dx * k; e.y += dy * k;
  }

  function updateEnter(game, e, dt) {
    const d = e.data;
    e.t += dt;
    const u = (e.t - d.delay) / d.dur;
    const s = slotPos(game, e);
    if (u >= 1) { e.state = 'formation'; e.x = s.x; e.y = s.y; e.vx = e.vy = 0; return; }
    if (u <= 0) { e.x = W / 2 + d.side * 300; e.y = -80; return; }
    const side = d.side;
    const p0x = W / 2 + side * 300, p0y = -80;
    const p1x = W / 2 + side * 380, p1y = 520;
    const p2x = s.x + side * 90, p2y = s.y + 280;
    const t = u * u * (3 - 2 * u) * 0.35 + u * 0.65, m = 1 - t;
    const nx = m * m * m * p0x + 3 * m * m * t * p1x + 3 * m * t * t * p2x + t * t * t * s.x;
    const ny = m * m * m * p0y + 3 * m * m * t * p1y + 3 * m * t * t * p2y + t * t * t * s.y;
    e.vx = (nx - e.x) / Math.max(dt, 1e-3); e.vy = (ny - e.y) / Math.max(dt, 1e-3);
    e.x = nx; e.y = ny;
  }

  function scheduleDives(game, dt) {
    const f = game.formation;
    if (f.retreating || f.t < FM.enterTime + 0.2) return;
    f.diveTimer -= dt;
    if (f.diveTimer > 0) return;
    const interval = CFG.dives.interval / (game.diff.diveRate * game.scale.dive);
    let divers = 0;
    const pool = [];
    for (const e of game.enemies) {
      if (e.dead || e.attachedTo || isBossPart(e) || e.data.summoned) continue;
      if (e.state === 'dive') divers++;
      else if (e.state === 'formation' && e.stun <= 0) pool.push(e);
    }
    const free = f.maxDivers - divers;
    if (free <= 0 || pool.length === 0) { f.diveTimer = 0.4; return; }
    f.diveTimer = interval * (0.8 + 0.4 * game.rng());
    const n = Math.min(free, 1 + Math.floor(game.rng() * CFG.dives.groupMax), pool.length);
    // vezér: a szélső oszlopokat előnyben részesítjük
    let total = 0;
    const wts = pool.map((e) => { const w = 1 + 2.5 * Math.abs(e.data.bx) / Math.max(1, f.maxBx); total += w; return w; });
    let r = game.rng() * total, li = 0;
    for (; li < pool.length - 1; li++) { r -= wts[li]; if (r <= 0) break; }
    const leader = pool[li];
    const group = [leader];
    if (n > 1) {
      const escort = game.rng() < 0.45;
      const others = pool.filter((e) => e !== leader);
      others.sort((a, b) => {
        const sa = Math.abs(a.data.bx - leader.data.bx) + (escort ? (a.row === leader.row + 1 ? 0 : 400) : Math.abs(a.row - leader.row) * 400);
        const sb = Math.abs(b.data.bx - leader.data.bx) + (escort ? (b.row === leader.row + 1 ? 0 : 400) : Math.abs(b.row - leader.row) * 400);
        return sa - sb;
      });
      for (let i = 0; i < n - 1 && i < others.length; i++) group.push(others[i]);
    }
    group.forEach((e, k) => { e.state = 'dive'; e.data.started = false; e.data.wait = k * 0.25; });
  }

  // ---------- anyahajó ----------
  function checkBossPhase(game) {
    const b = game.boss;
    if (!b) return;
    const core = game.enemies.find((e) => e.id === b.coreId);
    if (!core || core.dead) return;
    let alive = 0;
    for (const e of game.enemies) if (!e.dead && e.attachedTo === core.id) alive++;
    if (b.phase === 1 && alive === 0 && core.state !== 'enter') {
      b.phase = 2; core.invuln = false;
      core.data.fcd = 1; core.data.beamT = bossCfg(game).beamInterval * 0.7; core.data.spawnT = bossCfg(game).spawnInterval * 0.6;
      emit(game, { type: 'bossPhase', phase: 2 });
    } else if (b.phase === 1 && alive === 0) {
      core.invuln = false;
    }
    if (b.phase === 2 && core.hp / core.maxHp < 0.35) {
      b.phase = 3;
      emit(game, { type: 'bossPhase', phase: 3 });
    }
  }

  function updateBoss(game, dt) {
    const b = game.boss;
    if (!b) return;
    const core = game.enemies.find((e) => e.id === b.coreId);
    if (!core || core.dead || core.state === 'retreat') return;
    const d = core.data;
    const stunned = d.stunned;
    const ph3 = b.phase >= 3;
    const speedK = ph3 ? 1.6 : 1;
    if (core.state === 'enter') {
      if (!stunned) core.t += dt;
      const u = clamp(core.t / 2, 0, 1);
      core.y = -170 + (bossCfg(game).y + 170) * (1 - (1 - u) * (1 - u));
      if (u >= 1) core.state = 'formation';
    } else if (!stunned) {
      d.ph += dt * bossCfg(game).speed * speedK / d.A;
      core.x = W / 2 + Math.sin(d.ph) * d.A;
    }
    let alive = 0;
    for (const e of game.enemies) {
      if (e.dead || e.attachedTo !== core.id) continue;
      alive++;
      const off = bossCfg(game).turretOffsets[e.data.idx];
      e.x = core.x + off[0]; e.y = core.y + off[1];
    }
    if (alive > 0) core.invuln = true;
    checkBossPhase(game);
    if (core.state !== 'formation') return;
    const m = fireMul(game) * speedK;
    if (b.phase === 1) {
      for (const e of game.enemies) {
        if (e.dead || e.attachedTo !== core.id || e.data.stunned) continue;
        e.data.cd -= dt;
        if (e.data.cd <= 0) {
          const bs = EB.speed * spdMul(game);
          const dir = aimDir(game, e.x, e.y + 20);
          pushBullet(game, e.x, e.y + 20, dir[0] * bs, dir[1] * bs);
          emit(game, { type: 'enemyShot', kind: 'single', x: e.x, y: e.y });
          e.data.cd = (0.7 + 0.6 * game.rng()) / (bossCfg(game).turretFire * m);
        }
      }
      return;
    }
    if (stunned) return;
    d.fcd -= dt;
    if (d.fcd <= 0) {
      const bs = EB.speed * spdMul(game) * 0.9, x = core.x, y = core.y + core.h / 2 - 20;
      const dir = aimDir(game, x, y), a0 = Math.atan2(dir[1], dir[0]);
      for (let i = -2; i <= 2; i++) {
        const a = a0 + i * 0.22;
        pushBullet(game, x, y, Math.cos(a) * bs, Math.sin(a) * bs);
      }
      emit(game, { type: 'enemyShot', kind: 'spread', x, y });
      d.fcd = (0.8 + 0.4 * game.rng()) / (bossCfg(game).coreFire * m);
    }
    d.beamT -= dt * (ph3 ? 1.4 : 1);
    if (d.beamT <= 0) {
      createBeam(game, core, 44, 1.0, 1.2, 0);
      d.beamT = bossCfg(game).beamInterval;
    }
    d.spawnT -= dt * (ph3 ? 1.5 : 1);
    if (d.spawnT <= 0) {
      d.spawnT = bossCfg(game).spawnInterval;
      let n = 0;
      for (const e of game.enemies) if (!e.dead && e.data.summoned) n++;
      if (n <= 4) {
        for (let i = 0; i < 2; i++) {
          const e = mk(game, 'drone');
          e.state = 'dive'; e.x = core.x + (i ? 60 : -60); e.y = core.y + core.h / 2;
          e.data.summoned = true; e.data.wait = 0; e.data.bx = 0; e.data.by = 0;
          e.row = -1; e.col = -1;
          startDive(game, e);
          game.enemies.push(e);
        }
      }
    }
  }

  // ---------- fő frissítés ----------
  function update(game, dt) {
    const f = game.formation;
    if (!f) return;
    f.t += dt;
    updateFormationBase(game);

    const enemies = game.enemies;
    // első sor: nincs alatta másik formációs hajó az oszlopában
    const front = {};
    for (const e of enemies) {
      if (e.dead || e.state !== 'formation' || e.attachedTo || e.row < 0) continue;
      const k = Math.round(e.data.bx);
      if (front[k] === undefined || e.data.by > front[k]) front[k] = e.data.by;
    }

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead) continue;
      if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);
      if (e.state === 'retreat') {
        e.y -= 1100 * dt; e.vy = -1100;
        if (e.y < -220) e.dead = true;
        continue;
      }
      const stunned = e.stun > 0;
      if (stunned) e.stun -= dt;
      e.data.stunned = stunned;
      if (e.attachedTo || e.type === 'bossCore') continue;
      if (stunned) continue;
      if (e.data.burstT > 0) {
        e.data.burstT -= dt;
        if (e.data.burstT <= 0) {
          const bs = EB.speed * spdMul(game), dir = aimDir(game, e.x, e.y + e.h / 2);
          pushBullet(game, e.x, e.y + e.h / 2, dir[0] * bs, dir[1] * bs);
        }
      }
      switch (e.state) {
        case 'enter': updateEnter(game, e, dt); break;
        case 'formation': {
          const s = slotPos(game, e), k = 1 - Math.exp(-dt * 25);
          e.x += (s.x - e.x) * k; e.y += (s.y - e.y) * k;
          const c = CE[e.type];
          const rate = c.fireRate * fireMul(game) * FM.formationFire;
          if (rate > 0 && c.fire !== 'none' && c.fire !== 'beam' && !f.retreating) {
            e.data.fcd -= dt;
            if (e.data.fcd <= 0) {
              if (front[Math.round(e.data.bx)] === e.data.by && e.y > 20 && e.y < game.player.y - 100) fireEnemy(game, e, c.fire);
              e.data.fcd = (0.7 + 0.6 * game.rng()) / rate;
            }
          }
          break;
        }
        case 'dive': updateDive(game, e, dt); break;
        case 'return': updateReturn(game, e, dt); break;
      }
    }

    updateBoss(game, dt);
    scheduleDives(game, dt);

    // lövedékek és nyalábok
    const eb = game.enemyBullets;
    if (eb.length) {
      let byId = null;
      let w = 0;
      for (let i = 0; i < eb.length; i++) {
        const b = eb[i];
        if (b.kind === 'beam') {
          if (!byId) { byId = new Map(); for (const e of enemies) byId.set(e.id, e); }
          const o = byId.get(b.ownerId);
          if (!o || o.dead || o.state === 'retreat') continue;
          b.x = o.x; b.top = o.y + b.topOff;
          if (!o.data.stunned) {
            b.t += dt;
            if (b.warn && b.t >= b.warnTime) { b.warn = false; b.t = 0; emit(game, { type: 'beamFire', x: b.x }); }
            else if (!b.warn && b.t >= b.fireTime) continue;
          }
          eb[w++] = b;
          continue;
        }
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.x < -40 || b.x > W + 40 || b.y < -40 || b.y > H + 40) continue;
        eb[w++] = b;
      }
      eb.length = w;
    }

    // halottak kiszedése (helyben)
    let w = 0;
    for (let i = 0; i < enemies.length; i++) if (!enemies[i].dead) enemies[w++] = enemies[i];
    enemies.length = w;
  }

  // ---------- sebzés, halál, vég ----------
  function damage(game, e, dmg) {
    if (e.dead || e.invuln) return false;
    e.hp -= dmg;
    e.flash = 0.1;
    if (e.hp <= 0) { e.dead = true; return true; }
    return false;
  }

  function removeBeamsOf(game, id) {
    const eb = game.enemyBullets;
    let w = 0;
    for (let i = 0; i < eb.length; i++) if (!(eb[i].kind === 'beam' && eb[i].ownerId === id)) eb[w++] = eb[i];
    eb.length = w;
  }

  function onKilled(game, e) {
    e.dead = true;
    removeBeamsOf(game, e.id);
    if (e.type === 'bossCore') {
      for (const o of game.enemies) if (o.attachedTo === e.id) { o.dead = true; }
      if (game.boss && game.boss.coreId === e.id) game.boss = null;
    } else if (e.type === 'bossTurret') {
      checkBossPhase(game);
    }
  }

  function isCleared(game) {
    for (const e of game.enemies) if (!e.dead) return false;
    return true;
  }

  function retreat(game) {
    for (const e of game.enemies) if (!e.dead) { e.state = 'retreat'; e.vx = 0; e.vy = -1100; }
    game.enemyBullets.length = 0;
    if (game.formation) game.formation.retreating = true;
  }

  GE.Enemies = { spawnWave, update, damage, onKilled, isCleared, retreat };
})(globalThis.GE = globalThis.GE || {});
