"""Shaadi Sajao 音效：全部用代码合成（正弦/模态铃声/滤波噪声/拨弦），原创。
印度婚礼的味道：铜铃（ghanti 式非整数泛音）、tabla/dhol 鼓点、shehnai 式簧管音、manjira 小镲、欢呼声。
用法：python3 sfx.py <输出目录>     → <name>.ogg + <name>.mp3（kit 自动按浏览器选）"""
import numpy as np, wave, os, subprocess, sys, tempfile
from scipy import signal
SR = 44100
out = sys.argv[1]
rng = np.random.default_rng(11)


def t(d): return np.arange(int(SR * d)) / SR


def env(n, a=.004, r=None):
    x = np.ones(n); A = max(1, int(SR * a))
    x[:A] = np.linspace(0, 1, A)
    return x * np.exp(-np.arange(n) / (SR * (r or n / SR) / 5))


def tone(f0, d, f1=None, w='sine', r=None, a=.004):
    tt = t(d); f = np.geomspace(f0, f1 or f0, len(tt)); ph = 2 * np.pi * np.cumsum(f) / SR
    y = {'sine': np.sin(ph), 'tri': 2 / np.pi * np.arcsin(np.sin(ph)), 'saw': 2 * ((ph / (2 * np.pi)) % 1) - 1}[w]
    return y * env(len(tt), a, r or d)


def bell(f, d, r=None, bright=1.0):  # 铜铃：非整数泛音
    return sum(a * tone(f * k, d, None, 'sine', (r or d) / (1 + i * .7)) for i, (k, a) in enumerate([(1, 1), (2.76, .5 * bright), (5.4, .28 * bright), (8.93, .12 * bright), (.5, .2)]))


def pluck(f, d, bright=.6):  # Karplus-Strong 拨弦（sitar/santoor 感）
    n = int(SR * d); p = max(2, int(SR / f))
    buf = rng.uniform(-1, 1, p); y = np.zeros(n)
    for i in range(n):
        y[i] = buf[i % p]
        buf[i % p] = .996 * (bright * buf[i % p] + (1 - bright) * buf[(i + 1) % p]) if True else 0
    return y * env(n, .001, d)


def noise(d, lo=200, hi=8000, r=None, a=.002):
    n = rng.standard_normal(int(SR * d))
    b, aa = signal.butter(2, [lo / (SR / 2), min(hi, SR / 2 - 100) / (SR / 2)], 'band')
    y = signal.lfilter(b, aa, n)
    return y / (np.max(np.abs(y)) + 1e-9) * env(len(y), a, r or d)


def add(*a):
    L = max(len(x) for x in a); y = np.zeros(L)
    for x in a: y[:len(x)] += x
    return y


def drum(f, d, bend=.55, click=.4):  # tabla/dhol
    return add(tone(f, d, f * bend, 'sine', d * .8, .001), noise(.03, 1500, 7000, .02) * click)


def tabla_na(f=520, d=.25):  # 高音 tabla 的 "na"：带音高的振铃
    return add(tone(f, d, f * 1.02, 'sine', d, .001) * .8, tone(f * 2.02, d * .6, None, 'sine', d * .5, .001) * .3, noise(.02, 2000, 9000, .015) * .4)


def manjira(d=.6):
    return add(sum(tone(f, d, None, 'sine', d / (1 + i * .3)) * a for i, (f, a) in enumerate([(3150, 1), (4710, .7), (6230, .5), (7900, .3)])), noise(.05, 5000, 12000, .04) * .3)


def shehnai(f, d, vib=5.5):  # 簧管：锯齿 + 共振峰滤波 + 颤音
    tt = t(d); fr = f * (1 + .012 * np.sin(2 * np.pi * vib * tt) * np.clip(tt / .15, 0, 1))
    ph = 2 * np.pi * np.cumsum(fr) / SR
    y = sum(np.sin(k * ph) / k ** .9 for k in range(1, 14))
    b, a = signal.butter(2, [900 / (SR / 2), 3200 / (SR / 2)], 'band')
    y = signal.lfilter(b, a, y) * 2 + .3 * np.sin(ph)
    e = np.minimum(1, tt / .04) * np.minimum(1, (d - tt) / .08)
    return y * e


