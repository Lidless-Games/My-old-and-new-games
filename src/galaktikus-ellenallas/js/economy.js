// Galaktikus Ellenállás – pilóta-gazdaság (tiszta függvények a pilóta objektumon).
// Minden művelet { ok, msg }-t ad vissza (msg magyar). DOM nélkül fut.
(function (GE) {
  'use strict';
  const cfg = () => GE.config;

  const ok = (msg, extra) => Object.assign({ ok: true, msg }, extra || {});
  const fail = (msg) => ({ ok: false, msg });

  function diffOf(difficulty) {
    if (difficulty && typeof difficulty === 'object') return difficulty;
    return cfg().difficulties[difficulty] || cfg().difficulties.normal;
  }
  // Tier-függő tömbérték (tier 1-től) vagy skalár.
  function tv(v, tier) {
    return Array.isArray(v) ? v[Math.max(0, Math.min(v.length - 1, tier - 1))] : v;
  }
  function findPart(pilot, uid) {
    return pilot.parts.find((p) => p.uid === uid) || null;
  }
  // A hajó beépítési tömbje (szükség esetén létrehozza / kiegészíti null-okkal).
  function loadoutOf(pilot, hullId) {
    const hull = cfg().hulls[hullId];
    if (!pilot.loadouts) pilot.loadouts = {};
    let lo = pilot.loadouts[hullId];
    if (!lo) lo = pilot.loadouts[hullId] = [];
    while (lo.length < hull.slots.length) lo.push(null);
    return lo;
  }

  // ---------- Értékek ----------
  function partValue(partId, tier) {
    const c = cfg();
    return Math.round(c.parts[partId].value * c.tierValueMul[tier]);
  }
  function sellPrice(part) {
    return Math.round(partValue(part.partId, part.tier) * cfg().sellRatio);
  }
  function upgradeCost(part) {
    const c = cfg();
    if (part.tier >= c.maxTier) return null;
    return Math.round((partValue(part.partId, part.tier + 1) - partValue(part.partId, part.tier)) * c.upgradeMarkup);
  }
  function repairCost(sector) {
    return cfg().repairCostPerHp * sector;
  }

  function describePart(part) {
    const c = cfg();
    const d = c.parts[part.partId];
    const t = part.tier;
    let text = d.desc || '';
    const f = (n) => String(Math.round(n * 100) / 100).replace('.', ',');
    if (d.slot === 'primary') {
      text += ' Tűzgyorsaság: ' + f(tv(d.rate, t)) + '/mp, sebzés: ' + f(tv(d.dmg, t));
      if (d.pierce) text += ', áthatolás: ' + tv(d.pierce, t);
      if (d.count) text += ', lövedék: ' + tv(d.count, t);
    } else if (d.slot === 'secondary') {
      text += ' Újratöltés: ' + f(tv(d.cooldown, t)) + ' mp';
      if (d.dmg) text += ', sebzés: ' + f(tv(d.dmg, t));
      if (d.radius) text += ', sugár: ' + tv(d.radius, t);
      if (d.count) text += ', darab: ' + tv(d.count, t);
      if (d.stun) text += ', bénítás: ' + f(tv(d.stun, t)) + ' mp';
    } else if (d.slot === 'shield') {
      text += ' Kapacitás: ' + f(tv(d.capacity, t)) + ' mp, töltés: ' + f(tv(d.recharge, t)) + '/mp';
    } else if (d.slot === 'engine') {
      text += ' Sebesség: x' + f(tv(d.speedMul, t));
    } else if (d.slot === 'armor') {
      text += ' +' + tv(d.hp, t) + ' HP';
    }
    return { name: d.name, tierLabel: c.tierLabels[t], slotLabel: c.slotLabels[d.slot], text: text.trim() };
  }

  // ---------- Statok ----------
  function computeStats(pilot, difficulty) {
    const c = cfg();
    const diff = diffOf(difficulty);
    const hullId = pilot.activeHull;
    const hull = c.hulls[hullId];
    const lo = loadoutOf(pilot, hullId);

    let maxHp = Math.round(diff.hullHp * hull.hpMul);
    let speed = c.player.baseSpeed * hull.speedMul;
    const primaries = [];
    const secondaries = [];
    let shield = null;

    hull.slots.forEach((slotType, i) => {
      const part = lo[i] ? findPart(pilot, lo[i]) : null;
      const d = part ? c.parts[part.partId] : null;
      const t = part ? part.tier : 1;
      if (slotType === 'primary') {
        if (part) {
          primaries.push({
            name: d.name, pattern: d.pattern, rate: tv(d.rate, t), dmg: tv(d.dmg, t), speed: d.speed, r: d.r,
            count: d.count ? tv(d.count, t) : undefined, angle: d.angle, gap: d.gap,
            pierce: d.pierce ? tv(d.pierce, t) : undefined, offsetX: 0,
          });
        } else {
          const b = c.builtin.primary;
          primaries.push({ name: b.name, pattern: b.pattern, rate: b.rate, dmg: b.dmg, speed: b.speed, r: b.r, offsetX: 0 });
        }
      } else if (slotType === 'secondary') {
        if (part) {
          secondaries.push({
            partId: part.partId, name: d.name, kind: d.kind, tier: t, cooldown: tv(d.cooldown, t),
            dmg: d.dmg ? tv(d.dmg, t) : undefined, radius: d.radius ? tv(d.radius, t) : undefined,
            count: d.count ? tv(d.count, t) : undefined, speed: d.speed, turn: d.turn,
            stun: d.stun ? tv(d.stun, t) : undefined, delay: d.delay,
          });
        }
      } else if (slotType === 'shield') {
        if (part) shield = { capacity: tv(d.capacity, t), recharge: tv(d.recharge, t) };
      } else if (slotType === 'engine') {
        if (part) speed *= tv(d.speedMul, t);
      } else if (slotType === 'armor') {
        if (part) maxHp += tv(d.hp, t);
      }
    });
    if (!shield) shield = { capacity: c.builtin.shield.capacity, recharge: c.builtin.shield.recharge };
    if (primaries.length === 2) { primaries[0].offsetX = -18; primaries[1].offsetX = 18; }
    return { hullId, color: hull.color, maxHp, speed, primaries, secondaries, shield };
  }

  // ---------- Kredit ----------
  function addCredits(pilot, n) {
    pilot.credits += n;
    pilot.earnedTotal = (pilot.earnedTotal || 0) + n;
  }
  function spend(pilot, n) {
    if (pilot.credits < n) return false;
    pilot.credits -= n;
    pilot.spentTotal = (pilot.spentTotal || 0) + n;
    return true;
  }

  // ---------- Alkatrészek ----------
  function addPart(pilot, partId, tier) {
    const part = { uid: 'p' + pilot.nextUid, partId, tier: tier || 1 };
    pilot.nextUid += 1;
    pilot.parts.push(part);
    return part;
  }
  function isInstalled(pilot, uid) {
    for (const hullId of Object.keys(pilot.loadouts || {})) {
      const i = pilot.loadouts[hullId].indexOf(uid);
      if (i >= 0) return { hullId, slotIndex: i };
    }
    return null;
  }
  function removeFromLoadouts(pilot, uid) {
    const where = isInstalled(pilot, uid);
    if (where) pilot.loadouts[where.hullId][where.slotIndex] = null;
  }

  function buyPart(pilot, partId) {
    const d = cfg().parts[partId];
    if (!d) return fail('Ismeretlen alkatrész.');
    const price = partValue(partId, 1);
    if (!spend(pilot, price)) return fail('Nincs elég kredit (' + price + ' kell).');
    const part = addPart(pilot, partId, 1);
    return ok(d.name + ' megvásárolva.', { part });
  }
  function sellPart(pilot, uid) {
    const part = findPart(pilot, uid);
    if (!part) return fail('Nincs ilyen alkatrész.');
    removeFromLoadouts(pilot, uid);
    const price = sellPrice(part);
    pilot.parts.splice(pilot.parts.indexOf(part), 1);
    addCredits(pilot, price);
    return ok(cfg().parts[part.partId].name + ' eladva ' + price + ' kreditért.', { price });
  }
  function upgradePart(pilot, uid) {
    const part = findPart(pilot, uid);
    if (!part) return fail('Nincs ilyen alkatrész.');
    const cost = upgradeCost(part);
    if (cost === null) return fail('Már a legmagasabb szinten van.');
    if (!spend(pilot, cost)) return fail('Nincs elég kredit (' + cost + ' kell).');
    part.tier += 1;
    return ok(cfg().parts[part.partId].name + ' fejlesztve: ' + cfg().tierLabels[part.tier] + '.', { part });
  }

  // ---------- Hajótestek ----------
  function buyHull(pilot, hullId) {
    const hull = cfg().hulls[hullId];
    if (!hull) return fail('Ismeretlen hajótest.');
    if (pilot.hulls.indexOf(hullId) >= 0) return fail('Ez a hajótest már a tiéd.');
    if (!spend(pilot, hull.cost)) return fail('Nincs elég kredit (' + hull.cost + ' kell).');
    pilot.hulls.push(hullId);
    loadoutOf(pilot, hullId);
    return ok(hull.name + ' megvásárolva.');
  }
  function setActiveHull(pilot, hullId) {
    if (pilot.hulls.indexOf(hullId) < 0) return fail('Ez a hajótest nincs meg.');
    pilot.activeHull = hullId;
    return ok(cfg().hulls[hullId].name + ' aktiválva.');
  }

  // ---------- Beépítés ----------
  function install(pilot, hullId, slotIndex, uid) {
    const hull = cfg().hulls[hullId];
    if (!hull || pilot.hulls.indexOf(hullId) < 0) return fail('Ez a hajótest nincs meg.');
    const part = findPart(pilot, uid);
    if (!part) return fail('Nincs ilyen alkatrész.');
    if (slotIndex < 0 || slotIndex >= hull.slots.length) return fail('Érvénytelen hely.');
    if (cfg().parts[part.partId].slot !== hull.slots[slotIndex]) return fail('Ez az alkatrész nem illik ide.');
    removeFromLoadouts(pilot, uid);          // máshonnan kikerül
    loadoutOf(pilot, hullId)[slotIndex] = uid; // a régi lakó egyszerűen raktárba kerül
    return ok(cfg().parts[part.partId].name + ' beépítve.');
  }
  function uninstall(pilot, hullId, slotIndex) {
    const hull = cfg().hulls[hullId];
    if (!hull) return fail('Ismeretlen hajótest.');
    const lo = loadoutOf(pilot, hullId);
    if (!lo[slotIndex]) return fail('A hely üres.');
    lo[slotIndex] = null;
    return ok('Alkatrész kiszerelve.');
  }

  // ---------- Halál ----------
  function applyDeathPenalty(pilot, rng) {
    const mode = cfg().difficulties[pilot.difficulty].deathPenalty;
    if (mode === 'none') return [];
    const lo = loadoutOf(pilot, pilot.activeHull);
    const uids = lo.filter((u) => u);
    if (!uids.length) return [];
    const doomed = mode === 'all' ? uids : [uids[Math.min(uids.length - 1, Math.floor(rng() * uids.length))]];
    const lost = [];
    for (const uid of doomed) {
      const part = findPart(pilot, uid);
      removeFromLoadouts(pilot, uid);
      if (part) { pilot.parts.splice(pilot.parts.indexOf(part), 1); lost.push(part); }
    }
    return lost;
  }

  GE.Economy = {
    computeStats, partValue, sellPrice, upgradeCost, describePart, repairCost,
    addCredits, spend, addPart, sellPart, buyPart, upgradePart, buyHull, setActiveHull,
    install, uninstall, isInstalled, applyDeathPenalty,
  };
})(globalThis.GE = globalThis.GE || {});
