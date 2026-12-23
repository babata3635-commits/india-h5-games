"""[Superseded by music_sf.py (v3, 12-21)] Original procedural background music (v2).

Every note, instrument and drum here is synthesised from scratch (additive / modal synthesis,
filtered noise), so the output is our own original work with no third-party samples.

Each track is a 16-bar seamless loop (A A' B A'') in a raga-flavoured mode, stereo, with a
synthetic hall reverb that wraps around the loop point, then a gentle bus compressor/limiter.

Usage:  python3 content/art/pipeline/music.py <repo_root> [track ...]
Needs numpy, scipy and ffmpeg (libvorbis + libmp3lame).
"""
import os, subprocess, sys, tempfile, wave
import numpy as np
from scipy import signal

SR = 32000
ROOT = sys.argv[1] if len(sys.argv) > 1 else "."
ONLY = set(sys.argv[2:])

MODES = {
    "bhupali": [0, 2, 4, 5, 7, 9, 11],   # major harmony, pentatonic melody
    "yaman": [0, 2, 4, 6, 7, 9, 11],     # lydian
    "khamaj": [0, 2, 4, 5, 7, 9, 10],    # mixolydian
    "kafi": [0, 2, 3, 5, 7, 9, 10],      # dorian
    "asavari": [0, 2, 3, 5, 7, 8, 10],   # natural minor
    "bhairavi": [0, 1, 3, 5, 7, 8, 10],  # phrygian
}
PENTA_MAJ = [0, 1, 2, 4, 5]   # scale-degree indices: Sa Re Ga Pa Dha
PENTA_MIN = [0, 2, 3, 4, 6]   # Sa ga ma Pa ni


def hz(m): return 440.0 * 2 ** ((np.asarray(m, dtype=float) - 69) / 12)


def deg_midi(root, mode, d):
    o, i = divmod(int(d), 7)
    return root + 12 * o + MODES[mode][i]


def tvec(dur): return np.arange(int(max(dur, .01) * SR)) / SR


def env_adsr(n, a, d, s, r, gate):
    """gate = seconds the key is held; release r afterwards. n = total samples."""
    t = np.arange(n) / SR
    e = np.where(t < a, t / max(a, 1e-4), s + (1 - s) * np.exp(-(t - a) / max(d, 1e-4)))
    rel = t > gate
    e[rel] *= np.exp(-(t[rel] - gate) / max(r, 1e-4))
    return e


def phase_of(f, n, glide_from=None, glide_t=.06, vib=0, vib_rate=5.2, vib_delay=.25):
    t = np.arange(n) / SR
    fr = np.full(n, float(f))
    if glide_from is not None:  # meend: slide into the note
        k = np.clip(t / glide_t, 0, 1)
        fr = glide_from * (f / glide_from) ** (1 - (1 - k) ** 2)
    if vib:
        depth = vib * np.clip((t - vib_delay) / .3, 0, 1)
        fr = fr * (1 + depth * np.sin(2 * np.pi * vib_rate * t))
    return 2 * np.pi * np.cumsum(fr) / SR


R = np.random.default_rng(1)


def modal(f, dur, partials, attack=.002, glide_from=None):
    """Struck/plucked tone: list of (ratio, amp, decay_per_s)."""
    n = int(dur * SR); t = np.arange(n) / SR
    ph = phase_of(f, n, glide_from)
    y = np.zeros(n)
    for r, a, dc in partials:
        if f * r > SR * .45: continue
        y += a * np.exp(-t * dc) * np.sin(r * ph + R.uniform(0, 6.28))
    a_n = max(1, int(attack * SR)); y[:a_n] *= np.linspace(0, 1, a_n)
    y[-min(n, 200):] *= np.linspace(1, 0, min(n, 200))
    return y


def santoor(f, dur):
    p = [(1, 1, 2.2), (2.003, .45, 3.5), (3.01, .22, 5), (4.02, .12, 7), (5.03, .06, 9), (6.05, .03, 12)]
    y = modal(f, dur, p) + modal(f * 1.003, dur, p) * .7  # paired strings, slight chorus
    hit = R.normal(0, 1, int(.01 * SR)) * np.linspace(1, 0, int(.01 * SR)) * .15
    y[:len(hit)] += hit
    return y


def sitar(f, dur, glide_from=None):
    p = [(k, (1 / k) ** .7, 1.6 + .9 * k) for k in range(1, 12)]
    y = modal(f, dur, p, glide_from=glide_from)
    return np.tanh(y * 1.8) * .6  # jawari buzz


def harp(f, dur):
    return modal(f, dur, [(1, 1, 3), (2, .3, 5), (3, .12, 8), (4, .05, 11)])


def kalimba(f, dur):
    return modal(f, dur, [(1, 1, 3.5), (5.4, .18, 18), (11.2, .06, 30)])


def marimba(f, dur):
    return modal(f, dur, [(1, 1, 6), (3.93, .25, 20), (9.2, .06, 40)])


def bell(f, dur):
    return modal(f, dur, [(1, 1, 1.6), (2.76, .45, 2.4), (5.4, .25, 3.5), (8.93, .12, 5)])


def epiano(f, dur, gate):
    n = int(dur * SR); t = np.arange(n) / SR
    idx = 1.6 * np.exp(-t * 5)
    y = np.sin(2 * np.pi * f * t + idx * np.sin(2 * np.pi * f * t)) + .12 * np.sin(2 * np.pi * f * 7.1 * t) * np.exp(-t * 18)
    return y * env_adsr(n, .003, 1.2, .25, .25, gate)


