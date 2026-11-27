// Galaktikus Ellenállás – minden hangolható szám és adat egy helyen.
// Tulajdonos: lead. Más modul NEM szerkeszti.
(function (GE) {
  'use strict';
  const C = (GE.config = {});

  C.VERSION = '0.1.0';
  C.STORAGE_KEY = 'galaktikus-ellenallas-v1';
  C.W = 720;            // logikai vászon (álló)
  C.H = 1280;

  // ---------- Játékos ----------
  C.player = {
    y: 1160, w: 60, h: 60,
    baseSpeed: 400,     // px/s, ezt szorozza a hajótest és a hajtómű
    minX: 40, maxX: 680,
    invulnTime: 1.2,    // sérülés utáni sérthetetlenség (mp)
    retreatTime: 1.8,   // visszavonulás animáció a hangárba
    returnTime: 1.2,    // visszarepülés
    dyingTime: 2.2,
    bulletSpeed: 1100,
  };

  // ---------- Nehézség ----------
  // deathPenalty: 'none' = minden megmarad, 'one' = 1 véletlen beépített alkatrész elvész,
  //               'all' = az aktív hajó összes beépített alkatrésze elvész.
  C.difficulties = {
    easy:   { label: 'Könnyű',  hullHp: 8, deathPenalty: 'none', enemyFire: 0.65, enemySpeed: 0.85, diveRate: 0.75, credit: 1.0, partDrop: 1.25 },
    normal: { label: 'Közepes', hullHp: 5, deathPenalty: 'one',  enemyFire: 1.0,  enemySpeed: 1.0,  diveRate: 1.0,  credit: 1.0, partDrop: 1.0 },
    hard:   { label: 'Nehéz',   hullHp: 3, deathPenalty: 'all',  enemyFire: 1.3,  enemySpeed: 1.15, diveRate: 1.25, credit: 1.25, partDrop: 0.9 },
  };
  C.difficultyOrder = ['easy', 'normal', 'hard'];

  // ---------- Hajótestek ----------
  // slots: alkatrész-helyek típusa sorrendben. Üres 'primary' = beépített alaplézer,
  // üres 'shield' = beépített alappajzs, üres 'secondary' = nincs másodlagos fegyver.
  C.hulls = {
    vadasz:    { name: 'Vadász',    cost: 0,     hpMul: 1.0, speedMul: 1.2,  color: '#4fd1ff',
                 desc: 'Fürge kezdő hajó. Gyors, de kevés helye van.',
                 slots: ['primary', 'secondary', 'shield', 'engine'] },
    felderito: { name: 'Felderítő', cost: 5000,  hpMul: 1.0, speedMul: 1.1,  color: '#7dff8a',
                 desc: 'Két másodlagos fegyvert visz, jó a célzott csapásokhoz.',
                 slots: ['primary', 'secondary', 'secondary', 'shield', 'engine'] },
    rombolo:   { name: 'Romboló',   cost: 10000, hpMul: 1.5, speedMul: 0.85, color: '#ffb347',
                 desc: 'Két elsődleges löveg és két páncélhely. Lassabb, de bírja.',
                 slots: ['primary', 'primary', 'secondary', 'shield', 'armor', 'armor'] },
    ostromlo:  { name: 'Ostromló',  cost: 20000, hpMul: 2.0, speedMul: 0.75, color: '#ff5d8f',
                 desc: 'Nehéz csatahajó: 2 elsődleges, 2 másodlagos, 2 páncél, hajtómű.',
                 slots: ['primary', 'primary', 'secondary', 'secondary', 'shield', 'armor', 'armor', 'engine'] },
  };
  C.hullOrder = ['vadasz', 'felderito', 'rombolo', 'ostromlo'];

  C.slotLabels = { primary: 'Elsődleges', secondary: 'Másodlagos', shield: 'Pajzs', engine: 'Hajtómű', armor: 'Páncél' };
  C.tierLabels = ['', 'Mk I', 'Mk II', 'Mk III'];
  C.tierValueMul = [0, 1, 2.2, 4.5];   // ár szorzó tier szerint
  C.sellRatio = 0.4;                   // eladási ár = érték * 0.4
  C.upgradeMarkup = 1.1;               // fejlesztés ára = (érték(t+1) - érték(t)) * 1.1
  C.maxTier = 3;

  // ---------- Alkatrészek ----------
  // Tömbök indexe: tier-1 (0 = Mk I).
  C.parts = {
    // Elsődleges fegyverek (bal egérgomb, tartva folyamatos tűz)
    laser:  { slot: 'primary', name: 'Lézerágyú',   value: 300,  pattern: 'single',
              rate: [5, 6, 7.5], dmg: [1, 1.3, 1.7], speed: 1100, r: 4,
              desc: 'Egyenes, gyors lövések.' },
    twin:   { slot: 'primary', name: 'Ikerlézer',   value: 600,  pattern: 'twin',
              rate: [4.5, 5.5, 6.5], dmg: [1, 1.25, 1.6], speed: 1100, r: 4, gap: 16,
              desc: 'Két párhuzamos sugár.' },
    spread: { slot: 'primary', name: 'Szórólöveg',  value: 800,  pattern: 'spread',
              rate: [3, 3.6, 4.2], dmg: [0.8, 1, 1.25], speed: 950, r: 4, count: [3, 3, 5], angle: 12,
              desc: 'Legyezőben szór, közelre erős.' },
    plasma: { slot: 'primary', name: 'Plazmavető',  value: 1000, pattern: 'pierce',
              rate: [1.6, 2, 2.5], dmg: [3, 4, 5.5], speed: 700, r: 10, pierce: [2, 3, 4],
              desc: 'Lassú, nehéz gömb, több hajón áthatol.' },

    // Másodlagos fegyverek (jobb egérgomb a célpontra; Q/E/görgő vált)
    rocket: { slot: 'secondary', name: 'Célzott rakéta',    value: 400,  kind: 'rocket',
              cooldown: [1.6, 1.3, 1.0], dmg: [4, 6, 8], radius: [70, 85, 100], speed: 900,
              desc: 'A kijelölt pontba repül és ott robban.' },
    homing: { slot: 'secondary', name: 'Irányított rakéta', value: 700,  kind: 'homing',
              cooldown: [2.2, 2.0, 1.8], dmg: [2, 2.5, 3], count: [2, 3, 4], speed: 650, turn: 6,
              desc: 'Több kis rakéta a kijelölt ponthoz legközelebbi ellenségekre.' },
    emp:    { slot: 'secondary', name: 'EMP-hullám',        value: 900,  kind: 'emp',
              cooldown: [10, 8, 6], radius: [300, 400, 520], stun: [1.5, 2, 2.5],
              desc: 'A hajód körül eltünteti a lövedékeket és megbénítja az ellenséget.' },
    strike: { slot: 'secondary', name: 'Orbitális csapás',  value: 1200, kind: 'strike',
              cooldown: [8, 7, 6], dmg: [10, 15, 22], radius: [60, 70, 85], delay: 0.9,
              desc: 'Kijelölsz egy pontot, ahová rövid késleltetéssel nagy sebzésű sugár csap le.' },

    // Pajzs (Szóköz tartva)
    shield: { slot: 'shield', name: 'Pajzsgenerátor', value: 500,
              capacity: [2.5, 3.5, 5], recharge: [0.35, 0.5, 0.7],
              desc: 'Hosszabb ideig tartható, gyorsabban töltődő pajzs.' },
    // Hajtómű
    engine: { slot: 'engine', name: 'Hajtómű', value: 500, speedMul: [1.12, 1.25, 1.4],
              desc: 'Gyorsabb oldalirányú mozgás.' },
    // Páncél
    armor:  { slot: 'armor', name: 'Páncéllemez', value: 600, hp: [1, 2, 3],
              desc: 'Több életerő (HP).' },
  };
  C.partOrder = ['laser', 'twin', 'spread', 'plasma', 'rocket', 'homing', 'emp', 'strike', 'shield', 'engine', 'armor'];

  // Beépített felszerelés üres helyre
  C.builtin = {
    primary: { name: 'Alaplézer', pattern: 'single', rate: 4, dmg: 1, speed: 1050, r: 4 },
    shield:  { name: 'Alappajzs', capacity: 1.5, recharge: 0.25 },
    shieldMinToActivate: 0.25, // ennyi energia kell a bekapcsoláshoz (mp)
  };

  // Új pilóta kezdőállapota
  C.start = {
    credits: 300,
    parts: [{ partId: 'rocket', tier: 1 }],       // beépítve a vadász 'secondary' helyére
    installed: { vadasz: { 1: 0 } },               // slotIndex -> parts[] index
  };

  // Ellenség lelövéséért és a leeső kreditcsomagért járó kredit szorzója (2026-11-27: felezve, túl gyors volt a fejlődés).
  C.creditMul = 0.5;

  C.repairCostPerHp = 120; // hangárban futás közben (szektorral szorozva)

  // ---------- Ideiglenes erősítések (leeső) ----------
  C.temps = {
    spread:  { name: 'Hármas lövés',   duration: 12, color: '#ffd84f', icon: 'W' },
    rapid:   { name: 'Gyorstüzelés',   duration: 12, color: '#ff7b4f', icon: 'R', rateMul: 1.8 },
    dmg2:    { name: 'Dupla sebzés',   duration: 10, color: '#ff4fd8', icon: 'D' },
    slowmo:  { name: 'Időlassítás',    duration: 8,  color: '#8f9bff', icon: 'S', enemyScale: 0.5 },
    shieldFill: { name: 'Pajzstöltés', duration: 0,  color: '#4fd1ff', icon: 'P' },
    repair:  { name: 'Javítás +1 HP',  duration: 0,  color: '#7dff8a', icon: '+' },
    credits: { name: 'Kreditcsomag',   duration: 0,  color: '#ffe066', icon: '$', amount: 50 }, // * szektor
  };
  C.tempOrder = ['spread', 'rapid', 'dmg2', 'slowmo', 'shieldFill', 'repair', 'credits'];
  C.tempWeights = { spread: 3, rapid: 3, dmg2: 2, slowmo: 1.5, shieldFill: 2, repair: 2, credits: 2 };

  C.drops = {
    tempChance: 0.08,      // ölésenként
    partChance: 0.025,     // ölésenként, típus-szorzóval és nehézség partDrop-pal
    fallSpeed: 170,
    pickupRadius: 40,
    // tier esély szektor szerint: [Mk I, Mk II, Mk III]
    tierWeights: (sector) => [Math.max(1, 6 - sector), Math.max(0, sector - 1) * 1.5, Math.max(0, sector - 2)],
    bossParts: 2, bossTemps: 3,
  };

  // ---------- Ellenségek ----------
  // dive: röppálya-minta, fire: lövésminta (enemies.js értelmezi).
  // fireRate: lövés/mp lecsapás közben (formációban fireRate*formationFire).
  C.enemies = {
    drone:    { name: 'Drón',      desc: 'Egyenesen lecsap és egyet lő.',
                hp: 1, credit: 10, w: 44, h: 36, color: '#6dff6d', dive: 'straight', fire: 'single',
                fireRate: 0.6, speed: 300, partMul: 1 },
    reaper:   { name: 'Kaszás',    desc: 'Ívben csap le, két célzott lövéssel.',
                hp: 2, credit: 20, w: 48, h: 40, color: '#d86dff', dive: 'arc', fire: 'aimed2',
                fireRate: 0.8, speed: 340, partMul: 1.5 },
    kamikaze: { name: 'Kamikaze',  desc: 'Nem lő – gyorsulva beléd repül. Pajzzsal védekezz!',
                hp: 1, credit: 25, w: 40, h: 40, color: '#ff4f4f', dive: 'homing', fire: 'none',
                fireRate: 0, speed: 260, accel: 380, contactDmg: 2, partMul: 1.5 },
    bomber:   { name: 'Bombázó',   desc: 'Páncélos és lassú; legyezőben szórja a bombákat.',
                hp: 3, credit: 40, w: 60, h: 44, color: '#4f9bff', dive: 'slow', fire: 'fan5',
                fireRate: 0.5, speed: 160, partMul: 2.5 },
    lancer:   { name: 'Lézeres',   desc: 'Megáll és függőleges lézersugarat lő. Figyeld a jelző csíkot!',
                hp: 2, credit: 45, w: 50, h: 46, color: '#ffa04f', dive: 'hover', fire: 'beam',
                fireRate: 0, speed: 280, beamWarn: 0.9, beamTime: 1.0, beamWidth: 26, partMul: 2.5 },
    // Anyahajó részei
    bossCore:   { name: 'Anyahajó', desc: 'Lődd ki a lövegtornyokat, aztán a magot!',
                  hp: 60, credit: 1000, w: 320, h: 150, color: '#c0c8ff', partMul: 0 },
    bossTurret: { name: 'Lövegtorony', desc: '', hp: 10, credit: 60, w: 50, h: 50, color: '#ff6d6d', partMul: 0 },
  };
  C.enemyIntroOrder = ['drone', 'reaper', 'kamikaze', 'bomber', 'lancer'];

  // Képernyők egy szektoron belül. rows: felülről lefelé. 6. képernyő = anyahajó.
  C.screens = [
    { rows: [['drone', 8], ['drone', 10], ['drone', 10]] },
    { rows: [['reaper', 6], ['drone', 10], ['drone', 10]] },
    { rows: [['kamikaze', 6], ['reaper', 8], ['drone', 10]] },
    { rows: [['bomber', 4], ['kamikaze', 8], ['reaper', 8], ['drone', 10]] },
    { rows: [['lancer', 4], ['bomber', 6], ['kamikaze', 8], ['reaper', 8], ['drone', 10]] },
    { boss: true, rows: [['drone', 8]] },
  ];

  C.formation = {
    top: 150, rowGap: 62, colGap: 62,
    swayAmp: 60, swaySpeed: 0.35,     // oldalirányú lengés (px, Hz)
    breathAmp: 0.06, breathSpeed: 0.5, // tágulás-szűkülés
    enterTime: 2.2,                   // a teljes raj beérkezése
    formationFire: 0.15,              // formációban ennyiszeres lövési gyakoriság
  };

  C.dives = {
    interval: 2.6,         // mp két kiválás között (diveRate-tel osztva)
    maxDivers: [2, 2, 3, 3, 4, 3], // képernyőnként egyszerre max lecsapó
    groupMax: 3,
  };

  C.boss = {
    y: 230, speed: 70, turretOffsets: [[-120, 64], [-45, 80], [45, 80], [120, 64]],
    turretFire: 0.9, coreFire: 1.2, spawnInterval: 5, beamInterval: 6,
  };

  // Szektor-skálázás (s = szektor, 1-től)
  C.sectorScale = (s) => ({
    hp: 1 + 0.35 * (s - 1),
    speed: Math.min(1.6, 1 + 0.08 * (s - 1)),
    fire: 1 + 0.15 * (s - 1),
    dive: 1 + 0.12 * (s - 1),
    credit: 1 + 0.5 * (s - 1),
  });

  // ---------- Győzelem ----------
  C.finalSector = 9;   // a 9. szektor anyahajója után: az invázió elhárítva
  C.finalBoss = {
    name: 'Inváziós főanyahajó', scale: 1.3, hpMul: 2.0, turretHpMul: 1.5,
    y: 240, turretOffsets: [[-185, 84], [-110, 100], [-37, 108], [37, 108], [110, 100], [185, 84]],
    turretFire: 1.1, coreFire: 1.5, spawnInterval: 3.5, beamInterval: 4.5,
  };
  C.victoryBonus = 5000;

  C.enemyBullet = { speed: 380, bombSpeed: 260, r: 6, dmg: 1 };
  C.waveClearBonus = (screen, sector) => 50 * screen * sector;
  C.clearTime = 2.0;   // "KÖTELÉK MEGSEMMISÍTVE" kiírás ideje
  C.introTime = 2.6;   // új ellenségtípus bemutató kártya
})(globalThis.GE = globalThis.GE || {});
