"""竞猜游戏的程序合成音效（原创）。用法：在仓库根目录运行 python3 content/art/pipeline/wager_sfx.py ."""
import sys
sys.argv = [sys.argv[0], sys.argv[1] if len(sys.argv) > 1 else '.']
import numpy as np
src = open(__file__.replace('wager_sfx.py', 'sfx.py')).read()
# 只取 sfx.py 里的工具函数，不重新生成其它游戏的音效
exec(src.split("C='content/art/audio/'")[0])
H = 'games/hilo/assets/audio/'
R = 'games/rally/assets/audio/'
save(H + 'whoosh', noise(.4, .04) * .9 + tone(260, .4, 520, 'sine') * .15)
save(H + 'flip', seq((0, noise(.06, .6)), (.02, tone(700, .1, 1100, 'tri') * .6)))
save(H + 'cut', seq((0, noise(.05, .95)), (0, tone(2400, .06, 1200, 'tri')), (.05, tone(500, .5, 120, 'sine') * .5)))
save(H + 'streak', seq(*[(i * .05, tone(660 * (2 ** (i / 12 * 2)), .18, None, 'tri')) for i in range(6)]))
save(H + 'tie', seq((0, tone(600, .12, None, 'tri')), (.1, tone(600, .15, None, 'tri'))))
save(R + 'horn', seq((0, tone(740, .13, None, 'sq')), (.17, tone(740, .2, None, 'sq'))))
tt = t(1.6)
eng = np.sin(2 * np.pi * np.cumsum(np.linspace(60, 140, len(tt))) / SR) * (0.6 + 0.4 * np.sin(2 * np.pi * 28 * tt))
save(R + 'engine', eng * env(len(tt), r=6) + noise(1.6, .3, r=6) * .2)
save(R + 'go', seq((0, tone(523, .18, None, 'tri')), (.6, tone(523, .18, None, 'tri')), (1.2, tone(1047, .4, None, 'tri'))))
c = noise(2.4, .12, r=6); c *= (0.4 + 0.6 * np.sin(np.pi * t(2.4) / 2.4))
save(R + 'crowd', c)
save(R + 'chip', seq((0, tone(1500, .05, None, 'sq') * .5), (.03, tone(2200, .08, None, 'tri') * .5)))
# 幸运风筝 / 节日加倍：上行琶音 + 闪光
sparkle = seq(*[(i * .045, tone(880 * (2 ** (k / 12)), .22, None, 'tri') * .55) for i, k in enumerate([0, 4, 7, 12, 16, 19, 24])])
save(H + 'lucky', seq((0, sparkle), (.32, tone(1760, .5, 2640, 'sine') * .35), (.3, noise(.4, .08) * .3)))
save(R + 'festival', seq((0, tone(523, .12, None, 'sq') * .4), (.12, tone(659, .12, None, 'sq') * .4),
                          (.24, tone(784, .12, None, 'sq') * .4), (.36, tone(1047, .45, None, 'tri') * .6), (.3, sparkle * .6)))
# 冲线险胜：两声短促的快门
save(R + 'photo', seq((0, noise(.04, .9) * .7), (.09, noise(.04, .9) * .7), (.1, tone(1800, .08, None, 'sine') * .3)))
# Mithai Box：翻开点心、翻到辣椒；Gulal Drop：碰钉、落桶、彩粉炸开
M = 'games/mines/assets/audio/'
D = 'games/drop/assets/audio/'
import os as _os
for _d in (M, D):
    _os.makedirs(_d, exist_ok=True)
save(M + 'pop', seq((0, tone(520, .07, 900, 'tri') * .6), (.04, tone(1300, .08, None, 'sine') * .35)))
save(M + 'boom', seq((0, noise(.5, .9) * .8), (0, tone(180, .5, 50, 'sine') * .8), (.05, tone(900, .25, 300, 'sq') * .15)))
save(M + 'lucky', seq((0, sparkle), (.32, tone(1760, .5, 2640, 'sine') * .35)))
save(D + 'tick', tone(1900, .035, None, 'tri') * .35)
save(D + 'land', seq((0, noise(.08, .5) * .5), (0, tone(420, .12, 260, 'sine') * .5)))
save(D + 'puff', seq((0, noise(.35, .2) * .7), (.02, tone(300, .3, 900, 'sine') * .25)))
save(D + 'lucky', seq((0, sparkle), (.32, tone(1760, .5, 2640, 'sine') * .35)))