def flute(f, dur, gate, glide_from=None):
    n = int(dur * SR); t = np.arange(n) / SR
    ph = phase_of(f, n, glide_from, vib=.006, vib_rate=5.0, vib_delay=.18)
    y = np.sin(ph) + .28 * np.sin(2 * ph + .4) + .08 * np.sin(3 * ph + 1.1)
    e = env_adsr(n, .06, .3, .85, .14, gate)
    b, a = signal.butter(2, [min(f * 1.2, SR * .4) / (SR / 2), min(f * 3.5, SR * .45) / (SR / 2)], "band")
    breath = signal.lfilter(b, a, R.normal(0, 1, n)) * .35
    chiff = np.exp(-t * 40) * .6
    return (y + breath * (e * .5 + chiff)) * e


def reed(f, dur, gate, glide_from=None):
    """Shehnai-like double reed: bright odd-heavy spectrum through a formant."""
    n = int(dur * SR)
    ph = phase_of(f, n, glide_from, vib=.009, vib_rate=5.8, vib_delay=.12)
    y = sum((1 / k) * (1.0 if k % 2 else .55) * np.sin(k * ph) for k in range(1, 14) if f * k < SR * .45)
    b, a = signal.butter(2, [900 / (SR / 2), 3200 / (SR / 2)], "band")
    y = .45 * y + 1.2 * signal.lfilter(b, a, y)
    return np.tanh(y * .9) * env_adsr(n, .04, .3, .8, .1, gate) * .7


def brass(f, dur, gate):
    n = int(dur * SR); t = np.arange(n) / SR
    e = env_adsr(n, .04, .25, .75, .12, gate)
    ph = phase_of(f, n, vib=.004, vib_rate=5.5, vib_delay=.3)
    y = np.zeros(n)
    for k in range(1, 16):
        if f * k > SR * .45: break
        y += (1 / k) * np.sin(k * ph) * np.clip(e * 1.4 - (k - 1) * .08, 0, 1)  # brighter when louder
    return y * e * .8


def strings(freqs, dur):
    n = int(dur * SR)
    y = np.zeros(n)
    for f in freqs:
        for det in (-.006, 0, .007):
            ph = phase_of(f * (1 + det), n, vib=.003, vib_rate=4.6 + det * 100, vib_delay=0) + R.uniform(0, 6)
            for k in range(1, 12):
                if f * k > 5000: break
                y += np.sin(k * ph) / k ** 1.25
    return y * env_adsr(n, .35, 1, .9, .5, dur - .5) / (len(freqs) * 3)


def warm_pad(freqs, dur):
    n = int(dur * SR)
    y = np.zeros(n)
    for f in freqs:
        for det in (-.004, .004):
            ph = phase_of(f * (1 + det), n) + R.uniform(0, 6)
            y += np.sin(ph) + .3 * np.sin(2 * ph) + .1 * np.sin(3 * ph)
    return y * env_adsr(n, .5, 1, .9, .6, dur - .6) / (len(freqs) * 2)


def bass_tone(f, dur, gate, kind="round"):
    n = int(dur * SR); t = np.arange(n) / SR
    ph = phase_of(f, n)
    if kind == "synth":
        y = sum(np.sin(k * ph) / k for k in range(1, 7)) * np.exp(-t * 3) + .5 * np.sin(ph)
        return np.tanh(y * 1.2) * env_adsr(n, .004, .2, .7, .05, gate)
    if kind == "pluck":
        return (np.sin(ph) + .4 * np.sin(2 * ph) * np.exp(-t * 8) + .15 * np.sin(3 * ph) * np.exp(-t * 14)) * np.exp(-t * 2.5) * env_adsr(n, .003, 1, 1, .06, gate)
    return (np.sin(ph) + .25 * np.sin(2 * ph) + .08 * np.sin(3 * ph)) * env_adsr(n, .006, .3, .8, .08, gate)


def tanpura(f, dur):
    p = [(k, 1 / k ** .6, .45 + .08 * k) for k in range(1, 16)]
    y = modal(f, dur, p, attack=.01)
    return np.tanh(y * 1.5) * .5


# ------------------------------------------------------------------ drums (all synthesised)
def _noise(n): return R.normal(0, 1, n)


def bandn(n, lo, hi):
    b, a = signal.butter(2, [lo / (SR / 2), min(hi, SR * .45) / (SR / 2)], "band")
    return signal.lfilter(b, a, _noise(n))


def dhol_bass(v=1):
    t = tvec(.5); f = 58 + 60 * np.exp(-t * 30)
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7) + bandn(len(t), 80, 900) * np.exp(-t * 60) * .5) * v


def dhol_tilli(v=1):
    t = tvec(.15)
    return (bandn(len(t), 1800, 6000) * np.exp(-t * 55) * 1.3 + np.sin(2 * np.pi * 420 * t) * np.exp(-t * 35) * .5) * v


def tabla_na(f, v=1):
    t = tvec(.45)
    y = sum(a * np.sin(2 * np.pi * f * k * t + k) * np.exp(-t * d) for k, a, d in ((1, 1, 9), (2, .6, 11), (3, .35, 14), (4, .2, 17)))
    return (y + bandn(len(t), 2500, 9000) * np.exp(-t * 200) * .8) * v * .7


def tabla_tin(f, v=1):
    t = tvec(.3)
    return (np.sin(2 * np.pi * f * t) * np.exp(-t * 14) + .3 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t * 20)) * v * .6


def tabla_te(v=1):
    t = tvec(.06)
    return bandn(len(t), 900, 5000) * np.exp(-t * 90) * v * .9


