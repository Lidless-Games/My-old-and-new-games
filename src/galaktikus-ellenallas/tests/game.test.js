// Gazdaság + játéklogika tesztek: node tests/game.test.js
const assert = require('assert');
const GE = require('./load.js');
const { Economy, Game, config: C } = GE;
// A kredit-összegeket ellenőrző tesztek a nyers (szorzó nélküli) értékekkel számolnak;
// a creditMul hatását külön teszt ellenőrzi a fájl végén.
const CREDIT_MUL = C.creditMul;
C.creditMul = 1;

// ---------- Teszt-ellenség modul (determinisztikus, a valódi enemies.js-től független) ----------
const RealEnemies = GE.Enemies;
let nextId = 1;
const Stub = {
  shoot: false,
  spawnWave(game) {
    game.enemies = [];
    const scr = C.screens[game.screen - 1];
    if (scr.boss) {
      game.enemies.push({ id: nextId++, type: 'bossCore', x: 360, y: 230, w: 320, h: 150, hp: 60, maxHp: 60, invuln: false, state: 'formation', stun: 0, data: {} });
      return;
    }
    for (let i = 0; i < 4; i++) {
      game.enemies.push({ id: nextId++, type: 'drone', x: 150 + i * 120, y: 200, w: 44, h: 36, hp: 1, maxHp: 1, invuln: false, state: 'formation', stun: 0, data: {} });
    }
  },
  update(game, dt) {
    for (let i = game.enemyBullets.length - 1; i >= 0; i--) {
      const b = game.enemyBullets[i];
      if (b.kind === 'beam') continue;
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.y > 1400 || b.y < -50 || b.x < -50 || b.x > 800) game.enemyBullets.splice(i, 1);
    }
    if (this.shoot && game.rng() < 0.15) {
      game.enemyBullets.push({ x: game.rng() * 720, y: 100, vx: 0, vy: 380, r: 6, dmg: 1, kind: 'bullet' });
    }
  },
  damage(game, e, dmg) { e.hp -= dmg; return e.hp <= 0; },
  onKilled(game, e) { const i = game.enemies.indexOf(e); if (i >= 0) game.enemies.splice(i, 1); },
  isCleared(game) { return game.enemies.every((e) => e.hp <= 0); },
  retreat(game) { game.enemies.forEach((e) => { e.state = 'retreat'; }); },
};
function useStub() { GE.Enemies = Stub; Stub.shoot = false; }

// ---------- Mini keretrendszer ----------
let passed = 0;
const failures = [];
function test(name, fn) {
  try { useStub(); fn(); passed++; }
  catch (e) { failures.push(name + ': ' + (e.stack || e)); }
}

// ---------- Segédek ----------
function mkPilot(diff, extra) {
  const p = {
    name: 'T', difficulty: diff || 'normal', credits: 300, spentTotal: 0, earnedTotal: 0, bestSector: 1, bestScreen: 1, runs: 0,
    hulls: ['vadasz'], activeHull: 'vadasz', parts: [], nextUid: 1, loadouts: { vadasz: [null, null, null, null] },
  };
  return Object.assign(p, extra || {});
}
function giveHull(p, id) { p.hulls.push(id); p.loadouts[id] = new Array(C.hulls[id].slots.length).fill(null); }
function newGame(opts) {
  const pilot = (opts && opts.pilot) || mkPilot('normal');
  const stats = Economy.computeStats(pilot, pilot.difficulty);
  return Game.create({ stats, difficulty: pilot.difficulty, rng: GE.testRng(7), sector: opts && opts.sector, screen: opts && opts.screen });
}
const NOIN = {};
function step(g, secs, input) { for (let t = 0; t < secs; t += 0.016) Game.update(g, 0.016, input || NOIN); }
function evs(g, type) { return g.events.filter((e) => e.type === type); }
function kill(g, e) { GE.Enemies.damage(g, e, 999); GE.Enemies.onKilled(g, e); }

