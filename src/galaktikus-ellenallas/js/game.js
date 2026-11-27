// Galaktikus Ellenállás – játékállapot és játéklogika (DOM nélkül).
// Koordináták: a játékos és az ellenségek x,y-ja a KÖZÉPPONT; w,h a teljes méret.
(function (GE) {
  'use strict';
  const cfg = () => GE.config;
  const MODES_ACTIVE = { play: 1, clear: 1 };

  // ---------- Segédek ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const emit = (game, ev) => { game.events.push(ev); };
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const alive = (e) => e.hp > 0 && !e._killed && !e.dead;
  function circleRect(cx, cy, r, e) {
    const dx = Math.max(Math.abs(cx - e.x) - e.w / 2, 0);
    const dy = Math.max(Math.abs(cy - e.y) - e.h / 2, 0);
    return dx * dx + dy * dy <= r * r;
  }
  function weightedPick(game, keys, weights) {
    let total = 0;
    for (const k of keys) total += weights[k] || 0;
    let r = game.rng() * total;
    for (const k of keys) { r -= weights[k] || 0; if (r <= 0) return k; }
    return keys[keys.length - 1];
  }
  const dmgMul = (p) => (p.temps.dmg2 > 0 ? 2 : 1);

  // ---------- Létrehozás / statok ----------
  function create(opts) {
    const c = cfg();
    const diffId = opts.difficulty || 'normal';
    const sector = opts.sector || 1;
    const stats = opts.stats;
    const game = {
      mode: 'play', diffId, diff: c.difficulties[diffId], stats, sector, screen: opts.screen || 1,
      time: 0, rng: opts.rng || mulberry32(Date.now() & 0x7fffffff), scale: c.sectorScale(sector),
      modeTime: 0, waveTime: 0, enemyTimeScale: 1,
      player: {
        x: c.W / 2, y: c.player.y, w: c.player.w, h: c.player.h, hp: stats.maxHp, maxHp: stats.maxHp,
        speed: stats.speed, alive: true, invuln: 0, shieldOn: false,
        shieldEnergy: stats.shield.capacity, shieldMax: stats.shield.capacity, shieldRecharge: stats.shield.recharge,
        fireCd: [], secCd: [], secSel: 0,
        temps: { spread: 0, rapid: 0, dmg2: 0, slowmo: 0 },
        hullId: stats.hullId, color: stats.color, vx: 0,
      },
      bullets: [], enemies: [], enemyBullets: [], drops: [], strikes: [], empWaves: [],
      formation: { x: 0, y: 0, t: 0 }, boss: null,
      runCredits: 0, kills: 0, events: [],
    };
    sizeArrays(game);
    spawnWave(game);
    return game;
  }

  function sizeArrays(game) {
    const p = game.player, s = game.stats;
    while (p.fireCd.length < s.primaries.length) p.fireCd.push(0);
    p.fireCd.length = s.primaries.length;
    while (p.secCd.length < s.secondaries.length) p.secCd.push(0);
    p.secCd.length = s.secondaries.length;
    p.secSel = s.secondaries.length ? clamp(p.secSel, 0, s.secondaries.length - 1) : 0;
  }

  // Új hajótest-statok; a HP- és pajzsarány megmarad.
  function applyStats(game, stats) {
    const p = game.player;
    const hpRatio = p.maxHp > 0 ? p.hp / p.maxHp : 1;
    const shRatio = p.shieldMax > 0 ? p.shieldEnergy / p.shieldMax : 1;
    game.stats = stats;
    p.maxHp = stats.maxHp;
    p.hp = p.alive ? clamp(Math.round(hpRatio * stats.maxHp), 1, stats.maxHp) : 0;
    p.speed = stats.speed;
    p.hullId = stats.hullId;
    p.color = stats.color;
    p.shieldMax = stats.shield.capacity;
    p.shieldRecharge = stats.shield.recharge;
    p.shieldEnergy = clamp(shRatio * p.shieldMax, 0, p.shieldMax);
    sizeArrays(game);
  }
  function repair(game, hp) {
    const p = game.player;
    if (!p.alive) return;
    p.hp = Math.min(p.maxHp, p.hp + hp);
  }

  function spawnWave(game) {
    game.waveTime = 0;
    if (GE.Enemies) GE.Enemies.spawnWave(game);
  }

  function setMode(game, mode) { game.mode = mode; game.modeTime = 0; }

  // ---------- Visszavonulás / hangár ----------
  function requestRetreat(game) {
    if (!MODES_ACTIVE[game.mode]) return;
    const p = game.player;
    if (p.shieldOn) { p.shieldOn = false; emit(game, { type: 'shieldOff' }); }
    setMode(game, 'retreat');
    game.retreatDir = p.x < cfg().W / 2 ? -1 : 1;
    game.enemyBullets.length = 0;
    game.strikes.length = 0;
    game.bullets.length = 0;
    emit(game, { type: 'retreatStart' });
    if (GE.Enemies) GE.Enemies.retreat(game);
  }

  function resumeFromHangar(game, stats) {
    const c = cfg(), p = game.player;
    applyStats(game, stats);
    p.alive = true;
    p.x = clamp(p.x, c.player.minX, c.player.maxX);
    p.y = c.H + 80;
    p.invuln = c.player.returnTime + 0.5;
    p.shieldOn = false;
    game.enemies = []; game.bullets = []; game.enemyBullets = [];
    game.strikes = []; game.empWaves = []; game.drops = [];
    game.boss = null;
    setMode(game, 'return');
    emit(game, { type: 'returnStart' });
    spawnWave(game);
  }

  // ---------- Ölés, jutalom, dobások ----------
  function handleKill(game, e) {
    const c = cfg(), ec = c.enemies[e.type];
    e._killed = true;
    game.kills += 1;
    if (ec) {
      const amount = Math.max(1, Math.round(ec.credit * game.scale.credit * game.diff.credit * c.creditMul));
      game.runCredits += amount;
      emit(game, { type: 'credits', x: e.x, y: e.y, amount });
    }
    const big = e.type === 'bossCore';
    const size = big ? 'xl' : (e.type === 'bomber' || e.type === 'lancer' || e.type === 'bossTurret') ? 'm' : 's';
    emit(game, { type: 'explosion', x: e.x, y: e.y, size, color: ec ? ec.color : '#fff' });
    const isBoss = big || e.type === 'bossTurret';
    if (!isBoss && ec) {
      if (game.rng() < c.drops.tempChance) spawnTempDrop(game, e.x, e.y);
      if (game.rng() < c.drops.partChance * (ec.partMul || 0) * game.diff.partDrop) spawnPartDrop(game, e.x, e.y);
    }
    if (big) {
      emit(game, { type: 'bossDie', x: e.x, y: e.y });
      for (let i = 0; i < c.drops.bossParts; i++) spawnPartDrop(game, e.x + (i - 0.5) * 60, e.y);
      for (let i = 0; i < c.drops.bossTemps; i++) spawnTempDrop(game, e.x + (i - 1) * 60, e.y);
    }
    if (GE.Enemies) GE.Enemies.onKilled(game, e);
  }
  function spawnTempDrop(game, x, y) {
    const c = cfg();
    const temp = weightedPick(game, c.tempOrder, c.tempWeights);
    game.drops.push({ x, y, vy: c.drops.fallSpeed, type: 'temp', temp });
  }
  function spawnPartDrop(game, x, y) {
    const c = cfg();
    const w = c.drops.tierWeights(game.sector);
    let r = game.rng() * (w[0] + w[1] + w[2]);
    let tier = 1;
    if (r > w[0]) { r -= w[0]; tier = r > w[1] ? 3 : 2; }
    const partId = c.partOrder[Math.floor(game.rng() * c.partOrder.length) % c.partOrder.length];
    game.drops.push({ x, y, vy: c.drops.fallSpeed, type: 'part', partId, tier });
  }

  // Sebzés egy ellenségnek; ölés esetén jutalom. Igaz, ha meghalt.
  function hurtEnemy(game, e, dmg) {
    if (!alive(e)) return false;
    const dead = GE.Enemies.damage(game, e, dmg);
    if (dead) { handleKill(game, e); return true; }
    return false;
  }
  function areaDamage(game, x, y, r, dmg) {
    for (const e of game.enemies.slice()) {
      if (!alive(e) || e.invuln) continue;
      if (!circleRect(x, y, r, e)) continue;
      emit(game, { type: 'enemyHit', x: e.x, y: e.y });
      hurtEnemy(game, e, dmg);
    }
  }

  // ---------- Játékos ----------
  function movePlayer(game, dt, input) {
    const c = cfg(), p = game.player;
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    p.vx = dir * p.speed;
    p.x = clamp(p.x + p.vx * dt + (input.dragDX || 0), c.player.minX, c.player.maxX);
  }

  function fireBullet(game, x, y, ang, w, dmg, kind, pierce) {
    game.bullets.push({
      x, y, vx: Math.sin(ang) * w.speed, vy: -Math.cos(ang) * w.speed, r: w.r, dmg, kind,
      pierce, hit: new Set(), life: 3,
    });
  }
  function firePrimaries(game, dt, input) {
    const p = game.player;
    const rapid = p.temps.rapid > 0 ? cfg().temps.rapid.rateMul : 1;
    const side = (12 * Math.PI) / 180;
    game.stats.primaries.forEach((w, i) => {
      p.fireCd[i] = Math.max(0, p.fireCd[i] - dt);
      if (!input.fire || p.fireCd[i] > 0) return;
      p.fireCd[i] = 1 / (w.rate * rapid);
      const dmg = w.dmg * dmgMul(p);
      const x = p.x + w.offsetX, y = p.y - p.h / 2;
      const kind = w.pattern === 'pierce' ? 'plasma' : 'laser';
      const pierce = w.pattern === 'pierce' ? (w.pierce || 2) : 1;
      if (w.pattern === 'twin') {
        const g = (w.gap || 16) / 2;
        fireBullet(game, x - g, y, 0, w, dmg, kind, pierce);
        fireBullet(game, x + g, y, 0, w, dmg, kind, pierce);
      } else if (w.pattern === 'spread') {
        const n = w.count || 3, step = ((w.angle || 12) * Math.PI) / 180;
        for (let k = 0; k < n; k++) fireBullet(game, x, y, (k - (n - 1) / 2) * step, w, dmg, kind, pierce);
      } else {
        fireBullet(game, x, y, 0, w, dmg, kind, pierce);
      }
      if (p.temps.spread > 0) {
        fireBullet(game, x, y, -side, w, dmg, kind, pierce);
        fireBullet(game, x, y, side, w, dmg, kind, pierce);
      }
      emit(game, { type: 'playerShot', weapon: w.pattern });
    });
  }

  function nearestEnemy(game, x, y) {
    let best = null, bd = Infinity;
    for (const e of game.enemies) {
      if (!alive(e)) continue;
      const d = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  // Az összes kész másodlagos fegyver egyszerre sül el (mint a több elsődleges löveg).
  function fireSecondary(game, input) {
    const p = game.player, s = game.stats.secondaries;
    const t = input.secondary;
    if (!t || !s.length) return;
    let fired = 0;
    for (let i = 0; i < s.length; i++) if (!(p.secCd[i] > 0) && fireOneSecondary(game, i, t)) fired++;
    if (!fired) emit(game, { type: 'secondaryNotReady' });
  }
  function fireOneSecondary(game, i, t) {
    const p = game.player, w = game.stats.secondaries[i];
    const mul = dmgMul(p);
    if (w.kind === 'rocket') {
      const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy) || 1;
      game.bullets.push({
        x: p.x, y: p.y - p.h / 2, vx: (dx / d) * w.speed, vy: (dy / d) * w.speed, r: 7, dmg: w.dmg * mul,
        kind: 'rocket', pierce: 1, hit: new Set(), tx: t.x, ty: t.y, radius: w.radius, life: 4,
      });
    } else if (w.kind === 'homing') {
      const targets = game.enemies.filter(alive).sort((a, b) =>
        Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y)).slice(0, w.count);
      if (!targets.length) return false; // nincs mire lőni: nem fogy el a töltet
      for (let k = 0; k < w.count; k++) {
        const ang = (k - (w.count - 1) / 2) * 0.5; // legyezőszerűen indul
        const tg = targets[k % targets.length];
        game.bullets.push({
          x: p.x, y: p.y - p.h / 2, vx: Math.sin(ang) * w.speed, vy: -Math.cos(ang) * w.speed, r: 6,
          dmg: w.dmg * mul, kind: 'homing', pierce: 1, hit: new Set(), targetId: tg.id,
          speed: w.speed, turn: w.turn, ang, life: 5,
        });
      }
    } else if (w.kind === 'emp') {
      const r = w.radius;
      game.enemyBullets = game.enemyBullets.filter((b) =>
        b.kind === 'beam' ? Math.abs(b.x - p.x) > r : Math.hypot(b.x - p.x, b.y - p.y) > r);
      for (const e of game.enemies) {
        if (alive(e) && Math.hypot(e.x - p.x, e.y - p.y) <= r) e.stun = Math.max(e.stun || 0, w.stun);
      }
      game.empWaves.push({ x: p.x, y: p.y, r: 0, maxR: r });
      emit(game, { type: 'emp', x: p.x, y: p.y, r });
    } else if (w.kind === 'strike') {
      game.strikes.push({ x: t.x, y: t.y, r: w.radius, dmg: w.dmg * mul, t: 0, delay: w.delay, done: false });
      emit(game, { type: 'strikeMark', x: t.x, y: t.y });
    }
    p.secCd[i] = w.cooldown;
    emit(game, { type: 'secondaryFire', kind: w.kind });
    return true;
  }

  function updateShield(game, dt, input, canUse) {
    const p = game.player, c = cfg();
    const want = canUse && p.alive && input.shield;
    // Kimerült pajzs csak a gomb felengedése után kapcsolható újra (ne villogjon).
    if (!input.shield) p.shieldLatch = false;
    if (want && !p.shieldOn && !p.shieldLatch && p.shieldEnergy >= c.builtin.shieldMinToActivate) {
      p.shieldOn = true; emit(game, { type: 'shieldOn' });
    }
    if (p.shieldOn) {
      p.shieldEnergy = Math.max(0, p.shieldEnergy - dt);
      if (!want || p.shieldEnergy <= 0) {
        if (p.shieldEnergy <= 0) p.shieldLatch = true;
        p.shieldOn = false; emit(game, { type: 'shieldOff' });
      }
    } else {
      p.shieldEnergy = Math.min(p.shieldMax, p.shieldEnergy + p.shieldRecharge * dt);
    }
  }

  function hurtPlayer(game, dmg, x, y) {
    const p = game.player;
    p.hp -= dmg;
    p.invuln = cfg().player.invulnTime;
    emit(game, { type: 'playerHit', x, y });
    if (p.hp <= 0) {
      p.hp = 0; p.alive = false;
      if (p.shieldOn) { p.shieldOn = false; emit(game, { type: 'shieldOff' }); }
      setMode(game, 'dying');
      emit(game, { type: 'explosion', x: p.x, y: p.y, size: 'xl', color: p.color });
      emit(game, { type: 'playerDie', x: p.x, y: p.y });
    }
  }

  // ---------- Világ mozgatása ----------
  function updateBullets(game, dt) {
    const c = cfg(), out = 50;
    const list = game.bullets;
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i];
      b.life -= dt;
      if (b.kind === 'homing') steerHoming(game, b, dt);
      const px = b.x, py = b.y;
      b.x += b.vx * dt; b.y += b.vy * dt;
      let remove = false;
      if (b.kind === 'rocket') {
        // célpont elérése (vagy átlépése) -> robbanás
        const d0 = (b.tx - px) * b.vx + (b.ty - py) * b.vy;
        const d1 = (b.tx - b.x) * b.vx + (b.ty - b.y) * b.vy;
        if (d0 <= 0 || d1 <= 0) { explodeRocket(game, b, b.tx, b.ty); remove = true; }
      }
      if (!remove && (b.life <= 0 || b.y < -out || b.y > c.H + out || b.x < -out || b.x > c.W + out)) remove = true;
      if (!remove) remove = bulletVsEnemies(game, b);
      if (remove) list.splice(i, 1);
    }
  }
  function steerHoming(game, b, dt) {
    let tg = b.targetId != null ? game.enemies.find((e) => e.id === b.targetId && alive(e)) : null;
    if (!tg) {
      tg = nearestEnemy(game, b.x, b.y);
      b.targetId = tg ? tg.id : null;
    }
    if (tg) {
      const want = Math.atan2(tg.x - b.x, -(tg.y - b.y)); // 0 = fel
      let diff = want - b.ang;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      while (diff < -Math.PI) diff += 2 * Math.PI;
      const m = b.turn * dt;
      b.ang += clamp(diff, -m, m);
    }
    b.vx = Math.sin(b.ang) * b.speed;
    b.vy = -Math.cos(b.ang) * b.speed;
  }
  function explodeRocket(game, b, x, y) {
    emit(game, { type: 'missileExplode', x, y, r: b.radius });
    emit(game, { type: 'explosion', x, y, size: 'm', color: '#ffb347' });
    areaDamage(game, x, y, b.radius, b.dmg);
  }
  // Igaz, ha a lövedéket el kell távolítani.
  function bulletVsEnemies(game, b) {
    // A sebezhető célpontok elsőbbséget kapnak (pl. a sebezhetetlen anyahajó-mag
    // téglalapja átfedi a rajta ülő tornyokat – azokat el kell tudni találni).
    let shielded = false;
    for (const e of game.enemies.slice()) {
      if (!alive(e) || b.hit.has(e.id)) continue;
      if (!circleRect(b.x, b.y, b.r, e)) continue;
      if (e.invuln) { shielded = true; continue; }
      if (b.kind === 'rocket') { explodeRocket(game, b, b.x, b.y); return true; }
      b.hit.add(e.id);
      emit(game, { type: 'enemyHit', x: b.x, y: b.y });
      hurtEnemy(game, e, b.dmg);
      b.pierce -= 1;
      if (b.pierce <= 0) return true;
    }
    if (shielded) { emit(game, { type: 'deflect', x: b.x, y: b.y }); return true; }
    return false;
  }

  function updateStrikes(game, dt) {
    const list = game.strikes;
    for (let i = list.length - 1; i >= 0; i--) {
      const s = list[i];
      s.t += dt;
      if (!s.done && s.t >= s.delay) {
        s.done = true;
        emit(game, { type: 'strikeHit', x: s.x, y: s.y, r: s.r });
        emit(game, { type: 'explosion', x: s.x, y: s.y, size: 'l', color: '#ffe066' });
        areaDamage(game, s.x, s.y, s.r, s.dmg);
      }
      if (s.t >= s.delay + 0.35) list.splice(i, 1);
    }
  }
  function updateEmpWaves(game, dt) {
    const list = game.empWaves;
    for (let i = list.length - 1; i >= 0; i--) {
      const w = list[i];
      w.r += (w.maxR / 0.45) * dt;
      if (w.r >= w.maxR) list.splice(i, 1);
    }
  }
  function updateDrops(game, dt, canPick) {
    const c = cfg(), p = game.player, list = game.drops;
    for (let i = list.length - 1; i >= 0; i--) {
      const d = list[i];
      d.y += d.vy * dt;
      if (d.y > c.H + 50) { list.splice(i, 1); continue; }
      if (canPick && p.alive && Math.hypot(d.x - p.x, d.y - p.y) <= c.drops.pickupRadius + p.w / 2) {
        list.splice(i, 1);
        pickup(game, d);
      }
    }
  }
  function pickup(game, d) {
    const c = cfg(), p = game.player;
    const ev = { type: 'pickup', x: d.x, y: d.y, dropType: d.type };
    if (d.type === 'temp') {
      ev.temp = d.temp;
      const t = c.temps[d.temp];
      if (d.temp === 'shieldFill') p.shieldEnergy = p.shieldMax;
      else if (d.temp === 'repair') repair(game, 1);
      else if (d.temp === 'credits') {
        const amount = Math.round(t.amount * game.sector * c.creditMul);
        game.runCredits += amount;
        emit(game, { type: 'credits', x: d.x, y: d.y, amount });
      } else p.temps[d.temp] = t.duration;
    } else {
      ev.partId = d.partId; ev.tier = d.tier;
      emit(game, { type: 'partFound', partId: d.partId, tier: d.tier });
    }
    emit(game, ev);
  }

  // ---------- Ütközések a játékossal ----------
  function collidePlayer(game) {
    const p = game.player;
    if (!p.alive) return;
    const hw = p.w * 0.35, hh = p.h * 0.35;
    const list = game.enemyBullets;
    for (let i = list.length - 1; i >= 0 && p.alive; i--) {
      const b = list[i];
      if (b.kind === 'beam') {
        if (b.warn || Math.abs(b.x - p.x) >= b.w / 2 + hw) continue;
        if (typeof b.top === 'number' && p.y + hh < b.top) continue;
        if (p.shieldOn) {
          if (game.time - (game._beamBlock || -9) > 0.3) { game._beamBlock = game.time; emit(game, { type: 'shieldBlock', x: p.x, y: p.y - hh }); }
        } else if (p.invuln <= 0) hurtPlayer(game, b.dmg || 1, p.x, p.y);
        continue;
      }
      const dx = Math.max(Math.abs(b.x - p.x) - hw, 0), dy = Math.max(Math.abs(b.y - p.y) - hh, 0);
      if (dx * dx + dy * dy > b.r * b.r) continue;
      list.splice(i, 1);
      if (p.shieldOn) emit(game, { type: 'shieldBlock', x: b.x, y: b.y });
      else if (p.invuln <= 0) hurtPlayer(game, b.dmg || 1, b.x, b.y);
    }
    // ellenség-test ütközés (boss-részek nem)
    for (const e of game.enemies.slice()) {
      if (!p.alive) break;
      if (!alive(e) || e.invuln || e.type === 'bossCore' || e.type === 'bossTurret') continue;
      if (Math.abs(e.x - p.x) >= e.w / 2 + hw || Math.abs(e.y - p.y) >= e.h / 2 + hh) continue;
      if (p.shieldOn) emit(game, { type: 'shieldBlock', x: e.x, y: e.y });
      else if (p.invuln > 0) continue;
      else hurtPlayer(game, (cfg().enemies[e.type] || {}).contactDmg || 1, e.x, e.y);
      hurtEnemy(game, e, e.hp + 999);
    }
  }

  // ---------- Fő frissítés ----------
  function update(game, dt, input) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.05);
    input = input || {};
    const c = cfg(), p = game.player, mode = game.mode;
    if (mode === 'hangar' || mode === 'gameover') return;

    game.time += dt;
    game.modeTime += dt;
    game.waveTime += dt;
    p.invuln = Math.max(0, p.invuln - dt);
    for (const k of Object.keys(p.temps)) p.temps[k] = Math.max(0, p.temps[k] - dt);
    game.enemyTimeScale = p.temps.slowmo > 0 ? c.temps.slowmo.enemyScale : 1;
    const edt = dt * game.enemyTimeScale;

    if (MODES_ACTIVE[mode]) {
      if (input.hangar) { requestRetreat(game); return; }
      if (input.cycleSecondary && game.stats.secondaries.length > 1) {
        p.secSel = (p.secSel + 1) % game.stats.secondaries.length;
        emit(game, { type: 'secondaryCycle', index: p.secSel });
      }
      movePlayer(game, dt, input);
      for (let i = 0; i < p.secCd.length; i++) p.secCd[i] = Math.max(0, p.secCd[i] - dt);
      firePrimaries(game, dt, input);
      fireSecondary(game, input);
      updateShield(game, dt, input, true);
      if (GE.Enemies) GE.Enemies.update(game, edt);
      updateBullets(game, dt);
      updateStrikes(game, dt);
      updateEmpWaves(game, dt);
      updateDrops(game, dt, true);
      collidePlayer(game);

      if (game.mode === 'play' && game.waveTime > 0.2 && GE.Enemies.isCleared(game)) {
        const bonus = c.waveClearBonus(game.screen, game.sector);
        game.runCredits += bonus;
        emit(game, { type: 'credits', x: c.W / 2, y: c.H / 2, amount: bonus });
        emit(game, { type: 'waveClear', bonus });
        setMode(game, 'clear');
      } else if (game.mode === 'clear' && game.modeTime >= c.clearTime) {
        if (game.sector === c.finalSector && game.screen === c.screens.length && !game.endless) {
          // Az invázió elhárítva!
          game.runCredits += c.victoryBonus;
          emit(game, { type: 'credits', x: c.W / 2, y: c.H / 2, amount: c.victoryBonus });
          emit(game, { type: 'victory', bonus: c.victoryBonus });
          if (p.shieldOn) { p.shieldOn = false; emit(game, { type: 'shieldOff' }); }
          game.enemyBullets.length = 0;
          setMode(game, 'victory');
        } else advanceScreen(game);
      }
    } else if (mode === 'retreat') {
      p.x += game.retreatDir * 320 * dt;
      p.y += 650 * dt;
      if (GE.Enemies) GE.Enemies.update(game, edt);
      updateDrops(game, dt, false);
      updateEmpWaves(game, dt);
      if (game.modeTime >= c.player.retreatTime) {
        setMode(game, 'hangar');
        emit(game, { type: 'hangarReady' });
      }
    } else if (mode === 'return') {
      const k = Math.min(1, game.modeTime / c.player.returnTime);
      const e = 1 - (1 - k) * (1 - k);
      p.y = (c.H + 80) + (c.player.y - (c.H + 80)) * e;
      if (GE.Enemies) GE.Enemies.update(game, edt);
      updateDrops(game, dt, false);
      if (game.modeTime >= c.player.returnTime) {
        p.y = c.player.y;
        setMode(game, 'play');
      }
    } else if (mode === 'victory') {
      // ünnepi tűzijáték a háttérben
      updateBullets(game, dt);
      game._fw = (game._fw || 0) - dt;
      if (game._fw <= 0) {
        game._fw = 0.25 + game.rng() * 0.35;
        const cols = ['#ffd84f', '#4fd1ff', '#ff4fd8', '#7dff8a', '#ff7b4f'];
        emit(game, { type: 'explosion', x: 80 + game.rng() * (c.W - 160), y: 150 + game.rng() * 600,
                     size: game.rng() < 0.3 ? 'l' : 'm', color: cols[Math.floor(game.rng() * cols.length)] });
      }
    } else if (mode === 'dying') {
      if (GE.Enemies) GE.Enemies.update(game, edt);
      updateBullets(game, dt);
      updateStrikes(game, dt);
      updateEmpWaves(game, dt);
      updateDrops(game, dt, false);
      if (game.modeTime >= c.player.dyingTime) {
        setMode(game, 'gameover');
        emit(game, { type: 'gameOver' });
      }
    }
  }

  function advanceScreen(game) {
    game.screen += 1;
    if (game.screen > cfg().screens.length) {
      game.sector += 1;
      game.screen = 1;
      game.scale = cfg().sectorScale(game.sector);
    }
    game.enemyBullets.length = 0;
    setMode(game, 'play');
    spawnWave(game);
  }

  // Győzelem után folytatás végtelen módban (10. szektortól).
  function continueEndless(game) {
    game.endless = true;
    advanceScreen(game);
  }

  GE.Game = { create, update, requestRetreat, resumeFromHangar, applyStats, repair, continueEndless };
})(globalThis.GE = globalThis.GE || {});
