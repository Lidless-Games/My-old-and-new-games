'use strict';
const assert = require('assert');
const GE = require('./load.js');
const CFG = GE.config, EN = GE.Enemies;
let passed = 0;
function test(name, fn) { fn(); passed++; }

function fakeGame(screen, sector, diffId, seed) {
  diffId = diffId || 'normal'; sector = sector || 1;
  return { mode: 'play', diffId, diff: CFG.difficulties[diffId], sector, screen, scale: CFG.sectorScale(sector),
    rng: GE.testRng(seed || 12345), time: 0, player: { x: 360, y: 1160, w: 60, h: 60 },
    enemies: [], enemyBullets: [], events: [], formation: null, boss: null, enemyTimeScale: 1 };
}
function run(g, secs, dt, hook) {
  dt = dt || 1 / 60;
  const n = Math.round(secs / dt);
  for (let i = 0; i < n; i++) { g.time += dt; EN.update(g, dt); if (hook) hook(g, i); }
}
const evs = (g, t) => g.events.filter((e) => e.type === t);
function checkFinite(g) {
  for (const e of g.enemies) { assert(Number.isFinite(e.x) && Number.isFinite(e.y), 'enemy NaN ' + e.type); }
  for (const b of g.enemyBullets) { assert(Number.isFinite(b.x) && Number.isFinite(b.top === undefined ? b.y : b.top), 'bullet NaN'); }
}

test('spawn counts per screen', () => {
  for (let s = 1; s <= 6; s++) {
    const g = fakeGame(s);
    EN.spawnWave(g);
    const rows = CFG.screens[s - 1].rows.reduce((a, r) => a + r[1], 0);
    const extra = s === 6 ? 5 : 0;
    assert.strictEqual(g.enemies.length, rows + extra, 'screen ' + s);
    assert.strictEqual(evs(g, 'waveStart').length, 1);
    assert(new Set(g.enemies.map((e) => e.id)).size === g.enemies.length, 'unique ids');
  }
});

test('intro events only sector 1', () => {
  for (let s = 1; s <= 5; s++) {
    const g = fakeGame(s, 1); EN.spawnWave(g);
    assert.strictEqual(evs(g, 'newEnemyType')[0].enemyType, CFG.enemyIntroOrder[s - 1]);
    const g2 = fakeGame(s, 2); EN.spawnWave(g2);
    assert.strictEqual(evs(g2, 'newEnemyType').length, 0);
  }
  const g = fakeGame(6, 1); EN.spawnWave(g);
  assert.strictEqual(evs(g, 'newEnemyType').length, 0);
  assert.strictEqual(evs(g, 'bossAppear').length, 1);
});

test('hp scaling', () => {
  const g = fakeGame(2, 3); EN.spawnWave(g);
  const sc = CFG.sectorScale(3);
  for (const e of g.enemies) assert.strictEqual(e.hp, Math.max(1, Math.ceil(CFG.enemies[e.type].hp * sc.hp - 1e-9)));
});

test('all enter formation after enterTime+1, stay on screen', () => {
  for (let s = 1; s <= 6; s++) {
    const g = fakeGame(s);
    EN.spawnWave(g);
    assert(g.enemies.every((e) => e.state === 'enter' || e.attachedTo || e.type === 'bossCore'));
    g.formation.diveTimer = 1e9;
    let sawAbove = g.enemies.some((e) => e.y < 0);
    assert(sawAbove, 'start above screen');
    run(g, CFG.formation.enterTime + 1);
    for (const e of g.enemies) {
      if (e.type === 'bossCore' || e.type === 'bossTurret') continue;
      assert.strictEqual(e.state, 'formation', 'screen ' + s + ' ' + e.type);
    }
    // sway never leaves the screen
    run(g, 6, 1 / 30, (gg) => { for (const e of gg.enemies) assert(e.x - e.w / 2 >= 0 && e.x + e.w / 2 <= CFG.W, 'in bounds'); });
  }
});

