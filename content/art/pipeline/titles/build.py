"""标题牌 + 选关页素材：裁图集帧 → render.cjs 渲染 → 写进各游戏。
用法：NODE_PATH=$(npm root -g) python3 build.py /tmp/titles [游戏 …]    # 不写游戏名 = GAMES 里全部
SCALE=2 出高画质档的标题牌（games/<id>/assets/hd/logo.webp）；小物件取自 2 倍图集，所以要在 hd/pack_hd.py 打完图集之后跑。
"""
import json, os, re, subprocess, sys
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.abspath(HERE + '/../../../..')
# 已经接了新标题牌的游戏（bazaar 用自己图集里的标志图，不在这里）
GAMES = sys.argv[2:] or ['diya', 'rang', 'blocks', 'goti', 'carrom', 'chakka', 'bhoot', 'qila', 'bagh', 'kancha', 'jod', 'jet', 'sadak']
SCALE = int(os.environ.get('SCALE', 1))
out = os.path.abspath(sys.argv[1]); os.makedirs(out, exist_ok=True)

def frames(p):
    d = json.load(open(p + '.json')); fr = d.get('frames') or d['textures'][0]['frames']
    return {x['filename']: x for x in fr} if isinstance(fr, list) else fr

src = open(HERE + '/logo.js').read()
need = set(re.findall(r"\['([a-z0-9]+/[a-z0-9_]+)',", src)) | {'diya/diya_on', 'rang/tube_back', 'rang/tube_front'} | {f'rang/{a}_{i}' for a in ('layer', 'layerb') for i in range(1, 11)}
for n in sorted(need):
    g, k = n.split('/'); base = f'{REPO}/games/{g}/assets/{g}'; f = frames(base)[k]['frame']
    os.makedirs(f'{out}/fr/{g}', exist_ok=True)
    hd = f'{REPO}/games/{g}/assets/hd/{g}.webp'
    s, sheet = (2, hd) if SCALE > 1 and os.path.exists(hd) else (1, base + '.webp')
    Image.open(sheet).convert('RGBA').crop((f['x'] * s, f['y'] * s, (f['x'] + f['w']) * s, (f['y'] + f['h']) * s)).save(f'{out}/fr/{n}.png')
subprocess.run(['node', HERE + '/render.cjs', out], check=True)

def webp(name, dst, q=88):
    os.makedirs(os.path.dirname(f'{REPO}/{dst}'), exist_ok=True)
    Image.open(f'{out}/{name}.png').convert('RGBA').save(f'{REPO}/{dst}', 'WEBP', quality=q, method=6)
    print(dst, os.path.getsize(f'{REPO}/{dst}') // 1024, 'KB')

for g in GAMES: webp('logo_' + g, f'games/{g}/assets/{"hd/" if SCALE > 1 else ""}logo.webp')
if not sys.argv[2:] and SCALE == 1:
    webp('ghat', 'games/diya/assets/levels/ghat.webp', 84); webp('river', 'games/diya/assets/levels/river.webp', 80)
    webp('cabinet', 'games/rang/assets/levels/cabinet.webp', 84)
    # 共用小图集
    names = ['rays', 'plate_now', 'plate_done', 'plate_lock', 'leaf']; fr = {}; row = 0
    A = Image.new('RGBA', (512, 256))
    for n in names:
        im = Image.open(f'{out}/{n}.png').convert('RGBA')
        px, py = (2, 2) if n == 'rays' else (250, row + 2)
        if n != 'rays': row += im.height + 4
        A.paste(im, (px, py)); r = {'x': px, 'y': py, 'w': im.width, 'h': im.height}
        fr[n] = {'frame': r, 'rotated': False, 'trimmed': False, 'spriteSourceSize': {'x': 0, 'y': 0, 'w': im.width, 'h': im.height}, 'sourceSize': {'w': im.width, 'h': im.height}}
    A.save(f'{REPO}/content/art/ui/levels.webp', 'WEBP', quality=90, method=6)
    json.dump({'frames': fr, 'meta': {'image': 'levels.webp', 'format': 'RGBA8888', 'size': {'w': 512, 'h': 256}, 'scale': '1'}}, open(f'{REPO}/content/art/ui/levels.json', 'w'), indent=1)
