# Galaktikus Ellenállás – architektúra-szerződés

Galaxian-stílusú, álló képarányú böngészős lövöldözős játék. Sima HTML/JS (nincs keretrendszer, nincs ES-modul),
Canvas 2D, logikai vászon **720×1280** (`GE.config.W/H`), CSS-sel arányosan méretezve. Minden felirat **magyarul**.

## Fájlok és tulajdonosok (csak a saját fájljaidat szerkeszd!)
| Fájl | Tulajdonos | Tartalom |
|---|---|---|
| `js/config.js` | lead | MINDEN szám és adat (hajók, alkatrészek, ellenségek, képernyők). Csak olvasd. |
| `js/storage.js`, `js/input.js`, `js/ui.js`, `css/style.css` | D ügynök | mentés, irányítás, DOM-menük, hangár |
| `js/economy.js`, `js/game.js`, `tests/game.test.js` | A1 ügynök | pilóta-gazdaság, játéklogika |
| `js/enemies.js`, `tests/enemies.test.js` | A2 ügynök | raj, lecsapások, ellenséges lövések, anyahajó |
| `js/art.js`, `js/render.js` | B ügynök | rajzolás két stílusban (pixel/neon), HUD, részecskék |
| `js/audio.js` | C ügynök | generált hangok és zene (WebAudio, nincs hangfájl) |
| `index.html`, `js/main.js`, `build.py`, `tests/load.js` | lead | összekötés, játékciklus |

Minden JS-fájl formája:
```js
(function (GE) { 'use strict'; /* ... */ GE.Valami = {...}; })(globalThis.GE = globalThis.GE || {});
```
Betöltési sorrend: config, storage, economy, enemies, game, art, render, audio, input, ui, main.
A `config, economy, enemies, game` fájlok **DOM nélkül, Node-ban is futnak** (tesztek: `node tests/x.test.js`,
a `tests/load.js` betölti őket a `globalThis.GE`-be). Véletlen: mindig `game.rng()` (0..1), soha `Math.random()` a logikában.

## Pilóta (tartós, localStorage-ben) – `GE.Storage`
```js
db = { pilots: { [key]: pilot }, lastPilotKey: string|null,
       settings: { style: 'pixel'|'neon', music: true, sfx: true } }
key = name + '|' + difficulty
pilot = {
  name, difficulty,              // 'easy'|'normal'|'hard' – létrehozáskor rögzített
  credits, spentTotal, earnedTotal, bestSector, bestScreen, runs,
  hulls: ['vadasz'], activeHull: 'vadasz',
  parts: [{ uid: 'p1', partId: 'rocket', tier: 1 }], nextUid: 2,
  loadouts: { vadasz: [null, 'p1', null, null] }   // hosszú = hulls[x].slots.length, elem = uid|null
}
```
`GE.Storage`: `load() -> db`, `save(db)`, `createPilot(db, name, difficulty) -> pilot` (a `config.start` alapján, beteszi a db-be,
lastPilotKey-t állítja), `pilotKey(pilot)`, `leaderboard(db, difficulty) -> [{name, spentTotal, bestSector, bestScreen}]`
(spentTotal szerint csökkenő). Ranglista = **összes elköltött kredit**.

## Gazdaság – `GE.Economy` (tiszta függvények a pilótán; minden művelet `{ok, msg}`-t ad vissza, msg magyar)
- `computeStats(pilot, difficulty) -> stats`:
  ```js
  { hullId, color, maxHp,           // round(diff.hullHp * hull.hpMul) + páncélok hp
    speed,                          // player.baseSpeed * hull.speedMul * hajtóművek szorzata
    primaries: [{ name, pattern, rate, dmg, speed, r, count?, angle?, gap?, pierce?, offsetX }], // üres hely = builtin
    secondaries: [{ partId, name, kind, tier, cooldown, dmg?, radius?, count?, speed?, turn?, stun?, delay? }],
    shield: { capacity, recharge } }
  ```
  Két elsődleges löveg esetén `offsetX` = -18 / +18, egynél 0.
