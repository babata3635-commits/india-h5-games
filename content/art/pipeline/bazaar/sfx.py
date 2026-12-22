"""Bazaar Jodi 音效合成（全部原创合成，无采样）。OGG(Vorbis q3) + MP3(64k) 双格式。
用法：python3 sfx.py <输出目录>   例：python3 sfx.py ../../../../games/bazaar/assets/audio

音色思路：拿牌 = 木头/瓷牌的"嗒"；落槽 = 托盘里的闷响；三消 = 西塔尔拨弦 + 铜铃（清脆有满足感）；
连击 combo = 同一个铃声高八度叠加（游戏里按连击数再升半音）；冰 = 玻璃碎；锁 = 铜锁"咔哒"；
金牌 = 一串金币铃；吸铁石 = 上滑的嗡声 + 铃；洗牌 = 布料哗啦；警示 = 两声塔布拉低鼓。"""
import numpy as np, wave, os, subprocess, sys, tempfile

SR = 44100
out = sys.argv[1]
rng = np.random.default_rng(11)


def t(d): return np.arange(int(SR * d)) / SR


def env(n, a=0.003, r=None):
    x = np.ones(n); A = int(SR * a)
    if A: x[:A] = np.linspace(0, 1, A)
    return x * np.exp(-np.arange(n) / (SR * (r or n / SR) / 5))


def tone(f0, d, f1=None, w='sine', r=None, a=0.003):
    tt = t(d); f = np.geomspace(f0, f1 or f0, len(tt)); ph = 2 * np.pi * np.cumsum(f) / SR
    y = {'sine': np.sin(ph), 'tri': 2 / np.pi * np.arcsin(np.sin(ph)), 'saw': 2 * ((ph / (2 * np.pi)) % 1) - 1}[w]
    return y * env(len(tt), a, r or d)


def bell(f, d, r=None):
    return sum(a * tone(f * k, d, None, 'sine', (r or d) / (1 + i * .7)) for i, (k, a) in enumerate([(1, 1), (2.76, .4), (5.4, .2), (8.93, .08)]))


def glass(f, d):
    return sum(a * tone(f * k, d, None, 'sine', d / (1 + i)) for i, (k, a) in enumerate([(1, 1), (2.32, .6), (4.25, .35), (6.8, .2)]))


def noise(d, lp=.2, r=None, hp=0):
    n = rng.standard_normal(int(SR * d)); y = np.zeros_like(n)
    for i in range(1, len(n)): y[i] = y[i - 1] + lp * (n[i] - y[i - 1])
    if hp:
        y = y - np.convolve(y, np.ones(hp) / hp, mode='same')
    return y / (np.max(np.abs(y)) + 1e-9) * env(len(n), r=r or d)


def seq(*parts):
    L = max(int(SR * o) + len(p) for o, p in parts); y = np.zeros(L)
    for o, p in parts: s = int(SR * o); y[s:s + len(p)] += p
    return y


def pluck(f, d, bright=.5):
    """Karplus-Strong 拨弦，加一点"嗡"（西塔尔的 jawari 近似：轻微非线性 + 上泛音）。"""
    N = int(SR / f); buf = rng.uniform(-1, 1, N); n = int(SR * d); y = np.zeros(n)
    for i in range(n):
        y[i] = buf[i % N]
        buf[i % N] = .5 * (buf[i % N] + buf[(i + 1) % N]) * (.996 + bright * .003)
    y = np.tanh(y * 1.6) + .25 * tone(f * 3, d, None, 'sine', d * .5) * np.abs(y).max()
    return y * env(n, .001, d)


def tabla(f, d=.25, bend=1.0):
    return seq((0, tone(f, d, f * bend, 'sine', d * .7)), (0, .3 * tone(f * 2.1, d * .5, None, 'sine', d * .3)), (0, .25 * noise(.02, .7, .015)))


def save(name, y, gain=.85):
    y = y / (np.max(np.abs(y)) + 1e-9) * gain
    fade = min(len(y), int(SR * .01)); y[-fade:] *= np.linspace(1, 0, fade)
    tmp = os.path.join(tempfile.gettempdir(), 'bz_sfx.wav')
    w = wave.open(tmp, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y * 32767).astype(np.int16).tobytes()); w.close()
    os.makedirs(out, exist_ok=True)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', tmp, '-c:a', 'libvorbis', '-q:a', '3', f'{out}/{name}.ogg'], check=True)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', tmp, '-c:a', 'libmp3lame', '-b:a', '64k', f'{out}/{name}.mp3'], check=True)