// ================= GAZDASÁG =================
test('computeStats: vadász alap (builtin lövés/pajzs, nincs másodlagos)', () => {
  const s = Economy.computeStats(mkPilot('normal'), 'normal');
  assert.strictEqual(s.hullId, 'vadasz');
  assert.strictEqual(s.maxHp, 5);
  assert.ok(Math.abs(s.speed - 480) < 1e-9);
  assert.strictEqual(s.primaries.length, 1);
  assert.strictEqual(s.primaries[0].name, C.builtin.primary.name);
  assert.strictEqual(s.primaries[0].offsetX, 0);
  assert.strictEqual(s.secondaries.length, 0);
  assert.strictEqual(s.shield.capacity, C.builtin.shield.capacity);
});
test('computeStats: nehézség és hajótest HP', () => {
  const p = mkPilot('easy'); giveHull(p, 'rombolo'); p.activeHull = 'rombolo';
  assert.strictEqual(Economy.computeStats(p, 'easy').maxHp, 12); // 8*1.5
  assert.strictEqual(Economy.computeStats(p, 'hard').maxHp, 5);  // round(4.5)
  assert.strictEqual(Economy.computeStats(p, C.difficulties.normal).maxHp, 8); // round(7.5)
});
test('computeStats: Romboló két elsődleges, offsetX -18/+18, páncél hp', () => {
  const p = mkPilot('normal'); giveHull(p, 'rombolo'); p.activeHull = 'rombolo';
  let s = Economy.computeStats(p, 'normal');
  assert.strictEqual(s.primaries.length, 2);
  assert.deepStrictEqual(s.primaries.map((x) => x.offsetX), [-18, 18]);
  assert.strictEqual(s.primaries[0].name, 'Alaplézer');
  const a = Economy.addPart(p, 'armor', 2); const sp = Economy.addPart(p, 'spread', 3);
  assert.ok(Economy.install(p, 'rombolo', 4, a.uid).ok);
  assert.ok(Economy.install(p, 'rombolo', 1, sp.uid).ok);
  s = Economy.computeStats(p, 'normal');
  assert.strictEqual(s.maxHp, 8 + 2);
  assert.strictEqual(s.primaries[1].pattern, 'spread');
  assert.strictEqual(s.primaries[1].count, 5);
  assert.strictEqual(s.primaries[1].angle, 12);
  assert.strictEqual(s.primaries[0].pattern, 'single');
  assert.deepStrictEqual(s.primaries.map((x) => x.offsetX), [-18, 18]);
});
test('computeStats: hajtómű szorzó, pajzs, másodlagosak (Ostromló)', () => {
  const p = mkPilot('normal'); giveHull(p, 'ostromlo'); p.activeHull = 'ostromlo';
  const e = Economy.addPart(p, 'engine', 3), sh = Economy.addPart(p, 'shield', 2);
  const r = Economy.addPart(p, 'rocket', 1), em = Economy.addPart(p, 'emp', 3);
  Economy.install(p, 'ostromlo', 7, e.uid); Economy.install(p, 'ostromlo', 4, sh.uid);
  Economy.install(p, 'ostromlo', 2, r.uid); Economy.install(p, 'ostromlo', 3, em.uid);
  const s = Economy.computeStats(p, 'normal');
  assert.ok(Math.abs(s.speed - 400 * 0.75 * 1.4) < 1e-9);
  assert.strictEqual(s.shield.capacity, 3.5);
  assert.strictEqual(s.shield.recharge, 0.5);
  assert.deepStrictEqual(s.secondaries.map((x) => x.kind), ['rocket', 'emp']);
  assert.strictEqual(s.secondaries[1].radius, 520);
  assert.strictEqual(s.secondaries[1].tier, 3);
  assert.strictEqual(s.maxHp, 10);
});
test('computeStats: Felderítő két másodlagos, Vadász rakéta + ikerlézer', () => {
  const p = mkPilot('normal'); giveHull(p, 'felderito'); p.activeHull = 'felderito';
  Economy.install(p, 'felderito', 1, Economy.addPart(p, 'homing', 1).uid);
  Economy.install(p, 'felderito', 2, Economy.addPart(p, 'strike', 2).uid);
  const s = Economy.computeStats(p, 'normal');
  assert.strictEqual(s.secondaries.length, 2);
  assert.strictEqual(s.secondaries[0].count, 2);
  assert.strictEqual(s.secondaries[1].delay, 0.9);
  const q = mkPilot('normal');
  Economy.install(q, 'vadasz', 0, Economy.addPart(q, 'twin', 1).uid);
  const t = Economy.computeStats(q, 'normal');
  assert.strictEqual(t.primaries[0].pattern, 'twin'); assert.strictEqual(t.primaries[0].gap, 16);
});
test('értékek: partValue / sellPrice / upgradeCost / repairCost', () => {
  assert.strictEqual(Economy.partValue('laser', 1), 300);
  assert.strictEqual(Economy.partValue('laser', 2), 660);
  assert.strictEqual(Economy.sellPrice({ partId: 'laser', tier: 1 }), 120);
  assert.strictEqual(Economy.upgradeCost({ partId: 'laser', tier: 1 }), Math.round(360 * 1.1));
  assert.strictEqual(Economy.upgradeCost({ partId: 'laser', tier: 3 }), null);
  assert.strictEqual(Economy.repairCost(3), 360);
  const d = Economy.describePart({ partId: 'laser', tier: 2 });
  assert.strictEqual(d.name, 'Lézerágyú'); assert.strictEqual(d.tierLabel, 'Mk II'); assert.strictEqual(d.slotLabel, 'Elsődleges');
  assert.ok(d.text.length > 0);
});
test('spend / addCredits: spentTotal és earnedTotal', () => {
  const p = mkPilot();
  assert.strictEqual(Economy.spend(p, 301), false);
  assert.strictEqual(p.credits, 300); assert.strictEqual(p.spentTotal, 0);
  assert.strictEqual(Economy.spend(p, 100), true);
  assert.strictEqual(p.credits, 200); assert.strictEqual(p.spentTotal, 100);
  Economy.addCredits(p, 50);
  assert.strictEqual(p.credits, 250); assert.strictEqual(p.earnedTotal, 50); assert.strictEqual(p.spentTotal, 100);
});
test('buyPart: sikeres / kevés kredit', () => {
  const p = mkPilot();
  let r = Economy.buyPart(p, 'shield'); // 500 > 300
  assert.strictEqual(r.ok, false); assert.strictEqual(p.parts.length, 0); assert.strictEqual(p.spentTotal, 0);
  r = Economy.buyPart(p, 'laser');
  assert.ok(r.ok); assert.strictEqual(p.credits, 0); assert.strictEqual(p.spentTotal, 300);
  assert.strictEqual(p.parts[0].partId, 'laser'); assert.strictEqual(p.parts[0].tier, 1);
  assert.strictEqual(p.parts[0].uid, 'p1'); assert.strictEqual(p.nextUid, 2);
});
test('upgradePart + sellPart', () => {
  const p = mkPilot(); p.credits = 5000;
  const part = Economy.addPart(p, 'laser', 1);
  assert.ok(Economy.upgradePart(p, part.uid).ok);
  assert.strictEqual(part.tier, 2);
  assert.strictEqual(p.credits, 5000 - 396); assert.strictEqual(p.spentTotal, 396);
  assert.ok(Economy.upgradePart(p, part.uid).ok);
  assert.strictEqual(Economy.upgradePart(p, part.uid).ok, false);
  const before = p.credits;
  Economy.install(p, 'vadasz', 0, part.uid);
  const r = Economy.sellPart(p, part.uid);
  assert.ok(r.ok);
  assert.strictEqual(p.credits, before + Math.round(Economy.partValue('laser', 3) * 0.4));
  assert.strictEqual(p.parts.length, 0);
  assert.strictEqual(p.loadouts.vadasz[0], null);
  assert.strictEqual(Economy.sellPart(p, 'nincs').ok, false);
  const poor = mkPilot(); poor.credits = 0;
  const q = Economy.addPart(poor, 'laser', 1);
  assert.strictEqual(Economy.upgradePart(poor, q.uid).ok, false);
});
test('install / uninstall / áthelyezés / típus-ellenőrzés', () => {
  const p = mkPilot(); giveHull(p, 'felderito');
  const rk = Economy.addPart(p, 'rocket', 1), ls = Economy.addPart(p, 'laser', 1);
  assert.strictEqual(Economy.install(p, 'vadasz', 0, rk.uid).ok, false); // rossz típus
  assert.strictEqual(Economy.install(p, 'vadasz', 9, rk.uid).ok, false);
  assert.strictEqual(Economy.install(p, 'vadasz', 1, 'nincs').ok, false);
  assert.ok(Economy.install(p, 'vadasz', 1, rk.uid).ok);
  assert.deepStrictEqual(Economy.isInstalled(p, rk.uid), { hullId: 'vadasz', slotIndex: 1 });
  // áthelyezés másik hajó másik helyére
  assert.ok(Economy.install(p, 'felderito', 2, rk.uid).ok);
  assert.strictEqual(p.loadouts.vadasz[1], null);
  assert.deepStrictEqual(Economy.isInstalled(p, rk.uid), { hullId: 'felderito', slotIndex: 2 });
  // áthelyezés hajón belül
  assert.ok(Economy.install(p, 'felderito', 1, rk.uid).ok);
  assert.strictEqual(p.loadouts.felderito[2], null);
  assert.ok(Economy.install(p, 'felderito', 0, ls.uid).ok);
  assert.ok(Economy.uninstall(p, 'felderito', 0).ok);
  assert.strictEqual(Economy.isInstalled(p, ls.uid), null);
  assert.strictEqual(Economy.uninstall(p, 'felderito', 0).ok, false);
  assert.strictEqual(Economy.install(p, 'rombolo', 0, ls.uid).ok, false); // nincs meg a hajó
});
test('buyHull / setActiveHull', () => {
  const cost = C.hulls.felderito.cost;
  const p = mkPilot(); p.credits = cost + 500;
  assert.ok(Economy.buyHull(p, 'felderito').ok);
  assert.strictEqual(p.credits, 500); assert.strictEqual(p.spentTotal, cost);
  assert.strictEqual(p.loadouts.felderito.length, 5);
  assert.strictEqual(Economy.buyHull(p, 'felderito').ok, false);
  assert.strictEqual(Economy.buyHull(p, 'ostromlo').ok, false);
  assert.ok(Economy.setActiveHull(p, 'felderito').ok); assert.strictEqual(p.activeHull, 'felderito');
  assert.strictEqual(Economy.setActiveHull(p, 'rombolo').ok, false);
});
function loadedPilot(diff) {
  const p = mkPilot(diff); giveHull(p, 'rombolo'); p.activeHull = 'rombolo';
  const ids = [['laser', 0], ['spread', 1], ['rocket', 2], ['shield', 3], ['armor', 4]];
  for (const [pid, slot] of ids) Economy.install(p, 'rombolo', slot, Economy.addPart(p, pid, 1).uid);
  const spare = Economy.addPart(p, 'plasma', 1); // raktárban, nem veszhet el
  return { p, spare };
}
test('halál-büntetés: könnyű = semmi', () => {
  const { p } = loadedPilot('easy');
  assert.deepStrictEqual(Economy.applyDeathPenalty(p, () => 0.5), []);
  assert.strictEqual(p.parts.length, 6);
});
test('halál-büntetés: közepes = 1 véletlen beépített', () => {
  const { p, spare } = loadedPilot('normal');
  const lost = Economy.applyDeathPenalty(p, () => 0.5);
  assert.strictEqual(lost.length, 1);
  assert.strictEqual(p.parts.length, 5);
  assert.ok(!p.parts.find((x) => x.uid === lost[0].uid));
  assert.ok(!p.loadouts.rombolo.includes(lost[0].uid));
  assert.ok(p.parts.includes(spare));
  assert.strictEqual(p.loadouts.rombolo.filter((u) => u).length, 4);
  // rng szélsőértékek nem dobnak hibát
  const q = loadedPilot('normal').p;
  assert.strictEqual(Economy.applyDeathPenalty(q, () => 0.999999).length, 1);
  assert.deepStrictEqual(Economy.applyDeathPenalty(mkPilot('normal'), () => 0), []);
});
test('halál-büntetés: nehéz = az aktív hajó összes beépített alkatrésze', () => {
  const { p, spare } = loadedPilot('hard');
  giveHull(p, 'felderito');
  const other = Economy.addPart(p, 'rocket', 1); Economy.install(p, 'felderito', 1, other.uid);
  const lost = Economy.applyDeathPenalty(p, () => 0.1);
  assert.strictEqual(lost.length, 5);
  assert.strictEqual(p.loadouts.rombolo.filter((u) => u).length, 0);
  assert.ok(p.parts.includes(spare) && p.parts.includes(other));
  assert.strictEqual(p.parts.length, 2);
  assert.strictEqual(p.loadouts.felderito[1], other.uid);
});