def cheer(d=1.2):  # 人群欢呼：一串带共振峰的噪声 + 口哨
    y = np.zeros(int(SR * d))
    for k in range(14):
        s = int(rng.uniform(0, d * .4) * SR); L = int(rng.uniform(.4, .8) * SR)
        f = rng.uniform(500, 1400)
        seg = noise(L / SR, f * .7, f * 1.6, L / SR * .8, .06) * rng.uniform(.3, .7)
        y[s:s + len(seg)] += seg[:len(y) - s]
    w = tone(1800, .5, 2600, 'sine', .45, .05) * .25
    y[int(.2 * SR):int(.2 * SR) + len(w)] += w
    return y


def seq(*parts):
    L = max(int(SR * o) + len(p) for o, p in parts); y = np.zeros(L)
    for o, p in parts: s = int(SR * o); y[s:s + len(p)] += p
    return y


def reverb(y, mix=.18, dur=.5):
    ir = rng.standard_normal(int(SR * dur)) * np.exp(-np.arange(int(SR * dur)) / (SR * dur / 6))
    w = signal.fftconvolve(y, ir)[:len(y) + int(SR * dur * .5)]
    w = w / (np.max(np.abs(w)) + 1e-9)
    yy = np.concatenate([y, np.zeros(len(w) - len(y))])
    return yy / (np.max(np.abs(yy)) + 1e-9) * (1 - mix) + w * mix


def save(name, y, gain=.8, rev=.12):
    if rev: y = reverb(y, rev)
    y = y / (np.max(np.abs(y)) + 1e-9) * gain
    fade = min(len(y), int(SR * .01)); y[-fade:] *= np.linspace(1, 0, fade)
    tmp = tempfile.mktemp(suffix='.wav')
    w = wave.open(tmp, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y * 32767).astype(np.int16).tobytes()); w.close()
    os.makedirs(out, exist_ok=True)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', tmp, '-c:a', 'libvorbis', '-q:a', '3', f'{out}/{name}.ogg'], check=True)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', tmp, '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '64k', f'{out}/{name}.mp3'], check=True)
    os.remove(tmp)