def bayan_ge(v=1, bend=True):
    t = tvec(.6); f = 80 + (45 * (1 - np.exp(-t * 6)) if bend else 0)
    return (np.sin(2 * np.pi * np.cumsum(f * np.ones_like(t)) / SR) * np.exp(-t * 5) + bandn(len(t), 60, 400) * np.exp(-t * 40) * .3) * v


def kick(v=1):
    t = tvec(.4); f = 45 + 110 * np.exp(-t * 35)
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 8) + bandn(len(t), 2000, 6000) * np.exp(-t * 300) * .3) * v


def clap(v=1):
    n = int(.25 * SR); t = np.arange(n) / SR; x = bandn(n, 900, 5000)
    env = np.exp(-t * 22)
    for k in (0, .011, .022): env += np.where((t > k) & (t < k + .006), 1.2, 0)
    return x * env * .5 * v


def snare(v=1):
    t = tvec(.25)
    return (bandn(len(t), 1500, 9000) * np.exp(-t * 25) * .8 + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 30)) * v


def shaker(v=1):
    n = int(.09 * SR); t = np.arange(n) / SR
    return bandn(n, 5000, 12000) * np.minimum(t / .015, 1) * np.exp(-t * 45) * v * .5


def ghungroo(v=1):
    y = np.zeros(int(.2 * SR))
    for k in range(4):
        s = int(R.uniform(0, .03) * SR); m = modal(R.uniform(4800, 6400), .15, [(1, 1, 30), (1.47, .5, 40)])
        y[s:s + len(m)] += m[:len(y) - s]
    return y * v * .25


def manjira(v=1):
    return modal(3150, 1.2, [(1, 1, 4), (1.34, .7, 5), (1.83, .5, 6), (2.41, .3, 8)]) * v * .25


def nagara(v=1):
    t = tvec(1.0); f = 42 + 25 * np.exp(-t * 12)
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 3.5) + bandn(len(t), 100, 1200) * np.exp(-t * 25) * .5) * v


def tom(f=110, v=1):
    t = tvec(.4); fr = f * (1 + .5 * np.exp(-t * 30))
    return (np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-t * 9) + bandn(len(t), 300, 3000) * np.exp(-t * 80) * .3) * v


def snap(v=1):
    t = tvec(.08)
    return bandn(len(t), 1800, 7000) * np.exp(-t * 110) * v


# ------------------------------------------------------------------ mixing
class Mix:
    def __init__(self, length):
        self.L = int(length * SR)
        self.dry = np.zeros((2, self.L + SR * 4)); self.send = np.zeros_like(self.dry)

    def put(self, t, x, g=1.0, pan=0.0, rev=.2):
        s = int(t * SR)
        if s < 0: s += self.L
        e = min(len(x), self.dry.shape[1] - s)
        l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        for ch, k in ((0, l), (1, r)):
            self.dry[ch, s:s + e] += x[:e] * g * k * 1.41
            self.send[ch, s:s + e] += x[:e] * g * k * 1.41 * rev

    def render(self, rev_len=2.4, rev_gain=.55):
        def fold(b):
            out = b[:, :self.L].copy(); tail = b[:, self.L:]
            out[:, :tail.shape[1]] += tail  # release tails wrap onto the loop start (seamless)
            return out
        dry, send = fold(self.dry), fold(self.send)
        n = int(rev_len * SR); t = np.arange(n) / SR
        wet = np.zeros_like(dry)
        bl, al = signal.butter(1, 5500 / (SR / 2))
        for ch in (0, 1):
            ir = R.normal(0, 1, n) * np.exp(-t * 6.9 / rev_len)
            ir = signal.lfilter(bl, al, ir)
            ir[: int(.012 * SR)] = 0  # pre-delay
            ir /= np.sqrt(np.sum(ir ** 2))
            x = np.concatenate([send[ch], send[ch]])  # circular so the reverb also wraps the loop
            wet[ch] = signal.fftconvolve(x, ir)[self.L: 2 * self.L]
        return dry + wet * rev_gain


def master(y, target_rms_db=-17.5):
    b, a = signal.butter(2, 32 / (SR / 2), "high")
    y = signal.lfilter(b, a, y, axis=1)
    # gentle glue compressor on the summed signal (2:1 above threshold, ~80 ms smoothing)
    mono = np.sqrt(np.mean(y ** 2, axis=0))
    k = int(.08 * SR); env = np.sqrt(np.convolve(mono ** 2, np.ones(k) / k, mode="same")) + 1e-9
    thr = np.percentile(env, 70)
    gain = np.where(env > thr, (env / thr) ** (-.5), 1.0)
    y = y * gain
    rms = np.sqrt(np.mean(y ** 2))
    y = y * (10 ** (target_rms_db / 20) / rms)
    return np.tanh(y * 1.1) / np.tanh(1.1) * .95  # soft limiter, peaks stay below 0 dBFS


def write(path, y):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = os.path.join(tempfile.gettempdir(), "khelo_music.wav")
    w = wave.open(tmp, "wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((np.clip(y.T, -1, 1) * 32767).astype("<i2").tobytes()); w.close()
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", tmp, "-c:a", "libvorbis", "-q:a", "1", path + ".ogg"], check=True)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", tmp, "-c:a", "libmp3lame", "-b:a", "56k", path + ".mp3"], check=True)