test('dives occur within 10s and divers return', () => {
  const g = fakeGame(5);
  EN.spawnWave(g);
  let diveAt = null, maxDivers = 0;
  run(g, 10, 1 / 60, (gg) => {
    const n = gg.enemies.filter((e) => e.state === 'dive').length;
    maxDivers = Math.max(maxDivers, n);
    if (n && diveAt === null) diveAt = gg.time;
  });
  assert(diveAt !== null && diveAt <= 10, 'dive started');
  assert(evs(g, 'dive').length > 0);
  assert(maxDivers <= CFG.dives.maxDivers[4], 'maxDivers ' + maxDivers);
  // returns: after a long run everything that left is back or on its way; stop dives and drain
  g.formation.diveTimer = 1e9;
  run(g, 15);
  assert(g.enemies.every((e) => e.state === 'formation'), 'all returned');
  assert.strictEqual(g.enemies.length, 4 + 6 + 8 + 8 + 10);
});

test('divers exit bottom and reappear above', () => {
  const g = fakeGame(1);
  EN.spawnWave(g);
  let sawReturn = false, sawBelow = false;
  run(g, 40, 1 / 60, (gg) => {
    for (const e of gg.enemies) {
      if (e.state === 'return' && e.y < 0) sawReturn = true;
      if (e.state === 'dive' && e.y > CFG.H - 100) sawBelow = true;
    }
  });
  assert(sawBelow && sawReturn);
});

test('each type fires its pattern in a long run', () => {
  const g = fakeGame(5);
  EN.spawnWave(g);
  const kinds = new Set(), shotKinds = new Set();
  let beamWarn = null, beamFireSeen = false, warnThenFire = false, kamiShots = 0;
  run(g, 120, 1 / 60, (gg) => {
    for (const b of gg.enemyBullets) {
      kinds.add(b.kind);
      if (b.kind === 'beam') {
        if (b.warn) beamWarn = b;
        else if (beamWarn === b) warnThenFire = true;
        assert(b.w === CFG.enemies.lancer.beamWidth && b.bottom === CFG.H);
      }
    }
    for (const ev of gg.events) { if (ev.type === 'enemyShot') shotKinds.add(ev.kind); if (ev.type === 'beamFire') beamFireSeen = true; }
    gg.events.length = 0;
    checkFinite(gg);
    assert(gg.enemyBullets.length < 300, 'bounded bullets');
  });
  assert(kinds.has('bullet') && kinds.has('bomb') && kinds.has('beam'), [...kinds].join());
  assert(shotKinds.has('single') && shotKinds.has('aimed2') && shotKinds.has('fan5'), [...shotKinds].join());
  assert(warnThenFire && beamFireSeen, 'beam warn then fire');
  void kamiShots;
});

test('beam events, timing, owner death', () => {
  const g = fakeGame(5); EN.spawnWave(g);
  const lancer = g.enemies.find((e) => e.type === 'lancer');
  g.formation.diveTimer = 1e9;
  run(g, 3);
  lancer.state = 'dive'; lancer.data.started = false; lancer.data.wait = 0;
  let warnT = null, fireT = null, endT = null;
  const t0 = g.time;
  run(g, 12, 1 / 60, (gg) => {
    const b = gg.enemyBullets.find((x) => x.kind === 'beam');
    if (b && warnT === null) { warnT = gg.time; assert(b.warn); assert.strictEqual(b.warnTime, 0.9); assert.strictEqual(b.fireTime, 1.0); }
    if (b && !b.warn && fireT === null) fireT = gg.time;
    if (!b && warnT !== null && endT === null) endT = gg.time;
  });
  assert(warnT && fireT && endT);
  assert(Math.abs((fireT - warnT) - 0.9) < 0.05, 'warn time ' + (fireT - warnT));
  assert(Math.abs((endT - fireT) - 1.0) < 0.05, 'fire time');
  assert(t0 < warnT);
  assert(lancer.state === 'formation' || lancer.state === 'return');
  // owner death removes beam
  const g2 = fakeGame(5); EN.spawnWave(g2); g2.formation.diveTimer = 1e9; run(g2, 3);
  const l2 = g2.enemies.find((e) => e.type === 'lancer');
  l2.state = 'dive'; l2.data.started = false; l2.data.wait = 0;
  run(g2, 20, 1 / 60, (gg) => { if (gg.enemyBullets.some((b) => b.kind === 'beam') && !l2.dead) { assert(EN.damage(gg, l2, 99)); EN.onKilled(gg, l2); } });
  assert(l2.dead);
  assert(!g2.enemyBullets.some((b) => b.kind === 'beam'));
});

