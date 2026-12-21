"""Bhoot Bhagao 音效：全部程序合成，原创。用法：python3 sfx.py <输出目录>。同类带 2–3 个变体（名字后面加数字）。"""
import os, subprocess, sys, tempfile, wave
import numpy as np
from scipy.signal import butter, fftconvolve, lfilter

SR = 44100; out = sys.argv[1]; rng = np.random.default_rng(23)
T = lambda d: np.arange(int(SR * d)) / SR


def env(n, r, a=.003):
    x = np.exp(-np.arange(n) / (SR * r / 5)); A = max(1, int(SR * a)); x[:A] *= np.linspace(0, 1, A)
    k = min(n, int(SR * .006)); x[-k:] *= np.linspace(1, 0, k)
    return x


def tone(f0, d, f1=None, w='sine', r=None, vib=0, a=.003):
    tt = T(d); f = np.geomspace(f0, f1 or f0, len(tt)) * (1 + vib * np.sin(2 * np.pi * 7 * tt)); ph = 2 * np.pi * np.cumsum(f) / SR
    y = {'sine': np.sin(ph), 'tri': 2 / np.pi * np.arcsin(np.sin(ph)), 'saw': sum(np.sin(ph * k) / k for k in range(1, 9)) * .6}[w]
    return y * env(len(tt), r or d, a)


def noise(d, lo=100, hi=8000, r=None, a=.002):
    b, a_ = butter(2, [lo / (SR / 2), min(hi, SR * .48) / (SR / 2)], 'band'); y = lfilter(b, a_, rng.standard_normal(int(SR * d)))
    return y / np.max(np.abs(y)) * env(len(y), r or d, a)


def seq(*parts):
    y = np.zeros(max(int(SR * o) + len(p) for o, p in parts))
    for o, p in parts: i = int(SR * o); y[i:i + len(p)] += p
    return y


def bell(f, d): return sum(g * tone(min(f * k, 18000), d, r=d / (1 + i * .6)) for i, (k, g) in enumerate([(1, 1), (2.76, .4), (5.4, .2), (8.9, .08)]))
def wood(f, d=.12): return seq((0, tone(f, d, r=d)), (0, tone(f * 2.7, d * .5, r=d * .35) * .5), (0, tone(f * 5.2, d * .25, r=d * .15) * .25))   # 马林巴/木琴
def drum(f, d): return seq((0, tone(f * 1.7, d, f * .75, r=d)), (0, noise(.04, 300, 5000, .03) * .35))


def room(y, wet=.18, d=.35):  # 一点夜空里的混响
    ir = rng.standard_normal(int(SR * d)) * np.exp(-np.arange(int(SR * d)) / (SR * d / 6)); ir = lfilter(*butter(1, 5000 / (SR / 2)), ir)
    w = fftconvolve(y, ir); w = w / (np.max(np.abs(w)) + 1e-9) * np.max(np.abs(y)) * wet; w[:len(y)] += y
    return w


def wail(f, d, up=1.5):  # 小鬼的“呜～”，滑稽不吓人
    n = T(d); c = f * (1 + (up - 1) * np.sin(np.pi * n / d)) * (1 + .03 * np.sin(2 * np.pi * 6.5 * n)); ph = 2 * np.pi * np.cumsum(c) / SR
    return (np.sin(ph) + .35 * np.sin(2 * ph) + .12 * np.sin(3 * ph)) * np.sin(np.pi * np.minimum(1, n / d)) ** .5


def save(name, y, gain):
    y = np.concatenate([y, np.zeros(200)]); y = np.tanh(y / np.max(np.abs(y)) * 1.15); y = y / np.max(np.abs(y)) * gain
    f = os.path.join(tempfile.gettempdir(), 'bhoot_sfx.wav'); w = wave.open(f, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y * 32767).astype('<i2').tobytes()); w.close()
    os.makedirs(out, exist_ok=True)
    for ext, c in (('ogg', ['libvorbis', '-q:a', '2']), ('mp3', ['libmp3lame', '-b:a', '56k'])):
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', f, '-c:a', *c, f'{out}/{name}.{ext}'], check=True)