def tok(f):
    """瓷牌被拿起的清脆"嗒"：短促的高频敲击 + 木质共鸣。"""
    return seq((0, noise(.025, .8, .012) * .6), (0, tone(f, .09, f * .92, 'sine', .05)), (0, tone(f * 2.7, .05, None, 'sine', .025) * .35))


SOUNDS = {
    'tap_0': (tok(1250), .45),
    'tap_1': (tok(1400), .45),
    'tap_2': (tok(1120), .45),
    'slot': (seq((0, tone(300, .16, 210, 'sine', .1)), (0, noise(.05, .35, .04) * .5), (.01, tone(900, .05, None, 'tri', .03) * .3)), .55),
    'match': (seq((0, pluck(523, .7)), (.05, pluck(659, .7) * .8), (.1, pluck(784, .8) * .8), (.12, bell(1568, .9) * .5),
                  (.0, noise(.12, .9, .08) * .15)), .75),
    'combo': (seq((0, bell(1047, .6)), (.06, bell(1319, .6) * .8), (.12, bell(2093, .8) * .7), (0, pluck(1047, .4) * .5)), .6),
    'ice': (seq((0, noise(.2, .95, .14)), *[(i * .022, glass(2400 + i * 450, .14) * .5) for i in range(5)]), .55),
    'unlock': (seq((0, noise(.03, .9, .02)), (0, tone(1800, .05, None, 'tri', .03) * .6), (.07, noise(.03, .9, .02)), (.07, tone(2400, .08, None, 'tri', .05) * .6),
                   (.12, bell(1760, .5) * .5)), .55),
    'reveal': (seq((0, noise(.22, .25, .2) * np.linspace(.2, 1, int(SR * .22)) ** 2), (.16, bell(1319, .4) * .5)), .45),
    'gold': (seq(*[(i * .045, bell(f, .6) * (1 - i * .08)) for i, f in enumerate([1568, 1976, 2349, 2637, 3136])]), .6),
    'magnet': (seq((0, tone(220, .35, 880, 'saw', .35) * .25), (0, tone(440, .35, 1760, 'sine', .35) * .5), (.3, bell(1760, .6) * .6)), .55),
    'shuffle': (seq(*[(i * .05, noise(.07, .5, .05) * (.6 + .4 * (i % 2))) for i in range(7)], (.35, tone(600, .12, 900, 'tri', .1) * .3)), .5),
    'out': (seq((0, tone(500, .22, 1400, 'tri', .2) * .5), (0, noise(.2, .4, .18) * .3), (.18, tabla(180, .2)), (.22, bell(1319, .4) * .4)), .55),
    'undo': (seq((0, tone(1200, .18, 500, 'tri', .16) * .6), (.04, noise(.1, .3, .08) * .3), (.14, tok(1000))), .45),
    'warn': (seq((0, tabla(110, .3, .7)), (.18, tabla(110, .3, .7)), (0, tone(330, .12, None, 'tri', .1) * .25), (.18, tone(330, .12, None, 'tri', .1) * .25)), .7),
    'win': (seq(*[(i * .1, pluck(f, .9) * .8) for i, f in enumerate([523, 659, 784, 1047])], *[(.42 + i * .07, bell(f, 1.2) * .6) for i, f in enumerate([1047, 1319, 1568, 2093])],
                (0, tabla(150, .3) * .6), (.3, tabla(150, .3) * .6), (.45, tabla(220, .25) * .6)), .8),
    'lose': (seq(*[(i * .2, pluck(f, .7) * .8) for i, f in enumerate([392, 349, 311, 262])], (.8, tabla(90, .6, .6) * .6)), .6),
    'star': (seq((0, bell(1568, .5)), (.05, bell(2349, .6) * .6), (0, tabla(200, .15) * .4)), .55),
    'coin': (seq((0, bell(2093, .25)), (.05, bell(2637, .35) * .8)), .45),
}

if __name__ == '__main__':
    for k, (y, g) in SOUNDS.items():
        save(k, y, g)
    print('ok', len(SOUNDS), 'sounds →', out)