C5, D5, E5, G5, A5, C6, D6, E6, G6 = 523.3, 587.3, 659.3, 784, 880, 1046.5, 1174.7, 1318.5, 1568
S = {
    'tap': (tabla_na(880, .09), .35, .05),
    'pick': (seq((0, tone(500, .07, 800, 'sine', .06)), (0, noise(.03, 2000, 6000, .02) * .2)), .35, .05),
    'drop': (seq((0, drum(220, .14, .7, .3))), .45, .05),
    'merge': (seq((0, tone(420, .08, 760, 'sine', .07) * .5), (.04, bell(E6, .5)), (.04, tabla_na(660, .18) * .5)), .75, .15),
    'merge2': (seq((0, tone(440, .08, 820, 'sine', .07) * .5), (.04, bell(G6 * .75, .5)), (.04, tabla_na(700, .18) * .5)), .75, .15),
    'merge3': (seq((0, tone(470, .08, 880, 'sine', .07) * .5), (.04, bell(A5 * 1.5, .5)), (.04, tabla_na(740, .18) * .5)), .75, .15),
    'merge_big': (seq((0, drum(90, .5, .5, .6)), (0, noise(.4, 300, 6000, .35) * .35), *[(.05 + i * .06, bell(f, .9) * .8) for i, f in enumerate([C5, E5, G5, C6, E6, G6])], (.3, manjira(.9) * .4)), .8, .2),
    'spawn': (seq((0, tone(700, .1, 1300, 'sine', .08)), (.05, pluck(C6, .25) * .6)), .4, .1),
    'unwrap': (seq((0, noise(.25, 1500, 9000, .2) * .7), (.08, noise(.15, 2500, 10000, .1) * .5), (.2, bell(G6 * .67, .6))), .6, .12),
    'unlock': (seq((0, tone(2400, .05, None, 'sine', .04)), (.06, tone(1800, .07, None, 'tri', .05) * .6), (.12, bell(E6, .6)), (.18, bell(A5 * 1.5, .6) * .7)), .6, .15),
    'deliver': (seq((0, drum(160, .2)), (.08, tabla_na(620, .2)), *[(.12 + i * .08, bell(f, .7)) for i, f in enumerate([G5, C6, E6])], (.3, manjira(.6) * .4)), .75, .18),
    'coin': (seq((0, tone(1975, .08, None, 'sine', .07)), (.06, bell(2637, .4) * .8)), .68, .1),
    'star': (seq((0, bell(1568, .5)), (.06, bell(2349, .6) * .6), (.06, tone(3000, .3, 4000, 'sine', .3) * .1)), .55, .15),
    'energy': (seq((0, tone(300, .35, 1200, 'tri', .3) * .5), (.1, tone(600, .3, 2000, 'sine', .25) * .4), (.25, bell(C6, .5) * .6)), .55, .15),
    'levelup': (seq(*[(i * .1, shehnai(f, .22 if i < 4 else .7) * (.8 if i < 4 else 1)) for i, f in enumerate([C5, E5, G5, A5, C6])], *[(i * .2, drum(140, .25)) for i in range(4)], (.45, manjira(.8) * .5), (.45, bell(C6 * 2, 1.0) * .5)), .8, .2),
    'decor': (seq(*[(i * .07, bell(f, 1.2) * .9) for i, f in enumerate([G5, C6, E6, G6, C6 * 2])], (0, manjira(1) * .5), (.25, cheer(1.4) * .55), (.05, drum(110, .4) * .7)), .8, .2),
    'chapter': (seq(*[(o, shehnai(f, d)) for o, f, d in [(0, G5, .18), (.17, A5, .18), (.34, C6, .18), (.51, D6, .18), (.68, E6, .32), (1.02, D6, .15), (1.18, E6, .15), (1.34, G6, 1.0)]],
                    *[(k * .17, drum(120 if k % 4 == 0 else 200, .25, .55, .4) * (.9 if k % 4 == 0 else .5)) for k in range(14)],
                    (1.34, manjira(1.2) * .5), (1.34, cheer(1.6) * .45), *[(1.34 + i * .05, bell(f, 1.4) * .4) for i, f in enumerate([C6, E6, G6])]), .55, .22),
    'error': (seq((0, tone(300, .14, 240, 'tri', .12)), (.12, tone(230, .2, 180, 'tri', .18))), .45, .05),
    'swap': (seq((0, noise(.18, 800, 5000, .15) * .5), (0, tone(500, .14, 900, 'sine', .12) * .4), (.1, tone(900, .1, 600, 'sine', .08) * .3)), .4, .08),
    'sell': (seq((0, drum(260, .1, .8, .3) * .6), *[(.03 + i * .05, tone(f, .1, None, 'sine', .09)) for i, f in enumerate([1975, 2349, 2637])]), .5, .1),
    'wand': (seq(*[(i * .035, bell(f, .45) * (.5 + i * .05)) for i, f in enumerate([C6, D6, E6, G6, C6 * 2, D6 * 2, E6 * 2])], (0, noise(.5, 4000, 12000, .45) * .2)), .6, .2),
    'scissors': (seq((0, noise(.05, 3000, 10000, .04)), (.02, tone(3500, .03, None, 'sine', .02) * .5), (.12, noise(.05, 3000, 10000, .04)), (.14, tone(3800, .03, None, 'sine', .02) * .5)), .5, .05),
    'order_new': (seq((0, tabla_na(700, .15)), (.08, pluck(E6 * .5, .3) * .7), (.16, pluck(A5, .4) * .7)), .5, .12),
}
for k, (y, g, rv) in S.items():
    save(k, y, g, rv)
print('sfx', len(S))
