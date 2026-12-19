import numpy as np, wave, os, subprocess, sys
SR = 44100; out = sys.argv[1]; rng = np.random.default_rng(3)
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
# 转砖：木头/陶土的“咔嗒”
save('turn', seq((0, noise(.05, .5, .03) * .8), (0, tone(520, .07, 380, 'tri', .05)), (.035, tone(760, .05, 600, 'tri', .04) * .5)), .7)
# 点不动（钉死）：闷响
save('locked', seq((0, tone(140, .16, 110, 'sine')), (0, noise(.08, .1, .06) * .5)), .6)
# 接通一段：小铃
save('connect', bell(1320, .45), .55)
# 点亮油灯：火柴擦燃 + 暖音
save('ignite', seq((0, noise(.22, .35, .2) * .6), (.04, tone(330, .5, 660, 'sine', .45) * .5), (.06, bell(990, .6) * .5)), .7)
# 全亮：铃声琶音 + 烟花噼啪
arp = [(i * .09, bell(f, .9)) for i, f in enumerate([784, 988, 1175, 1568, 1976])]
crack = [(.5 + rng.uniform(0, .7), noise(.04, .9, .03) * rng.uniform(.3, .8)) for _ in range(18)]
save('all_lit', seq(*arp, *crack), .8)
# 烟花升空 + 爆开
save('firework', seq((0, tone(500, .5, 1600, 'sine', .5) * .25), (0, noise(.5, .08, .5) * .3), (.5, noise(.6, .6, .5)), (.5, tone(90, .5, 50, 'sine'))), .7)
print('ok')
