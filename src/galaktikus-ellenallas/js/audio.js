// Galaktikus Ellenállás – generált hangok és zene (WebAudio, nincs hangfájl).
// Tulajdonos: C ügynök.
(function (GE) {
  'use strict';

  let ctx = null, master = null, comp = null, musicBus = null, sfxBus = null, noiseBuf = null;
  let musicOn = true, sfxOn = true;
  let wantedMusic = null;
  let track = null;            // aktuális zene
  const oldTracks = [];
  let active = 0;              // élő hangforrások
  const MAX_VOICES = 46;
  const last = {};             // throttle: utolsó lejátszás ideje
  let shield = null;

  const MUSIC_VOL = 0.30, SFX_VOL = 0.9;

  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const rnd = () => Math.random(); // csak hang, nem játéklogika

  function now() { return ctx.currentTime; }

  function throttle(key, minGap) {
    const t = ctx.currentTime;
    if (last[key] !== undefined && t - last[key] < minGap) return false;
    last[key] = t;
    return true;
  }

  // ---------- Építőelemek ----------
  function env(g, t, att, peak, dur, rel) {
    // attack >= 5 ms, release >= 5 ms
    att = Math.max(0.005, att);
    rel = Math.max(0.008, rel === undefined ? dur * 0.6 : rel);
    const end = t + Math.max(dur, att + rel);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + att);
    const holdEnd = Math.max(t + att, end - rel);
    g.gain.setValueAtTime(peak, holdEnd);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    return end;
  }

  function track_(src, g, end) {
    active++;
    src.onended = () => { active--; try { g.disconnect(); } catch (e) {} };
    src.stop(end + 0.03);
  }

  // o: type,f,f2,t,dur,vol,att,rel,bus,lp,lpEnd,detune,vib
  function tone(o) {
    if (active > MAX_VOICES) return null;
    const t = o.t === undefined ? now() : o.t;
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f2 && o.f2 !== o.f) osc.frequency.exponentialRampToValueAtTime(Math.max(10, o.f2), t + o.dur);
    if (o.detune) osc.detune.value = o.detune;
    const g = ctx.createGain();
    let node = osc;
    if (o.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.Q.value = o.q || 0.7;
      f.frequency.setValueAtTime(o.lp, t);
      if (o.lpEnd) f.frequency.exponentialRampToValueAtTime(o.lpEnd, t + o.dur);
      osc.connect(f); node = f;
    }
    node.connect(g);
    g.connect(o.bus || sfxBus);
    const end = env(g, t, o.att || 0.006, o.vol, o.dur, o.rel);
    if (o.vib) {
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = o.vib[0]; lg.gain.value = o.vib[1];
      lfo.connect(lg); lg.connect(osc.frequency);
      lfo.start(t); lfo.stop(end + 0.03);
    }
    osc.start(t);
    track_(osc, g, end);
    return osc;
  }

  // o: t,dur,vol,type(filter),f,f2,q,att,rel,bus
  function noise(o) {
    if (active > MAX_VOICES) return null;
    const t = o.t === undefined ? now() : o.t;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'lowpass';
    f.Q.value = o.q || 0.8;
    f.frequency.setValueAtTime(o.f || 2000, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t + o.dur);
    const g = ctx.createGain();
    src.connect(f); f.connect(g); g.connect(o.bus || sfxBus);
    const end = env(g, t, o.att || 0.005, o.vol, o.dur, o.rel);
    src.start(t, rnd() * 1.5);
    track_(src, g, end);
    return src;
  }

  function arp(notes, step, type, vol, dur, extra) {
    const t0 = now();
    notes.forEach((m, i) => tone(Object.assign({ type: type || 'triangle', f: mtof(m), t: t0 + i * step, dur: dur || step * 1.6, vol: vol }, extra || {})));
  }

  // ---------- SFX ----------
  const S = {};

  S.playerShot = (e) => {
    if (!throttle('ps', 1 / 12)) return;
    const w = String(e.weapon || 'laser');
    const j = 1 + (rnd() - 0.5) * 0.08;
    if (/plasma|pierce/.test(w)) {
      tone({ type: 'sawtooth', f: 260 * j, f2: 70, dur: 0.18, vol: 0.16, lp: 1400, lpEnd: 300 });
      tone({ type: 'sine', f: 120, f2: 50, dur: 0.16, vol: 0.2 });
    } else if (/spread/.test(w)) {
      tone({ type: 'square', f: 900 * j, f2: 300, dur: 0.09, vol: 0.07, lp: 3000 });
      noise({ type: 'bandpass', f: 2500, dur: 0.06, vol: 0.05 });
    } else {
      tone({ type: 'square', f: 1100 * j, f2: 330, dur: 0.08, vol: 0.07, lp: 3500 });
    }
  };

  S.secondaryFire = (e) => {
    const k = String(e.kind || 'rocket');
    if (k === 'homing') {
      for (let i = 0; i < 3; i++) tone({ type: 'triangle', f: 500 + i * 90, f2: 900 + i * 90, t: now() + i * 0.07, dur: 0.1, vol: 0.11 });
      noise({ type: 'bandpass', f: 1800, f2: 600, dur: 0.3, vol: 0.06 });
    } else if (k === 'emp') {
      tone({ type: 'sine', f: 70, f2: 38, dur: 0.5, vol: 0.45, att: 0.01 });
      tone({ type: 'sine', f: 300, f2: 1400, dur: 0.7, vol: 0.08, att: 0.1, rel: 0.3, vib: [14, 25] });
      tone({ type: 'sine', f: 450, f2: 2100, dur: 0.7, vol: 0.05, att: 0.1, rel: 0.3 });
    } else if (k === 'strike') {
      tone({ type: 'sawtooth', f: 150, f2: 900, dur: 0.5, vol: 0.1, lp: 1200, lpEnd: 3000, att: 0.05 });
      tone({ type: 'sine', f: 300, f2: 1800, dur: 0.5, vol: 0.1, att: 0.05 });
    } else {
      noise({ type: 'bandpass', f: 400, f2: 2200, q: 0.9, dur: 0.45, vol: 0.2, att: 0.03 });
      tone({ type: 'sine', f: 110, f2: 55, dur: 0.25, vol: 0.25 });
    }
  };

  function boom(vol, dur, lowF) {
    const t = now();
    noise({ type: 'lowpass', f: 3500, f2: 120, q: 0.6, dur: dur, vol: vol, t: t });
    tone({ type: 'sine', f: lowF, f2: 28, dur: dur * 0.9, vol: vol * 1.2, t: t });
    tone({ type: 'triangle', f: lowF * 2, f2: 40, dur: dur * 0.5, vol: vol * 0.4, t: t });
  }

  S.missileExplode = () => { if (throttle('mx', 0.05)) boom(0.32, 0.55, 110); };
  S.strikeHit = () => {
    if (!throttle('sh', 0.08)) return;
    boom(0.4, 0.9, 90);
    noise({ type: 'bandpass', f: 800, f2: 150, dur: 0.9, vol: 0.12, t: now() + 0.05 });
  };
  S.strikeMark = () => { if (throttle('sm', 0.08)) { tone({ type: 'square', f: 1500, dur: 0.07, vol: 0.06, lp: 4000 }); tone({ type: 'square', f: 1500, t: now() + 0.11, dur: 0.07, vol: 0.06, lp: 4000 }); } };
  S.emp = () => { if (throttle('emp', 0.2)) { tone({ type: 'sine', f: 90, f2: 30, dur: 0.7, vol: 0.4 }); noise({ type: 'bandpass', f: 600, f2: 3000, dur: 0.6, vol: 0.08 }); } };

  S.enemyShot = (e) => {
    if (!throttle('es', 1 / 8)) return;
    if (e.kind === 'bomb') {
      tone({ type: 'triangle', f: 320, f2: 120, dur: 0.18, vol: 0.12, lp: 1500 });
    } else {
      tone({ type: 'triangle', f: 700, f2: 380, dur: 0.1, vol: 0.07, lp: 2500 });
    }
  };

  S.beamWarn = () => {
    tone({ type: 'sawtooth', f: 180, f2: 1200, dur: 0.9, vol: 0.07, att: 0.2, rel: 0.1, lp: 1800, lpEnd: 4000 });
    tone({ type: 'sine', f: 90, f2: 600, dur: 0.9, vol: 0.12, att: 0.2, rel: 0.1 });
  };
  S.beamFire = () => {
    tone({ type: 'sawtooth', f: 85, dur: 1.0, vol: 0.14, lp: 900, att: 0.03, rel: 0.2, vib: [30, 8] });
    tone({ type: 'square', f: 170.5, dur: 1.0, vol: 0.06, lp: 1200, att: 0.03, rel: 0.2 });
    noise({ type: 'bandpass', f: 1500, q: 1.5, dur: 1.0, vol: 0.07, att: 0.03, rel: 0.2 });
  };

  S.enemyHit = () => { if (throttle('eh', 1 / 15)) tone({ type: 'square', f: 520 + rnd() * 80, f2: 300, dur: 0.035, vol: 0.05, lp: 2500 }); };
  S.deflect = () => {
    if (!throttle('df', 0.05)) return;
    tone({ type: 'sine', f: 2200, f2: 2100, dur: 0.22, vol: 0.09 });
    tone({ type: 'sine', f: 3310, dur: 0.15, vol: 0.05 });
  };

  S.explosion = (e) => {
    const s = e.size || 'm';
    if (s === 's') { if (throttle('ex_s', 0.035)) boom(0.14, 0.22, 140); }
    else if (s === 'm') { if (throttle('ex_m', 0.05)) boom(0.22, 0.38, 120); }
    else if (s === 'l') { if (throttle('ex_l', 0.08)) boom(0.3, 0.7, 95); }
    else {
      const t = now();
      for (let i = 0; i < 4; i++) {
        noise({ type: 'lowpass', f: 3000 - i * 400, f2: 100, dur: 0.7, vol: 0.25, t: t + i * 0.22 });
        tone({ type: 'sine', f: 90 - i * 8, f2: 25, dur: 0.7, vol: 0.35, t: t + i * 0.22 });
      }
      noise({ type: 'lowpass', f: 400, f2: 60, dur: 1.6, vol: 0.18, att: 0.15, rel: 0.8, t: t });
    }
  };

  S.credits = () => { if (throttle('cr', 0.09)) { tone({ type: 'square', f: 1568, dur: 0.04, vol: 0.018, lp: 4000 }); tone({ type: 'square', f: 2093, t: now() + 0.04, dur: 0.07, vol: 0.018, lp: 4000 }); } };

  S.playerHit = () => {
    if (!throttle('phit', 0.1)) return;
    noise({ type: 'bandpass', f: 1800, f2: 400, q: 0.8, dur: 0.25, vol: 0.3 });
    tone({ type: 'sine', f: 120, f2: 40, dur: 0.3, vol: 0.45 });
    tone({ type: 'sawtooth', f: 200, f2: 60, dur: 0.2, vol: 0.12, lp: 900 });
  };

  S.shieldBlock = () => {
    if (!throttle('sb', 0.06)) return;
    tone({ type: 'sawtooth', f: 1800, f2: 500, dur: 0.12, vol: 0.09, lp: 4000, lpEnd: 800 });
    noise({ type: 'highpass', f: 3000, dur: 0.08, vol: 0.06 });
  };

  S.shieldOn = () => {
    if (shield || !sfxOn) return;
    const t = now();
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.07, t + 0.15);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 900;
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
    o1.type = 'sine'; o1.frequency.value = 110;
    o2.type = 'triangle'; o2.frequency.value = 165.7;
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 5; lg.gain.value = 0.02;
    lfo.connect(lg); lg.connect(g.gain);
    o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(sfxBus);
    o1.start(t); o2.start(t); lfo.start(t);
    shield = { g, nodes: [o1, o2, lfo] };
    tone({ type: 'sine', f: 200, f2: 500, dur: 0.15, vol: 0.06 });
  };
  function stopShield(fast) {
    if (!shield) return;
    const s = shield; shield = null;
    const t = now();
    s.g.gain.cancelScheduledValues(t);
    s.g.gain.setValueAtTime(Math.max(0.0001, s.g.gain.value), t);
    const d = fast ? 0.03 : 0.25;
    s.g.gain.linearRampToValueAtTime(0.0001, t + d);
    s.nodes.forEach((n) => { try { n.stop(t + d + 0.02); } catch (e) {} });
    setTimeout(() => { try { s.g.disconnect(); } catch (e) {} }, (d + 0.1) * 1000);
  }
  S.shieldOff = () => { stopShield(false); if (sfxOn) tone({ type: 'sine', f: 400, f2: 120, dur: 0.2, vol: 0.06 }); };

  S.pickup = (e) => {
    if (e.dropType === 'part') {
      arp([72, 76, 79, 84, 88], 0.07, 'triangle', 0.16, 0.35);
      arp([60, 64, 67, 72], 0.07, 'sine', 0.1, 0.5);
      tone({ type: 'sine', f: mtof(96), t: now() + 0.36, dur: 0.6, vol: 0.07 });
    } else {
      arp([72, 76, 79], 0.055, 'triangle', 0.14, 0.18);
      tone({ type: 'sine', f: mtof(84), t: now() + 0.17, dur: 0.25, vol: 0.09 });
    }
  };

  S.dive = () => { if (throttle('dv', 0.25)) { tone({ type: 'sawtooth', f: 900, f2: 160, dur: 0.55, vol: 0.035, lp: 1400, lpEnd: 300, att: 0.03 }); } };

  S.waveClear = () => {
    arp([67, 72, 76, 79], 0.1, 'square', 0.07, 0.2, { lp: 3000 });
    arp([60, 64, 67, 72], 0.1, 'triangle', 0.14, 0.25);
    const t = now() + 0.45;
    [72, 76, 79, 84].forEach((m) => tone({ type: 'triangle', f: mtof(m), t: t, dur: 0.8, vol: 0.09 }));
  };
  S.newEnemyType = () => {
    const t = now();
    [0, 0.2].forEach((d, i) => tone({ type: 'square', f: i ? 660 : 880, t: t + d, dur: 0.16, vol: 0.08, lp: 3000 }));
    [0.4, 0.6].forEach((d, i) => tone({ type: 'square', f: i ? 660 : 880, t: t + d, dur: 0.16, vol: 0.08, lp: 3000 }));
  };
  S.waveStart = () => {
    arp([57, 60, 64], 0.08, 'sawtooth', 0.06, 0.2, { lp: 2000 });
    tone({ type: 'sine', f: 55, f2: 45, dur: 0.4, vol: 0.2, t: now() + 0.16 });
  };
  S.bossAppear = () => {
    const t = now();
    for (let i = 0; i < 3; i++) {
      tone({ type: 'sawtooth', f: 300, f2: 620, t: t + i * 1.0, dur: 0.5, vol: 0.1, lp: 1800, att: 0.1, rel: 0.1 });
      tone({ type: 'sawtooth', f: 620, f2: 300, t: t + i * 1.0 + 0.5, dur: 0.5, vol: 0.1, lp: 1800, att: 0.05, rel: 0.2 });
    }
    tone({ type: 'sine', f: 45, dur: 3, vol: 0.25, att: 0.3, rel: 0.5 });
  };
  S.bossPhase = () => {
    boom(0.45, 1.0, 80);
    tone({ type: 'sawtooth', f: 110, f2: 55, dur: 0.6, vol: 0.14, lp: 700 });
  };
  S.bossDie = () => {
    const t = now();
    for (let i = 0; i < 6; i++) {
      noise({ type: 'lowpass', f: 3500, f2: 100, dur: 0.8, vol: 0.28, t: t + i * 0.25 });
      tone({ type: 'sine', f: 85, f2: 25, dur: 0.8, vol: 0.4, t: t + i * 0.25 });
    }
    noise({ type: 'lowpass', f: 500, f2: 50, dur: 2.5, vol: 0.2, att: 0.2, rel: 1.2, t: t });
    const c = t + 1.7;
    [60, 64, 67, 72, 76].forEach((m) => tone({ type: 'triangle', f: mtof(m), t: c, dur: 1.8, vol: 0.1, att: 0.02, rel: 1.0 }));
    [72, 79, 84].forEach((m) => tone({ type: 'sine', f: mtof(m), t: c + 0.1, dur: 1.6, vol: 0.06, att: 0.02, rel: 1.0 }));
  };
  S.victory = () => {
    const t = now();
    // diadalmas fanfár: C-dúr felfutás, majd kitartott akkord
    [60, 64, 67, 72, 67, 72, 76, 79].forEach((m, i) => tone({ type: 'square', f: mtof(m), t: t + i * 0.13, dur: 0.18, vol: 0.06, lp: 3200 }));
    [48, 55, 60].forEach((m) => tone({ type: 'triangle', f: mtof(m), t: t + 1.05, dur: 2.6, vol: 0.12, att: 0.03, rel: 1.4 }));
    [72, 76, 79, 84].forEach((m) => tone({ type: 'triangle', f: mtof(m), t: t + 1.05, dur: 2.4, vol: 0.07, att: 0.03, rel: 1.4 }));
    noise({ type: 'highpass', f: 6000, f2: 9000, dur: 1.6, vol: 0.04, att: 0.02, rel: 1.2, t: t + 1.05 });
  };
  S.playerDie = () => {
    boom(0.45, 1.1, 130);
    tone({ type: 'sawtooth', f: 700, f2: 60, dur: 1.2, vol: 0.1, lp: 2000, lpEnd: 150 });
  };
  S.gameOver = () => {
    const t = now() + 0.3;
    [[69, 0], [67, 0.35], [64, 0.7], [57, 1.1]].forEach(([m, d], i) => {
      tone({ type: 'triangle', f: mtof(m), t: t + d, dur: i === 3 ? 1.6 : 0.5, vol: 0.14, rel: i === 3 ? 1.0 : 0.3 });
      tone({ type: 'sine', f: mtof(m - 12), t: t + d, dur: i === 3 ? 1.6 : 0.5, vol: 0.1, rel: i === 3 ? 1.0 : 0.3 });
    });
  };
  S.retreatStart = () => {
    noise({ type: 'bandpass', f: 300, f2: 3000, q: 1, dur: 1.2, vol: 0.18, att: 0.3, rel: 0.4 });
    tone({ type: 'sawtooth', f: 80, f2: 400, dur: 1.2, vol: 0.08, lp: 900, att: 0.3, rel: 0.3 });
  };
  S.returnStart = () => {
    noise({ type: 'bandpass', f: 3000, f2: 300, q: 1, dur: 1.0, vol: 0.16, att: 0.1, rel: 0.5 });
    tone({ type: 'sawtooth', f: 400, f2: 80, dur: 1.0, vol: 0.08, lp: 900, att: 0.1, rel: 0.4 });
  };
  S.secondaryCycle = () => { tone({ type: 'square', f: 1200, dur: 0.025, vol: 0.05, lp: 3000 }); };
  S.secondaryNotReady = () => { if (throttle('nr', 0.15)) tone({ type: 'triangle', f: 180, f2: 140, dur: 0.12, vol: 0.12 }); };

  // ---------- Zene ----------
  function kick(t, dest, v) {
    tone({ type: 'sine', f: 140, f2: 42, t: t, dur: 0.22, vol: v, bus: dest, att: 0.005, rel: 0.12 });
  }
  function snare(t, dest, v) {
    noise({ type: 'bandpass', f: 1800, q: 0.7, t: t, dur: 0.16, vol: v, bus: dest, rel: 0.1 });
    tone({ type: 'triangle', f: 190, f2: 120, t: t, dur: 0.1, vol: v * 0.6, bus: dest });
  }
  function hat(t, dest, v, len) {
    noise({ type: 'highpass', f: 7000, t: t, dur: len || 0.04, vol: v, bus: dest, rel: 0.03 });
  }
  const bass = (t, m, d, dest, v, type, lp) => tone({ type: type || 'sawtooth', f: mtof(m), t: t, dur: d, vol: v, bus: dest, lp: lp || 700, lpEnd: 250, rel: 0.05 });
  const lead = (t, m, d, dest, v) => tone({ type: 'square', f: mtof(m), t: t, dur: d, vol: v, bus: dest, lp: 2600, rel: 0.06, vib: [5.5, 4] });
  const pad = (t, ms, d, dest, v) => ms.forEach((m) => {
    tone({ type: 'sawtooth', f: mtof(m), t: t, dur: d, vol: v, bus: dest, lp: 900, att: d * 0.35, rel: d * 0.4, detune: -6 });
    tone({ type: 'sawtooth', f: mtof(m), t: t, dur: d, vol: v, bus: dest, lp: 900, att: d * 0.35, rel: d * 0.4, detune: 6 });
  });

  // Minden sáv: bpm, steps (16-od lépések száma a ciklusban), play(step, t, dest, stepDur)
  const SONGS = {
    battle: (function () {
      const roots = [33, 29, 36, 31];                 // A F C G
      const chords = [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]];
      const motif = [
        [69, 0, 72, 0, 76, 0, 72, 0, 69, 0, 67, 0, 69, 0, 0, 0],
        [65, 0, 69, 0, 72, 0, 69, 0, 65, 0, 64, 0, 65, 0, 0, 0],
        [72, 0, 76, 0, 79, 0, 76, 0, 72, 0, 71, 0, 72, 0, 76, 0],
        [74, 0, 71, 0, 67, 0, 71, 0, 74, 0, 79, 0, 77, 0, 0, 0]];
      return {
        bpm: 128, steps: 64,
        play(s, t, d, sd) {
          const bar = Math.floor(s / 16), k = s % 16, r = roots[bar], ch = chords[bar];
          if (k % 4 === 0) kick(t, d, 0.5);
          if (k === 4 || k === 12) snare(t, d, 0.16);
          if (k % 2 === 0) hat(t, d, k % 4 === 2 ? 0.07 : 0.04);
          if (k % 2 === 0) bass(t, r + (k % 8 === 6 ? 12 : 0), sd * 1.8, d, 0.22);
          if (k % 2 === 1) tone({ type: 'triangle', f: mtof(ch[(k >> 1) % 3] + 12), t: t, dur: sd * 1.5, vol: 0.07, bus: d, rel: 0.05 });
          const n = motif[bar][k];
          if (n) lead(t, n, sd * 1.9, d, 0.07);
        }
      };
    })(),
    boss: (function () {
      const roots = [26, 26, 22, 25];                // D D Bb C#
      const motif = [
        [62, 0, 62, 65, 0, 62, 0, 68, 0, 67, 0, 65, 0, 62, 0, 0],
        [62, 0, 62, 65, 0, 69, 0, 68, 0, 67, 0, 65, 0, 64, 0, 0],
        [58, 0, 62, 0, 65, 0, 70, 0, 69, 0, 65, 0, 62, 0, 58, 0],
        [61, 0, 64, 0, 67, 0, 61, 0, 68, 0, 67, 0, 64, 0, 61, 0]];
      return {
        bpm: 148, steps: 64,
        play(s, t, d, sd) {
          const bar = Math.floor(s / 16), k = s % 16, r = roots[bar];
          if (k % 4 === 0 || k === 10) kick(t, d, 0.5);
          if (k === 4 || k === 12) snare(t, d, 0.2);
          hat(t, d, k % 2 ? 0.035 : 0.06);
          bass(t, r + (k % 4 === 3 ? 12 : (k % 8 === 5 ? 7 : 0)), sd * 0.9, d, 0.24, 'sawtooth', 900);
          if (k === 0 && bar % 2 === 0) pad(t, [r + 24, r + 27, r + 31], sd * 14, d, 0.025);
          const n = motif[bar][k];
          if (n) tone({ type: 'sawtooth', f: mtof(n), t: t, dur: sd * 1.7, vol: 0.06, bus: d, lp: 2200, rel: 0.05, vib: [6, 5] });
        }
      };
    })(),
    menu: (function () {
      const chords = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 60, 64], [55, 59, 62, 65]];
      const arpN = [0, 2, 1, 3, 2, 1, 3, 2];
      return {
        bpm: 76, steps: 64,
        play(s, t, d, sd) {
          const bar = Math.floor(s / 16), k = s % 16, ch = chords[bar];
          if (k === 0) pad(t, ch.slice(0, 3), sd * 16, d, 0.03);
          if (k === 0) tone({ type: 'sine', f: mtof(ch[0] - 24), t: t, dur: sd * 15, vol: 0.14, bus: d, att: 0.4, rel: 1.0 });
          if (k % 2 === 0) tone({ type: 'sine', f: mtof(ch[arpN[(k >> 1) % 8]] + 12), t: t, dur: sd * 3, vol: 0.09, bus: d, rel: 0.4 });
          if (k === 8) tone({ type: 'triangle', f: mtof(ch[3] + 24), t: t, dur: sd * 4, vol: 0.04, bus: d, rel: 0.6 });
        }
      };
    })(),
    hangar: (function () {
      const chords = [[57, 60, 64, 67], [62, 65, 69, 72], [55, 59, 62, 65], [60, 64, 67, 71]]; // Am7 Dm7 G7 Cmaj7
      const roots = [45, 38, 43, 36];
      return {
        bpm: 84, steps: 64, swing: 0.18,
        play(s, t, d, sd) {
          const bar = Math.floor(s / 16), k = s % 16, ch = chords[bar];
          if (k === 0 || k === 10) kick(t, d, 0.35);
          if (k === 8) snare(t, d, 0.08);
          if (k % 2 === 0) hat(t, d, 0.025, 0.03);
          if (k === 0 || k === 6 || k === 10) bass(t, roots[bar] + (k === 10 ? 7 : 0), sd * 3, d, 0.2, 'triangle', 500);
          if (k === 0 || k === 6 || k === 11) ch.forEach((m) => tone({ type: 'triangle', f: mtof(m), t: t, dur: sd * 4, vol: 0.045, bus: d, lp: 1400, rel: 0.25 }));
          if (k === 2 || k === 13) tone({ type: 'sine', f: mtof(ch[(s >> 2) % 4] + 12), t: t, dur: sd * 3, vol: 0.06, bus: d, rel: 0.3 });
        }
      };
    })()
  };

  function startTrack(name) {
    const song = SONGS[name];
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now());
    g.gain.linearRampToValueAtTime(1, now() + 1.0);
    g.connect(musicBus);
    const tr = { name, song, g, step: 0, next: now() + 0.08, timer: null, dead: false };
    const sd = 60 / song.bpm / 4;
    const tick = () => {
      if (tr.dead) return;
      while (tr.next < now() + 0.2) {
        const sw = song.swing && (tr.step % 2 === 1) ? song.swing * sd : 0;
        try { song.play(tr.step % song.steps, tr.next + sw, tr.g, sd); } catch (e) { /* hang ne akassza meg a ciklust */ }
        tr.next += sd;
        tr.step++;
      }
      tr.timer = setTimeout(tick, 50);
    };
    tick();
    return tr;
  }
  function stopTrack(tr, fade) {
    if (!tr) return;
    tr.dead = true;
    clearTimeout(tr.timer);
    const t = now();
    try {
      tr.g.gain.cancelScheduledValues(t);
      tr.g.gain.setValueAtTime(Math.max(0.0001, tr.g.gain.value), t);
      tr.g.gain.linearRampToValueAtTime(0.0001, t + fade);
    } catch (e) {}
    setTimeout(() => { try { tr.g.disconnect(); } catch (e) {} }, (fade + 0.8) * 1000);
  }
  function applyMusic() {
    if (!ctx) return;
    if (track && (!musicOn || !wantedMusic || track.name !== wantedMusic)) {
      stopTrack(track, musicOn ? 1.0 : 0.05);
      track = null;
    }
    if (musicOn && wantedMusic && SONGS[wantedMusic] && !track) track = startTrack(wantedMusic);
  }

  // ---------- Nyilvános API ----------
  const Audio = {
    init() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return;
      try { ctx = new AC(); } catch (e) { ctx = null; return; }
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 6;
      comp.attack.value = 0.004; comp.release.value = 0.2;
      master = ctx.createGain(); master.gain.value = 0.8;
      musicBus = ctx.createGain(); musicBus.gain.value = MUSIC_VOL;
      sfxBus = ctx.createGain(); sfxBus.gain.value = sfxOn ? SFX_VOL : 0;
      musicBus.connect(master); sfxBus.connect(master);
      master.connect(comp); comp.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      if (ctx.state === 'suspended') ctx.resume();
      applyMusic();
    },
    handleEvents(events) {
      if (!ctx || !events || !sfxOn || ctx.state !== 'running') return;
      for (let i = 0; i < events.length; i++) {
        const e = events[i];
        const f = e && S[e.type];
        if (f) { try { f(e); } catch (err) { /* hang soha ne törje a játékot */ } }
      }
    },
    setMusic(on) {
      musicOn = !!on;
      applyMusic();
    },
    setSfx(on) {
      sfxOn = !!on;
      if (!ctx) return;
      sfxBus.gain.setTargetAtTime(sfxOn ? SFX_VOL : 0, now(), 0.02);
      if (!sfxOn) stopShield(true);
    },
    playMusic(name) {
      wantedMusic = name && SONGS[name] ? name : null;
      applyMusic();
    },
    // csak teszthez
    _events: Object.keys(S)
  };

  GE.Audio = Audio;
})(globalThis.GE = globalThis.GE || {});