N = [587, 698, 784, 880, 1047, 1175, 1397, 1568]   # D 小调五声，跟背景音乐同调
S = {}
for i, k in enumerate((1, 1.12, .9)):
    n = '' if i == 0 else str(i + 1)
    S['shoot' + n] = (seq((0, tone(620 * k, .07, 240 * k, 'tri', .05)), (0, noise(.035, 900, 7000, .025) * .4)), .24)
    S['hit' + n] = (seq((0, wood(900 * k, .06)), (0, noise(.02, 2000, 9000, .015) * .35)), .24)
    S['pop' + n] = (seq((0, tone(300 * k, .1, 980 * k, r=.09)), (.05, noise(.13, 500, 4500, .1) * .55), (.04, tone(900 * k, .1, 1500 * k, 'tri', .06) * .3)), .46)
    S['xp' + n] = (bell([1568, 1760, 2093][i], .16), .24)
    S['wallhit' + n] = (seq((0, drum(95 * k, .18)), (0, noise(.12, 150, 1800, .09) * .7), (.03, wood(330 * k, .08) * .4)), .55)
S.update({
    'kill_big': (room(seq((0, tone(220, .35, 60, r=.3)), (0, noise(.4, 120, 3500, .32) * .8), (.06, wail(420, .42, .55) * .5), *[(.1 + i * .05, wood(N[4 + i % 4], .08) * .35) for i in range(4)])), .72),
    'crit': (seq((0, bell(1976, .2)), (0, noise(.05, 1500, 9000, .04) * .7), (0, tone(420, .08, 160, 'tri', .07))), .42),
    'levelup': (room(seq(*[(i * .07, seq((0, wood(f, .22)), (0, bell(f * 2, .3) * .3))) for i, f in enumerate([587, 784, 880, 1175, 1568])], (.35, bell(2349, .6) * .4))), .62),
    'card': (seq((0, noise(.09, 1200, 9000, .07) * .6), (.04, wood(880, .12)), (.09, wood(1175, .16))), .45),
    'card_pick': (seq((0, wood(784, .14)), (.06, wood(1175, .18)), (.12, bell(2349, .35) * .6)), .55),
    'reroll': (seq(*[(i * .045, noise(.05, 1500, 8000, .04) * (.5 + i * .06)) for i in range(6)], (.28, wood(1047, .18))), .45),
    'evolve': (room(seq((0, noise(.5, 600, 9000, .6, .4) * .35), (0, tone(220, .5, 880, 'tri', .9, a=.2) * .5), *[(.48 + i * .06, bell(f, .8) * .6) for i, f in enumerate([1175, 1568, 1760, 2349])], (.48, drum(90, .4))), .25), .8),
    'maha': (room(seq((0, tone(73, .9, 147, 'saw', 1.6, a=.5) * .5), (0, noise(.9, 400, 9000, 1.2, .8) * .4), (.9, drum(62, .7) * 1.2), (.9, noise(.9, 80, 5000, .7) * .7), *[(.92 + i * .07, bell(f, 1.1) * .55) for i, f in enumerate([587, 880, 1175, 1397, 1760, 2349])], (.92, sum(tone(f, 1.0, r=1.2, w='tri', vib=.006) for f in (294, 440, 587)) * .35)), .3, .6), .92),
    'freeze': (room(seq((0, noise(.3, 3000, 12000, .25) * .5), *[(i * .035, bell(f, .4) * .5) for i, f in enumerate([3136, 2637, 2093, 3520, 2794])])), .5),
    'shatter': (seq((0, noise(.18, 2500, 14000, .12)), *[(rng.uniform(0, .16), bell(rng.uniform(2400, 5200), .18) * .4) for _ in range(8)]), .5),
    'zap': (seq((0, noise(.22, 1200, 11000, .16) * (np.sin(2 * np.pi * 90 * T(.22)) > -.2)), (0, tone(2400, .16, 300, 'saw', .12) * .5)), .42),
    'thunder': (room(seq((0, noise(.08, 2000, 14000, .06)), (.02, noise(1.0, 50, 900, .8) * 1.0), (.02, tone(80, .7, 38, r=.6) * .8)), .25, .6), .8),
    'fire': (seq((0, noise(.32, 400, 5000, .3, .05)), *[(rng.uniform(.02, .26), noise(.015, 2000, 9000, .012) * .5) for _ in range(6)]), .34),
    'boom': (room(seq((0, tone(150, .45, 42, r=.4)), (0, noise(.5, 70, 3200, .4) * .9), *[(.08 + i * .05, noise(.03, 2000, 9000, .025) * .4) for i in range(5)])), .78),
    'shock': (room(seq((0, drum(72, .5) * 1.2), (.02, noise(.4, 200, 2500, .35, .06) * .5), (.09, drum(110, .25) * .6))), .72),
    'crystal': (seq((0, noise(.12, 400, 5000, .1) * .5), *[(i * .03, bell(1760 + i * 260, .3) * .5) for i in range(6)]), .5),
    'beam': (room(seq((0, tone(110, .9, 220, 'saw', 1.4, a=.05) * .5), (0, noise(.9, 800, 9000, 1.0, .05) * .45), (0, tone(880, .9, 1760, 'tri', 1.0) * .3), (0, drum(60, .5)))), .75),
    'rocket': (seq((0, noise(.4, 1200, 9000, .8, .2) * .5), (0, tone(500, .4, 2100, r=.8, a=.05) * .4), (.4, noise(.25, 500, 8000, .18))), .5),
    'wall_low': (seq(*[(i * .26, seq((0, wood(587, .16)), (0, tone(294, .16, 277, 'tri') * .5))) for i in range(3)]), .5),
    'boss': (room(seq((0, wail(147, 1.3, 1.5) + wail(220, 1.3, 1.45) * .5), (.1, drum(58, .6)), (.55, drum(58, .6)), (.95, drum(70, .5)), (.96, noise(.3, 100, 2000, .25) * .5)), .3, .6), .85),
    'warn': (room(seq(*[(i * .3, seq((0, tone(698, .22, 587, 'tri', .22)), (0, wood(1397, .1) * .4))) for i in range(3)])), .55),
    'quake': (seq((0, drum(50, .5) * 1.3), (0, noise(.6, 50, 1200, .5) * .9), *[(.15 + i * .07, noise(.05, 300, 3000, .04) * .4) for i in range(4)]), .82),
    'spit': (seq((0, tone(260, .1, 700, r=.1)), (.07, tone(900, .06, 400, r=.05) * .6)), .36),
    'pot': (seq((0, noise(.16, 900, 9000, .11)), (0, wood(520, .1)), *[(.03 + i * .04, wood(700 + i * 170, .05) * .4) for i in range(4)]), .5),
    'giggle': (seq(*[(i * .085, wail(f, .1, 1.18)) for i, f in enumerate([880, 988, 880, 784, 932])]), .3),
    'item': (seq((0, wood(1175, .12)), (.05, bell(1760, .3) * .8), (.1, bell(2349, .4) * .5)), .5),
    'chest': (room(seq((0, tone(180, .16, 320, 'saw', .2) * .35), (.02, noise(.12, 300, 2500, .1) * .4), *[(.18 + i * .055, bell(f, .5) * .6) for i, f in enumerate([1175, 1397, 1760, 2349, 2794])])), .65),
    'josh': (seq((0, tone(220, .4, 660, 'saw', .6, a=.08) * .4), (0, noise(.4, 500, 6000, .5, .15) * .4), (.3, wood(1175, .2)), (.36, wood(1760, .25))), .55),
    'shield': (room(seq((0, bell(587, .7)), (.03, bell(880, .7) * .6), (0, noise(.2, 2000, 9000, .15) * .2))), .5),
    'bomb': (room(seq(*[(i * .05, noise(.045, 700, 10000, .03) * rng.uniform(.6, 1)) for i in range(9)], (.45, tone(120, .7, 34, r=.6)), (.45, noise(.8, 60, 4500, .6)), *[(.55 + i * .06, noise(.03, 2000, 11000, .02) * .55) for i in range(9)])), .95),
    'heal': (room(seq(*[(i * .08, seq((0, tone(f, .35, r=.4, a=.03)), (0, tone(f * 2, .3, r=.3) * .3))) for i, f in enumerate([587, 740, 880])])), .42),
    'revive': (room(seq(*[(i * .09, bell(f, .8) * .7) for i, f in enumerate([587, 880, 1175, 1760])], (.36, drum(80, .4) * .6))), .7),
    'star': (seq((0, bell(1568, .4)), (.05, bell(2349, .5) * .6)), .5),
    'run_win': (room(seq(*[(i * .12, seq((0, wood(f, .3)), (0, bell(f, .8) * .6))) for i, f in enumerate([587, 740, 880, 1175, 1480, 1760])], (0, drum(100, .3)), (.36, drum(100, .3)), (.6, drum(75, .5)), (.6, noise(.5, 3000, 12000, .4) * .25))), .8),
    'run_lose': (room(seq(*[(i * .2, tone(f, .42, f * .94, 'tri', .45, vib=.01)) for i, f in enumerate([440, 392, 349, 294])], (.75, wail(294, .55, .6) * .5))), .55),
})
for k, (y, gn) in S.items(): save(k, y, gn)
print('ok', len(S), sorted(S))
