// Galaktikus Ellenállás – mentés (localStorage, memóriába esik vissza, ha nem elérhető)
(function (GE) {
  'use strict';
  const cfg = GE.config;
  let memory = null; // tartalék, ha nincs localStorage

  function defaultSettings() { return { style: 'pixel', music: true, sfx: true }; }
  function emptyDb() { return { pilots: {}, lastPilotKey: null, settings: defaultSettings() }; }

  function store() {
    try { const s = globalThis.localStorage; if (s) { s.getItem('__t'); return s; } } catch (e) { /* tiltott */ }
    return null;
  }

  function isObj(o) { return o && typeof o === 'object' && !Array.isArray(o); }
  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }

  // Hiányzó/sérült mezők javítása egy betöltött pilótán
  function sanitizePilot(p) {
    if (!isObj(p) || typeof p.name !== 'string' || !cfg.difficulties[p.difficulty]) return null;
    p.credits = num(p.credits, 0); p.spentTotal = num(p.spentTotal, 0); p.earnedTotal = num(p.earnedTotal, 0);
    p.bestSector = num(p.bestSector, 0); p.bestScreen = num(p.bestScreen, 0); p.runs = num(p.runs, 0);
    p.parts = Array.isArray(p.parts) ? p.parts.filter((x) => isObj(x) && cfg.parts[x.partId] && typeof x.uid === 'string') : [];
    p.nextUid = Math.max(num(p.nextUid, 1), p.parts.reduce((m, x) => Math.max(m, parseInt(x.uid.slice(1), 10) + 1 || 0), 1));
    p.hulls = Array.isArray(p.hulls) ? p.hulls.filter((h) => cfg.hulls[h]) : [];
    if (!p.hulls.includes('vadasz')) p.hulls.unshift('vadasz');
    if (!cfg.hulls[p.activeHull] || !p.hulls.includes(p.activeHull)) p.activeHull = p.hulls[0];
    if (!isObj(p.loadouts)) p.loadouts = {};
    for (const h of p.hulls) {
      const n = cfg.hulls[h].slots.length;
      const l = Array.isArray(p.loadouts[h]) ? p.loadouts[h].slice(0, n) : [];
      while (l.length < n) l.push(null);
      p.loadouts[h] = l.map((u) => (p.parts.some((x) => x.uid === u) ? u : null));
    }
    return p;
  }

  const Storage = {
    defaultSettings,
    pilotKey(p) { return p.name + '|' + p.difficulty; },

    load() {
      const db = emptyDb();
      let raw = null;
      const s = store();
      try { raw = s ? s.getItem(cfg.STORAGE_KEY) : memory; } catch (e) { raw = memory; }
      if (!raw) return db;
      try {
        const d = JSON.parse(raw);
        if (!isObj(d)) return db;
        if (isObj(d.pilots)) {
          for (const k of Object.keys(d.pilots)) {
            const p = sanitizePilot(d.pilots[k]);
            if (p) db.pilots[Storage.pilotKey(p)] = p;
          }
        }
        db.lastPilotKey = db.pilots[d.lastPilotKey] ? d.lastPilotKey : null;
        if (isObj(d.settings)) {
          const st = d.settings;
          db.settings.style = st.style === 'neon' ? 'neon' : 'pixel';
          if (typeof st.music === 'boolean') db.settings.music = st.music;
          if (typeof st.sfx === 'boolean') db.settings.sfx = st.sfx;
        }
      } catch (e) { /* sérült mentés: üres db */ }
      return db;
    },

    save(db) {
      const raw = JSON.stringify(db);
      memory = raw;
      const s = store();
      if (s) { try { s.setItem(cfg.STORAGE_KEY, raw); } catch (e) { /* tele / tiltott */ } }
    },

    createPilot(db, name, difficulty) {
      name = String(name == null ? '' : name).trim().slice(0, 16);
      if (!name || !cfg.difficulties[difficulty]) return null;
      const key = name + '|' + difficulty;
      if (db.pilots[key]) { db.lastPilotKey = key; return db.pilots[key]; }
      const st = cfg.start;
      const pilot = {
        name, difficulty,
        credits: st.credits, spentTotal: 0, earnedTotal: 0, bestSector: 0, bestScreen: 0, runs: 0,
        hulls: ['vadasz'], activeHull: 'vadasz',
        parts: [], nextUid: 1,
        loadouts: { vadasz: cfg.hulls.vadasz.slots.map(() => null) },
      };
      for (const sp of st.parts) pilot.parts.push({ uid: 'p' + pilot.nextUid++, partId: sp.partId, tier: sp.tier });
      const inst = (st.installed && st.installed.vadasz) || {};
      for (const si of Object.keys(inst)) {
        const part = pilot.parts[inst[si]];
        if (part && pilot.loadouts.vadasz[si] !== undefined) pilot.loadouts.vadasz[si] = part.uid;
      }
      db.pilots[key] = pilot;
      db.lastPilotKey = key;
      return pilot;
    },

    // Egy közös lista: nehézség (Nehéz elöl), majd győzelem, majd elköltött kredit.
    leaderboard(db, difficulty) {
      const rank = (d) => { const i = cfg.difficultyOrder.indexOf(d); return i < 0 ? -1 : i; };
      return Object.values(db.pilots)
        .filter((p) => !difficulty || p.difficulty === difficulty)
        .map((p) => ({ name: p.name, difficulty: p.difficulty, won: !!p.won, wins: p.wins || 0,
                       spentTotal: p.spentTotal, bestSector: p.bestSector, bestScreen: p.bestScreen }))
        .sort((a, b) => rank(b.difficulty) - rank(a.difficulty) || (b.won - a.won) || b.spentTotal - a.spentTotal
                        || b.bestSector - a.bestSector || b.bestScreen - a.bestScreen);
    },
  };
  GE.Storage = Storage;
})(globalThis.GE = globalThis.GE || {});