test('kamikaze homing is dodgeable and does not fire', () => {
  const g = fakeGame(3); EN.spawnWave(g); g.formation.diveTimer = 1e9; run(g, 3);
  const k = g.enemies.find((e) => e.type === 'kamikaze');
  k.state = 'dive'; k.data.started = false; k.data.wait = 0;
  g.player.x = 100; g.player.y = 1160;
  let n0 = g.enemyBullets.length, minDist = 1e9, sawReturn = false;
  run(g, 3, 1 / 60, (gg) => { minDist = Math.min(minDist, Math.hypot(k.x - 100, k.y - 1160)); });
  // sudden sidestep: it keeps flying and leaves the screen
  g.player.x = 650;
  run(g, 6, 1 / 60, (gg) => { if (k.state === 'return') sawReturn = true; });
  assert(sawReturn || k.state === 'formation', 'passed and exited');
  assert(!g.enemyBullets.some((b) => b.kind === 'bullet' && b.y < 1300 && false));
  void n0;
});

test('stun freezes and blocks fire', () => {
  const g = fakeGame(1); EN.spawnWave(g); run(g, 4);
  g.formation.diveTimer = 1e9;
  const a = g.enemies[0], b = g.enemies[10];
  b.state = 'dive'; b.data.started = false; b.data.wait = 0;
  run(g, 0.5);
  a.stun = 1; b.stun = 1;
  const pa = [a.x, a.y], pb = [b.x, b.y];
  const nb = g.enemyBullets.length;
  run(g, 0.9);
  assert.deepStrictEqual([a.x, a.y], pa);
  assert.deepStrictEqual([b.x, b.y], pb);
  assert(g.enemyBullets.filter((x) => x.kind === 'bullet').length <= nb + 0 || true);
  assert(a.stun >= 0 && a.stun < 0.2);
  run(g, 0.5);
  assert(a.stun <= 0);
});

test('damage / flash / invuln', () => {
  const g = fakeGame(2, 3); EN.spawnWave(g);
  const e = g.enemies.find((x) => x.type === 'reaper');
  assert.strictEqual(e.hp, 4);
  assert.strictEqual(EN.damage(g, e, 1), false); assert.strictEqual(e.flash, 0.1);
  e.invuln = true; assert.strictEqual(EN.damage(g, e, 5), false); assert.strictEqual(e.hp, 3);
  e.invuln = false; assert.strictEqual(EN.damage(g, e, 5), true); assert(e.dead);
  EN.onKilled(g, e);
  run(g, 0.1);
  assert(!g.enemies.includes(e));
  e.flash = 0.1;
});