# ------------------------------------------------------------------ composition
RHYTHMS = {  # one bar in 16ths
    "calm": [[8, 8], [4, 4, 8], [6, 2, 8], [4, 12], [12, 4], [8, 4, 4]],
    "mid": [[4, 4, 4, 4], [2, 2, 4, 8], [6, 2, 4, 4], [4, 4, 8], [3, 3, 2, 8], [4, 2, 2, 8], [2, 2, 2, 2, 8]],
    "busy": [[2, 2, 2, 2, 4, 4], [2, 2, 4, 2, 2, 4], [3, 3, 2, 2, 2, 4], [2, 2, 2, 2, 2, 2, 4], [4, 2, 2, 4, 4]],
}


def chord_degs(c): return [c, c + 2, c + 4]


def phrase(rng, chords, mode, mel, feel, start):
    """Two-bar melodic phrase: list of (step16, len16, degree). Strong beats land on chord tones,
    the phrase ends on a chord tone with a long note."""
    out = []; deg = start; pos = 0
    for b, ch in enumerate(chords):
        pool = RHYTHMS[feel]
        ends = [x for x in pool if x[-1] >= 4 * (2 if feel != "busy" else 1)] or pool
        rh = pool[rng.integers(len(pool))] if b == 0 else ends[rng.integers(len(ends))]
        ct = [d % 7 for d in chord_degs(ch)]
        for i, L in enumerate(rh):
            step = rng.choice([-2, -1, -1, 1, 1, 1, 2, 0, -3, 3], p=[.06, .2, .1, .2, .14, .06, .07, .07, .05, .05])
            cand = deg + step
            if (pos % 8 == 0) or (b == len(chords) - 1 and i == len(rh) - 1):
                opts = [d for d in range(-3, 12) if d % 7 in ct and (mel is None or d % 7 in mel)] or [d for d in range(-3, 12) if d % 7 in ct]
                cand = min(opts, key=lambda d: (abs(d - cand), d))
            elif mel is not None and cand % 7 not in mel:
                cand += 1 if step >= 0 else -1
                if cand % 7 not in mel: cand += 1 if step >= 0 else -1
            deg = int(np.clip(cand, 0, 10))
            out.append((pos, L, deg)); pos += L
    return out, deg


def vary(rng, ph, chords, mel, amount=1):
    """Same rhythm, contour nudged; final note re-snapped to the chord."""
    out = []
    for i, (p, L, d) in enumerate(ph):
        if i == len(ph) - 1:
            ct = [x % 7 for x in chord_degs(chords[-1])]
            d2 = d + rng.choice([-2, -1, 1, 2]) * amount
            opts = [x for x in range(0, 11) if x % 7 in ct]
            d = min(opts, key=lambda x: abs(x - d2))
        elif rng.random() < .35 * amount:
            d2 = d + rng.choice([-1, 1])
            if mel is None or d2 % 7 in mel: d = int(np.clip(d2, 0, 10))
        out.append((p, L, d))
    return out


