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

# Sadak Rush 音效：全部程序合成，原创。引擎声是一段可循环的锯齿波 + 噪声，游戏里按车速改 rate。
def engine(d=1.0, f=62):
    tt = t(d); ph = 2 * np.pi * f * tt
    saw = sum(np.sin(ph * k) / k for k in range(1, 9)) * .6
    rumble = np.sin(ph * .5) * .5 + np.sign(np.sin(ph * 2)) * .08
    y = (saw + rumble) * (1 + .18 * np.sin(2 * np.pi * 31 * tt)) + noise(d, .3, d * 50) * .1
    return y  # 不加包络，首尾相位对齐便于循环（f × d 是整数）


S = {
    'win': (seq(*[(i * .11, bell(f, .9)) for i, f in enumerate([784, 988, 1175, 1568, 1976])], (0, drum(150, .3) * .5)), .8),
    'lose': (seq(*[(i * .18, tone(f, .5, f * .95, 'tri')) for i, f in enumerate([440, 392, 330, 262])]), .6),
    'star': (seq((0, bell(1568, .4)), (.05, bell(2349, .5) * .6)), .5),
    'engine': (engine(), .45),
    'beep': (seq((0, tone(660, .22, None, 'tri', .2))), .5),
    'go': (seq((0, tone(1320, .5, None, 'tri', .45)), (0, tone(990, .5, None, 'sine', .45) * .5)), .6),
    'crash': (seq((0, noise(.5, .25, .45)), (0, tone(140, .4, 50, 'sine', .35)), *[(.04 + i * .05, noise(.04, .9, .03) * .5) for i in range(5)],
                  *[(.08 + i * .07, bell(2400 + i * 500, .15) * .2) for i in range(3)]), .85),
    'bump': (seq((0, noise(.12, .4, .1)), (0, tone(200, .1, 120, 'sine', .08))), .45),
    'whoosh': (noise(.35, .5, .3) * np.sin(np.linspace(0, np.pi, int(SR * .35))), .4),
    'nitro': (seq((0, noise(.9, .8, .85) * np.linspace(.3, 1, int(SR * .9)) * .7), (0, tone(300, .9, 900, 'tri', .85) * .4)), .6),
    'ready': (seq((0, bell(1319, .2)), (.06, bell(1760, .3))), .45),
    'shield': (seq((0, tone(900, .3, 1800, 'sine', .25)), (.05, bell(2093, .4) * .6)), .5),
    'horn': (seq((0, tone(415, .45, None, 'tri', .5) + tone(523, .45, None, 'tri', .5) * .8), (.5, tone(415, .3, None, 'tri', .3) + tone(523, .3, None, 'tri', .3) * .8)), .45),
    'overtake': (seq((0, tone(880, .1, 1320, 'tri', .08)), (.05, bell(1760, .25) * .6)), .4),
    'check': (seq(*[(i * .07, bell(f, .4)) for i, f in enumerate([1047, 1319, 1568, 2093])]), .6),
    'tick': (seq((0, tone(1800, .05, None, 'tri', .04))), .35),
    'skid': (noise(.4, .95, .35) * (1 + .5 * np.sin(2 * np.pi * 40 * t(.4))), .3),
    # 100 关版新增
    'pickup': (seq((0, bell(1568, .18)), (.05, bell(2093, .2)), (.1, bell(2637, .3) * .7)), .45),
    'boom': (seq((0, noise(.6, .35, .5)), (0, tone(110, .5, 40, 'sine', .45)), *[(.05 + i * .04, noise(.03, .95, .02) * .6) for i in range(8)]), .8),
    'zap': (seq((0, noise(.35, .98, .3) * (1 + np.sign(np.sin(2 * np.pi * 60 * t(.35))))), (0, tone(2400, .3, 600, 'tri', .25) * .4)), .6),
    'splash': (seq((0, noise(.6, .3, .55)), *[(.05 + i * .06, tone(900 + i * 300, .08, 400, 'sine', .07) * .4) for i in range(5)]), .55),
    'boss': (seq((0, tone(110, .7, 98, 'tri', .7) + tone(165, .7, 147, 'tri', .7) * .7), (0, drum(70, .5))), .7),
    'warn': (seq(*[(i * .14, tone(1200, .09, None, 'tri', .08)) for i in range(3)]), .45),
    'bleat': (seq((0, tone(520, .45, 480, 'tri', .4) * (1 + .6 * np.sin(2 * np.pi * 18 * t(.45))))), .35),
    'ram': (seq((0, noise(1.0, .7, .9) * .6), (0, tone(200, 1.0, 600, 'tri', .9) * .5), (0, tone(300, 1.0, 900, 'tri', .9) * .3)), .6),
}
for k, (y, g) in S.items():
    save(k, y, g)
print('ok', len(S))
