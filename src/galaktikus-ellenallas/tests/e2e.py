"""Végponttól végpontig próba headless Chromiumban: menü, indítás, robotpilóta, hangár, game over.
Használat: python3 tests/e2e.py [dist|src]"""
import sys, pathlib, json
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parent.parent
target = root.parent.parent / 'galaktikus-ellenallas' / 'index.html' if (root.parent.parent / 'galaktikus-ellenallas').is_dir() else root / ('dist/index.html' if (len(sys.argv) > 1 and sys.argv[1] == 'dist') else 'index.html')
shots = root / 'tests' / 'shots'
shots.mkdir(parents=True, exist_ok=True)
errors = []

AUTOPILOT = """
(() => {
  // Robotpilóta: a legközelebbi ellenséges lövedék elől kitér, egyébként a legközelebbi ellenség alá áll és lő.
  const inp = { left:false, right:false, fire:true, shield:false, dragDX:0, secondary:null, cycleSecondary:false, hangar:false, pause:false };
  window.__auto = true;
  const origPoll = GE.Input.poll;
  GE.Input.poll = function () {
    const g = GE.Main.game; if (!g || !window.__auto) return origPoll.call(GE.Input);
    const p = g.player; let tx = p.x;
    const targets = g.enemies.filter(e => !e.dead);
    if (targets.length) { targets.sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x)); tx = targets[0].x; }
    let danger = g.enemyBullets.find(b => b.kind === 'beam' ? Math.abs(b.x - p.x) < 60 : (b.y > 900 && Math.abs(b.x - p.x) < 50));
    if (danger) tx = p.x + (danger.x < p.x ? 140 : -140);
    inp.left = tx < p.x - 8; inp.right = tx > p.x + 8;
    inp.shield = !!g.enemies.find(e => !e.dead && e.y > 1000 && Math.abs(e.x - p.x) < 80);
    inp.secondary = (Math.random() < 0.03 && targets.length) ? { x: targets[0].x, y: targets[0].y } : null;
    return Object.assign({}, inp);
  };
})();
"""

with sync_playwright() as pw:
    b = pw.chromium.launch()
    for vw, vh, tag in [(540, 960, 'portrait')]:
        page = b.new_page(viewport={'width': vw, 'height': vh})
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)))
        page.goto(target.as_uri())
        page.wait_for_timeout(800)
        page.screenshot(path=str(shots / f'e2e-{tag}-menu.png'))
        # pilóta + indítás közvetlenül
        page.evaluate("""() => { const db = GE.Main.db; const p = GE.Storage.createPilot(db, 'Teszt', 'easy');
                       p.credits = 20000; GE.Storage.save(db); GE.Main.startRun(p); }""")
        page.evaluate(AUTOPILOT)
        for i, wait in enumerate([1500, 4000, 8000]):
            page.wait_for_timeout(wait)
            page.screenshot(path=str(shots / f'e2e-{tag}-play{i}.png'))
        # gyorsítás: logikai léptetés a kötelékek átugrására
        info = page.evaluate("""() => { const g = GE.Main.game; return {mode:g.mode, sector:g.sector, screen:g.screen,
                    hp:g.player.hp, enemies:g.enemies.length, credits:GE.Main.pilot.credits}; }""")
        print('state after 13.5s', json.dumps(info))
        # Boss képernyő
        page.evaluate("""() => { const g = GE.Main.game; g.screen = 6; g.enemies.length = 0; g.enemyBullets.length = 0;
                      g.player.hp = g.player.maxHp = 99; GE.Enemies.spawnWave(g); }""")
        page.wait_for_timeout(5000)
        page.screenshot(path=str(shots / f'e2e-{tag}-boss.png'))
        # Hangár futás közben
        page.evaluate("() => GE.Game.requestRetreat(GE.Main.game)")
        page.wait_for_timeout(2500)
        page.screenshot(path=str(shots / f'e2e-{tag}-hangar.png'))
        hangar_ok = page.evaluate("() => document.querySelector('#ui-layer').innerText.length > 50")
        print('hangar visible', hangar_ok)
        # kattints a vissza gombra (bármelyik gomb, aminek a szövege VISSZA)
        page.evaluate("""() => { const b=[...document.querySelectorAll('#ui-layer button')].find(x=>/VISSZA A HARCBA/i.test(x.innerText)); b && b.click(); }""")
        page.wait_for_timeout(3000)
        page.screenshot(path=str(shots / f'e2e-{tag}-return.png'))
        print('after return', page.evaluate("() => ({mode: GE.Main.game && GE.Main.game.mode, n: GE.Main.game && GE.Main.game.enemies.length})"))
        # Halál
        page.evaluate("() => { const g = GE.Main.game; g.player.maxHp = 3; g.player.hp = 0.01; window.__auto=false; }")
        page.evaluate("() => { const g=GE.Main.game; g.enemyBullets.push({x:g.player.x,y:g.player.y,vx:0,vy:0,r:10,dmg:5,kind:'bullet'}); g.player.invuln=0; g.player.shieldOn=false; }")
        page.wait_for_timeout(4000)
        page.screenshot(path=str(shots / f'e2e-{tag}-gameover.png'))
        print('gameover ui', page.evaluate("() => document.querySelector('#ui-layer').innerText.slice(0,200)"))
        # Neon stílus
        page.evaluate("() => { GE.Render.setStyle('neon'); const p = GE.Main.pilot; GE.Main.startRun(p); }")
        page.evaluate(AUTOPILOT)
        page.wait_for_timeout(5000)
        page.screenshot(path=str(shots / f'e2e-{tag}-neon.png'))
    b.close()

print('ERRORS:', len(errors))
for e in errors[:20]:
    print(' ', e)