- `partValue(partId, tier)`, `sellPrice(part)`, `upgradeCost(part)` (null, ha max tier), `describePart(part) -> {name, tierLabel, slotLabel, text}`
- `addCredits(pilot, n)` (credits és earnedTotal nő), `spend(pilot, n) -> bool` (spentTotal nő!)
- `addPart(pilot, partId, tier) -> part`
- `sellPart(pilot, uid)` (ha be van építve, előbb kiszedi), `buyPart(pilot, partId)` (Mk I, ára partValue), `upgradePart(pilot, uid)`
- `buyHull(pilot, hullId)`, `setActiveHull(pilot, hullId)`
- `install(pilot, hullId, slotIndex, uid)` (slot-típus egyezzen; ha máshol be volt építve, onnan kikerül), `uninstall(pilot, hullId, slotIndex)`
- `isInstalled(pilot, uid) -> {hullId, slotIndex}|null`
- `repairCost(sector) -> number` (1 HP ára = repairCostPerHp * sector)
- `applyDeathPenalty(pilot, rng) -> lostParts[]` – nehézség szerint: none / 1 véletlen beépített (aktív hajón) / összes beépített az aktív hajón. Az elveszett alkatrészek törlődnek a `parts`-ból is.

## Játékállapot – `GE.Game` (game.js)
```js
GE.Game.create({ stats, difficulty, rng?, sector=1, screen=1 }) -> game
GE.Game.update(game, dt, input)          // dt mp, max 0.05-re vágva
GE.Game.requestRetreat(game)             // ugyanaz, mint input.hangar
GE.Game.resumeFromHangar(game, stats)    // HP-arány megmarad, új hajótest statjai; a képernyő TELJES rajjal újraindul
GE.Game.applyStats(game, stats)
GE.Game.repair(game, hp)                 // HP növelés maxHp-ig
```
`input` (main adja minden frame-ben):
```js
{ left, right, fire, shield,             // bool (tartott)
  dragDX: number,                        // érintés: logikai px elmozdulás az előző frame óta (közvetlenül hozzáadódik x-hez)
  secondary: {x, y} | null,              // él: jobb klikk / koppintás célpontja
  cycleSecondary: bool, hangar: bool }   // él
```
```js
game = {
  mode: 'play' | 'clear' | 'retreat' | 'hangar' | 'return' | 'dying' | 'gameover',
  diffId, diff (config.difficulties[x]), stats, sector, screen (1..6), time, rng,
  scale: config.sectorScale(sector),
  modeTime,                    // mióta tart az aktuális mód
  enemyTimeScale,              // 1, időlassításnál 0.5 – enemies.js dt-je már ezzel szorzott
  player: { x, y, w, h, hp, maxHp, speed, alive, invuln,
            shieldOn, shieldEnergy, shieldMax, shieldRecharge,
            fireCd: [], secCd: [], secSel,             // secCd[i] hátralévő mp
            temps: { spread:0, rapid:0, dmg2:0, slowmo:0 }, // hátralévő mp
            hullId, color, vx },
  bullets: [ { x, y, vx, vy, r, dmg, kind: 'laser'|'plasma'|'rocket'|'homing', pierce, hit:Set|[] ,
               tx, ty,            // rocket célpont
               targetId,          // homing
               life } ],
  enemies: [ enemy ],          // enemies.js hozza létre és mozgatja
  enemyBullets: [ { x, y, vx, vy, r, dmg, kind: 'bullet'|'bomb' }
                | { kind: 'beam', x, top, bottom, w, warn: bool, t, warnTime, fireTime, ownerId, dmg } ],
  drops: [ { x, y, vy, type: 'temp'|'part', temp?: 'spread'|..., partId?, tier? } ],
  strikes: [ { x, y, r, dmg, t, delay, done } ],   // orbitális csapás jelölők
  empWaves: [ { x, y, r, maxR } ],                  // csak látvány
  formation: { x, y, t, ... },                      // enemies.js tölti
  boss: null | { coreId, phase, ... },              // enemies.js tölti
  runCredits, kills, events: []
}
enemy = { id, type, x, y, w, h, hp, maxHp, state: 'enter'|'formation'|'dive'|'return'|'retreat',
          col, row, t, vx, vy, stun, flash, invuln: bool, attachedTo: id|null, data: {} }
```
- Játékos lövedék ütközése: kör–téglalap az összes nem halott ellenséggel. Ha `e.invuln`: lövedék eltűnik, `deflect` esemény.
  Sebzés: `GE.Enemies.damage(game, e, dmg)` -> true ha meghalt. Ölésnél game.js: kredit = round(cfg.credit * scale.credit * diff.credit),
  esemény, dobás-sorsolás (`config.drops`), majd `GE.Enemies.onKilled(game, e)`. Boss-részek (`bossCore`, `bossTurret`) nem dobnak
  véletlen tárgyat; a bossCore halálakor game.js dob `bossParts` alkatrészt + `bossTemps` ideiglenest.
