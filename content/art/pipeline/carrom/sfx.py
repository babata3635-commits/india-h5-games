"""Carrom Adda 音效（程序合成，原创）。用法：python3 sfx.py <输出目录>"""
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

def wood(f, d=.06):  # 木子相碰
    return seq((0, tone(f, d, f * .8, 'tri', d) * .8), (0, noise(.02, .7, .015) * .4))
def clack(f):  # 子碰子：短促清脆的“嗒”
    return seq((0, tone(f, .05, f * .7, 'tri', .04)), (0, tone(f * 2.7, .03, None, 'sine', .02) * .4), (0, noise(.012, .8, .01) * .6))
S = {
    'win': (seq(*[(i * .11, bell(f, .9)) for i, f in enumerate([784, 988, 1175, 1568, 1976])], (0, drum(150, .3) * .5)), .8),
    'lose': (seq(*[(i * .18, tone(f, .5, f * .95, 'tri')) for i, f in enumerate([440, 392, 330, 262])]), .6),
    'hit': (clack(1500), .7),
    'hit2': (clack(1150), .7),
    'strike': (seq((0, clack(900)), (0, noise(.05, .35, .04) * .5)), .8),
    'cushion': (seq((0, tone(180, .12, 120, 'sine', .1)), (0, noise(.05, .2, .04) * .5)), .7),
    'pocket': (seq((0, wood(420, .08)), (.05, tone(240, .18, 160, 'sine', .15) * .8), (.12, noise(.12, .12, .1) * .4)), .75),
    'queen': (seq((0, bell(1319, .5)), (.08, bell(1760, .5)), (.16, bell(2637, .7))), .6),
    'cover': (seq(*[(i * .06, bell(f, .6)) for i, f in enumerate([1047, 1319, 1568, 2093])]), .6),
    'foul': (seq((0, tone(220, .25, 200, 'tri')), (.12, tone(180, .35, 150, 'tri'))), .6),
    'turn': (seq((0, bell(1568, .25) * .6), (.08, bell(2349, .3) * .4)), .35),
    'slide': (wood(1300, .025), .25),
    'aim': (tone(900, .05, 1300, 'sine', .04), .25),
    'shield': (seq((0, tone(600, .4, 1400, 'sine', .35) * .5), *[(i * .05, bell(f, .4) * .4) for i, f in enumerate([1319, 1760, 2349])]), .5),
    'rewind': (seq(*[(i * .04, tone(f, .08, None, 'tri', .06)) for i, f in enumerate([1400, 1200, 1000, 800, 650])]), .45),
}
for k, (y, g) in S.items():
    save(k, y, g)
print('ok', len(S))
