// Összekötés: játékciklus, módváltások, események szétosztása. Tulajdonos: lead.
(function (GE) {
  'use strict';
  const C = GE.config;
  const canvas = document.getElementById('game');

  let db = GE.Storage.load();
  let pilot = null;
  let game = null;
  let appMode = 'menu';          // 'menu' | 'game' | 'paused' | 'hangar' | 'gameover'
  let dirty = false, saveTimer = 0;
  let audioReady = false;
  let currentMusic = null;

  // Méretezés: a css/style.css végzi (#app 9:16 doboz).

  function toLogical(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    return { x: (clientX - r.left) / r.width * C.W, y: (clientY - r.top) / r.height * C.H };
  }

  // ---------- Hang ----------
  function music(name) {
    if (currentMusic === name) return;
    currentMusic = name;
    if (audioReady) GE.Audio.playMusic(name);
  }
  function unlockAudio() {
    if (audioReady) return;
    try {
      GE.Audio.init();
      audioReady = true;
      GE.Audio.setMusic(db.settings.music !== false);
      GE.Audio.setSfx(db.settings.sfx !== false);
      if (currentMusic) GE.Audio.playMusic(currentMusic);
    } catch (e) { console.warn('Audio init', e); }
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) =>
    window.addEventListener(ev, unlockAudio, { capture: true, passive: true }));

  function applySettings(settings) {
    db.settings = Object.assign(db.settings || {}, settings);
    GE.Render.setStyle(db.settings.style || 'pixel');
    GE.Input.setSensitivity(db.settings.dragSens || 1);
    if (audioReady) {
      GE.Audio.setMusic(db.settings.music !== false);
      GE.Audio.setSfx(db.settings.sfx !== false);
    }
    GE.Storage.save(db);
  }

  function save() { GE.Storage.save(db); dirty = false; saveTimer = 0; }

  // ---------- Menü ----------
  function showMenu() {
    appMode = 'menu';
    game = null;
    GE.Input.setEnabled(false);
    GE.Input.showTouchControls(false);
    music('menu');
    GE.UI.showMainMenu(db, {
      onStart: startRun,
      onHangar: (p) => { pilot = p; openHangar(false); },
      onSettings: applySettings,
    });
  }

  function startRun(p) {
    pilot = p;
    db.lastPilotKey = GE.Storage.pilotKey(p);
    pilot.runs = (pilot.runs || 0) + 1;
    save();
    const stats = GE.Economy.computeStats(pilot, pilot.difficulty);
    game = GE.Game.create({ stats, difficulty: pilot.difficulty });
    GE.UI.hideAll();
    appMode = 'game';
    GE.Input.setEnabled(true);
    GE.Input.showTouchControls(true);
    music('battle');
  }

  // ---------- Hangár ----------
  function openHangar(inRun) {
    appMode = 'hangar';
    GE.Input.setEnabled(false);
    GE.Input.showTouchControls(false);
    music('hangar');
    const ctx = {
      inRun,
      get hp() { return game ? Math.ceil(game.player.hp) : 0; },
      get maxHp() { return game ? game.player.maxHp : 0; },
      get sector() { return game ? game.sector : 1; },
      onRepair() {
        if (!game || game.player.hp >= game.player.maxHp) return false;
        if (!GE.Economy.spend(pilot, GE.Economy.repairCost(game.sector))) return false;
        GE.Game.repair(game, 1);
        save();
        return true;
      },
    };
    GE.UI.showHangar(db, pilot, ctx, () => {
      save();
      if (inRun && game) {
        GE.UI.hideAll();
        GE.Game.resumeFromHangar(game, GE.Economy.computeStats(pilot, pilot.difficulty));
        appMode = 'game';
        GE.Input.setEnabled(true);
        GE.Input.showTouchControls(true);
        music(game.screen === 6 ? 'boss' : 'battle');
      } else {
        showMenu();
      }
    });
  }

  // ---------- Szünet ----------
  function pause() {
    if (appMode !== 'game') return;
    appMode = 'paused';
    GE.Input.setEnabled(false);
    GE.Input.showTouchControls(false);
    GE.UI.showPause({
      onResume: resume,
      onHangar: () => { resume(); if (game && game.mode === 'play') GE.Game.requestRetreat(game); },
      onQuit: () => { save(); showMenu(); },
    });
  }
  function resume() {
    GE.UI.hideAll();
    appMode = 'game';
    GE.Input.setEnabled(true);
    GE.Input.showTouchControls(true);
  }
  window.addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  // ---------- Események ----------
  function processEvents(events) {
    for (const ev of events) {
      switch (ev.type) {
        case 'credits':
          GE.Economy.addCredits(pilot, ev.amount); dirty = true; break;
        case 'partFound':
          GE.Economy.addPart(pilot, ev.partId, ev.tier); save(); break;
        case 'waveStart':
          if (ev.sector > pilot.bestSector || (ev.sector === pilot.bestSector && ev.screen > pilot.bestScreen)) {
            pilot.bestSector = ev.sector; pilot.bestScreen = ev.screen; dirty = true;
          }
          music(ev.screen === 6 ? 'boss' : 'battle');
          break;
        case 'bossAppear': music('boss'); break;
        case 'waveClear': save(); break;
      }
    }
  }

  function gameOver() {
    appMode = 'gameover';
    GE.Input.setEnabled(false);
    GE.Input.showTouchControls(false);
    const lost = GE.Economy.applyDeathPenalty(pilot, Math.random);
    save();
    const info = { lost, runCredits: game.runCredits, sector: game.sector, screen: game.screen, pilot };
    GE.UI.showGameOver(info, showMenu);
  }

  // ---------- Győzelem ----------
  function victory(bonus) {
    appMode = 'victory';
    GE.Input.setEnabled(false);
    GE.Input.showTouchControls(false);
    pilot.won = true;
    pilot.wins = (pilot.wins || 0) + 1;
    music('menu');
    save();
    GE.UI.showVictory({ pilot, bonus, runCredits: game.runCredits }, {
      onEndless: () => {
        GE.Game.continueEndless(game);
        appMode = 'game';
        GE.Input.setEnabled(true);
        GE.Input.showTouchControls(true);
        music('battle');
      },
      onMenu: () => { save(); showMenu(); },
    });
  }

  // ---------- Ciklus ----------
  let last = performance.now();
  function frame(now) {
    let dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    if ((appMode === 'game' || appMode === 'victory') && game) {
      const inp = appMode === 'game' ? GE.Input.poll() : { left: false, right: false, fire: false, shield: false, dragDX: 0, secondary: null, cycleSecondary: false, hangar: false };
      if (inp.pause) pause();
      else {
        GE.Game.update(game, dt, inp);
        const vic = game.events.find((e) => e.type === 'victory');
        if (game.events.length) {
          processEvents(game.events);
          GE.Render.handleEvents(game.events);
          if (audioReady) GE.Audio.handleEvents(game.events);
          game.events.length = 0;
        }
        if (vic) victory(vic.bonus);
        else if (game.mode === 'hangar') openHangar(true);
        else if (game.mode === 'gameover') gameOver();
      }
    }
    if (dirty && (saveTimer += dt) > 3) save();

    const showGame = game && appMode !== 'menu';
    GE.Render.draw(showGame ? game : null, (appMode === 'game' || appMode === 'victory') ? dt : 0, {
      mouse: GE.Input.mouse,
      touch: GE.Input.isTouch,
      paused: appMode !== 'game',
      pilotCredits: pilot ? pilot.credits : 0,
    });
    requestAnimationFrame(frame);
  }

  // ---------- Indítás ----------
  GE.Render.init(canvas);
  GE.Render.setStyle((db.settings && db.settings.style) || 'pixel');
  GE.Input.init(canvas, toLogical);
  GE.Input.setSensitivity((db.settings && db.settings.dragSens) || 1);
  // Fekvő telefonon a "fordítsd el" képernyő látszik – a játék közben szünetel.
  try {
    const mq = matchMedia('(orientation: landscape) and (pointer: coarse) and (max-height: 560px)');
    const onRot = () => { if (mq.matches) pause(); };
    if (mq.addEventListener) mq.addEventListener('change', onRot); else if (mq.addListener) mq.addListener(onRot);
  } catch (e) { /* nincs matchMedia */ }
  showMenu();
  requestAnimationFrame(frame);

  GE.Main = { get game() { return game; }, get pilot() { return pilot; }, get db() { return db; }, startRun, pause };
})(globalThis.GE = globalThis.GE || {});
