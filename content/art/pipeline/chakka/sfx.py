"""Chakka Champs 音效：全部程序合成（numpy），输出 ogg + mp3。用法：python3 sfx.py <out_dir>"""
import numpy as np, wave, os, subprocess, sys
SR = 44100; out = sys.argv[1]; rng = np.random.default_rng(7)
def t(d): return np.arange(int(SR * d)) / SR
def env(n, a=0.002, r=None):
    x = np.ones(n); A = int(SR * a)
    if A: x[:A] = np.linspace(0, 1, A)
    return x * np.exp(-np.arange(n) / (SR * (r or n / SR) / 5))
def tone(f0, d, f1=None, r=None, w='sine'):
    tt = t(d); f = np.linspace(f0, f1 or f0, len(tt)); ph = 2 * np.pi * np.cumsum(f) / SR
    y = np.sin(ph) if w == 'sine' else 2 / np.pi * np.arcsin(np.sin(ph))
    return y * env(len(tt), r=r or d)
def noise(d, lp=.2, r=None, a=0.002):
    n = rng.standard_normal(int(SR * d)); y = np.zeros_like(n)
    for i in range(1, len(n)): y[i] = y[i - 1] + lp * (n[i] - y[i - 1])
    return y / np.max(np.abs(y)) * env(len(n), a=a, r=r or d)
def bp(x, lo, hi):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); X[(f < lo) | (f > hi)] = 0; return np.fft.irfft(X, len(x))
def seq(*parts):
    L = max(int(SR * o) + len(p) for o, p in parts); y = np.zeros(L)
    for o, p in parts: s = int(SR * o); y[s:s + len(p)] += p
    return y
def crowd(d, swell=.3, level=1.0):
    n = rng.standard_normal(int(SR * d))
    y = bp(n, 300, 3000)
    # 许多人声：低频调幅
    am = 1 + .35 * bp(rng.standard_normal(len(y)), 1, 8) / .05
    y = y * np.clip(am, .3, 2)
    e = np.minimum(1, np.arange(len(y)) / (SR * swell)) * np.exp(-np.maximum(0, np.arange(len(y)) - SR * d * .45) / (SR * d * .35))
    return y * e * level
def save(name, y, gain=.85):
    y = y / np.max(np.abs(y)) * gain
    w = wave.open('/tmp/ck.wav', 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y * 32767).astype(np.int16).tobytes()); w.close()
    os.makedirs(out, exist_ok=True)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', '/tmp/ck.wav', '-c:a', 'libvorbis', '-q:a', '3', f'{out}/{name}.ogg'], check=True)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', '/tmp/ck.wav', '-c:a', 'libmp3lame', '-b:a', '64k', f'{out}/{name}.mp3'], check=True)

# 球棒击球：木头的短促“啪” + 共鸣
crack = lambda f, b: seq((0, noise(.05, .9, .03) * 1.2), (0, tone(f, .16, f * .8, .1) * .6), (0, tone(f * 2.3, .08, None, .05) * .3), (0, tone(b, .2, b * .7, .15) * .5))
save('bat_hit', crack(900, 180))
save('bat_perfect', seq((0, crack(1050, 200)), (.02, tone(2200, .25, 2400, .2) * .15)), .9)
save('bat_edge', seq((0, noise(.03, .95, .02)), (0, tone(1400, .06, 1100, .04) * .3)), .6)
save('whoosh', bp(noise(.28, .5, .25, a=.12), 400, 4000), .5)
save('bounce', seq((0, noise(.03, .3, .02)), (0, tone(160, .08, 90, .06) * .8)), .5)
save('pad', seq((0, noise(.05, .2, .04)), (0, tone(120, .1, 80, .08))), .6)
# 三柱门被击倒：木头碰撞 + 横木弹跳
save('wicket', seq((0, crack(700, 140) * .8), (.05, tone(1800, .05) * .3), (.12, tone(1500, .04) * .25), (.2, tone(1300, .04) * .2), (0, crowd(1.2, .15, .25))), .8)
save('catch', seq((0, noise(.04, .15, .03)), (0, tone(200, .08, 120, .05))), .6)
save('crowd_cheer', crowd(2.4, .25), .7)
save('crowd_groan', seq((0, bp(crowd(1.4, .1), 200, 900)), (0, tone(220, 1.2, 150, 1.0) * .02)), .5)
# 4 和 6：欢呼 + 铜管小号短乐句
def fanfare(notes, step=.11, d=.35):
    return seq(*[(i * step, (tone(f, d, None, d, 'tri') + tone(f * 2, d, None, d * .6) * .3)) for i, f in enumerate(notes)])
save('four', seq((0, fanfare([523, 659, 784], .1, .3) * .7), (0, crowd(1.8, .2, .5))), .8)
save('six', seq((0, fanfare([523, 659, 784, 1047, 1319], .09, .45)), (0, crowd(2.6, .15, .8))), .85)
save('hot', seq((0, bp(noise(.7, .6, .6, a=.3), 200, 2500) * .6), *[(i * .07, tone(f, .3, f * 1.02, .25, 'tri') * .4) for i, f in enumerate([392, 523, 659, 784, 1047])]), .8)
save('coin', seq((0, tone(1568, .12, None, .1)), (.07, tone(2093, .25, None, .2))), .5)
save('appeal', seq((0, crowd(1.0, .05, .6)), (0, tone(330, .5, 300, .45, 'tri') * .08)), .6)
print('ok')