def build(spec):
    bpm = spec["bpm"]; beat = 60 / bpm; s16 = beat / 4; bar = beat * 4
    mode, root = spec["mode"], spec["root"]; mel = spec.get("mel")
    rng = np.random.default_rng(spec["seed"])
    A, B = spec["progA"], spec["progB"]
    chords = A + A + B + A  # 16 bars
    L = 16 * bar; m = Mix(L)
    swing = spec.get("swing", 0)

    def at(barno, step16):
        t = barno * bar + step16 * s16
        if swing and step16 % 2 == 1: t += swing * s16
        return t + rng.normal(0, .003)

    # ---- melody: motif A (2 bars) used 4x with variations, B phrase in bars 8-11
    feel = spec.get("feel", "mid")
    pA, end = phrase(rng, A[:2], mode, mel, feel, spec.get("start", 4))
    pA2, _ = phrase(rng, A[2:], mode, mel, feel, end)
    pB, end = phrase(rng, B[:2], mode, mel, feel, spec.get("startB", 7))
    pB2, _ = phrase(rng, B[2:], mode, mel, feel, end)
    plan = [(0, pA, A[:2]), (2, pA2, A[2:]), (4, vary(rng, pA, A[:2], mel), A[:2]), (6, vary(rng, pA2, A[2:], mel, 2), A[2:]),
            (8, pB, B[:2]), (10, pB2, B[2:]), (12, vary(rng, pA, A[:2], mel), A[:2]), (14, pA2, A[2:])]
    lead, lead_b = spec["lead"], spec.get("leadB", spec["lead"])
    oct_ = spec.get("lead_oct", 12)
    for b0, ph, _ in plan:
        inst = lead_b if 8 <= b0 < 12 else lead
        prev = None
        for p, Ln, d in ph:
            bb, st = b0 + p // 16, p % 16
            midi = deg_midi(root + oct_, mode, d); f = float(hz(midi)); dur = Ln * s16
            t0 = at(bb, st); vel = .85 + .15 * (st % 8 == 0) + rng.normal(0, .04)
            glide = float(hz(prev)) if (prev is not None and abs(prev - midi) <= 4 and rng.random() < .3 and Ln >= 4) else None
            if inst == "flute": x = flute(f, dur + .3, dur, glide); g, rv = .5, .35
            elif inst == "reed": x = reed(f, dur + .25, dur, glide); g, rv = .42, .3
            elif inst == "sitar": x = sitar(f, max(dur + .6, 1.2), glide); g, rv = .5, .25
            elif inst == "santoor": x = santoor(f, max(dur + .8, 1.4)); g, rv = .42, .3
            elif inst == "brass": x = brass(f, dur + .25, dur); g, rv = .42, .25
            elif inst == "epiano": x = epiano(f, dur + .5, dur); g, rv = .45, .25
            elif inst == "kalimba": x = kalimba(f, 1.4); g, rv = .5, .3
            elif inst == "marimba": x = marimba(f, 1.0); g, rv = .55, .2
            elif inst == "bell": x = bell(f, 2.0); g, rv = .3, .4
            else: x = harp(f, max(dur + .6, 1.2)); g, rv = .5, .3
            # kan swar: a quick grace note from above on some long notes
            if Ln >= 6 and rng.random() < spec.get("grace", .25) and inst in ("flute", "reed", "sitar", "santoor"):
                gm = deg_midi(root + oct_, mode, d + 1); gf = float(hz(gm))
                gx = (sitar(gf, .3) if inst == "sitar" else santoor(gf, .3) if inst == "santoor" else flute(gf, .12, .06) if inst == "flute" else reed(gf, .12, .06)) * .7
                m.put(t0 - s16 * .5, gx, g * vel * .8, spec.get("lead_pan", .1), rv)
            m.put(t0, x, g * vel, spec.get("lead_pan", .1), rv)
            prev = midi
        # sparse echo/answer layer in the A2 and A3 sections
        echo = spec.get("echo")
        if echo and b0 in (4, 6, 12) and len(ph) > 2:
            p, Ln, d = ph[-1]
            for j, dd in enumerate((d + 2, d + 1, d)):
                f = float(hz(deg_midi(root + oct_ + 12, mode, dd)))
                x = kalimba(f, 1.2) if echo == "kalimba" else bell(f, 1.8) if echo == "bell" else santoor(f, 1.2)
                m.put(at(b0 + 1, 10 + 2 * j), x, .16, -.45, .45)

    # ---- harmony
    for b, c in enumerate(chords):
        fr = [float(hz(deg_midi(root - 12, mode, d))) for d in chord_degs(c)]
        if spec.get("pad", "pad") == "strings": m.put(at(b, 0) - .05, strings(fr, bar + .6), .2, 0, .4)
        elif spec.get("pad") == "pad": m.put(at(b, 0) - .05, warm_pad(fr, bar + .7), .16, 0, .45)
        if spec.get("drone", True) and b % 2 == 0:
            for k, iv in enumerate((7, 12, 12, 0)):
                m.put(at(b, k * 8), tanpura(float(hz(root - 24 + iv)), 2.6 * beat), .09, -.35 + .2 * k, .3)
        # arpeggio / comping
        arp = spec.get("arp")
        if arp and (b >= 4 or spec.get("arp_from_start")):
            pattern = spec.get("arp_pat", [0, 1, 2, 3, 2, 1, 0, 1])
            step = 16 // len(pattern)
            tones = [deg_midi(root, mode, d) for d in chord_degs(c)] + [deg_midi(root, mode, c + 7)]
            for i, pi in enumerate(pattern):
                if pi < 0: continue
                f = float(hz(tones[pi]))
                x = (santoor(f, 1.0) if arp == "santoor" else kalimba(f, 1.0) if arp == "kalimba" else marimba(f, .8)
                     if arp == "marimba" else harp(f, 1.0) if arp == "harp" else epiano(f, .8, s16 * step))
                m.put(at(b, i * step), x, spec.get("arp_gain", .16) * (1.1 if i % 4 == 0 else .85), -.3 if i % 2 else .3, .35)
        # bass
        bs = spec.get("bass", "root")
        bk = spec.get("bass_kind", "round")
        r0 = deg_midi(root - 24, mode, c); r5 = deg_midi(root - 24, mode, c + 4)
        pat = {"root": [(0, 8, r0), (8, 8, r0)],
               "pulse": [(0, 6, r0), (6, 2, r0), (8, 6, r5), (14, 2, r0)],
               "eighths": [(i * 2, 2, r0 if i % 4 != 3 else r5) for i in range(8)],
               "bhangra": [(0, 3, r0), (3, 3, r0), (6, 2, r5), (8, 3, r0), (11, 3, r5), (14, 2, r0 + 12)],
               "half": [(0, 16, r0)],
               "walk": [(0, 4, r0), (4, 4, r5), (8, 4, r0 + 12), (12, 4, r5)]}[bs]
        for st, Ln, mi in pat:
            m.put(at(b, st), bass_tone(float(hz(mi)), Ln * s16 + .15, Ln * s16 * .9, bk), spec.get("bass_gain", .5), 0, .05)

    # ---- percussion (16-step grid strings, 'x' = accent, 'o' = soft)
    kit = spec.get("perc", {})
    for b in range(16):
        fill = b % 4 == 3
        for name, row in kit.items():
            if isinstance(row, tuple): row = row[1] if fill else row[0]
            for st, ch in enumerate(row):
                if ch == ".": continue
                if b < spec.get("perc_from", 0) and name not in spec.get("perc_intro", ()): continue
                v = (1.0 if ch == "x" else .55) * (1 + rng.normal(0, .06))
                t0 = at(b, st)
                tf = float(hz(root + 12))
                x, g, pan, rv = {
                    "dhol": (dhol_bass, .7, -.05, .12), "tilli": (dhol_tilli, .35, .25, .15),
                    "na": (lambda v: tabla_na(tf, v), .4, .2, .2), "tin": (lambda v: tabla_tin(tf, v), .35, .2, .2),
                    "te": (tabla_te, .3, .15, .1), "ge": (bayan_ge, .55, -.15, .15), "kick": (kick, .75, 0, .05),
                    "clap": (clap, .4, 0, .3), "snare": (snare, .35, 0, .2), "shaker": (shaker, .28, .45, .1),
                    "ghungroo": (ghungroo, .35, -.4, .2), "manjira": (manjira, .3, .5, .3), "nagara": (nagara, .7, -.1, .3),
                    "tom": (lambda v: tom(100, v), .45, -.3, .2), "tomhi": (lambda v: tom(150, v), .4, .3, .2),
                    "snap": (snap, .3, .35, .25),
                }[name]
                m.put(t0, x(v), g * spec.get("perc_gain", 1.45), pan, rv * .7)
    return master(m.render(spec.get("rev", 2.2), spec.get("rev_gain", .5))), L


