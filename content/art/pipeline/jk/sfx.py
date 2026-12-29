import numpy as np, wave, os, subprocess, sys
SR = 44100; out = sys.argv[1]; which = sys.argv[2]; rng = np.random.default_rng(5)
def t(d): return np.arange(int(SR * d)) / SR
def env(n, a=0.004, r=None):
    x = np.ones(n); A = int(SR * a)
    if A: x[:A] = np.linspace(0, 1, A)
    return x * np.exp(-np.arange(n) / (SR * (r or n / SR) / 5))
def tone(f0, d, f1=None, w='sine', r=None):
    tt = t(d); f = np.linspace(f0, f1 or f0, len(tt)); ph = 2 * np.pi * np.cumsum(f) / SR
    y = {'sine': np.sin(ph), 'tri': 2 / np.pi * np.arcsin(np.sin(ph))}[w]
    return y * env(len(tt), r=r or d)
def bell(f, d, r=None):
    return sum(a * tone(f * k, d, None, 'sine', (r or d) / (1 + i * .6)) for i, (k, a) in enumerate([(1, 1), (2.76, .45), (5.4, .25), (8.9, .1)]))
def glass(f, d):  # 玻璃弹珠的清脆碰撞：高频非整数泛音、极短
    return sum(a * tone(f * k, d, None, 'sine', d / (1 + i)) for i, (k, a) in enumerate([(1, 1), (2.32, .6), (4.25, .35), (6.8, .2)]))
def noise(d, lp=.2, r=None):
    n = rng.standard_normal(int(SR * d)); y = np.zeros_like(n)
    for i in range(1, len(n)): y[i] = y[i - 1] + lp * (n[i] - y[i - 1])
    return y / np.max(np.abs(y)) * env(len(n), r=r or d)
def seq(*parts):
    L = max(int(SR * o) + len(p) for o, p in parts); y = np.zeros(L)
    for o, p in parts: s = int(SR * o); y[s:s + len(p)] += p
    return y
def save(name, y, gain=.85):
    y = y / np.max(np.abs(y)) * gain
    w = wave.open('/tmp/d.wav', 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y * 32767).astype(np.int16).tobytes()); w.close()
    os.makedirs(out, exist_ok=True)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', '/tmp/d.wav', '-c:a', 'libvorbis', '-q:a', '3', f'{out}/{name}.ogg'], check=True)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', '/tmp/d.wav', '-c:a', 'libmp3lame', '-b:a', '64k', f'{out}/{name}.mp3'], check=True)
def drum(f, d):
    return seq((0, tone(f, d, f * .6, 'sine', d)), (0, noise(.04, .6, .03) * .5))

common = {
    'win': (seq(*[(i * .11, bell(f, .9)) for i, f in enumerate([784, 988, 1175, 1568, 1976])], (0, drum(150, .3) * .5)), .8),
    'lose': (seq(*[(i * .18, tone(f, .5, f * .95, 'tri')) for i, f in enumerate([440, 392, 330, 262])]), .6),
    'star': (seq((0, bell(1568, .4)), (.05, bell(2349, .5) * .6)), .5),
}
# 100 关改版：小怪和 Boss（两款共用）
common.update({
    'block': (seq((0, glass(1300, .16)), (0, glass(870, .2) * .7)), .5),
    'gulp': (seq((0, tone(300, .12, 110, 'sine', .1)), (.09, tone(190, .1, 80, 'sine', .09))), .6),
    'roar': (seq((0, tone(150, .7, 62, 'tri', .6)), (0, tone(97, .7, 48, 'tri', .6) * .8), (0, noise(.6, .12, .5) * .5)), .8),
    'bosshit': (seq((0, drum(140, .16)), (0, noise(.08, .4, .06) * .6)), .5),
    'bossdie': (seq(*[(i * .11, noise(.4, .1, .3) * (1 + i * .15)) for i in range(6)], (.7, drum(80, .7) * 1.4), *[(.8 + i * .08, bell(f, .8) * .5) for i, f in enumerate([784, 988, 1175, 1568])]), .85),
    'item': (seq((0, bell(1319, .3)), (.06, bell(1976, .4))), .45),
    'use': (seq((0, noise(.22, .5, .2) * np.linspace(.2, 1, int(SR * .22)) * .5), (.05, tone(420, .3, 1300, 'tri', .28))), .5),
    'alarm': (seq(*[(i * .07, bell(2093 if i % 2 else 1760, .1)) for i in range(8)]), .5),
    'squeak': (seq((0, tone(1500, .07, 2300, 'sine', .06)), (.08, tone(1900, .08, 1300, 'sine', .07))), .35),
})
if which == 'jod':
    common.update({
        'slide': (noise(.12, .12, .1) * np.linspace(.3, 1, int(SR * .12)), .3),
        'merge': (seq((0, tone(420, .1, 700, 'sine', .08) * .6), (.03, bell(880, .35))), .55),
        'merge_big': (seq((0, noise(.3, .2, .28) * .5), (0, tone(180, .5, 90, 'sine', .4) * .6), *[(.04 + i * .06, bell(f, .8)) for i, f in enumerate([523, 784, 1047, 1319, 1568, 2093])]), .8),
        'spawn': (seq((0, tone(900, .06, 1300, 'sine', .05))), .25),
        'ice': (seq((0, noise(.18, .9, .12)), *[(i * .025, glass(2600 + i * 400, .12) * .5) for i in range(4)]), .55),
        'wild': (seq(*[(i * .05, bell(f, .5)) for i, f in enumerate([1047, 1319, 1568, 2093, 2637])]), .55),
        'stuck': (seq((0, tone(220, .4, 160, 'tri', .35)), (.12, tone(180, .4, 120, 'tri', .35))), .6),
        'goal': (seq((0, bell(1175, .4)), (.08, bell(1568, .5))), .6),
    })
else:
    common.update({
        'shoot': (seq((0, noise(.08, .7, .06) * .6), (0, tone(400, .07, 900, 'tri', .06) * .5)), .35),
        'hit': (glass(1900, .07), .35),
        'break': (seq((0, noise(.12, .5, .1)), (0, tone(700, .1, 300, 'tri', .08) * .5)), .5),
        'boom': (seq((0, noise(.5, .08, .45)), (0, tone(110, .45, 40, 'sine', .4))), .85),
        'zap': (seq((0, noise(.25, .95, .22) * .8), (0, tone(1200, .2, 300, 'tri', .18) * .5)), .5),
        'plus': (seq((0, glass(2400, .15)), (.06, glass(3200, .2))), .5),
        'land': (glass(2800, .05), .2),
        'drop': (seq((0, tone(160, .25, 90, 'sine', .2)), (0, noise(.08, .3, .06) * .5)), .6),
        'danger': (seq((0, tone(660, .12, None, 'tri', .1)), (.16, tone(660, .12, None, 'tri', .1))), .45),
    })
for k, (y, g) in common.items():
    save(k, y, g)
print('ok', len(common))