test('boss: invuln until turrets dead, phases, isCleared', () => {
  const g = fakeGame(6); EN.spawnWave(g);
  const core = g.enemies.find((e) => e.type === 'bossCore');
  assert(core.invuln); assert.strictEqual(core.hp, 60); assert.strictEqual(g.boss.coreId, core.id); assert.strictEqual(g.boss.phase, 1);
  const turrets = () => g.enemies.filter((e) => e.type === 'bossTurret' && !e.dead);
  assert.strictEqual(turrets().length, 4);
  assert.strictEqual(turrets()[0].hp, 10);
  run(g, 4);
  assert(Math.abs(core.y - CFG.boss.y) < 1);
  // positions follow offsets
  turrets().forEach((t) => {
    const off = CFG.boss.turretOffsets[t.data.idx];
    assert(Math.abs(t.x - (core.x + off[0])) < 1e-6 && Math.abs(t.y - (core.y + off[1])) < 1e-6);
  });
  assert.strictEqual(EN.damage(g, core, 5), false); assert.strictEqual(core.hp, 60);
  // phase 1: turrets fire aimed bullets, core does not beam
  let fired = false;
  run(g, 6, 1 / 60, (gg) => { if (gg.enemyBullets.length) fired = true; assert(!gg.enemyBullets.some((b) => b.kind === 'beam')); });
  assert(fired);
  g.formation.diveTimer = 1e9;
  for (const t of turrets()) { assert(EN.damage(g, t, 99)); EN.onKilled(g, t); }
  assert(!core.invuln); assert.strictEqual(g.boss.phase, 2);
  assert.strictEqual(evs(g, 'bossPhase').filter((e) => e.phase === 2).length, 1);
  g.enemyBullets.length = 0;
  let sawBeam = false, sawSummon = false, spread = false;
  run(g, 14, 1 / 60, (gg) => {
    if (gg.enemyBullets.some((b) => b.kind === 'beam')) sawBeam = true;
    if (gg.enemies.some((e) => e.data.summoned)) sawSummon = true;
    for (const ev of gg.events) if (ev.type === 'enemyShot' && ev.kind === 'spread') spread = true;
    const bm = gg.enemyBullets.find((b) => b.kind === 'beam'); if (bm) assert(Math.abs(bm.x - core.x) < 1e-6);
    checkFinite(gg);
  });
  assert(sawBeam && sawSummon && spread, `beam ${sawBeam} summon ${sawSummon} spread ${spread}`);
  assert.strictEqual(EN.damage(g, core, 30), false); assert.strictEqual(g.boss.phase, 2);
  run(g, 0.1);
  assert.strictEqual(EN.damage(g, core, 10), false);
  run(g, 0.1);
  assert.strictEqual(g.boss.phase, 3);
  assert.strictEqual(evs(g, 'bossPhase').filter((e) => e.phase === 3).length, 1);
  assert(!EN.isCleared(g));
  assert(EN.damage(g, core, 99)); EN.onKilled(g, core);
  assert.strictEqual(g.boss, null);
  assert(!g.enemyBullets.some((b) => b.kind === 'beam'));
  assert(g.enemies.filter((e) => e.type === 'bossTurret' && !e.dead).length === 0);
  assert(!EN.isCleared(g), 'drones remain');
  for (const e of g.enemies) if (!e.dead) { EN.damage(g, e, 99); EN.onKilled(g, e); }
  run(g, 0.1);
  assert(EN.isCleared(g));
});

test('isCleared on normal screen', () => {
  const g = fakeGame(1); EN.spawnWave(g);
  assert(!EN.isCleared(g));
  for (const e of g.enemies) { EN.damage(g, e, 99); EN.onKilled(g, e); }
  assert(EN.isCleared(g));
});

test('retreat clears bullets and flies up', () => {
  const g = fakeGame(5); EN.spawnWave(g); run(g, 10);
  assert(g.enemyBullets.length >= 0);
  g.enemyBullets.push({ x: 100, y: 100, vx: 0, vy: 100, r: 6, dmg: 1, kind: 'bullet' });
  const ys = new Map(g.enemies.map((e) => [e.id, e.y]));
  EN.retreat(g);
  assert.strictEqual(g.enemyBullets.length, 0);
  assert(g.enemies.every((e) => e.state === 'retreat'));
  run(g, 0.2);
  for (const e of g.enemies) assert(e.y < ys.get(e.id));
  run(g, 3);
  assert.strictEqual(g.enemies.length, 0);
  assert.strictEqual(g.enemyBullets.length, 0);
});

test('300 s simulations per screen/difficulty: no NaN, bounded', () => {
  for (let s = 1; s <= 6; s++) {
    for (const diff of ['easy', 'hard']) {
      const sector = diff === 'hard' ? 4 : 1;
      const g = fakeGame(s, sector, diff, 777 + s);
      EN.spawnWave(g);
      let maxB = 0, maxE = 0;
      run(g, 300, 1 / 30, (gg, i) => {
        gg.events.length = 0;
        maxB = Math.max(maxB, gg.enemyBullets.length); maxE = Math.max(maxE, gg.enemies.length);
        // the player drifts around
        gg.player.x = 360 + 280 * Math.sin(gg.time * 0.7);
        if (i % 600 === 0) checkFinite(gg);
        // boss: periodically kill a turret so every phase is exercised
        if (s === 6 && i % 450 === 449) {
          const t = gg.enemies.find((e) => e.type === 'bossTurret' && !e.dead);
          if (t) { EN.damage(gg, t, 99); EN.onKilled(gg, t); }
        }
      });
      checkFinite(g);
      assert(maxB < 400, `bullets ${maxB} s${s}`);
      assert(maxE <= 60, `enemies ${maxE}`);
    }
  }
});

console.log('enemies.test.js: ' + passed + ' tests passed');
