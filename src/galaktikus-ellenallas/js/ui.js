// Galaktikus Ellenállás – DOM-menük (főmenü, hangár, szünet, játék vége)
(function (GE) {
  'use strict';
  const cfg = GE.config;
  let layer = null, toastEl = null, toastTimer = null;
  const DIFF_INFO = {
    easy: 'Könnyű – 8 HP alap, halálkor minden fejlesztés megmarad.',
    normal: 'Közepes – 5 HP, halálkor 1 véletlen beépített alkatrész elvész.',
    hard: 'Nehéz – 3 HP, halálkor az aktív hajó összes beépített alkatrésze elvész.',
  };
  const TEMP_DESC = {
    spread: 'Átmenetileg három irányba lősz.', rapid: 'Gyorsabb tüzelés.', dmg2: 'Dupla sebzés.',
    slowmo: 'Az ellenség lelassul.', shieldFill: 'Azonnal feltölti a pajzsot.', repair: '+1 HP.', credits: 'Extra kredit.',
  };

  // ---------- segédek ----------
  function h(tag, attrs, kids) {
    const el = document.createElement(tag);
    if (attrs) for (const k of Object.keys(attrs)) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
    if (kids != null) for (const c of [].concat(kids)) {
      if (c == null || c === false) continue;
      el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return el;
  }
  function btn(text, cls, onclick, disabled) {
    const b = h('button', { class: 'btn ' + (cls || ''), type: 'button', onclick: (e) => { if (!b.disabled) onclick(e); } , text });
    if (disabled) b.disabled = true;
    return b;
  }
  const fmt = (n) => Math.round(n).toLocaleString('hu-HU');
  const E = () => GE.Economy;

  function ensure() {
    if (layer) return layer;
    layer = document.getElementById('ui-layer');
    // a menük nem engedhetik át az eseményeket a vászonra
    for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend', 'wheel', 'contextmenu', 'keydown']) {
      layer.addEventListener(ev, (e) => {
        e.stopPropagation();
        if (ev === 'contextmenu') e.preventDefault();
      });
    }
    toastEl = h('div', { class: 'toast' });
    return layer;
  }
  function mount(screen, keepToast) {
    ensure();
    hideAll(!!keepToast);
    layer.appendChild(screen);
    layer.appendChild(toastEl);
    layer.classList.add('open');
    return screen;
  }
  function hideAll(keepToast) {
    ensure();
    layer.innerHTML = '';
    layer.classList.remove('open');
    if (!keepToast && toastEl) toastEl.classList.remove('show');
  }
  function toast(msg, bad) {
    ensure();
    if (!toastEl.parentNode) layer.appendChild(toastEl);
    toastEl.textContent = msg;
    toastEl.classList.toggle('bad', !!bad);
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
  }
  function screenBox(cls, kids) {
    return h('div', { class: 'ui-screen' }, h('div', { class: 'ui-panel ' + (cls || '') }, kids));
  }
  function heading(t) { return h('h2', { class: 'ui-h', text: t }); }

  function statsOf(pilot) {
    try { return E().computeStats(pilot, pilot.difficulty); } catch (e) { return null; }
  }

  // ======================= FŐMENÜ =======================
  const menuState = { key: null, creating: false, draft: '', diff: 'normal' };

  function showMainMenu(db, cb) {
    cb = cb || {};
    if (!menuState.key || !db.pilots[menuState.key]) menuState.key = db.lastPilotKey && db.pilots[db.lastPilotKey] ? db.lastPilotKey : null;
    const keys = Object.keys(db.pilots);
    if (!menuState.key && keys.length) menuState.key = keys[0];
    if (!keys.length) menuState.creating = true;
    const rerender = () => showMainMenu(db, cb);
    const cur = () => db.pilots[menuState.key] || null;

    const pilotList = h('div', { class: 'pilot-list' });
    const sorted = keys.map((k) => db.pilots[k]).sort((a, b) => (b.spentTotal - a.spentTotal));
    for (const p of sorted) {
      const k = GE.Storage.pilotKey(p);
      pilotList.appendChild(h('button', {
        type: 'button', class: 'pilot-row' + (k === menuState.key ? ' sel' : ''),
        onclick: () => { menuState.key = k; menuState.creating = false; rerender(); },
      }, [
        h('span', { class: 'pn', text: p.name }),
        h('span', { class: 'pd d-' + p.difficulty, text: cfg.difficulties[p.difficulty].label }),
        h('span', { class: 'pc', text: fmt(p.credits) + ' kr' }),
      ]));
    }

    let form = null;
    if (menuState.creating) {
      const input = h('input', {
        type: 'text', class: 'txt', maxlength: 16, placeholder: 'Pilóta neve (1–16 karakter)', value: menuState.draft,
        autocomplete: 'off', spellcheck: 'false', oninput: () => { menuState.draft = input.value; },
      });
      const diffs = h('div', { class: 'diff-list' });
      for (const d of cfg.difficultyOrder) {
        const id = 'diff-' + d;
        const radio = h('input', { type: 'radio', name: 'diff', id, value: d, checked: menuState.diff === d, onchange: () => { menuState.diff = d; form.querySelectorAll('.diff-card').forEach((c) => c.classList.toggle('sel', c.dataset.d === d)); } });
        diffs.appendChild(h('label', { class: 'diff-card d-' + d + (menuState.diff === d ? ' sel' : ''), for: id, 'data-d': d }, [
          radio, h('span', { class: 'dc-text', text: DIFF_INFO[d] }),
        ]));
      }
      const create = () => {
        const name = input.value.trim();
        if (!name) { toast('Adj nevet a pilótának!', true); input.focus(); return; }
        const pilot = GE.Storage.createPilot(db, name, menuState.diff);
        if (!pilot) { toast('Érvénytelen név.', true); return; }
        GE.Storage.save(db);
        menuState.key = GE.Storage.pilotKey(pilot); menuState.creating = false; menuState.draft = '';
        rerender();
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') create(); });
      form = h('div', { class: 'new-pilot' }, [
        h('div', { class: 'sub-h', text: 'ÚJ PILÓTA' }), input, diffs,
        h('div', { class: 'note', text: 'A nehézség pilótánként rögzített, később nem módosítható.' }),
        h('div', { class: 'row' }, [btn('LÉTREHOZÁS', 'primary', create), keys.length ? btn('MÉGSE', '', () => { menuState.creating = false; rerender(); }) : null]),
      ]);
    }

    const need = () => { if (!cur()) { toast('Előbb válassz vagy hozz létre pilótát!', true); return false; } return true; };
    const go = (fn) => () => {
      if (!need()) return;
      const p = cur(); db.lastPilotKey = menuState.key; GE.Storage.save(db);
      hideAll(); if (fn) fn(p);
    };
    const back = () => showMainMenu(db, cb);

    const panel = screenBox('main', [
      h('h1', { class: 'title' }, [h('span', { text: 'GALAKTIKUS' }), h('span', { class: 'accent', text: 'ELLENÁLLÁS' })]),
      keys.length ? h('div', { class: 'sub-h', text: 'PILÓTA' }) : null,
      keys.length ? pilotList : null,
      !menuState.creating ? btn('+ ÚJ PILÓTA', 'ghost', () => { menuState.creating = true; rerender(); }) : null,
      form,
      h('div', { class: 'menu-btns' }, [
        btn('INDÍTÁS', 'primary big', go(cb.onStart), !cur()),
        btn('HANGÁR', '', go(cb.onHangar), !cur()),
        btn('RANGLISTA', '', () => showLeaderboard(db, back)),
        btn('BEÁLLÍTÁSOK', '', () => showSettings(db, cb, back)),
        btn('SÚGÓ', '', () => showHelp(back)),
        fsButton(back),
      ]),
      h('div', { class: 'footer', text: '© Lidless · CC BY-NC' }),
    ]);
    mount(panel);
  }

  // ======================= RANGLISTA =======================
  function showLeaderboard(db, back) {
    const rows = GE.Storage.leaderboard(db);
    const result = (r) => r.won ? '★ GYŐZÖTT' + (r.wins > 1 ? ' ×' + r.wins : '') : (r.bestSector ? r.bestSector + '. szektor / ' + r.bestScreen + '.' : '–');
    const table = h('table', { class: 'lb' }, [
      h('thead', null, h('tr', null, ['#', 'Pilóta', 'Nehézség', 'Eredmény', 'Elköltött kredit'].map((t) => h('th', { text: t })))),
      h('tbody', null, rows.length ? rows.slice(0, 100).map((r, i) => h('tr', { class: (i < 3 ? 'top' : '') + (r.won ? ' won' : '') }, [
        h('td', { text: (i + 1) + '.' }), h('td', { class: 'nm', text: r.name }),
        h('td', { class: 'df d-' + r.difficulty, text: (cfg.difficulties[r.difficulty] || {}).label || r.difficulty }),
        h('td', { class: r.won ? 'win' : '', text: result(r) }),
        h('td', { class: 'num', text: fmt(r.spentTotal) }),
      ])) : h('tr', null, h('td', { colspan: 5, class: 'empty', text: 'Még nincs pilóta.' }))),
    ]);
    mount(screenBox('wide', [
      heading('RANGLISTA'),
      h('div', { class: 'note', text: 'Sorrend: nehézség (a Nehéz elöl), azon belül a győztesek, majd az összes elköltött kredit. Győzelem: a ' + cfg.finalSector + '. szektor főanyahajójának legyőzése.' }),
      h('div', { class: 'tbl-wrap' }, table),
      btn('VISSZA', 'primary', back),
    ]));
  }

  // ======================= BEÁLLÍTÁSOK =======================
  function showSettings(db, cb, back) {
    const s = db.settings;
    const apply = () => { GE.Storage.save(db); if (cb && cb.onSettings) cb.onSettings(s); showSettings(db, cb, back); };
    const toggle = (label, opts) => h('div', { class: 'set-row' }, [
      h('span', { class: 'set-l', text: label }),
      h('div', { class: 'seg' }, opts.map((o) => btn(o.t, 'seg-b' + (o.on ? ' sel' : ''), o.fn))),
    ]);
    const fsOn = fsActive();
    if (s.dragSens == null) s.dragSens = 1;
    const sensVal = h('b', { class: 'set-v', text: Number(s.dragSens).toFixed(1) + '×' });
    const sensRange = h('input', { type: 'range', min: '0.5', max: '2', step: '0.1', value: String(s.dragSens), class: 'set-range',
      oninput: (e) => { sensVal.textContent = Number(e.target.value).toFixed(1) + '×'; },
      onchange: (e) => { s.dragSens = Number(e.target.value); GE.Storage.save(db); if (cb && cb.onSettings) cb.onSettings(s); } });
    mount(screenBox('', [
      heading('BEÁLLÍTÁSOK'),
      toggle('Grafika', [
        { t: 'Pixeles', on: s.style === 'pixel', fn: () => { s.style = 'pixel'; apply(); } },
        { t: 'Neon', on: s.style === 'neon', fn: () => { s.style = 'neon'; apply(); } }]),
      toggle('Zene', [{ t: 'Be', on: s.music, fn: () => { s.music = true; apply(); } }, { t: 'Ki', on: !s.music, fn: () => { s.music = false; apply(); } }]),
      toggle('Hangok', [{ t: 'Be', on: s.sfx, fn: () => { s.sfx = true; apply(); } }, { t: 'Ki', on: !s.sfx, fn: () => { s.sfx = false; apply(); } }]),
      fsSupported() ? toggle('Teljes képernyő', [
        { t: 'Be', on: fsOn, fn: () => fullscreen(true).then(() => showSettings(db, cb, back)) },
        { t: 'Ki', on: !fsOn, fn: () => fullscreen(false).then(() => showSettings(db, cb, back)) }])
        : h('div', { class: 'set-row' }, [h('span', { class: 'set-l', text: 'Teljes képernyő' }), btn('Útmutató', 'seg-b', () => showFsGuide(() => showSettings(db, cb, back)))]),
      h('div', { class: 'set-row' }, [h('span', { class: 'set-l', text: 'Húzási érzékenység (érintés)' }), h('div', { class: 'set-sl' }, [sensRange, sensVal])]),
      h('div', { class: 'note', text: '1.0× = a hajó pontosan annyit mozdul, amennyit az ujjad; nagyobb értéknél kisebb mozdulat is elég.' }),
      btn('VISSZA', 'primary', back),
    ]));
  }
  const fsSupported = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  const fsActive = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  // Teljes képernyő gomb: ahol a böngésző nem támogatja (iPhone Safari), útmutatót mutat.
  function fsButton(back) {
    if (!fsSupported()) return btn('TELJES KÉPERNYŐ', '', () => showFsGuide(back));
    return btn(fsActive() ? 'TELJES KÉPERNYŐ KI' : 'TELJES KÉPERNYŐ', '', () => fullscreen(!fsActive()).then(back));
  }
  function showFsGuide(back) {
    mount(screenBox('small', [
      heading('TELJES KÉPERNYŐ'),
      h('p', { text: 'iPhone-on a Safari nem enged teljes képernyőt egy weboldalnak.' }),
      h('p', { text: 'Tipp: koppints a Megosztás gombra (négyzet felfelé mutató nyíllal), majd válaszd a „Főképernyőhöz adás” lehetőséget. Az így létrehozott ikonról indítva a játék címsor nélkül, teljes képernyőn fut.' }),
      h('p', { class: 'note', text: 'Ha a linket az Instagram vagy a Facebook beépített böngészője nyitotta meg, előbb nyisd meg Safariban (… menü → Megnyitás böngészőben).' }),
      btn('RENDBEN', 'primary', back),
    ]));
  }
  function fullscreen(on) {
    try {
      const d = document;
      const el = d.documentElement;
      if (on && !fsActive()) return Promise.resolve((el.requestFullscreen || el.webkitRequestFullscreen).call(el)).catch(() => {});
      if (!on && fsActive()) return Promise.resolve((d.exitFullscreen || d.webkitExitFullscreen).call(d)).catch(() => {});
    } catch (e) { /* nem támogatott */ }
    return Promise.resolve();
  }

  // ======================= SÚGÓ =======================
  function showHelp(back) {
    const sec = (t, kids) => h('section', { class: 'help-sec' }, [h('div', { class: 'sub-h', text: t })].concat(kids));
    const li = (kids) => h('li', null, kids);
    const k = (t) => h('kbd', { text: t });
    const enemies = ['drone', 'reaper', 'kamikaze', 'bomber', 'lancer', 'bossCore'].map((id) => {
      const e = cfg.enemies[id];
      return h('div', { class: 'en-row' }, [
        h('span', { class: 'dot', style: 'background:' + e.color + ';box-shadow:0 0 8px ' + e.color }),
        h('div', null, [h('b', { text: e.name }), ' – ' + e.desc]),
      ]);
    });
    const temps = cfg.tempOrder.map((id) => {
      const t = cfg.temps[id];
      return h('div', { class: 'en-row' }, [
        h('span', { class: 'dot cap', style: 'border-color:' + t.color + ';color:' + t.color, text: t.icon }),
        h('div', null, [h('b', { text: t.name }), ' – ' + (TEMP_DESC[id] || '') + (t.duration ? ' (' + t.duration + ' mp)' : '')]),
      ]);
    });
    mount(screenBox('wide scroll', [
      heading('SÚGÓ'),
      sec('IRÁNYÍTÁS – SZÁMÍTÓGÉP', [h('ul', null, [
        li([k('A'), ' / ', k('D'), ' vagy ', k('←'), ' / ', k('→'), ' – mozgás']),
        li([k('Bal egérgomb'), ' (tartva) – elsődleges fegyver']),
        li([k('Jobb egérgomb'), ' – minden másodlagos fegyver egyszerre az egér helyére (a bal gomb tartása közben is)']),
        li([k('Szóköz'), ' (tartva) – pajzs']),
        li([k('H'), ' – hangár (visszavonulás), ', k('P'), ' / ', k('Esc'), ' – szünet']),
      ])]),
      sec('IRÁNYÍTÁS – ÉRINTŐKÉPERNYŐ', [h('ul', null, [
        li('Húzd az ujjad bárhol – a hajó követi. Amíg érintesz, automatikusan lősz.'),
        li('Rövid koppintás – minden másodlagos fegyver egyszerre a koppintás helyére (húzás közben második ujjal is).'),
        li('A játéktér alatti sávban: balra a pajzs (tartva), középen ⏸ és HANGÁR, jobbra az irányítómező – húzd rajta az ujjad, közben a hajó folyamatosan lő. A ⇄ gomb hosszan nyomva tükrözi a sávot (balkezeseknek). A húzás érzékenysége a beállításokban állítható.'),
      ])]),
      sec('ELLENSÉGEK', enemies),
      sec('IDEIGLENES ERŐSÍTÉSEK', [h('div', { class: 'note', text: 'Leeső kapszulák – szedd fel őket!' })].concat(temps)),
      sec('ALKATRÉSZEK', [h('p', { text: 'Az alkatrészek tartósak: a hangárban beszerelheted, fejlesztheted (Mk I–III), eladhatod őket. A harcban leeső arany dobozok ingyen alkatrészt adnak. Üres helyen beépített alapfelszerelés működik (alaplézer, alappajzs). A halálkor elvesző alkatrészek a nehézségtől függnek.' })]),
      sec('CÉL ÉS GYŐZELEM', [h('p', { text: 'Minden szektor 5 kötelékből és egy anyahajóból áll. A ' + cfg.finalSector + '. szektor végén az Inváziós főanyahajó vár: ha legyőzöd, elhárítottad az inváziót és győztél. Utána végtelen módban is folytathatod.' })]),
      sec('KREDIT ÉS RANGLISTA', [h('p', { text: 'Ellenségek lelövésével kreditet szerzel, amit a hangárban költhetsz. A ranglista sorrendje: nehézség (a Nehéz elöl), azon belül a győztesek, majd az összes elköltött kredit.' })]),
      sec('HANGÁR', [h('p', { text: 'Bármikor visszavonulhatsz a hangárba (H). A hajód kiválik a harcból, a raj eltávolodik – mire visszatérsz, a kötelék újra teljes.' })]),
      btn('VISSZA', 'primary', back),
    ]));
  }

  // ======================= HANGÁR =======================
  function showHangar(db, pilot, ctx, onClose) {
    ctx = ctx || {};
    const state = { picker: null, confirm: null, repaired: 0 };
    let panel = null;
    const diff = cfg.difficulties[pilot.difficulty];
    const partById = (uid) => pilot.parts.find((p) => p.uid === uid);

    const commit = (r) => {
      GE.Storage.save(db);
      if (r && r.msg) toast(r.msg, r.ok === false);
      render();
    };
    const doClose = () => { GE.Storage.save(db); hideAll(); if (onClose) onClose(); };

    function render() {
      const scroll = panel ? panel.scrollTop : 0;
      const body = h('div', { class: 'ui-panel hangar' }, [
        h('div', { class: 'hg-head' }, [
          h('div', null, [h('div', { class: 'hg-sub', text: 'HANGÁR' }), h('div', { class: 'hg-name', text: pilot.name })]),
          h('div', { class: 'hg-cr' }, [h('span', { text: 'KREDIT' }), h('b', { text: fmt(pilot.credits) })]),
        ]),
        summary(), repairSec(), hullsSec(), slotsSec(), inventorySec(), shopSec(),
        h('div', { class: 'hg-close' }, btn(ctx.inRun ? 'VISSZA A HARCBA' : 'KÉSZ', 'primary big', doClose)),
      ]);
      const screen = h('div', { class: 'ui-screen' }, body);
      mount(screen, true);
      panel = body;
      panel.scrollTop = scroll;
    }

    // ---- élő statok
    function summary() {
      const st = statsOf(pilot);
      const box = h('div', { class: 'sum' });
      if (!st) { box.appendChild(h('div', { class: 'note', text: '(statok nem elérhetők)' })); return h('section', { class: 'hg-sec' }, box); }
      const line = (l, v) => h('div', { class: 'sum-row' }, [h('span', { class: 'sl', text: l }), h('span', { class: 'sv', text: v })]);
      const prim = st.primaries.map((p) => p.name + ' (' + p.rate + '/mp, sebzés ' + (+p.dmg.toFixed(2)) + ')').join(', ');
      const sec = st.secondaries.length ? st.secondaries.map((s) => s.name + ' ' + (cfg.tierLabels[s.tier] || '')).join(', ') : 'nincs';
      box.append(
        line('HP', String(st.maxHp)), line('Sebesség', String(Math.round(st.speed))),
        line('Elsődleges', prim), line('Másodlagos', sec),
        line('Pajzs', st.shield.capacity.toFixed(1) + ' mp, töltés ' + st.shield.recharge + '/mp'));
      return h('section', { class: 'hg-sec' }, [h('div', { class: 'sub-h', text: 'AKTÍV HAJÓ' }), box]);
    }

    // ---- javítás
    function repairSec() {
      if (!ctx.inRun) return null;
      const hp = Math.min(ctx.maxHp, (ctx.hp || 0) + state.repaired);
      const cost = E().repairCost ? E().repairCost(ctx.sector || 1) : cfg.repairCostPerHp * (ctx.sector || 1);
      const full = hp >= ctx.maxHp;
      return h('section', { class: 'hg-sec' }, [
        h('div', { class: 'sub-h', text: 'JAVÍTÁS' }),
        h('div', { class: 'row between' }, [
          h('div', { class: 'hpbar' }, [h('span', { style: 'width:' + Math.round(100 * hp / ctx.maxHp) + '%' }), h('b', { text: 'HP ' + hp + '/' + ctx.maxHp })]),
          btn(full ? 'TELJES' : 'Javítás +1 HP (' + fmt(cost) + ' kr)', 'good', () => {
            if (pilot.credits < cost) { toast('Nincs elég kredit.', true); return; }
            const ok = ctx.onRepair ? ctx.onRepair() : false;
            if (ok) { state.repaired++; commit({ ok: true, msg: 'Javítva: +1 HP.' }); } else toast('A javítás nem sikerült.', true);
          }, full),
        ]),
      ]);
    }

    // ---- hajótestek
    function hullsSec() {
      const grid = h('div', { class: 'cards' });
      for (const id of cfg.hullOrder) {
        const hull = cfg.hulls[id];
        const owned = pilot.hulls.includes(id), active = pilot.activeHull === id;
        let action;
        if (active) action = btn('AKTÍV', 'active', () => {}, true);
        else if (owned) action = btn('AKTIVÁLÁS', 'primary', () => commit(E().setActiveHull(pilot, id)));
        else action = btn('Vásárlás (' + fmt(hull.cost) + ' kr)', 'buy', () => commit(E().buyHull(pilot, id)), pilot.credits < hull.cost);
        grid.appendChild(h('div', { class: 'card hull' + (active ? ' active' : '') + (owned ? '' : ' locked'), style: '--c:' + hull.color }, [
          h('div', { class: 'card-t' }, [h('span', { class: 'swatch' }), h('b', { text: hull.name })]),
          h('div', { class: 'card-d', text: hull.desc }),
          h('div', { class: 'card-s', text: 'HP ' + Math.round(diff.hullHp * hull.hpMul) + ' · Sebesség ' + Math.round(cfg.player.baseSpeed * hull.speedMul) }),
          h('div', { class: 'chips' }, hull.slots.map((s) => h('span', { class: 'chip s-' + s, text: cfg.slotLabels[s] }))),
          action,
        ]));
      }
      return h('section', { class: 'hg-sec' }, [h('div', { class: 'sub-h', text: 'HAJÓTESTEK' }), grid]);
    }

    // ---- felszerelés (helyek)
    function slotsSec() {
      const hullId = pilot.activeHull, hull = cfg.hulls[hullId];
      const lo = pilot.loadouts[hullId] || [];
      const grid = h('div', { class: 'slots' });
      hull.slots.forEach((type, i) => {
        const part = lo[i] ? partById(lo[i]) : null;
        let txt;
        if (part) { const d = E().describePart(part); txt = d.name + ' · ' + d.tierLabel; }
        else txt = type === 'primary' ? 'üres (beépített alap)' : type === 'shield' ? 'üres (beépített alap)' : 'üres';
        grid.appendChild(h('button', {
          type: 'button', class: 's-' + type + ' slot' + (part ? ' filled' : '') + (state.picker === i ? ' open' : ''),
          onclick: () => { state.picker = state.picker === i ? null : i; render(); },
        }, [h('span', { class: 'slot-l', text: cfg.slotLabels[type] }), h('span', { class: 'slot-p', text: txt })]));
      });
      const kids = [h('div', { class: 'sub-h', text: 'FELSZERELÉS – ' + hull.name.toUpperCase() }), grid];
      if (state.picker != null && hull.slots[state.picker]) kids.push(picker(hullId, state.picker, hull.slots[state.picker], lo));
      return h('section', { class: 'hg-sec' }, kids);
    }

    // Azonos nevű és fokozatú alkatrészek csoportja; névsor szerint, azon belül az erősebb előre.
    function groupParts(parts) {
      const map = new Map();
      for (const p of parts) {
        const k = p.partId + '|' + p.tier;
        if (!map.has(k)) map.set(k, { partId: p.partId, tier: p.tier, items: [] });
        map.get(k).items.push(p);
      }
      const name = (g) => cfg.parts[g.partId].name;
      return [...map.values()].sort((x, y) => name(x).localeCompare(name(y), 'hu') || y.tier - x.tier);
    }
    function placeText(where) {
      return cfg.hulls[where.hullId].name + ', ' + cfg.slotLabels[cfg.hulls[where.hullId].slots[where.slotIndex]];
    }
    function countText(g) {
      const inst = g.items.map((p) => E().isInstalled(pilot, p.uid)).filter(Boolean);
      const free = g.items.length - inst.length;
      const parts = [];
      if (free) parts.push(free + ' db raktáron');
      if (inst.length) parts.push(inst.length + ' db beépítve (' + inst.map(placeText).join('; ') + ')');
      return parts.join(' · ');
    }

    // Fejlesztés gomb ár/MAX felirattal; null, ha már max fokozat.
    function upBtn(part, label, onclick) {
      const cost = E().upgradeCost(part);
      if (cost == null) return null;
      return btn(label + ' (' + fmt(cost) + ')', 'good', onclick, pilot.credits < cost);
    }

    function picker(hullId, slotIdx, type, lo) {
      const list = h('div', { class: 'picker' });
      list.appendChild(h('div', { class: 'picker-h' }, [h('b', { text: cfg.slotLabels[type] + ' – válassz alkatrészt' }), btn('✕', 'x', () => { state.picker = null; render(); })]));
      const current = lo[slotIdx] ? partById(lo[slotIdx]) : null;
      const cands = pilot.parts.filter((p) => cfg.parts[p.partId].slot === type && (!current || p.uid !== current.uid));
      if (current) {
        const d = E().describePart(current);
        list.appendChild(h('div', { class: 'pick-row' }, [
          h('div', { class: 'pr-i' }, [h('b', { text: d.name + ' ' + d.tierLabel }), h('div', { class: 'pr-t', text: d.text }), h('div', { class: 'pr-n', text: 'itt van beépítve' })]),
          h('div', { class: 'inv-b' }, [
            upBtn(current, 'Fejlesztés', () => commit(E().upgradePart(pilot, current.uid))),
            btn('Kiszerelés', 'warn', () => { state.picker = null; commit(E().uninstall(pilot, hullId, slotIdx)); }),
          ]),
        ]));
      }
      if (!cands.length) list.appendChild(h('div', { class: 'note', text: current ? 'Nincs másik ilyen típusú alkatrészed.' : 'Nincs ilyen típusú alkatrészed. Vásárolj a boltban!' }));
      // Típusonként csak a legerősebb fokozatot ajánljuk fel (ha erősebb a most beépítettnél).
      const best = new Map();
      for (const g of groupParts(cands)) {
        const b = best.get(g.partId);
        if (!b || g.tier > b.tier) best.set(g.partId, g);
      }
      const offers = [...best.values()]
        .filter((g) => !(current && current.partId === g.partId && current.tier >= g.tier))
        .sort((x, y) => cfg.parts[x.partId].name.localeCompare(cfg.parts[y.partId].name, 'hu'));
      if (cands.length && !offers.length) list.appendChild(h('div', { class: 'note', text: 'Ennél erősebb alkatrészed nincs ehhez a helyhez.' }));
      for (const g of offers) {
        const d = E().describePart(g.items[0]);
        // raktáron lévőt építünk be elsőként; ha nincs, egy máshol beépítettet helyezünk át
        const pick = g.items.find((p) => !E().isInstalled(pilot, p.uid)) || g.items[0];
        const label = d.name + ' ' + d.tierLabel + (g.items.length > 1 ? '  ×' + g.items.length : '');
        list.appendChild(h('div', { class: 'pick-row' }, [
          h('div', { class: 'pr-i' }, [h('b', { text: label }), h('div', { class: 'pr-t', text: d.text }), h('div', { class: 'pr-n', text: countText(g) })]),
          h('div', { class: 'inv-b' }, [
            btn(E().isInstalled(pilot, pick.uid) ? 'Áthelyez' : 'Beszerel', 'primary', () => { state.picker = null; commit(E().install(pilot, hullId, slotIdx, pick.uid)); }),
            upBtn(pick, 'Fejlesztés', () => commit(E().upgradePart(pilot, pick.uid))), // a menü nyitva marad
          ]),
        ]));
      }
      return list;
    }

    // ---- raktár
    function inventorySec() {
      const kids = [h('div', { class: 'sub-h', text: 'RAKTÁR' })];
      if (!pilot.parts.length) kids.push(h('div', { class: 'note', text: 'A raktár üres.' }));
      for (const g of groupParts(pilot.parts)) {
        const inst = (p) => !!E().isInstalled(pilot, p.uid);
        const sample = g.items[0];
        const d = E().describePart(sample);
        const up = E().upgradeCost(sample), price = E().sellPrice(sample);
        // fejleszteni a beépítettet érdemes (azonnal hat), eladni a raktáron lévőt
        const upTarget = g.items.find(inst) || sample;
        const sellTarget = g.items.find((p) => !inst(p));
        const allInstalled = !sellTarget;
        const key = g.partId + '|' + g.tier;
        const confirming = state.confirm === key;
        kids.push(h('div', { class: 'inv-row' + (allInstalled ? ' inst' : '') }, [
          h('div', { class: 'pr-i' }, [
            h('div', null, [h('b', { text: d.name }), h('span', { class: 'tier t' + g.tier, text: d.tierLabel }),
              g.items.length > 1 ? h('span', { class: 'cnt', text: ' ×' + g.items.length }) : null]),
            h('div', { class: 'pr-t', text: d.text }), h('div', { class: 'pr-n', text: countText(g) }),
          ]),
          h('div', { class: 'inv-b' }, [
            btn(up == null ? 'MAX' : 'Fejlesztés (' + fmt(up) + ')', 'good', () => commit(E().upgradePart(pilot, upTarget.uid)), up == null || pilot.credits < up),
            confirming
              ? btn('Biztos? Eladás +' + fmt(price), 'danger', () => { state.confirm = null; commit(E().sellPart(pilot, g.items[0].uid)); })
              : btn('Eladás (+' + fmt(price) + ')', 'warn', () => { if (allInstalled) { state.confirm = key; render(); } else commit(E().sellPart(pilot, sellTarget.uid)); }),
          ]),
        ]));
      }
      return h('section', { class: 'hg-sec' }, kids);
    }

    // ---- bolt
    function shopSec() {
      const grid = h('div', { class: 'cards shop' });
      for (const id of cfg.partOrder) {
        const def = cfg.parts[id], price = E().partValue(id, 1);
        const d = E().describePart({ uid: '_', partId: id, tier: 1 });
        grid.appendChild(h('div', { class: 'card s-' + def.slot }, [
          h('div', { class: 'card-t' }, [h('b', { text: def.name }), h('span', { class: 'tier t1', text: 'Mk I' })]),
          h('div', { class: 'card-d', text: def.desc }),
          h('div', { class: 'card-s', text: cfg.slotLabels[def.slot] + (d && d.text ? ' · ' + d.text : '') }),
          btn('Vásárlás (' + fmt(price) + ' kr)', 'buy', () => commit(E().buyPart(pilot, id)), pilot.credits < price),
        ]));
      }
      return h('section', { class: 'hg-sec' }, [h('div', { class: 'sub-h', text: 'BOLT' }), grid]);
    }

    render();
  }

  // ======================= SZÜNET / JÁTÉK VÉGE =======================
  function showPause(cb) {
    cb = cb || {};
    mount(screenBox('small', [
      heading('SZÜNET'),
      h('div', { class: 'menu-btns' }, [
        btn('FOLYTATÁS', 'primary big', () => { hideAll(); if (cb.onResume) cb.onResume(); }),
        btn('HANGÁR', '', () => { hideAll(); if (cb.onHangar) cb.onHangar(); }),
        fsButton(() => showPause(cb)),
        btn('KILÉPÉS A MENÜBE', 'warn', () => { hideAll(); if (cb.onQuit) cb.onQuit(); }),
      ]),
    ]));
  }

  function showGameOver(info, onContinue) {
    info = info || {};
    const lost = info.lost || [];
    let lostEl;
    if (lost.length) {
      lostEl = h('div', { class: 'lost' }, [h('div', { class: 'sub-h bad', text: 'ELVESZETT ALKATRÉSZEK' }),
        h('ul', null, lost.map((p) => {
          let d; try { d = E().describePart(p); } catch (e) { d = null; }
          return h('li', { text: d ? d.name + ' ' + d.tierLabel : (cfg.parts[p.partId] ? cfg.parts[p.partId].name : p.partId) + ' ' + (cfg.tierLabels[p.tier] || '') });
        }))]);
    } else lostEl = h('div', { class: 'okmsg', text: 'Minden fejlesztésed megmaradt.' });
    mount(screenBox('small', [
      h('h2', { class: 'ui-h bad', text: 'JÁTÉK VÉGE' }),
      lostEl,
      h('div', { class: 'sum' }, [
        h('div', { class: 'sum-row' }, [h('span', { class: 'sl', text: 'Megszerzett kredit' }), h('span', { class: 'sv', text: fmt(info.runCredits || 0) })]),
        h('div', { class: 'sum-row' }, [h('span', { class: 'sl', text: 'Elért szektor' }), h('span', { class: 'sv', text: String(info.sector || 1) })]),
        h('div', { class: 'sum-row' }, [h('span', { class: 'sl', text: 'Elért kötelék' }), h('span', { class: 'sv', text: String(info.screen || 1) })]),
      ]),
      btn('TOVÁBB', 'primary big', () => { hideAll(); if (onContinue) onContinue(); }),
    ]));
  }

  function showVictory(info, cb) {
    info = info || {}; cb = cb || {};
    const p = info.pilot || {};
    mount(screenBox('small victory', [
      h('h2', { class: 'ui-h win', text: 'GRATULÁLOK!' }),
      h('div', { class: 'okmsg big', text: 'Sikeresen elhárítottad az inváziót!' }),
      h('div', { class: 'note', text: 'Az Inváziós főanyahajó megsemmisült, a galaxis ismét szabad. A győzelmed felkerült a ranglistára.' }),
      h('div', { class: 'sum' }, [
        h('div', { class: 'sum-row' }, [h('span', { class: 'sl', text: 'Pilóta' }), h('span', { class: 'sv', text: p.name || '' })]),
        h('div', { class: 'sum-row' }, [h('span', { class: 'sl', text: 'Nehézség' }), h('span', { class: 'sv', text: (cfg.difficulties[p.difficulty] || {}).label || '' })]),
        h('div', { class: 'sum-row' }, [h('span', { class: 'sl', text: 'Győzelmi jutalom' }), h('span', { class: 'sv', text: '+' + fmt(info.bonus || 0) })]),
        h('div', { class: 'sum-row' }, [h('span', { class: 'sl', text: 'Megszerzett kredit (menet)' }), h('span', { class: 'sv', text: fmt(info.runCredits || 0) })]),
        h('div', { class: 'sum-row' }, [h('span', { class: 'sl', text: 'Győzelmek száma' }), h('span', { class: 'sv', text: String(p.wins || 1) })]),
      ]),
      btn('VÉGTELEN FOLYTATÁS', 'good big', () => { hideAll(); if (cb.onEndless) cb.onEndless(); }),
      h('div', { class: 'note', text: 'Harcolj tovább a ' + (cfg.finalSector + 1) + '. szektortól még több kreditért – a győzelmed már nem veszhet el.' }),
      btn('VISSZA A MENÜBE', 'primary', () => { hideAll(); if (cb.onMenu) cb.onMenu(); }),
    ]));
  }

  GE.UI = { showMainMenu, showHangar, showPause, showGameOver, showVictory, hideAll: () => hideAll(), toast };
})(globalThis.GE = globalThis.GE || {});
