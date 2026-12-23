"""Gaon Raste 音效：程序合成，原创，安静柔和（木、陶、铃、水）。用法：python3 sfx.py <输出目录>"""
import os, sys
sys.argv = [sys.argv[0], sys.argv[1]]
here = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(here, '../jet/sfx.py')).read().split('# Jugaad Jet 音效')[0]
exec(src)
import numpy as np


def wood(f, d=.12):
    return seq((0, tone(f, d, f * .8, 'tri', d * .5)), (0, noise(.03, .5, .02) * .4))


def rain(d):
    n = noise(d, .9, d * 3) * .25
    drops = seq(*[(rng.uniform(0, d - .05), tone(rng.uniform(1800, 3200), .03, None, 'sine', .02) * .2) for _ in range(int(d * 40))])
    L = max(len(n), len(drops)); y = np.zeros(L); y[:len(n)] += n; y[:len(drops)] += drops
    fade = np.ones(L); k = int(SR * .4); fade[:k] = np.linspace(0, 1, k); fade[-k:] = np.linspace(1, 0, k)
    return y * fade


S = {
    # 修路：一格一下轻轻的"沙"，画面里按笔画逐格升调
    'road': (seq((0, noise(.07, .35, .05) * .7), (0, tone(330, .06, 260, 'tri', .04) * .4)), .32),
    'erase': (seq((0, noise(.18, .8, .16) * np.linspace(1, .2, int(SR * .18)))), .3),
    'deny': (seq((0, tone(220, .09, 200, 'tri', .07)), (.09, tone(196, .12, 180, 'tri', .09))), .35),
    'bridge': (seq((0, wood(392)), (.09, wood(330)), (.18, wood(440))), .5),
    'build': (seq((0, wood(262, .16)), (.12, wood(330, .16)), (.24, bell(784, .5) * .5)), .55),
    'stone': (seq((0, noise(.05, .9, .04)), (0, tone(1200, .05, 900, 'sine', .03) * .5), (.07, noise(.05, .9, .04) * .7)), .4),
    # 办成一件事：清亮的小铃，按颜色换音高（画面再微调 ±3 半音）
    'served': (seq((0, bell(1047, .45)), (.04, bell(1568, .4) * .45)), .42),
    'demand': (seq((0, tone(880, .07, 990, 'sine', .05) * .6), (0, noise(.02, .6, .015) * .2)), .22),
    'tick': (seq((0, drum(140, .14))), .35),
    'warn': (seq((0, tone(660, .18, 620, 'tri', .16)), (.22, tone(660, .18, 620, 'tri', .16))), .4),
    'fail': (seq((0, tone(392, .5, 370, 'tri')), (.2, tone(311, .7, 290, 'tri'))), .55),
    'revive': (seq(*[(i * .07, bell(f, .6)) for i, f in enumerate([523, 659, 784, 1047, 1319])]), .6),
    'day': (seq((0, bell(659, 1.2) * .7), (.25, bell(988, 1.4) * .5), (0, tone(196, 1.4, None, 'sine', 1.2) * .25)), .45),
    'card': (seq(*[(i * .06, bell(f, .5) * .7) for i, f in enumerate([784, 988, 1175, 1568])]), .45),
    'pick': (seq((0, bell(1319, .3)), (.05, bell(1760, .4) * .6), (0, drum(180, .2) * .4)), .5),
    'expand': (seq((0, noise(.9, .08, .8) * np.linspace(.2, 1, int(SR * .9)) * .5), (.5, bell(523, 1.2) * .5), (.62, bell(784, 1.2) * .4)), .5),
    'thunder': (seq((0, noise(1.6, .04, 1.4)), (.05, noise(.3, .3, .25) * .5), (0, tone(60, 1.4, 40, 'sine', 1.2) * .6)), .7),
    'rain': (rain(3.0), .35),
    'mela': (seq(*[(i * .14, drum(110 if i % 2 == 0 else 160, .18)) for i in range(8)], *[(.3 + i * .14, tone(f, .16, f * 1.02, 'tri', .14) * .45) for i, f in enumerate([587, 659, 784, 880, 784, 659])]), .6),
    'win': (seq(*[(i * .11, bell(f, .9)) for i, f in enumerate([784, 988, 1175, 1568, 1976])], (0, drum(150, .3) * .5)), .8),
    'lose': (seq(*[(i * .18, tone(f, .5, f * .95, 'tri')) for i, f in enumerate([440, 392, 330, 262])]), .6),
    'star': (seq((0, bell(1568, .4)), (.05, bell(2349, .5) * .6)), .5),
    'step': (seq((0, noise(.03, .4, .02))), .12),
}
for k, (y, g) in S.items():
    save(k, y, g)
print('ok', len(S))
