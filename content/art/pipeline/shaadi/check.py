"""自检总览图。用法：python3 check.py <临时目录(含 png/ svg/ comp/ lobby/)> <输出目录>"""
import os, shutil, sys, subprocess
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from items import CHAINS
import compose as C
tmp, dst = sys.argv[1], sys.argv[2]
png = f'{tmp}/png'
os.makedirs(dst, exist_ok=True)
F = lambda s: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', s)
ld = lambda p: Image.open(p).convert('RGBA')


def chains_sheet(scale):
    cell = ld(f'{png}/main/cell.png')
    tw = int(140 * scale); lw = int(120 * scale)
    W = lw + tw * 9; H = tw * len(CHAINS) + int(20 * scale)
    S = Image.new('RGBA', (W, H), '#8E1F3A')
    d = ImageDraw.Draw(S)
    for r, (ch, n) in enumerate(CHAINS.items()):
        y = int(10 * scale) + r * tw
        d.text((int(8 * scale), y + tw // 2 - int(10 * scale)), ch, fill='#FFE6A0', font=F(max(10, int(20 * scale))))
        gp = f'{png}/main/gen_{ch}.png'
        if os.path.exists(gp):
            g = ld(gp).resize((tw, tw), Image.LANCZOS); S.alpha_composite(g, (lw, y))
        for t in range(1, n + 1):
            x = lw + t * tw
            c = cell.resize((int(128 * scale), int(128 * scale)), Image.LANCZOS); S.alpha_composite(c, (x + (tw - c.width) // 2, y + (tw - c.height) // 2))
            im = ld(f'{png}/main/{ch}_{t}.png'); im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
            S.alpha_composite(im, (x + (tw - im.width) // 2, y + (tw - im.height) // 2))
    return S.convert('RGB')


chains_sheet(1).save(f'{dst}/items_by_chain.png')
chains_sheet(.5).save(f'{dst}/items_by_chain_50pct.png')
for name, pre, cols in [('people', 'p_', 7), ('board_icons_ui', 'cell,wrap,lock,tool_,ic_,tick,slot,card,title_board,dialog', 6)]:
    subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), 'sheet.py'), png, f'{dst}/{name}.png', 'main', pre, '--cols', str(cols)], check=True)
C.png, C.svg = png, f'{tmp}/svg'
full = []
for n in range(1, 8):
    im = C.scene(n, 'mix', 8).convert('RGB'); im.save(f'{dst}/venue_{n}_full.png'); full.append(im)
part = [C.scene(n, '0', 3).convert('RGB') for n in range(1, 8)]
for nm, ims in [('venues_full_overview', full), ('venues_partial_3pieces', part)]:
    S = Image.new('RGB', (360 * 4, 640 * 2), '#000')
    for i, im in enumerate(ims + [ld(f'{png}/bg/bg_board.png').convert('RGB')]):
        S.paste(im.resize((360, 640), Image.LANCZOS), ((i % 4) * 360, (i // 4) * 640))
    S.save(f'{dst}/{nm}.png')
for n in range(1, 8):
    subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), 'sheet.py'), png, f'{dst}/decor_c{n}_styles.png', f'c{n}', '--cols', '6', '--scale', '.5', '--bg', '#B89A80'], check=True, stdout=subprocess.DEVNULL)
shutil.copy(f'{png}/bg/bg_board.png', f'{dst}/bg_board.png')
for k in ('cover', 'banner', 'poster'):
    shutil.copy(f'{tmp}/lobby/{k}.png', f'{dst}/lobby_{k}.png')
print('check ->', dst)