# Progressions use scale-degree indices of the mode (0 = I/i).
TRACKS = {
    # v2.1: every track grooves — kick/dhol on the beat, claps on 2 & 4, 8th/16th shakers, moving bass lines.
    # Lobby: bright, danceable dholak groove under bansuri and santoor.
    "lobby": dict(out="content/art/music/lobby", bpm=112, root=62, mode="bhupali", mel=PENTA_MAJ, seed=7,
                  progA=[0, 5, 3, 4], progB=[3, 0, 5, 4], lead="flute", leadB="santoor", feel="mid", arp="santoor",
                  arp_pat=[0, 2, 1, 3, 2, 1, 3, 2], arp_gain=.12, arp_from_start=True, bass="pulse", bass_kind="pluck",
                  pad="pad", echo="bell", swing=.1,
                  perc={"kick": "x.....x...x.....", "dhol": "...x.......x..x.", "clap": "....x.......x...",
                        "na": "..o...o...o...o.", "shaker": "o.o.o.o.o.o.o.o.",
                        "tilli": ("................", "..........x.xxxx")}),
    "runner": dict(out="games/runner/assets/audio/music", bpm=136, root=64, mode="khamaj", mel=PENTA_MAJ, seed=11,
                   progA=[0, 6, 3, 0], progB=[3, 4, 0, 4], lead="sitar", leadB="brass", feel="busy", bass="bhangra",
                   bass_kind="pluck", pad="none", arp=None, swing=.12, echo="santoor",
                   perc={"kick": "x...x...x...x...", "dhol": "x..x..x.x..x..x.", "tilli": ("..x.x.....x.x.x.", "..x.x.....x.xxxx"),
                         "shaker": "oooooooooooooooo", "clap": "....x.......x..."}),
    "match3": dict(out="games/match3/assets/audio/music", bpm=120, root=65, mode="bhupali", mel=PENTA_MAJ, seed=23,
                   progA=[0, 4, 5, 3], progB=[3, 4, 2, 5], lead="marimba", leadB="santoor", feel="mid", arp="kalimba",
                   arp_pat=[0, 1, 2, 1, 3, 1, 2, 1], arp_gain=.12, arp_from_start=True, bass="pulse", bass_kind="pluck",
                   pad="pad", drone=False, echo="kalimba", swing=.12,
                   perc={"kick": "x.....x...x.....", "na": "....x.......x...", "te": "..o..o.o..o..o.o",
                         "clap": "....x.......x...", "shaker": "o.o.o.o.o.o.o.o.", "tilli": ("................", "............xxxx")}),
    "cricket": dict(out="games/cricket/assets/audio/music", bpm=128, root=67, mode="bhupali", mel=PENTA_MAJ, seed=31,
                    progA=[0, 4, 5, 3], progB=[3, 0, 4, 4], lead="brass", leadB="sitar", feel="mid", bass="eighths",
                    bass_kind="round", pad="strings", drone=False, echo="bell",
                    perc={"kick": "x...x...x...x...", "dhol": "x.....x.x.......", "clap": "....x.......x...",
                          "tilli": ("......x.......x.", "......x...x.xxxx"), "shaker": "oooooooooooooooo"}),
    "chakka": dict(out="games/chakka/assets/audio/music", bpm=130, root=62, mode="khamaj", mel=PENTA_MAJ, seed=41,
                   progA=[0, 3, 6, 4], progB=[5, 3, 0, 4], lead="brass", leadB="reed", feel="mid", bass="bhangra",
                   bass_kind="synth", pad="strings", drone=False, echo="santoor", swing=.08,
                   perc={"kick": "x...x...x...x...", "dhol": "...x......x..x..", "clap": "....x.......x...",
                         "tilli": ("..x...x...x...x.", "..x...x...xxxxxx"), "shaker": "oooooooooooooooo"}),
    "diya": dict(out="games/diya/assets/audio/music", bpm=100, root=60, mode="yaman", mel=None, seed=53,
                 progA=[0, 1, 4, 0], progB=[5, 1, 3, 4], lead="flute", leadB="bell", feel="mid", arp="harp",
                 arp_pat=[0, 1, 2, 3, 2, 1, 2, 1], arp_gain=.12, arp_from_start=True, bass="pulse", bass_kind="pluck",
                 pad="pad", echo="bell", rev=2.6, rev_gain=.5, grace=.35, swing=.1,
                 perc={"kick": "x.........x.....", "ge": "......o.......o.", "clap": "....x.......x...",
                       "tin": "..o...o...o...o.", "ghungroo": "o...o...o...o...", "shaker": "o.o.o.o.o.o.o.o."}),
    "blocks": dict(out="games/blocks/assets/audio/music", bpm=112, root=63, mode="bhupali", mel=PENTA_MAJ, seed=61,
                   progA=[0, 5, 1, 4], progB=[3, 2, 5, 4], lead="kalimba", leadB="flute", feel="mid", arp="epiano",
                   arp_pat=[0, -1, 1, 2, -1, 1, 3, -1], arp_gain=.12, arp_from_start=True, bass="pulse", bass_kind="round",
                   pad="pad", drone=False, swing=.15, echo="kalimba",
                   perc={"kick": "x.....x...x.....", "clap": "....x.......x...", "shaker": "o.o.o.o.o.o.o.o.",
                         "na": "..o...o...o...o.", "snap": ("................", "..........x.x.x.")}),
    "rang": dict(out="games/rang/assets/audio/music", bpm=104, root=66, mode="bhupali", mel=PENTA_MAJ, seed=71,
                 progA=[0, 3, 5, 4], progB=[5, 3, 0, 4], lead="santoor", leadB="flute", feel="mid", arp="santoor",
                 arp_pat=[0, 1, 2, 3, 2, 3, 1, 2], arp_gain=.11, arp_from_start=True, bass="pulse", bass_kind="pluck",
                 pad="pad", echo="bell", rev=2.4, swing=.1,
                 perc={"kick": "x.....x...x.....", "clap": "....x.......x...", "tin": "..o...o...o...o.",
                       "ghungroo": "o...o...o...o...", "shaker": "o.o.o.o.o.o.o.o."}),
    "qila": dict(out="games/qila/assets/audio/music", bpm=124, root=62, mode="asavari", mel=PENTA_MIN, seed=83,
                 progA=[0, 5, 6, 0], progB=[5, 2, 6, 4], lead="reed", leadB="brass", feel="mid", bass="eighths",
                 bass_kind="round", pad="strings", echo="santoor",
                 perc={"nagara": "x.......x.......", "kick": "x...x...x...x...", "tom": "....x.....x..x..",
                       "tomhi": ("..o.....o...o...", "..o..o..o.oxoxox"), "clap": "....x.......x...",
                       "shaker": "oooooooooooooooo"}),
    # Jugaad Jet: fast, heroic air-battle groove — brass lead over driving bhangra bass and nagara.
    "jet": dict(out="games/jet/assets/audio/music", bpm=136, root=62, mode="khamaj", mel=PENTA_MAJ, seed=131,
                progA=[0, 6, 3, 4], progB=[3, 4, 5, 4], lead="brass", leadB="sitar", feel="busy", bass="bhangra",
                bass_kind="synth", pad="strings", drone=False, echo="santoor", swing=.06,
                perc={"nagara": "x.......x.......", "kick": "x...x...x...x...", "tom": "....x.....x..x..",
                      "tomhi": ("..o.....o...o...", "..o..o..o.oxoxox"), "clap": "....x.......x...",
                      "shaker": "oooooooooooooooo"}),
    # Sadak Rush: open-road highway racing — driving bhangra groove, shehnai-style reed lead, sitar answers.
    "sadak": dict(out="games/sadak/assets/audio/music", bpm=140, root=64, mode="khamaj", mel=PENTA_MAJ, seed=151,
                  progA=[0, 4, 5, 3], progB=[3, 4, 0, 4], lead="reed", leadB="sitar", feel="busy", bass="bhangra",
                  bass_kind="synth", pad="strings", drone=False, echo="santoor", swing=.05,
                  perc={"nagara": "x.......x.......", "kick": "x...x...x...x...", "tom": "....x.....x..x..",
                        "tomhi": ("..o.....o...o...", "..o..o..o.oxoxox"), "clap": "....x.......x...",
                        "shaker": "oooooooooooooooo"}),
    # Carrom Adda: relaxed tea-stall afternoon — santoor + flute over a light tabla groove.
    "carrom": dict(out="games/carrom/assets/audio/music", bpm=96, root=62, mode="yaman", mel=PENTA_MAJ, seed=167,
                   progA=[0, 3, 4, 0], progB=[5, 3, 1, 4], lead="flute", leadB="santoor", feel="mid", arp="santoor",
                   arp_pat=[0, 2, 1, 3, 2, 1, 3, 2], arp_gain=.11, arp_from_start=True, bass="pulse", bass_kind="pluck",
                   pad="pad", echo="bell", swing=.12),
    # Gaon Raste: quiet village morning — bansuri over santoor ripples and a soft tabla walk.
    "gaon": dict(out="games/gaon/assets/audio/music", bpm=92, root=64, mode="bhupali", mel=PENTA_MAJ, seed=181,
                 progA=[0, 5, 3, 4], progB=[5, 3, 0, 4], lead="flute", leadB="santoor", feel="mid", arp="santoor",
                 arp_pat=[0, 2, 1, 3, 2, 1, 3, 2], arp_gain=.1, arp_from_start=True, bass="pulse", bass_kind="pluck",
                 pad="pad", echo="bell", rev=2.6, swing=.12,
                 perc={"kick": "x.......x.......", "na": "....o.......o...", "te": "..o...o...o...o.",
                       "shaker": "o...o...o...o..."}),
    "bagh": dict(out="games/bagh/assets/audio/music", bpm=118, root=64, mode="kafi", mel=PENTA_MIN, seed=97,
                 progA=[0, 3, 0, 6], progB=[2, 3, 6, 4], lead="flute", leadB="marimba", feel="mid", arp="marimba",
                 arp_pat=[0, 2, 1, 2, 3, 2, 1, 2], arp_gain=.12, arp_from_start=True, bass="walk", bass_kind="pluck",
                 pad="pad", echo="kalimba",
                 perc={"kick": "x.....x...x.....", "tom": "x.....x...x.....", "tomhi": ("...o......o..o..", "...o..o...o.oooo"),
                       "shaker": "o.oo.o.oo.oo.o.o", "clap": "....x.......x..."}),
    "hilo": dict(out="games/hilo/assets/audio/music", bpm=116, root=67, mode="bhupali", mel=PENTA_MAJ, seed=101,
                 progA=[0, 4, 5, 3], progB=[0, 3, 4, 4], lead="sitar", leadB="flute", feel="mid", arp="santoor",
                 arp_pat=[0, 2, 1, 3, 0, 2, 1, 3], arp_gain=.11, arp_from_start=True, bass="pulse", bass_kind="pluck",
                 pad="pad", echo="bell", swing=.1,
                 perc={"kick": "x.....x...x.....", "dhol": "...x.......x....", "clap": "....x.......x...",
                       "te": "..o..o..o..o..oo", "shaker": "o.o.o.o.o.o.o.o."}),
    "rally": dict(out="games/rally/assets/audio/music", bpm=140, root=63, mode="kafi", mel=PENTA_MIN, seed=113,
                  progA=[0, 6, 5, 6], progB=[3, 4, 0, 6], lead="reed", leadB="sitar", feel="busy", bass="eighths",
                  bass_kind="synth", pad="none", drone=False, arp="marimba", arp_pat=[0, 1, 2, 1, 0, 1, 2, 3], arp_gain=.1,
                  arp_from_start=True, echo="santoor",
                  perc={"kick": "x...x...x...x...", "dhol": "..x....x..x....x", "clap": "....x.......x...",
                        "tilli": ("x.x.x.x.x.x.x.x.", "x.x.x.x.xxxxxxxx"), "shaker": "oooooooooooooooo"}),
    "mines": dict(out="games/mines/assets/audio/music", bpm=110, root=62, mode="kafi", mel=PENTA_MIN, seed=127,
                  progA=[0, 3, 0, 4], progB=[5, 6, 0, 4], lead="santoor", leadB="flute", feel="mid", arp="kalimba",
                  arp_pat=[0, 2, 1, 2, 0, 2, 1, 3], arp_gain=.12, arp_from_start=True, bass="pulse", bass_kind="pluck",
                  pad="pad", echo="bell", swing=.12,
                  perc={"kick": "x.....x...x.....", "na": "....o.......o...", "te": "..o...o...o.o.o.",
                        "clap": "....x.......x...", "shaker": "o.o.o.o.o.o.o.o."}),
    "drop": dict(out="games/drop/assets/audio/music", bpm=126, root=65, mode="khamaj", mel=PENTA_MAJ, seed=131,
                 progA=[0, 6, 3, 4], progB=[3, 0, 6, 4], lead="brass", leadB="santoor", feel="mid", bass="bhangra",
                 bass_kind="pluck", pad="strings", drone=False, echo="kalimba", swing=.1,
                 perc={"kick": "x...x...x...x...", "dhol": "x..x..x.x..x..x.", "tilli": ("..x.x.....x.x...", "..x.x.....x.xxxx"),
                       "clap": "....x.......x...", "ghungroo": "o...o...o...o...", "shaker": "oooooooooooooooo"}),
    "goti": dict(out="games/goti/assets/audio/music", bpm=108, root=64, mode="bhupali", mel=PENTA_MAJ, seed=139,
                 progA=[0, 5, 3, 4], progB=[3, 4, 5, 0], lead="santoor", leadB="flute", feel="mid", arp="marimba",
                 arp_pat=[0, 2, 1, 3, 0, 2, 1, 2], arp_gain=.1, arp_from_start=True, bass="walk", bass_kind="pluck",
                 pad="pad", echo="bell", swing=.14,
                 perc={"kick": "x.....x...x.....", "dhol": "...x.......x....", "clap": "....x.......x...",
                       "na": "..o...o...o...o.", "shaker": "o.o.o.o.o.o.o.o.", "tilli": ("................", "..........x.x.xx")}),
    # Bazaar Jodi: busy-but-gentle market afternoon — sitar lead answered by santoor, tabla theka (na/tin/ge/te)
    # instead of a kick, light ghungroo + shaker; khamaj mode for the bright, slightly folky colour. Seamless 16-bar loop.
    "bazaar": dict(out="games/bazaar/assets/audio/music", bpm=108, root=62, mode="khamaj", mel=PENTA_MAJ, seed=211,
                   progA=[0, 3, 6, 4], progB=[3, 0, 5, 4], lead="sitar", leadB="santoor", feel="mid", arp="santoor",
                   arp_pat=[0, 2, 1, 3, 2, 1, 3, 2], arp_gain=.1, arp_from_start=True, bass="pulse", bass_kind="pluck",
                   bass_gain=.42, pad="pad", echo="bell", swing=.12, grace=.35, rev=2.3, rev_gain=.45, perc_gain=1.25,
                   perc={"ge": "o.....o...o.....", "na": "..o...o...o...o.", "tin": "....x.......x...",
                         "te": ("..o..o.o..o..o.o", "..o..o.o..ooooxo"), "ghungroo": "o...o...o...o...",
                         "shaker": "o.o.o.o.o.o.o.o."}),
}


if __name__ == "__main__":
    for name, spec in TRACKS.items():
        if ONLY and name not in ONLY: continue
        y, L = build(spec)
        path = os.path.join(ROOT, spec["out"])
        write(path, y)
        print(f"{name:8s} {L:5.1f}s  ogg {os.path.getsize(path + '.ogg') // 1024} KB  mp3 {os.path.getsize(path + '.mp3') // 1024} KB")