// ================= JÁTÉK =================
test('create: kezdőállapot', () => {
  const g = newGame();
  assert.strictEqual(g.mode, 'play'); assert.strictEqual(g.sector, 1); assert.strictEqual(g.screen, 1);
  assert.strictEqual(g.player.hp, 5); assert.strictEqual(g.player.maxHp, 5);
  assert.strictEqual(g.player.y, C.player.y); assert.strictEqual(g.enemyTimeScale, 1);
  assert.strictEqual(g.enemies.length, 4);
  assert.strictEqual(g.player.fireCd.length, 1); assert.strictEqual(g.player.secCd.length, 0);
});
test('mozgás: balra/jobbra, kerítés, dragDX', () => {
  const g = newGame();
  const x0 = g.player.x;
  step(g, 0.2, { right: true });
  assert.ok(g.player.x > x0 + 80);
  step(g, 5, { left: true });
  assert.strictEqual(g.player.x, C.player.minX);
  step(g, 5, { right: true });
  assert.strictEqual(g.player.x, C.player.maxX);
  Game.update(g, 0.016, { dragDX: -100 });
  assert.ok(Math.abs(g.player.x - (C.player.maxX - 100)) < 1e-9);
  Game.update(g, 0.016, { dragDX: -9999 });
  assert.strictEqual(g.player.x, C.player.minX);
});
test('dt vágás 0.05-re', () => {
  const g = newGame();
  const x0 = g.player.x;
  Game.update(g, 10, { right: true });
  assert.ok(Math.abs(g.player.x - (x0 + g.player.speed * 0.05)) < 1e-6);
  assert.ok(Math.abs(g.time - 0.05) < 1e-9);
});
test('tüzelés: lövedékek, cooldown, esemény', () => {
  const g = newGame();
  Game.update(g, 0.016, { fire: true });
  assert.strictEqual(g.bullets.length, 1);
  assert.strictEqual(g.bullets[0].kind, 'laser');
  assert.ok(g.bullets[0].vy < 0);
  assert.strictEqual(evs(g, 'playerShot').length, 1);
  Game.update(g, 0.016, { fire: true });
  assert.strictEqual(g.bullets.length, 1, 'cooldown alatt nincs új lövés');
  step(g, 0.3, { fire: true });
  assert.ok(g.bullets.length >= 2);
  // rate 4/mp -> 1 mp alatt kb. 4 lövés (a lövedékek közben elhagyják a képernyőt, ezért az eseményeket számoljuk)
  const g2 = newGame(); step(g2, 1, { fire: true });
  const n = evs(g2, 'playerShot').length;
  assert.ok(n >= 3 && n <= 5, 'lövések: ' + n);
  const g3 = newGame(); step(g3, 1, NOIN);
  assert.strictEqual(evs(g3, 'playerShot').length, 0);
});
test('tüzelési minták: twin / spread / pierce / két elsődleges', () => {
  const mk = (partId, tier) => {
    const p = mkPilot(); Economy.install(p, 'vadasz', 0, Economy.addPart(p, partId, tier).uid);
    const g = newGame({ pilot: p }); g.enemies = []; Game.update(g, 0.016, { fire: true }); return g;
  };
  let g = mk('twin', 1);
  assert.strictEqual(g.bullets.length, 2);
  assert.ok(Math.abs(Math.abs(g.bullets[0].x - g.bullets[1].x) - 16) < 1e-9);
  g = mk('spread', 3);
  assert.strictEqual(g.bullets.length, 5);
  assert.ok(g.bullets.some((b) => b.vx < 0) && g.bullets.some((b) => b.vx > 0));
  g = mk('plasma', 2);
  assert.strictEqual(g.bullets.length, 1);
  assert.strictEqual(g.bullets[0].kind, 'plasma'); assert.strictEqual(g.bullets[0].pierce, 3); assert.strictEqual(g.bullets[0].r, 10);
  const p = mkPilot(); giveHull(p, 'rombolo'); p.activeHull = 'rombolo';
  const g2 = newGame({ pilot: p }); Game.update(g2, 0.016, { fire: true });
  assert.strictEqual(g2.bullets.length, 2);
  assert.ok(Math.abs(g2.bullets[1].x - g2.bullets[0].x - 36) < 1e-9);
});
test('ideiglenes erősítések: spread, rapid, dmg2, slowmo', () => {
  let g = newGame(); g.enemies = [];
  g.player.temps.spread = 5; Game.update(g, 0.016, { fire: true });
  assert.strictEqual(g.bullets.length, 3);
  assert.ok(Math.abs(Math.atan2(g.bullets[1].vx, -g.bullets[1].vy) + 12 * Math.PI / 180) < 1e-9);
  g = newGame(); g.enemies = []; g.player.temps.dmg2 = 5;
  Game.update(g, 0.016, { fire: true }); assert.strictEqual(g.bullets[0].dmg, 2);
  const a = newGame(); a.enemies = []; step(a, 1, { fire: true });
  const b = newGame(); b.enemies = []; b.player.temps.rapid = 5; step(b, 1, { fire: true });
  assert.ok(evs(b, 'playerShot').length > evs(a, 'playerShot').length * 1.5);
  g = newGame(); g.player.temps.slowmo = 1; Game.update(g, 0.016, NOIN);
  assert.strictEqual(g.enemyTimeScale, C.temps.slowmo.enemyScale);
  step(g, 1.2, NOIN); assert.strictEqual(g.enemyTimeScale, 1); assert.strictEqual(g.player.temps.slowmo, 0);
});
test('lövedék eltalál és öl: kredit esemény, runCredits, kills', () => {
  const g = newGame();
  const e = g.enemies[0];
  g.player.x = e.x;
  g.rng = () => 0.99; // ne legyen dobás
  Game.update(g, 0.016, { fire: true });
  step(g, 1.5, NOIN);
  assert.strictEqual(g.kills, 1);
  assert.strictEqual(g.runCredits, 10);
  const c = evs(g, 'credits')[0];
  assert.ok(c && c.amount === 10 && c.x === e.x);
  assert.ok(evs(g, 'explosion').length >= 1);
  assert.strictEqual(g.bullets.length, 0, 'a lövedék elfogyott');
});
test('kredit skálázás: szektor és nehézség', () => {
  const p = mkPilot('hard');
  const g = newGame({ pilot: p, sector: 3 });
  const e = g.enemies[0]; g.rng = () => 0.99;
  Game.update(g, 0.016, NOIN);
  kill(g, e); // közvetlen: handleKill nélkül nincs jutalom -> ütköztetjük a lövedéket
  const g2 = newGame({ pilot: p, sector: 3 }); g2.rng = () => 0.99;
  const e2 = g2.enemies[0]; g2.player.x = e2.x;
  Game.update(g2, 0.016, { fire: true }); step(g2, 1.5, NOIN);
  assert.strictEqual(g2.runCredits, Math.round(10 * 2 * 1.25));
});
test('átható lövedék több ellenséget talál, de egyet csak egyszer', () => {
  const p = mkPilot(); Economy.install(p, 'vadasz', 0, Economy.addPart(p, 'plasma', 1).uid);
  const g = newGame({ pilot: p }); g.rng = () => 0.99;
  g.enemies = [0, 1, 2].map((i) => ({ id: 100 + i, type: 'bomber', x: 360, y: 300 + i * 60, w: 60, h: 44, hp: 1, maxHp: 1, state: 'formation', stun: 0, data: {} }));
  g.player.x = 360;
  Game.update(g, 0.016, { fire: true }); step(g, 2.5, NOIN);
  assert.strictEqual(g.kills, 2, 'pierce 2 -> két találat');
  assert.strictEqual(g.enemies.length, 1);
});
test('sérthetetlen ellenség: deflect, lövedék eltűnik, nincs sebzés', () => {
  const g = newGame();
  const e = g.enemies[0]; e.invuln = true; g.player.x = e.x;
  Game.update(g, 0.016, { fire: true }); step(g, 1.5, NOIN);
  assert.ok(evs(g, 'deflect').length >= 1);
  assert.strictEqual(e.hp, 1); assert.strictEqual(g.bullets.length, 0);
});
function withSecondary(partId, tier) {
  const p = mkPilot(); Economy.install(p, 'vadasz', 1, Economy.addPart(p, partId, tier || 1).uid);
  return newGame({ pilot: p });
}
test('másodlagos: célzott rakéta repül a célpontra és robban', () => {
  const g = withSecondary('rocket', 1); g.rng = () => 0.99;
  g.enemies = [0, 1].map((i) => ({ id: 50 + i, type: 'drone', x: 300 + i * 40, y: 500, w: 44, h: 36, hp: 1, maxHp: 1, state: 'formation', stun: 0, data: {} }));
  g.enemies.push({ id: 60, type: 'drone', x: 650, y: 500, w: 44, h: 36, hp: 1, maxHp: 1, state: 'formation', stun: 0, data: {} });
  Game.update(g, 0.016, { secondary: { x: 320, y: 500 } });
  assert.strictEqual(g.bullets.length, 1); assert.strictEqual(g.bullets[0].kind, 'rocket');
  assert.ok(evs(g, 'secondaryFire').some((e) => e.kind === 'rocket'));
  assert.ok(g.player.secCd[0] > 1.5);
  step(g, 1.5, NOIN);
  const ex = evs(g, 'missileExplode')[0];
  assert.ok(ex && Math.abs(ex.x - 320) < 40 && Math.abs(ex.y - 500) < 40 && ex.r === 70);
  assert.strictEqual(g.kills, 2); assert.strictEqual(g.enemies.length, 1);
  assert.strictEqual(g.bullets.length, 0);
});
test('másodlagos: minden kész fegyver együtt sül el; cooldown -> secondaryNotReady', () => {
  const p = mkPilot(); giveHull(p, 'felderito'); p.activeHull = 'felderito';
  Economy.install(p, 'felderito', 1, Economy.addPart(p, 'rocket', 1).uid);
  Economy.install(p, 'felderito', 2, Economy.addPart(p, 'strike', 1).uid);
  const g = newGame({ pilot: p }); g.enemies = [];
  Game.update(g, 0.016, { secondary: { x: 300, y: 300 } });
  assert.strictEqual(evs(g, 'secondaryFire').length, 2);       // rakéta + orbitális csapás egyszerre
  assert.strictEqual(g.strikes.length, 1);
  assert.strictEqual(g.bullets.filter((b) => b.kind === 'rocket').length, 1);
  g.events.length = 0;
  Game.update(g, 0.016, { secondary: { x: 300, y: 300 } });
  assert.strictEqual(evs(g, 'secondaryNotReady').length, 1);
  step(g, 1.7, NOIN);                                           // a rakéta (1.6 mp) kész, a csapás (8 mp) még nem
  g.events.length = 0;
  Game.update(g, 0.016, { secondary: { x: 300, y: 300 } });
  assert.deepStrictEqual(evs(g, 'secondaryFire').map((e) => e.kind), ['rocket']);
  assert.strictEqual(evs(g, 'secondaryNotReady').length, 0);
});
test('másodlagos: nincs másodlagos fegyver -> nem történik semmi', () => {
  const g = newGame();
  Game.update(g, 0.016, { secondary: { x: 100, y: 100 }, cycleSecondary: true });
  assert.strictEqual(g.bullets.length, 0);
  assert.strictEqual(evs(g, 'secondaryFire').length, 0);
});
test('másodlagos: irányított rakéta a legközelebbi ellenségekre', () => {
  const g = withSecondary('homing', 2); // 3 db
  g.rng = () => 0.99;
  const mk = (id, x, y) => ({ id, type: 'drone', x, y, w: 44, h: 36, hp: 1, maxHp: 1, state: 'formation', stun: 0, data: {} });
  g.enemies = [mk(1, 100, 400), mk(2, 600, 300), mk(3, 620, 500), mk(4, 560, 400)];
  Game.update(g, 0.016, { secondary: { x: 600, y: 400 } });
  const hs = g.bullets.filter((b) => b.kind === 'homing');
  assert.strictEqual(hs.length, 3);
  assert.deepStrictEqual(hs.map((b) => b.targetId).sort(), [2, 3, 4]);
  step(g, 3, NOIN);
  assert.strictEqual(g.kills, 3);
  assert.strictEqual(g.enemies.length, 1); assert.strictEqual(g.enemies[0].id, 1);
});
test('másodlagos: irányított rakéta újracélzás, ha a cél meghal', () => {
  const g = withSecondary('homing', 1); g.rng = () => 0.99;
  const mk = (id, x, y) => ({ id, type: 'drone', x, y, w: 44, h: 36, hp: 1, maxHp: 1, state: 'formation', stun: 0, data: {} });
  g.enemies = [mk(1, 300, 500), mk(2, 420, 700)];
  Game.update(g, 0.016, { secondary: { x: 300, y: 500 } });
  const ids = g.bullets.map((b) => b.targetId);
  assert.strictEqual(ids.length, 2);
  kill(g, g.enemies[0]);
  step(g, 0.1, NOIN);
  assert.ok(g.bullets.every((b) => b.targetId === 2));
});
test('másodlagos: EMP lövedéktörlés + bénítás + hullám', () => {
  const g = withSecondary('emp', 1);
  g.player.x = 360;
  g.enemyBullets.push({ x: 360, y: 1000, vx: 0, vy: 0, r: 6, dmg: 1, kind: 'bullet' }, { x: 50, y: 100, vx: 0, vy: 0, r: 6, dmg: 1, kind: 'bullet' });
  g.enemies = [{ id: 1, type: 'drone', x: 360, y: 1000, w: 44, h: 36, hp: 1, maxHp: 1, state: 'dive', stun: 0, data: {} },
    { id: 2, type: 'drone', x: 100, y: 100, w: 44, h: 36, hp: 1, maxHp: 1, state: 'formation', stun: 0, data: {} }];
  Game.update(g, 0.016, { secondary: { x: 0, y: 0 } });
  assert.strictEqual(g.enemyBullets.length, 1);
  assert.strictEqual(g.enemyBullets[0].x, 50);
  assert.ok(g.enemies[0].stun >= 1.5); assert.strictEqual(g.enemies[1].stun, 0);
  assert.strictEqual(g.empWaves.length, 1);
  const em = evs(g, 'emp')[0]; assert.ok(em && em.r === 300);
  step(g, 1, NOIN); assert.strictEqual(g.empWaves.length, 0);
});
test('másodlagos: orbitális csapás késleltetve sebez', () => {
  const g = withSecondary('strike', 1); g.rng = () => 0.99;
  g.enemies = [{ id: 1, type: 'bomber', x: 300, y: 400, w: 60, h: 44, hp: 5, maxHp: 5, state: 'formation', stun: 0, data: {} },
    { id: 2, type: 'drone', x: 600, y: 400, w: 44, h: 36, hp: 1, maxHp: 1, state: 'formation', stun: 0, data: {} }];
  Game.update(g, 0.016, { secondary: { x: 300, y: 400 } });
  assert.strictEqual(g.strikes.length, 1);
  assert.strictEqual(evs(g, 'strikeMark').length, 1);
  step(g, 0.5, NOIN);
  assert.strictEqual(g.enemies.length, 2, 'még nem csapott le');
  step(g, 0.6, NOIN);
  assert.strictEqual(evs(g, 'strikeHit').length, 1);
  assert.strictEqual(g.kills, 1); assert.strictEqual(g.enemies.length, 1); assert.strictEqual(g.enemies[0].id, 2);
  step(g, 0.5, NOIN); assert.strictEqual(g.strikes.length, 0);
});
test('pajzs: aktiválás küszöb, lemerülés, újratöltődés, események', () => {
  const g = newGame(); g.enemies = [];
  const p = g.player;
  Game.update(g, 0.016, { shield: true });
  assert.ok(p.shieldOn); assert.strictEqual(evs(g, 'shieldOn').length, 1);
  step(g, 0.5, { shield: true });
  assert.ok(Math.abs(p.shieldEnergy - (1.5 - 0.516)) < 0.05);
  step(g, 1.0, { shield: true });
  assert.ok(!p.shieldOn); assert.ok(p.shieldEnergy < 0.05);
  assert.strictEqual(evs(g, 'shieldOff').length, 1);
  Game.update(g, 0.016, { shield: true });
  assert.ok(!p.shieldOn, 'üresen nem kapcsol be');
  // töltődés 0.25/s -> 1 mp alatt 0.25, ami elég az aktiváláshoz
  step(g, 1.1, NOIN); assert.ok(p.shieldEnergy > 0.25);
  step(g, 20, NOIN); assert.strictEqual(p.shieldEnergy, p.shieldMax);
  g.events.length = 0;
  Game.update(g, 0.016, { shield: true }); Game.update(g, 0.016, NOIN);
  assert.strictEqual(evs(g, 'shieldOn').length, 1); assert.strictEqual(evs(g, 'shieldOff').length, 1);
});
test('pajzs: lövedéket blokkol, nincs sebzés', () => {
  const g = newGame(); g.enemies = [];
  Game.update(g, 0.016, { shield: true });
  g.enemyBullets.push({ x: g.player.x, y: g.player.y, vx: 0, vy: 0, r: 6, dmg: 1, kind: 'bullet' });
  Game.update(g, 0.016, { shield: true });
  assert.strictEqual(g.enemyBullets.length, 0);
  assert.strictEqual(g.player.hp, 5);
  assert.strictEqual(evs(g, 'shieldBlock').length, 1);
});
test('pajzs: kamikaze meghal, kredit jár, nincs sebzés', () => {
  const g = newGame(); g.rng = () => 0.99;
  g.enemies = [{ id: 9, type: 'kamikaze', x: g.player.x, y: g.player.y, w: 40, h: 40, hp: 1, maxHp: 1, state: 'dive', stun: 0, data: {} }];
  Game.update(g, 0.016, { shield: true });
  assert.strictEqual(g.player.hp, 5);
  assert.strictEqual(g.kills, 1);
  assert.strictEqual(g.runCredits, 25);
  assert.ok(evs(g, 'shieldBlock').length >= 1);
});
test('játékos találat: HP csökken, sérthetetlenség, esemény', () => {
  const g = newGame(); g.enemies = [];
  const p = g.player;
  g.enemyBullets.push({ x: p.x, y: p.y, vx: 0, vy: 0, r: 6, dmg: 1, kind: 'bullet' });
  Game.update(g, 0.016, NOIN);
  assert.strictEqual(p.hp, 4); assert.ok(p.invuln > 1);
  assert.strictEqual(evs(g, 'playerHit').length, 1);
  g.enemyBullets.push({ x: p.x, y: p.y, vx: 0, vy: 0, r: 6, dmg: 1, kind: 'bullet' });
  Game.update(g, 0.016, NOIN);
  assert.strictEqual(p.hp, 4, 'sérthetetlenség alatt nincs újabb sebzés');
  step(g, 1.3, NOIN); assert.strictEqual(p.invuln, 0);
  g.enemyBullets.push({ x: p.x + 5, y: p.y, vx: 0, vy: 0, r: 6, dmg: 2, kind: 'bomb' });
  Game.update(g, 0.016, NOIN); assert.strictEqual(p.hp, 2);
  g.enemyBullets.push({ x: 20, y: 20, vx: 0, vy: 0, r: 6, dmg: 1, kind: 'bullet' });
  Game.update(g, 0.016, NOIN); assert.strictEqual(p.hp, 2);
});
test('nyaláb: warn nem sebez, élesen sebez; pajzs véd', () => {
  const g = newGame(); g.enemies = [];
  const p = g.player;
  const beam = { kind: 'beam', x: p.x, top: 300, bottom: 1280, w: 26, warn: true, t: 0, warnTime: 1, fireTime: 1, ownerId: 1, dmg: 1 };
  g.enemyBullets.push(beam);
  Game.update(g, 0.016, NOIN); assert.strictEqual(p.hp, 5);
  beam.warn = false;
  Game.update(g, 0.016, { shield: true }); assert.strictEqual(p.hp, 5);
  Game.update(g, 0.016, NOIN); Game.update(g, 0.016, NOIN);
  assert.strictEqual(p.hp, 5 - 1 + 0 - 0 + 0, 'a pajzs lekapcsolása után sebez');
  assert.strictEqual(g.enemyBullets.length, 1, 'a nyaláb nem tűnik el');
});
test('ellenség-test ütközés: kamikaze 2 sebzés, az ellenség meghal', () => {
  const g = newGame(); g.rng = () => 0.99;
  g.enemies = [{ id: 9, type: 'kamikaze', x: g.player.x, y: g.player.y, w: 40, h: 40, hp: 1, maxHp: 1, state: 'dive', stun: 0, data: {} }];
  Game.update(g, 0.016, NOIN);
  assert.strictEqual(g.player.hp, 3); assert.strictEqual(g.kills, 1);
});
test('halál: dying -> gameover, gameOver esemény, utána nem frissül', () => {
  const g = newGame(); g.enemies = [];
  const p = g.player; p.hp = 1;
  g.enemyBullets.push({ x: p.x, y: p.y, vx: 0, vy: 0, r: 6, dmg: 1, kind: 'bullet' });
  Game.update(g, 0.016, NOIN);
  assert.strictEqual(g.mode, 'dying'); assert.strictEqual(p.hp, 0); assert.ok(!p.alive);
  assert.strictEqual(evs(g, 'playerDie').length, 1);
  const x = p.x;
  step(g, 1, { right: true, fire: true }); assert.strictEqual(p.x, x); assert.strictEqual(g.bullets.length, 0);
  assert.strictEqual(g.mode, 'dying');
  step(g, 1.5, NOIN);
  assert.strictEqual(g.mode, 'gameover');
  assert.strictEqual(evs(g, 'gameOver').length, 1);
  const t = g.time; step(g, 1, NOIN); assert.strictEqual(g.time, t);
  assert.strictEqual(evs(g, 'gameOver').length, 1);
});
function clearWave(g) { g.enemies.slice().forEach((e) => kill(g, e)); }
test('hullám vége: bónusz, waveClear, következő képernyő', () => {
  const g = newGame();
  step(g, 0.3, NOIN);
  clearWave(g);
  step(g, 0.05, NOIN);
  assert.strictEqual(g.mode, 'clear');
  assert.deepStrictEqual(evs(g, 'waveClear').map((e) => e.bonus), [50]);
  assert.ok(evs(g, 'credits').some((e) => e.amount === 50));
  assert.strictEqual(g.runCredits, 50);
  step(g, C.clearTime + 0.1, NOIN);
  assert.strictEqual(g.mode, 'play'); assert.strictEqual(g.screen, 2); assert.strictEqual(g.sector, 1);
  assert.strictEqual(g.enemies.length, 4);
});
test('szektorváltás a 6. képernyő után', () => {
  const g = newGame({ screen: 6 }); g.scale; 
  assert.strictEqual(g.enemies[0].type, 'bossCore');
  step(g, 0.3, NOIN); clearWave(g);
  step(g, 0.05, NOIN);
  assert.deepStrictEqual(evs(g, 'waveClear').map((e) => e.bonus), [50 * 6 * 1]);
  step(g, C.clearTime + 0.1, NOIN);
  assert.strictEqual(g.sector, 2); assert.strictEqual(g.screen, 1);
  assert.strictEqual(g.scale.credit, C.sectorScale(2).credit);
  assert.strictEqual(g.mode, 'play');
});
test('boss: bossCore ölése bossDie + bossParts/bossTemps dobás', () => {
  const g = newGame({ screen: 6 }); g.rng = GE.testRng(3);
  const core = g.enemies[0]; g.player.x = 360; core.x = 360; core.y = 900;
  step(g, 0.1, NOIN);
  g.enemies.push({ id: 500, type: 'bossCore', x: 360, y: 900, w: 10, h: 10, hp: 1, maxHp: 1, state: 'formation', stun: 0, data: {} });
  g.enemies.length = 0; g.enemies.push({ id: 500, type: 'bossCore', x: 360, y: 900, w: 320, h: 150, hp: 1, maxHp: 1, state: 'formation', stun: 0, data: {} });
  Game.update(g, 0.016, { fire: true }); step(g, 0.5, NOIN);
  assert.strictEqual(evs(g, 'bossDie').length, 1);
  assert.strictEqual(g.drops.filter((d) => d.type === 'part').length, C.drops.bossParts);
  assert.strictEqual(g.drops.filter((d) => d.type === 'temp').length, C.drops.bossTemps);
  assert.ok(evs(g, 'credits').some((e) => e.amount === 1000));
});
test('dobás: erősítés felvétele, alkatrész -> pickup + partFound', () => {
  const g = newGame(); g.enemies = [];
  const p = g.player;
  g.drops.push({ x: p.x, y: p.y, vy: 0, type: 'temp', temp: 'rapid' });
  Game.update(g, 0.016, NOIN);
  assert.ok(p.temps.rapid > 11);
  const pk = evs(g, 'pickup')[0]; assert.ok(pk && pk.dropType === 'temp' && pk.temp === 'rapid');
  g.sector = 3;
  g.drops.push({ x: p.x, y: p.y, vy: 0, type: 'temp', temp: 'credits' });
  Game.update(g, 0.016, NOIN);
  assert.ok(evs(g, 'credits').some((e) => e.amount === 150)); assert.strictEqual(g.runCredits, 150);
  p.hp = 2; p.shieldEnergy = 0;
  g.drops.push({ x: p.x, y: p.y, vy: 0, type: 'temp', temp: 'repair' }, { x: p.x, y: p.y, vy: 0, type: 'temp', temp: 'shieldFill' });
  Game.update(g, 0.016, NOIN);
  assert.strictEqual(p.hp, 3); assert.ok(p.shieldEnergy > 1.4);
  g.drops.push({ x: p.x, y: p.y, vy: 0, type: 'part', partId: 'emp', tier: 2 });
  Game.update(g, 0.016, NOIN);
  assert.deepStrictEqual(evs(g, 'partFound').map((e) => [e.partId, e.tier]), [['emp', 2]]);
  assert.strictEqual(g.drops.length, 0);
  g.drops.push({ x: 10, y: 1270, vy: 170, type: 'temp', temp: 'spread' });
  step(g, 0.5, NOIN); assert.strictEqual(g.drops.length, 0, 'képernyőn kívül eltűnik');
});
test('dobás-sorsolás: ölésnél keletkezhet drop (tempChance / partChance)', () => {
  const g = newGame(); g.rng = () => 0; // mindig dob
  const e = g.enemies[0]; g.player.x = e.x;
  Game.update(g, 0.016, { fire: true }); step(g, 1.5, NOIN);
  assert.ok(g.drops.some((d) => d.type === 'temp'));
  assert.ok(g.drops.some((d) => d.type === 'part'));
  const part = g.drops.find((d) => d.type === 'part');
  assert.ok(C.parts[part.partId] && part.tier >= 1 && part.tier <= 3);
  const h = newGame(); h.rng = () => 0.5; const e2 = h.enemies[0]; h.player.x = e2.x;
  Game.update(h, 0.016, { fire: true }); step(h, 1.5, NOIN);
  assert.strictEqual(h.drops.length, 0);
});
test('visszavonulás -> hangár -> resume: teljes raj, HP-arány', () => {
  const g = newGame();
  g.player.hp = 3;
  g.enemyBullets.push({ x: 1, y: 1, vx: 0, vy: 0, r: 5, dmg: 1, kind: 'bullet' });
  Game.update(g, 0.016, { shield: true });
  Game.update(g, 0.016, { hangar: true });
  assert.strictEqual(g.mode, 'retreat');
  assert.strictEqual(evs(g, 'retreatStart').length, 1);
  assert.ok(g.enemies.every((e) => e.state === 'retreat'));
  assert.strictEqual(g.enemyBullets.length, 0);
  assert.ok(!g.player.shieldOn); assert.strictEqual(evs(g, 'shieldOff').length, 1);
  const y0 = g.player.y;
  step(g, 0.5, NOIN); assert.ok(g.player.y > y0);
  step(g, C.player.retreatTime, NOIN);
  assert.strictEqual(g.mode, 'hangar'); assert.strictEqual(evs(g, 'hangarReady').length, 1);
  assert.ok(g.player.y > C.H);
  const t = g.time; Game.update(g, 0.016, NOIN); assert.strictEqual(g.time, t, 'hangár módban nincs frissítés');
  // új hajótest (több HP), arányosan
  const p = mkPilot(); giveHull(p, 'rombolo'); p.activeHull = 'rombolo';
  const stats = Economy.computeStats(p, 'normal');
  Game.resumeFromHangar(g, stats);
  assert.strictEqual(g.mode, 'return'); assert.strictEqual(evs(g, 'returnStart').length, 1);
  assert.strictEqual(g.player.maxHp, 8); assert.strictEqual(g.player.hp, Math.round(0.6 * 8));
  assert.strictEqual(g.player.hullId, 'rombolo');
  assert.strictEqual(g.player.fireCd.length, 2);
  assert.strictEqual(g.enemies.length, 4); assert.ok(g.enemies.every((e) => e.state !== 'retreat'));
  assert.strictEqual(g.screen, 1);
  step(g, 0.5, NOIN); assert.ok(g.player.y < C.H + 80 && g.player.y > C.player.y);
  step(g, 1.0, NOIN);
  assert.strictEqual(g.mode, 'play'); assert.strictEqual(g.player.y, C.player.y);
  Game.update(g, 0.016, { fire: true }); assert.strictEqual(g.bullets.length, 2);
});
test('requestRetreat csak játék/clear módban; repair és applyStats', () => {
  const g = newGame();
  Game.requestRetreat(g); assert.strictEqual(g.mode, 'retreat');
  Game.requestRetreat(g); assert.strictEqual(evs(g, 'retreatStart').length, 1);
  g.player.hp = 1; Game.repair(g, 3); assert.strictEqual(g.player.hp, 4);
  Game.repair(g, 99); assert.strictEqual(g.player.hp, 5);
  const p = mkPilot(); giveHull(p, 'rombolo'); p.activeHull = 'rombolo';
  g.player.hp = 5; Game.applyStats(g, Economy.computeStats(p, 'normal'));
  assert.strictEqual(g.player.hp, 8); assert.strictEqual(g.player.maxHp, 8);
});
test('visszavonulás a "clear" módból is működik', () => {
  const g = newGame(); step(g, 0.3, NOIN); clearWave(g); step(g, 0.05, NOIN);
  assert.strictEqual(g.mode, 'clear');
  Game.update(g, 0.016, { hangar: true }); assert.strictEqual(g.mode, 'retreat');
});
test('meghalt játékos nem tud visszavonulni', () => {
  const g = newGame(); g.player.hp = 1; g.player.alive = true;
  g.enemyBullets.push({ x: g.player.x, y: g.player.y, vx: 0, vy: 0, r: 6, dmg: 5, kind: 'bullet' });
  Game.update(g, 0.016, NOIN); assert.strictEqual(g.mode, 'dying');
  Game.requestRetreat(g); assert.strictEqual(g.mode, 'dying');
});

