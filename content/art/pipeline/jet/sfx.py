import numpy as np, wave, os, subprocess, sys
SR = 44100; out = sys.argv[1]; rng = np.random.default_rng(5)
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

# Jugaad Jet 音效：全部程序合成，原创。
S = {
    'win': (seq(*[(i * .11, bell(f, .9)) for i, f in enumerate([784, 988, 1175, 1568, 1976])], (0, drum(150, .3) * .5)), .8),
    'lose': (seq(*[(i * .18, tone(f, .5, f * .95, 'tri')) for i, f in enumerate([440, 392, 330, 262])]), .6),
    'star': (seq((0, bell(1568, .4)), (.05, bell(2349, .5) * .6)), .5),
    # 自动射击：很轻的“噗”，高频率播放不刺耳
    'shoot': (seq((0, noise(.05, .55, .035) * .5), (0, tone(1400, .045, 700, 'tri', .035) * .4)), .22),
    'hit': (seq((0, tone(2200, .03, 1600, 'tri', .025)), (0, noise(.02, .9, .015) * .3)), .2),
    'pop': (seq((0, noise(.16, .35, .13)), (0, tone(520, .14, 160, 'sine', .12) * .7), (.02, tone(1300, .08, 900, 'tri', .06) * .3)), .5),
    'boom': (seq((0, noise(.7, .07, .6)), (0, tone(120, .6, 36, 'sine', .5)), *[(.08 + i * .07, noise(.05, .8, .04) * .4) for i in range(6)]), .9),
    # 大烟花筒：嘶——然后一串噼啪
    'bomb': (seq((0, noise(.45, .9, .45) * np.linspace(.2, 1, int(SR * .45)) * .6), (.42, noise(.8, .1, .7)), (.42, tone(90, .7, 30, 'sine', .6)),
                 *[(.5 + i * .045, noise(.03, .95, .02) * .6) for i in range(14)], *[(.55 + i * .09, bell(1800 + i * 300, .3) * .25) for i in range(5)]), .95),
    'pickup': (seq((0, bell(1319, .18)), (.05, bell(1976, .25) * .7)), .45),
    'gem': (seq((0, bell(2637, .12) * .7), (.03, bell(3136, .15) * .5)), .3),
    'power': (seq(*[(i * .05, tone(f, .12, f * 1.06, 'tri', .1)) for i, f in enumerate([523, 659, 784, 1047, 1319])], (.25, bell(2093, .4) * .5)), .55),
    'hurt': (seq((0, noise(.3, .3, .25)), (0, tone(300, .35, 90, 'tri', .3) * .8)), .75),
    'warn': (seq(*[(i * .32, tone(880, .22, 660, 'tri', .2)) for i in range(3)]), .5),
    'beam': (seq((0, noise(.7, .25, .65) * .6), (0, tone(220, .7, 260, 'tri', .65) * .5), (0, tone(440, .7, 520, 'sine', .65) * .3)), .55),
    'boss': (seq((0, tone(98, 1.2, 92, 'tri', 1.1)), (0, tone(147, 1.2, 139, 'tri', 1.1) * .7), (.6, drum(80, .5)), (0, drum(70, .6))), .8),
    'dash': (seq((0, noise(.25, .7, .22) * np.linspace(.2, 1, int(SR * .25)))), .35),
}
for k, (y, g) in S.items():
    save(k, y, g)
print('ok', len(S))
