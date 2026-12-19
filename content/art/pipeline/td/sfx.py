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

def zap(d):
    tt = t(d); y = np.sign(np.sin(2 * np.pi * (900 + 600 * rng.standard_normal(len(tt)).cumsum() / len(tt) * 0) * tt)) * .4 + noise(d, .9, d) * .8
    return y * env(len(tt), .002, d)
def drum(f, d):
    return seq((0, tone(f, d, f * .6, 'sine', d)), (0, noise(.04, .6, .03) * .5))
def merge_sfx():
    return seq((0, noise(.18, .25, .16) * .5), *[(.04 + i * .05, bell(f, .5) * (1 - i * .12)) for i, f in enumerate([784, 1047, 1319, 1568, 2093])])

common = {
    'merge': (merge_sfx(), .75),
    'merge_big': (seq((0, noise(.3, .2, .28) * .6), (0, tone(180, .5, 90, 'sine', .4) * .7), *[(.05 + i * .06, bell(f, .8)) for i, f in enumerate([523, 784, 1047, 1319, 1568, 2093, 2637])]), .8),
    'die': (seq((0, tone(500, .08, 900, 'tri', .07)), (.02, noise(.06, .5, .05) * .4)), .45),
    'leak': (seq((0, tone(140, .25, 70, 'sine', .2)), (0, noise(.15, .15, .12) * .6)), .8),
    'wave': (seq((0, tone(392, .25, None, 'tri', .3)), (.22, tone(523, .45, None, 'tri', .5)), (0, drum(110, .3) * .6), (.22, drum(110, .3) * .6)), .6),
    'boss': (seq((0, tone(90, .9, 60, 'tri', .8)), (0, noise(.9, .05, .8) * .7)), .85),
    'win': (seq(*[(i * .11, bell(f, .9)) for i, f in enumerate([784, 988, 1175, 1568, 1976])], (0, drum(150, .3) * .5)), .8),
    'lose': (seq(*[(i * .18, tone(f, .5, f * .95, 'tri')) for i, f in enumerate([440, 392, 330, 262])]), .6),
    'coin': (seq((0, bell(1568, .25)), (.06, bell(2093, .3))), .45),
}
if which == 'qila':
    common.update({
        'summon': (seq((0, tone(300, .18, 700, 'tri', .16)), (.1, bell(1175, .35))), .6),
        'arrow': (seq((0, noise(.09, .7, .08) * .6), (0, tone(900, .06, 500, 'tri', .05) * .5)), .35),
        'cannon': (seq((0, noise(.35, .08, .3)), (0, tone(120, .3, 50, 'sine', .25))), .7),
        'frost': (seq(*[(i * .03, bell(f, .25)) for i, f in enumerate([2349, 2794, 3136])]), .35),
        'bolt': (zap(.22), .4),
        'venom': (seq((0, tone(200, .12, 420, 'sine', .1)), (.06, tone(260, .1, 520, 'sine', .08))), .45),
        'drum': (seq((0, drum(95, .35)), (.12, drum(160, .2) * .7)), .7),
        'stun': (seq((0, tone(80, .4, 50, 'tri', .3)), (0, noise(.3, .1, .25) * .6)), .6),
    })
else:
    common.update({
        'plant': (seq((0, noise(.12, .2, .1) * .6), (.03, tone(330, .12, 520, 'tri', .1) * .6)), .6),
        'pop': (seq((0, tone(600, .07, 300, 'sine', .06)), (0, noise(.03, .6, .02) * .4)), .4),
        'coco': (seq((0, tone(180, .12, 90, 'sine', .1)), (0, noise(.08, .3, .06) * .8)), .65),
        'wind': (noise(.35, .06, .3), .4),
        'puff': (seq((0, noise(.3, .3, .25)), (0, bell(1760, .3) * .2)), .45),
        'water': (seq((0, tone(500, .12, 1100, 'sine', .1)), (.08, tone(700, .1, 1400, 'sine', .08))), .45),
        'chew': (seq(*[(i * .07, noise(.04, .7, .03)) for i in range(3)]), .35),
        'boom': (seq((0, noise(.45, .1, .4)), (0, tone(100, .4, 40, 'sine', .35))), .8),
    })
for k, (y, g) in common.items():
    save(k, y, g)
print('ok', len(common))