// ---------- Szimuláció: 120 mp véletlen inputtal ----------
function soak(label, seed, enemiesModule, shoot) {
  test('szimuláció 120 mp (' + label + ', seed ' + seed + ')', () => {
    GE.Enemies = enemiesModule; if (enemiesModule === Stub) Stub.shoot = shoot;
    const rng = GE.testRng(seed);
    const p = mkPilot('easy'); giveHull(p, 'ostromlo'); p.activeHull = 'ostromlo';
    Economy.install(p, 'ostromlo', 0, Economy.addPart(p, 'spread', 2).uid);
    Economy.install(p, 'ostromlo', 2, Economy.addPart(p, 'rocket', 2).uid);
    Economy.install(p, 'ostromlo', 3, Economy.addPart(p, 'homing', 1).uid);
    Economy.install(p, 'ostromlo', 4, Economy.addPart(p, 'shield', 1).uid);
    const g = Game.create({ stats: Economy.computeStats(p, 'easy'), difficulty: 'easy', rng: GE.testRng(seed + 1) });
    let held = { left: false, right: false, fire: true, shield: false };
    let resumed = 0;
    const finite = (v) => typeof v === 'number' && Number.isFinite(v);
    for (let t = 0; t < 120; t += 1 / 60) {
      if (rng() < 0.05) held = { left: rng() < 0.4, right: rng() < 0.4, fire: rng() < 0.8, shield: rng() < 0.3 };
      const input = Object.assign({}, held, {
        dragDX: rng() < 0.1 ? (rng() - 0.5) * 30 : 0,
        secondary: rng() < 0.05 ? { x: rng() * 720, y: rng() * 1280 } : null,
        cycleSecondary: rng() < 0.02, hangar: rng() < 0.0015,
      });
      // természetes teszt: a játékos "lő" a lövedékekkel, de a halál ne állítsa meg a futást
      Game.update(g, 1 / 60, input);
      if (g.mode === 'hangar') { Game.resumeFromHangar(g, Economy.computeStats(p, 'easy')); resumed++; }
      if (g.mode === 'gameover') { g.player.hp = 5; g.player.alive = true; g.mode = 'play'; g.modeTime = 0; }
      if (g.mode === 'play' && rng() < 0.01) { g.enemies.slice().forEach((e) => { if (e.type !== 'bossCore') kill(g, e); }); }
      const pl = g.player;
      assert.ok(finite(pl.x) && finite(pl.y) && finite(pl.hp) && finite(pl.shieldEnergy), 'játékos NaN');
      assert.ok(pl.x >= C.player.minX && pl.x <= C.player.maxX || g.mode === 'retreat' || g.mode === 'hangar');
      for (const b of g.bullets) assert.ok(finite(b.x) && finite(b.y) && finite(b.vx) && finite(b.vy), 'lövedék NaN');
      for (const d of g.drops) assert.ok(finite(d.x) && finite(d.y));
      for (const e of g.enemies) assert.ok(finite(e.x) && finite(e.y), 'ellenség NaN');
      assert.ok(g.bullets.length < 600, 'lövedék-szivárgás');
      if (g.events.length > 400) g.events.length = 0; // main üríti
    }
    assert.ok(g.time > 119);
    GE.Enemies = Stub;
  });
}
soak('teszt-ellenségek', 11, Stub, true);
soak('teszt-ellenségek', 12, Stub, false);
if (RealEnemies) { soak('valódi enemies.js', 21, RealEnemies); soak('valódi enemies.js', 22, RealEnemies); }

test('creditMul: a lelőtt hajóért és a kreditcsomagért járó kredit felezve', () => {
  assert.strictEqual(CREDIT_MUL, 0.5);
  C.creditMul = CREDIT_MUL;
  try {
    const g = newGame(); g.enemies = [];
    const e = { id: 999, type: 'reaper', x: 300, y: 300, w: 48, h: 40, hp: 1, maxHp: 1, state: 'formation', stun: 0, flash: 0, data: {} };
    g.enemies.push(e);
    g.bullets.push({ x: 300, y: 310, vx: 0, vy: -1000, r: 4, dmg: 5, kind: 'laser', pierce: 1, hit: new Set(), life: 2 });
    Game.update(g, 0.016, NOIN);
    assert.ok(evs(g, 'credits').some((x) => x.amount === C.enemies.reaper.credit / 2));
  } finally { C.creditMul = 1; }
});

// ---------- Összegzés ----------
if (failures.length) {
  console.error(failures.join('\n\n'));
  console.error('\n' + passed + ' sikeres, ' + failures.length + ' HIBÁS');
  process.exit(1);
}
console.log('Minden teszt sikeres: ' + passed + ' teszt OK');
