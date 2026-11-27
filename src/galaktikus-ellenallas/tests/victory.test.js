// Győzelem a 9. szektor főanyahajója után; végtelen folytatás; ranglista-sorrend.
const assert = require('assert');
const GE = require('./load.js');
const C = GE.config;
const pilot = { name: 'v', difficulty: 'normal', credits: 0, spentTotal: 0, hulls: ['vadasz'], activeHull: 'vadasz', parts: [], nextUid: 1, loadouts: { vadasz: [null, null, null, null] } };
const g = GE.Game.create({ stats: GE.Economy.computeStats(pilot, 'normal'), difficulty: 'normal', rng: GE.testRng(3), sector: C.finalSector, screen: 6 });
let n = 0;
assert(g.boss && g.boss.final, 'főanyahajó a 9. szektorban'); n++;
const core = g.enemies.find((e) => e.type === 'bossCore');
assert.strictEqual(g.enemies.filter((e) => e.type === 'bossTurret').length, C.finalBoss.turretOffsets.length); n++;
assert(core.w > C.enemies.bossCore.w, 'nagyobb'); n++;
// mindent megölünk
const idle = { left: false, right: false, fire: false, shield: false, dragDX: 0, secondary: null, cycleSecondary: false, hangar: false };
g.player.hp = g.player.maxHp = 999;
let ev = [];
for (let i = 0; i < 60 * 20 && g.mode !== 'victory'; i++) {
  for (const e of g.enemies) if (!e.dead) { e.invuln = false; if (GE.Enemies.damage(g, e, 9999)) GE.Enemies.onKilled(g, e); }
  GE.Game.update(g, 1 / 60, idle);
  ev.push(...g.events); g.events.length = 0;
}
assert.strictEqual(g.mode, 'victory'); n++;
assert(ev.some((e) => e.type === 'victory' && e.bonus === C.victoryBonus)); n++;
for (let i = 0; i < 120; i++) GE.Game.update(g, 1 / 60, idle);
assert.strictEqual(g.mode, 'victory', 'győzelemben marad'); n++;
GE.Game.continueEndless(g);
assert.strictEqual(g.sector, C.finalSector + 1); assert.strictEqual(g.screen, 1); assert(g.endless); n++;
// a 2. szektor anyahajója nem főanyahajó
const g2 = GE.Game.create({ stats: GE.Economy.computeStats(pilot, 'normal'), difficulty: 'normal', rng: GE.testRng(4), sector: 2, screen: 6 });
assert(!g2.boss.final); n++;
// ranglista
const db = { pilots: {
  a: { name: 'A', difficulty: 'easy', won: true, spentTotal: 99999, bestSector: 9, bestScreen: 6 },
  b: { name: 'B', difficulty: 'hard', won: false, spentTotal: 100, bestSector: 2, bestScreen: 1 },
  c: { name: 'C', difficulty: 'hard', won: true, spentTotal: 50, bestSector: 9, bestScreen: 6 },
  d: { name: 'D', difficulty: 'normal', won: false, spentTotal: 5000, bestSector: 4, bestScreen: 2 },
  e: { name: 'E', difficulty: 'hard', won: false, spentTotal: 900, bestSector: 3, bestScreen: 1 } } };
global.localStorage = undefined;
require('../js/storage.js');
assert.deepStrictEqual(GE.Storage.leaderboard(db).map((r) => r.name), ['C', 'E', 'B', 'D', 'A']); n++;
console.log('victory.test.js: ' + n + ' teszt OK');
