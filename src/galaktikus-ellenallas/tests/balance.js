// Robotpilóta-szimuláció: meddig jut egy alap felszerelésű hajó nehézségenként.
const GE = require('./load.js');
function run(diff, seed, pilotSetup) {
  const db = { pilots: {} };
  const pilot = { name: 'b', difficulty: diff, credits: 0, spentTotal: 0, earnedTotal: 0, hulls: ['vadasz'], activeHull: 'vadasz',
    parts: [{ uid: 'p1', partId: 'rocket', tier: 1 }], nextUid: 2, loadouts: { vadasz: [null, 'p1', null, null] } };
  if (pilotSetup) pilotSetup(pilot);
  const g = GE.Game.create({ stats: GE.Economy.computeStats(pilot, diff), difficulty: diff, rng: GE.testRng(seed) });
  let t = 0, credits = 0; const dt = 1 / 60; let shieldHold = 0;
  while (t < 900 && g.mode !== 'gameover') {
    const p = g.player; let tx = p.x;
    const live = g.enemies.filter(e => !e.dead && e.hp > 0);
    if (live.length) { live.sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x)); tx = live[0].x; }
    const danger = g.enemyBullets.find(b => b.kind === 'beam' ? Math.abs(b.x - p.x) < 50 : (b.y > 950 && b.y < 1180 && Math.abs(b.x - p.x) < 40));
    if (danger) tx = p.x + (danger.x < p.x ? 150 : -150);
    const threat = live.find(e => e.y > 1020 && Math.abs(e.x - p.x) < 70);
    const inp = { left: tx < p.x - 6, right: tx > p.x + 6, fire: true, shield: !!threat, dragDX: 0,
      secondary: live.length && Math.random() < 0.02 ? { x: live[0].x, y: live[0].y } : null, cycleSecondary: false, hangar: false };
    GE.Game.update(g, dt, inp);
    for (const ev of g.events) if (ev.type === 'credits') credits += ev.amount;
    g.events.length = 0; t += dt;
  }
  return { diff, t: Math.round(t), sector: g.sector, screen: g.screen, credits, hp: Math.max(0, g.player.hp) };
}
for (const d of ['easy', 'normal', 'hard']) {
  const rs = [1, 2, 3, 4].map(s => run(d, s * 77));
  console.log(d, rs.map(r => `${r.sector}-${r.screen} ${r.t}s ${r.credits}cr`).join(' | '));
}
console.log('normal, felszerelt Romboló:', [1,2].map(s => { const r = run('normal', s*13, p => {
  p.hulls.push('rombolo'); p.activeHull='rombolo';
  p.parts.push({uid:'a',partId:'twin',tier:2},{uid:'b',partId:'spread',tier:2},{uid:'c',partId:'armor',tier:2},{uid:'d',partId:'armor',tier:2},{uid:'e',partId:'shield',tier:2});
  p.loadouts.rombolo=['a','b','p1','e','c','d']; }); return `${r.sector}-${r.screen} ${r.t}s ${r.credits}cr`; }).join(' | '));