- Ellenséges lövedék / nyaláb (`beam`, ha `!warn` és x-ben átfed) / ellenség-test ütközés a játékossal:
  pajzs be -> `shieldBlock` esemény, lövedék eltűnik, kamikaze meghal (kredit jár); különben `invuln`-ig HP -= dmg (test: `contactDmg` vagy 1;
  az ütköző ellenség meghal). HP 0 -> mode 'dying' (`playerDie`), majd `dyingTime` után 'gameover' (`gameOver` esemény).
- Hullám vége: `GE.Enemies.isCleared(game)` -> mode 'clear' `clearTime`-ig (`waveClear` esemény, bónusz kredit), aztán következő képernyő:
  `screen++`; 7 helyett `sector++`, `screen=1`, scale frissül. Új képernyőnél `GE.Enemies.spawnWave(game)`.
- Visszavonulás: mode 'retreat' (`retreatStart`), játékos lefelé-oldalra kirepül, `GE.Enemies.retreat(game)`; enemyBullets/strikes törlődik;
  `retreatTime` után mode 'hangar' (`hangarReady`). Main ekkor nem hív update-et, megnyitja a hangárt. `resumeFromHangar` -> mode 'return',
  játékos alulról berepül, enemies = [], `spawnWave` újra (teljes raj), majd 'play'.
- A 'play' és 'return' módban minden frame: `GE.Enemies.update(game, dt * enemyTimeScale)`; 'clear' módban is (maradék lövedékek mozognak).

### Események (`game.events`, main osztja szét a Render-nek és az Audio-nak, majd üríti)
Mind `{type, x?, y?, ...}`:
`playerShot{weapon}`, `secondaryFire{kind}`, `missileExplode{x,y,r}`, `strikeMark{x,y}`, `strikeHit{x,y,r}`, `emp{x,y,r}`,
`enemyShot{kind}`, `beamWarn`, `beamFire`, `enemyHit{x,y}`, `deflect{x,y}`, `explosion{x,y,size:'s'|'m'|'l'|'xl',color}`,
`credits{x,y,amount}`, `playerHit{x,y}`, `shieldOn`, `shieldOff`, `shieldBlock{x,y}`, `pickup{x,y,dropType,temp?,partId?,tier?}`,
`partFound{partId,tier}`, `dive{x,y,enemyType}`, `waveClear{bonus}`, `newEnemyType{enemyType}`, `waveStart{sector,screen}`,
`bossAppear`, `bossPhase{phase}`, `bossDie{x,y}`, `playerDie{x,y}`, `gameOver`, `retreatStart`, `hangarReady`, `returnStart`,
`secondaryCycle{index}`, `secondaryNotReady`.
A main a `credits` és `partFound` eseményeket alkalmazza a pilótára (`Economy.addCredits/addPart`).
Az `enemies.js` által kibocsátott: `enemyShot`, `beamWarn`, `beamFire`, `dive`, `bossAppear`, `bossPhase`, `newEnemyType`, `waveStart`.

## Ellenségek – `GE.Enemies` (enemies.js)
- `spawnWave(game)` – `config.screens[game.screen-1]` szerint rács a `config.formation` alapján, középre igazítva; minden hajó
  'enter' állapotban a képernyő fölül ívben repül a helyére (`enterTime` alatt, lépcsőzve). Ha a képernyő típusa új (screen 1..5 →
  `enemyIntroOrder[screen-1]`), `newEnemyType` esemény. Boss-képernyőn anyahajó + tornyok (`bossCore` invuln, amíg él torony), `bossAppear`.
  HP = cfg.hp * scale.hp (kerekítve felfelé, legalább 1). `waveStart` esemény.
- `update(game, dt)` – formáció lengés/lélegzés, lecsapások ütemezése (`config.dives`, diff.diveRate, scale.dive), röppályák
  típusonként: straight / arc / homing (kamikaze a játékos felé gyorsul) / slow / hover (lézeres megáll y≈550-700, nyaláb: warn→fire,
  aztán visszarepül). A képernyő aljánál kirepülő hajó felül újra megjelenik és visszaáll a helyére ('return').
  Lövés: fireRate * diff.enemyFire * scale.fire, sebesség * diff.enemySpeed * scale.speed. `e.stun > 0` → nem mozog, nem lő.
  Lövedékek mozgatása és képernyőn kívüliek törlése **itt** történik (`game.enemyBullets`), nyalábok időzítése is.
  Anyahajó: lassan jobbra-balra mozog, tornyok célzott lövése; 1. fázis tornyok; 2. fázis (minden torony halott → core sebezhető,
  `bossPhase{2}`): szórt lövés, időnként nyaláb és drónokat indít; 3. fázis (core HP < 35% `bossPhase{3}`) gyorsabb.
