"""Goti Raja 音效（程序合成，原创）。用法：python3 sfx.py <输出目录>"""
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

def wood(f, d=.06):  # 木头棋子落格
    return seq((0, tone(f, d, f * .8, 'tri', d) * .8), (0, noise(.02, .7, .015) * .4))
def rattle(n=7):  # 骰子在手里摇 + 落桌
    parts = [(i * .045 + rng.uniform(0, .015), wood(rng.uniform(900, 1500), .035) * rng.uniform(.4, .8)) for i in range(n)]
    parts += [(n * .045 + .03, wood(520, .09)), (n * .045 + .12, wood(640, .05) * .5)]
    return seq(*parts)
S = {
    'win': (seq(*[(i * .11, bell(f, .9)) for i, f in enumerate([784, 988, 1175, 1568, 1976])], (0, drum(150, .3) * .5)), .8),
    'lose': (seq(*[(i * .18, tone(f, .5, f * .95, 'tri')) for i, f in enumerate([440, 392, 330, 262])]), .6),
    'roll': (rattle(), .6),
    'hop': (wood(760, .05), .35),
    'six': (seq((0, bell(1175, .35)), (.07, bell(1568, .35)), (.14, bell(2093, .5))), .55),
    'capture': (seq((0, noise(.25, .25, .2) * .7), (0, tone(300, .3, 90, 'sine', .25)), (.05, wood(400, .1))), .8),
    'captured': (seq(*[(i * .09, tone(f, .25, f * .9, 'tri')) for i, f in enumerate([523, 440, 349])]), .5),
    'home': (seq(*[(i * .06, bell(f, .6)) for i, f in enumerate([1047, 1319, 1568, 2093])]), .6),
    'exit': (seq((0, tone(500, .12, 900, 'sine', .1) * .7), (.04, wood(900, .06))), .5),
    'turn': (seq((0, bell(1568, .25) * .6), (.08, bell(2349, .3) * .4)), .35),
    'shield': (seq((0, tone(600, .4, 1400, 'sine', .35) * .5), *[(i * .05, bell(f, .4) * .4) for i, f in enumerate([1319, 1760, 2349])]), .5),
    'block': (seq((0, wood(300, .1)), (.06, wood(260, .1))), .5),
    'tick': (wood(1200, .03), .3),
}
for k, (y, g) in S.items():
    save(k, y, g)
print('ok', len(S))
