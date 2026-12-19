"""Lobby favicon / app icons from the Sun mark (sun_symbol.icon128).
Usage: python3 favicon.py <out_dir>  -> icon.svg (transparent), app-icon.svg (on dark tile) + manifest for render.cjs"""
import json, os, sys
from sun_symbol import icon128

out = sys.argv[1]; os.makedirs(out, exist_ok=True)
mark = icon128()
# transparent mark, slightly zoomed so it reads at 16px
fav = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="2 2 124 124">{mark}</svg>'
# app/home-screen icon: lobby purple tile, mark inside the maskable safe zone (80%)
app = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">'
       '<defs><radialGradient id="bg" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#3a1f5c"/><stop offset="1" stop-color="#0f0b15"/></radialGradient></defs>'
       f'<rect width="128" height="128" fill="url(#bg)"/><g transform="translate(64 64) scale(.78) translate(-64 -64)">{mark}</g></svg>')
open(f"{out}/icon.svg", "w").write(fav); open(f"{out}/app-icon.svg", "w").write(app)
items = []
for name, src, size in [("fav-16", fav, 16), ("fav-32", fav, 32), ("fav-48", fav, 48), ("apple-touch-icon", app, 180), ("icon-192", app, 192), ("icon-512", app, 512)]:
    d = f"{out}/r"; os.makedirs(d, exist_ok=True)
    open(f"{d}/{name}.svg", "w").write(src.replace('<svg ', f'<svg width="{size}" height="{size}" ', 1))
    items.append(dict(pack="r", name=name, w=size, h=size))
json.dump(items, open(f"{out}/manifest.json", "w"))