- `damage(game, e, dmg) -> bool`, `onKilled(game, e)` (boss-fázisok kezelése, a core halálakor minden boss-rész törlése),
  `isCleared(game) -> bool`, `retreat(game)` (minden ellenség felfelé kirepül, state 'retreat').

## Render – `GE.Render` (render.js + art.js)
`init(canvas)`, `setStyle('pixel'|'neon')`, `handleEvents(events)`, `draw(game|null, dt, view)`;
`view = { mouse: {x, y, visible}, touch: bool, paused: bool }`. Game nélkül csak csillagmező (menü háttér).
Rajzol: csillagmező (parallax), játékos (hajótípusonként más sziluett, `player.hullId`), pajzs-buborék, ellenségek típusonként
(pixel stílus: kis pixeltömb-sprite-ok offscreen canvasra előrenderelve, 2 animációs fázis; neon: izzó vektorvonalak), boss,
lövedékek, nyalábok (warn = vékony villogó csík), csapás-jelölő, EMP-gyűrű, leeső tárgyak (ideiglenes: színes kapszula betűvel;
alkatrész: forgó arany doboz), részecske-robbanások, lebegő +kredit szövegek, HUD (HP-sáv, pajzssáv, kredit, szektor/képernyő,
másodlagos fegyverek ikon+újratöltés, ideiglenes erősítések hátralévő ideje, boss HP-sáv), célkereszt az egérnél (ha nem touch),
új ellenség bemutató kártya (`newEnemyType`, `introTime`), "KÖTELÉK MEGSEMMISÍTVE" (`clear` mód), "VISSZAVONULÁS A HANGÁRBA" (retreat).
`GE.Art` az art.js-ben: sprite-ok/színek; csak a render.js használja.

## Audio – `GE.Audio` (audio.js)
`init()` (első felhasználói gesztusnál main hívja), `handleEvents(events)`, `setMusic(bool)`, `setSfx(bool)`,
`playMusic('menu'|'battle'|'boss'|'hangar'|null)`. Minden hang generált (oszcillátor + zaj). Pajzs-zümmögés `shieldOn`…`shieldOff` között.

## Input – `GE.Input` (input.js)
`init(canvas, toLogical)` (toLogical(clientX, clientY) -> {x,y} logikai koordináta), `poll() -> snapshot` (élek fogyasztva),
`mouse` {x,y,visible}, `isTouch`, `setEnabled(bool)`, `showTouchControls(bool)`.
Snapshot = a fenti `input` + `pause` (él). Billentyűk: A/D és ←/→ mozgás, Szóköz pajzs (tartva), bal egérgomb elsődleges (tartva),
jobb egérgomb másodlagos az egér helyére, Q/E/egérgörgő váltás, H hangár, P/Esc szünet. A canvas-on a contextmenu tiltva.
Érintés: húzás bárhol → `dragDX` (ujj x-elmozdulása logikai px-ben; a hajó követi), érintés alatt `fire = true` (automata tűz),
rövid koppintás (<220 ms, <14 px mozgás) → `secondary` a koppintás helyén. Érintő gombok a `#touch-layer`-ben: PAJZS (tartva),
VÁLT (másodlagos), HANGÁR, ⏸ — csak érintős eszközön, csak játék közben.

## UI – `GE.UI` (ui.js, DOM a `#ui-layer`-ben, stílus a css/style.css-ben)
- `showMainMenu(db, cb)` — cb: `onStart(pilot)`, `onHangar(pilot)`, `onSettings(settings)`; pilóta választás / új pilóta (név + nehézség,
  magyarázattal mit jelent halálkor), Indítás, Hangár, Ranglista (nehézségenként fülek), Beállítások (grafika pixel/neon, zene, hangok,
  teljes képernyő), Súgó (irányítás, ellenségtípusok, erősítések).
- `showHangar(db, pilot, ctx, onClose)` — ctx: `{ inRun, hp, maxHp, sector, onRepair() -> bool }`. Kredit kijelzés, hajótestek (vásárlás /
  aktiválás, statok), az aktív hajó helyei (kattintás → beépíthető alkatrészek listája / kiszedés), raktár (eladás, fejlesztés),
  bolt (Mk I alkatrészek), javítás (csak inRun). Minden változás után `GE.Storage.save(db)`. Gomb: "Vissza a harcba" / "Kész".
- `showPause(cb)` — cb: `onResume`, `onHangar`, `onQuit`.
- `showGameOver(info, onContinue)` — info: `{ lost: [part], runCredits, sector, screen, pilot }`.
- `hideAll()`, `toast(msg)`.
