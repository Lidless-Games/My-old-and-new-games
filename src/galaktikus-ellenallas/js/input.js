// Galaktikus Ellenállás – irányítás (billentyű, egér, érintés)
(function (GE) {
  'use strict';
  const TAP_MS = 220, TAP_PX = 14;

  const st = {
    left: false, right: false, fire: false, shield: false,
    mouseFire: false, touchFire: false, kbShield: false, btnShield: false,
    dragDX: 0, secondary: null, cycleSecondary: false, hangar: false, pause: false,
  };
  let enabled = true, canvas = null, toLogical = null, touchLayer = null;
  let touchControlsWanted = false, swapped = false, drag = null, sens = 1;
  try { swapped = localStorage.getItem('ge-swapped') === '1'; } catch (e) { /* ok */ }
  const keys = {};

  const Input = {
    mouse: { x: 640, y: 360, visible: false },
    isTouch: false,

    init(cv, conv) {
      canvas = cv; toLogical = conv;
      try {
        this.isTouch = !!(globalThis.matchMedia && matchMedia('(pointer: coarse)').matches) ||
          ('ontouchstart' in globalThis && navigator.maxTouchPoints > 0);
      } catch (e) { /* nincs matchMedia */ }
      touchLayer = document.getElementById('touch-layer');
      buildTouchUI();
      window.addEventListener('keydown', onKey(true));
      window.addEventListener('keyup', onKey(false));
      window.addEventListener('blur', () => Input._clear());
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onUp);
      canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') Input.mouse.visible = false; });
      canvas.addEventListener('wheel', (e) => { if (!enabled) return; e.preventDefault(); st.cycleSecondary = true; }, { passive: false });
      canvas.style.touchAction = 'none';
      refreshTouchUI();
    },

    poll() {
      st.left = !!(keys.KeyA || keys.ArrowLeft);
      st.right = !!(keys.KeyD || keys.ArrowRight);
      const snap = {
        left: enabled && st.left, right: enabled && st.right,
        fire: enabled && (st.mouseFire || st.touchFire || st.padFire),
        shield: enabled && (st.kbShield || st.btnShield),
        dragDX: enabled ? st.dragDX : 0,
        secondary: enabled ? st.secondary : null,
        cycleSecondary: enabled && st.cycleSecondary,
        hangar: enabled && st.hangar,
        pause: enabled && st.pause,
      };
      st.dragDX = 0; st.secondary = null; st.cycleSecondary = false; st.hangar = false; st.pause = false;
      return snap;
    },

    // Húzási érzékenység (1 = a hajó pontosan az ujjal mozog).
    setSensitivity(v) { sens = Math.max(0.3, Math.min(3, +v || 1)); },

    setEnabled(v) {
      enabled = !!v;
      if (!enabled) this._clear();
    },

    showTouchControls(v) { touchControlsWanted = !!v; refreshTouchUI(); },

    _clear() {
      for (const k of Object.keys(keys)) keys[k] = false;
      st.left = st.right = st.fire = st.shield = false;
      st.mouseFire = st.touchFire = st.kbShield = st.btnShield = false;
      st.dragDX = 0; st.secondary = null; st.cycleSecondary = false; st.hangar = false; st.pause = false;
      drag = null; steer = null; st.padFire = false;
      if (touchLayer) touchLayer.querySelectorAll('.held').forEach((b) => b.classList.remove('held'));
    },
  };

  function onKey(down) {
    return function (e) {
      const c = e.code;
      const game = ['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(c);
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return; // névmező: ne nyeljük el a gépelést
      if (game && enabled) e.preventDefault();
      if (!enabled) { if (!down) keys[c] = false; return; }
      if (c === 'Space') st.kbShield = down;
      if (down && !e.repeat) {
        if (c === 'KeyH') st.hangar = true;
        else if (c === 'KeyP' || c === 'Escape') st.pause = true;
      }
      keys[c] = down;
    };
  }

  function setMouse(e) {
    if (!toLogical) return;
    const p = toLogical(e.clientX, e.clientY);
    Input.mouse.x = p.x; Input.mouse.y = p.y; Input.mouse.visible = true;
  }

  function onDown(e) {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      if (!Input.isTouch) { Input.isTouch = true; refreshTouchUI(); }
      if (!enabled) return;
      if (drag) {
        // Második ujj húzás közben: koppintásként másodlagos tűz (az első ujj tovább lő/mozgat).
        e.preventDefault();
        const q = toLogical(e.clientX, e.clientY);
        extraTaps[e.pointerId] = { x: q.x, y: q.y, t: performance.now() };
        return;
      }
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* ok */ }
      const p = toLogical(e.clientX, e.clientY);
      drag = { id: e.pointerId, lastX: p.x, startX: p.x, startY: p.y, t: performance.now(), moved: 0 };
      st.touchFire = true;
      return;
    }
    setMouse(e);
    if (!enabled) return;
    e.preventDefault();
    mouseButtons(e);
  }

  // Egérgombok a bitmaszkból: a böngésző a második, "akkordban" lenyomott gombra
  // nem küld újabb pointerdown-t, csak pointermove-ot – így a jobb gomb a bal
  // gomb tartása közben is működik.
  let lastButtons = 0;
  const extraTaps = {};
  function mouseButtons(e) {
    const b = e.buttons | 0, prev = lastButtons;
    lastButtons = b;
    if (!enabled) return;
    st.mouseFire = !!(b & 1);
    if ((b & 2) && !(prev & 2)) st.secondary = { x: Input.mouse.x, y: Input.mouse.y };
  }

  function onMove(e) {
    if (e.pointerType === 'mouse') { setMouse(e); mouseButtons(e); return; }
    if (!drag || e.pointerId !== drag.id || !enabled) return;
    const p = toLogical(e.clientX, e.clientY);
    st.dragDX += (p.x - drag.lastX) * sens;
    drag.lastX = p.x;
    drag.moved = Math.max(drag.moved, Math.hypot(p.x - drag.startX, p.y - drag.startY));
  }

  function onUp(e) {
    if (e.pointerType === 'mouse') { mouseButtons(e); return; }
    const tap = extraTaps[e.pointerId];
    if (tap) {
      delete extraTaps[e.pointerId];
      if (e.type === 'pointerup' && enabled && performance.now() - tap.t < TAP_MS) st.secondary = { x: tap.x, y: tap.y };
      return;
    }
    if (!drag || e.pointerId !== drag.id) return;
    const p = toLogical(e.clientX, e.clientY);
    const moved = Math.max(drag.moved, Math.hypot(p.x - drag.startX, p.y - drag.startY));
    if (e.type === 'pointerup' && enabled && performance.now() - drag.t < TAP_MS && moved < TAP_PX) {
      st.secondary = { x: p.x, y: p.y };
    }
    drag = null; st.touchFire = false;
  }

  // ---------- érintős vezérlősáv (a játéktér ALATT) ----------
  // Bal: pajzs (tartva) · közép: ⏸ + HANGÁR (+ kis ⇄ oldalcsere) · jobb: irányítómező.
  // A ⇄ hosszan nyomva tükrözi az elrendezést (balkezeseknek).
  const SHIELD_SVG = '<svg viewBox="0 0 64 72" aria-hidden="true"><path d="M32 4 L58 14 V34 C58 52 46 63 32 68 C18 63 6 52 6 34 V14 Z" fill="rgba(79,209,255,0.25)" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/><path d="M32 15 L48 21 V34 C48 46 41 53 32 57 C23 53 16 46 16 34 V21 Z" fill="none" stroke="currentColor" stroke-width="3" opacity="0.55"/><path d="M35 22 L26 38 H33 L29 50 L40 32 H33 Z" fill="currentColor"/></svg>';
  let steer = null; // { id, lastX }
  function buildTouchUI() {
    if (!touchLayer) return;
    touchLayer.innerHTML = '';
    const el = (cls, html, title) => {
      const b = document.createElement('div');
      b.className = cls; b.innerHTML = html;
      if (title) { b.setAttribute('aria-label', title); b.title = title; }
      b.setAttribute('role', 'button');
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      return b;
    };
    const markTouch = (e) => { if (!Input.isTouch && e.pointerType !== 'mouse') { Input.isTouch = true; refreshTouchUI(); } };
    const bind = (b, down, up) => {
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); markTouch(e); try { b.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } b.classList.add('held'); if (enabled) down(); });
      const rel = (e) => { e.preventDefault(); e.stopPropagation(); b.classList.remove('held'); if (up) up(); };
      b.addEventListener('pointerup', rel); b.addEventListener('pointercancel', rel);
    };
    const shield = el('tbtn t-shield', SHIELD_SVG, 'Pajzs (tartsd nyomva)');
    const mid = el('t-mid', '');
    mid.removeAttribute('role');
    const pause = el('tbtn t-pause', '<i class="pz"></i><i class="pz"></i>', 'Szünet');
    const hangar = el('tbtn t-hangar', 'HANGÁR', 'Visszavonulás a hangárba');
    const swap = el('tbtn t-swap', '⇄', 'Tartsd nyomva: oldalcsere');
    mid.append(pause, hangar);
    const pad = el('t-pad', '<span class="pad-arrows">◄ &nbsp; ►</span><span class="pad-hint">IRÁNYÍTÁS</span>', 'Irányítómező: húzd az ujjad');
    pad.removeAttribute('role');
    bind(shield, () => { st.btnShield = true; }, () => { st.btnShield = false; });
    bind(hangar, () => { st.hangar = true; });
    bind(pause, () => { st.pause = true; });
    let swapT = null;
    swap.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); swap.classList.add('held'); swapT = setTimeout(() => { swapped = !swapped; try { localStorage.setItem('ge-swapped', swapped ? '1' : '0'); } catch (x) { /* ok */ } refreshTouchUI(); }, 450); });
    const swapRel = (e) => { e.stopPropagation(); swap.classList.remove('held'); clearTimeout(swapT); };
    swap.addEventListener('pointerup', swapRel); swap.addEventListener('pointercancel', swapRel);
    // irányítómező: relatív húzás, közben automata tűz
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault(); markTouch(e);
      if (!enabled || steer) return;
      try { pad.setPointerCapture(e.pointerId); } catch (x) { /* ok */ }
      steer = { id: e.pointerId, lastX: e.clientX };
      pad.classList.add('held'); st.padFire = true;
    });
    pad.addEventListener('pointermove', (e) => {
      if (!steer || e.pointerId !== steer.id || !enabled) return;
      const r = canvas.getBoundingClientRect();
      const k = r.width > 0 ? (GE.config.W / r.width) : 1;
      st.dragDX += (e.clientX - steer.lastX) * k * sens;
      steer.lastX = e.clientX;
    });
    const padUp = (e) => { if (steer && e.pointerId === steer.id) { steer = null; pad.classList.remove('held'); st.padFire = false; } };
    pad.addEventListener('pointerup', padUp); pad.addEventListener('pointercancel', padUp);
    pad.appendChild(swap); // kis oldalcsere-gomb a mező sarkában
    touchLayer.append(shield, mid, pad);
  }

  function refreshTouchUI() {
    if (!touchLayer) return;
    document.documentElement.classList.toggle('touch-ui', !!Input.isTouch);
    touchLayer.classList.toggle('active', touchControlsWanted && Input.isTouch);
    touchLayer.classList.toggle('swapped', swapped);
    // az elrendezés változott (sáv megjelent) → a vászon mérete is
    try { window.dispatchEvent(new Event('resize')); } catch (e) { /* ok */ }
  }

  GE.Input = Input;
})(globalThis.GE = globalThis.GE || {});
