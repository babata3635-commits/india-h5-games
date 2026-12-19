import numpy as np, wave, os, subprocess, sys
SR = 44100; out = sys.argv[1]; which = sys.argv[2]; rng = np.random.default_rng(3)
def t(d): return np.arange(int(SR * d)) / SR
def env(n, a=0.004, r=None):
    x = np.ones(n); A = int(SR * a)
    if A: x[:A] = np.linspace(0, 1, A)
    return x * np.exp(-np.arange(n) / (SR * (r or n / SR) / 5))
def tone(f0, d, f1=None, w='sine', r=None):
    tt = t(d); f = np.linspace(f0, f1 or f0, len(tt)); ph = 2 * np.pi * np.cumsum(f) / SR
    y = {'sine': np.sin(ph), 'tri': 2 / np.pi * np.arcsin(np.sin(ph))}[w]
    return y * env(len(tt), r=r or d)
def bell(f, d, r=None):  # 黄铜铃：非整数泛音
    return sum(a * tone(f * k, d, None, 'sine', (r or d) / (1 + i * .6)) for i, (k, a) in enumerate([(1, 1), (2.76, .45), (5.4, .25), (8.9, .1)]))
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

if which == 'blocks':
    save('place', seq((0, tone(220, .09, 150, 'sine', .08)), (0, noise(.05, .5, .04) * .5), (.02, tone(660, .06, 520, 'tri', .05) * .4)), .75)
    save('pick', tone(700, .06, 900, 'tri', .05), .5)
    save('clear', seq(*[(i * .045, bell(f, .45) * (1 - i * .1)) for i, f in enumerate([880, 1109, 1319, 1760])], (0, noise(.4, .7, .35) * .25)), .7)
    save('combo', seq(*[(i * .06, bell(f, .6)) for i, f in enumerate([1047, 1319, 1568, 2093, 2637])]), .7)
    save('perfect', seq(*[(i * .08, bell(f, 1.0)) for i, f in enumerate([784, 988, 1175, 1568, 1976, 2349])]), .8)
    save('gameover', seq(*[(i * .16, tone(f, .45, f * .96, 'tri')) for i, f in enumerate([523, 466, 392, 311])]), .6)
else:
    save('pick', seq((0, bell(2093, .25)), (0, noise(.03, .8, .02) * .3)), .45)
    save('pour', seq((0, noise(.45, .12, .4) * .8), (0, tone(300, .45, 520, 'sine', .4) * .15)), .6)
    save('done', seq(*[(i * .07, bell(f, .7)) for i, f in enumerate([1175, 1568, 2093])], (0, noise(.3, .6, .25) * .3)), .7)
    save('bad', seq((0, tone(260, .1, 200, 'tri')), (.1, tone(220, .14, 180, 'tri'))), .5)
print('ok')
