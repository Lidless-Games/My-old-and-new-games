// Betölti a DOM-mentes modulokat Node-ba: const GE = require('./load.js');
const path = require('path');
globalThis.GE = globalThis.GE || {};
for (const f of ['config', 'economy', 'enemies', 'game']) {
  try { require(path.join(__dirname, '..', 'js', f + '.js')); }
  catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
}
// Determinisztikus rng teszteléshez
globalThis.GE.testRng = function (seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
};
module.exports = globalThis.GE;
