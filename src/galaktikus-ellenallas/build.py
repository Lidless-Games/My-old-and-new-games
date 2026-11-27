#!/usr/bin/env python3
"""Egyetlen önálló HTML-fájlt épít: dist/index.html (CSS és JS beágyazva)."""
import re, pathlib
root = pathlib.Path(__file__).resolve().parent
import subprocess, sys
# Szintaxis-ellenőrzés: hibás JS-sel nem épül meg a játék.
for f in sorted((root / 'js').glob('*.js')):
    r = subprocess.run(['node', '--check', str(f)], capture_output=True, text=True)
    if r.returncode:
        sys.exit(f'SZINTAXISHIBA: {f.name}\n{r.stderr}')
html = (root / 'index.html').read_text(encoding='utf-8')

def css(m):
    return '<style>\n' + (root / m.group(1)).read_text(encoding='utf-8') + '\n</style>'

def js(m):
    code = (root / m.group(1)).read_text(encoding='utf-8').replace('</script', '<\\/script')
    return '<script>\n' + code + '\n</script>'

html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', css, html)
html = re.sub(r'<script src="([^"]+)"></script>', js, html)
game_dir = root.parent.parent / 'galaktikus-ellenallas'  # repóban: a közzétett mappa
out = (game_dir if game_dir.is_dir() else root / 'dist') / 'index.html'
out.parent.mkdir(exist_ok=True)
out.write_text(html, encoding='utf-8')
print(f'{out} ({len(html)//1024} KB)')
