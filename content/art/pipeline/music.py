"""Procedural background music (original). Seamless loops, OGG + MP3.
Usage: python3 music.py <repo_root>
Each track: 16 bars = A (8) + B (8), Bhupali-style major pentatonic melody, dhol/tabla-like percussion."""
import os, subprocess, sys, wave
import numpy as np

SR = 32000
ROOT = sys.argv[1] if len(sys.argv) > 1 else "."
rng = np.random.default_rng(42)
PENTA = [0, 2, 4, 7, 9]  # Sa Re Ga Pa Dha


def hz(midi): return 440.0 * 2 ** ((midi - 69) / 12)


def adsr(n, a=.005, d=.08, s=.6, r=.1, hold=None):
    e = np.zeros(n); A = max(1, int(a * SR)); D = max(1, int(d * SR)); R = max(1, int(r * SR))
    H = n - A - D - R if hold is None else int(hold * SR)
    H = max(0, H)
    e[:A] = np.linspace(0, 1, A)
    e[A:A + D] = np.linspace(1, s, min(D, n - A))[: len(e[A:A + D])]
    e[A + D:A + D + H] = s
    tail = e[A + D + H:A + D + H + R]
    e[A + D + H:A + D + H + len(tail)] = np.linspace(s, 0, R)[: len(tail)]
    return e


def lowpass(x, a):
    y = np.empty_like(x); acc = 0.0
    for i in range(len(x)):
        acc += a * (x[i] - acc); y[i] = acc
    return y


def ks(freq, dur, bright=.5, buzz=0.0):
    """Karplus-Strong pluck; buzz adds a sitar-like jawari rasp."""
    n = int(dur * SR); N = max(2, int(SR / freq))
    buf = rng.uniform(-1, 1, N); buf = lowpass(buf, bright)
    out = np.empty(n); idx = 0; prev = 0.0
    for i in range(n):
        v = buf[idx]; nv = 0.996 * 0.5 * (v + prev); prev = v
        buf[idx] = nv; out[i] = v; idx = (idx + 1) % N
    if buzz:
        out = np.tanh(out * (1 + buzz * 6)) * .7 + out * .3
    return out * np.linspace(1, .6, n)


def mallet(freq, dur):
    t = np.arange(int(dur * SR)) / SR
    return (np.sin(2 * np.pi * freq * t) + .35 * np.sin(2 * np.pi * freq * 4 * t) * np.exp(-t * 30)) * np.exp(-t * 7)


def bass(freq, dur):
    t = np.arange(int(dur * SR)) / SR
    return (np.sin(2 * np.pi * freq * t) + .3 * np.sin(2 * np.pi * freq * 2 * t)) * adsr(len(t), .005, .1, .7, .08)


def brass(freq, dur):
    t = np.arange(int(dur * SR)) / SR
    saw = sum(np.sin(2 * np.pi * freq * k * t * (1 + .002 * np.sin(2 * np.pi * 5 * t))) / k for k in range(1, 7))
    return lowpass(saw * adsr(len(t), .03, .1, .7, .08), .25) * 1.4


def pad(freqs, dur):
    t = np.arange(int(dur * SR)) / SR
    x = sum(np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) + .5 * np.sin(2 * np.pi * f * 1.003 * t) for f in freqs)
    return x * adsr(len(t), .4, .2, .8, .6) / len(freqs)


def dhol_low(dur=.35):
    t = np.arange(int(dur * SR)) / SR
    f = 55 + 70 * np.exp(-t * 25)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9) + rng.normal(0, .3, len(t)) * np.exp(-t * 80)


def tabla_hi(freq=520, dur=.18):
    t = np.arange(int(dur * SR)) / SR
    return (np.sin(2 * np.pi * freq * t) + .5 * np.sin(2 * np.pi * freq * 2.7 * t)) * np.exp(-t * 28) + rng.normal(0, .25, len(t)) * np.exp(-t * 200)


def shaker(dur=.06):
    n = rng.normal(0, 1, int(dur * SR)); n = n - lowpass(n, .4)
    return n * np.exp(-np.arange(len(n)) / SR * 70) * .5


def clap(dur=.15):
    n = rng.normal(0, 1, int(dur * SR)); n = n - lowpass(n, .2)
    env = np.exp(-np.arange(len(n)) / SR * 30); env[:int(.01 * SR)] *= np.tile([1, 0.3], int(.01 * SR))[:int(.01 * SR)]
    return n * env * .6


class Mix:
    def __init__(self, seconds): self.buf = np.zeros(int(seconds * SR) + SR * 3)

    def put(self, t, x, g=1.0):
        s = int(t * SR); self.buf[s:s + len(x)] += x * g

    def loop(self, length):
        n = int(length * SR); out = self.buf[:n].copy(); tail = self.buf[n:]
        out[:len(tail)] += tail[:n]  # fold the release tail onto the start for a seamless loop
        return out


def melody(seed, bars, beats_per_bar=4, density=.7, start_deg=0):
    """Returns list of (beat, length_beats, degree_index). Phrases of 2 bars end on Sa/Pa."""
    r = np.random.default_rng(seed); notes = []; deg = start_deg
    rhythms = [[1, 1, 1, 1], [.5, .5, 1, 2], [1.5, .5, 1, 1], [.5, .5, .5, .5, 2], [2, 1, 1], [1, .5, .5, 2]]
    for b in range(bars):
        rh = rhythms[r.integers(len(rhythms))]; beat = b * beats_per_bar
        for i, L in enumerate(rh):
            last = (b % 2 == 1) and i == len(rh) - 1
            if r.random() < density or last:
                step = r.choice([-2, -1, -1, 1, 1, 2, 0])
                deg = int(np.clip(deg + step, -2, 7))
                if last: deg = 0 if b % 4 == 3 else 3  # cadence on Sa (or Pa mid-phrase)
                notes.append((beat, L, deg))
            beat += L
    return notes


def deg2midi(root, d):
    o, i = divmod(d, 5)
    return root + 12 * o + PENTA[i]


def write(path, y):
    y = y / (np.max(np.abs(y)) + 1e-9) * .8
    os.makedirs(os.path.dirname(path), exist_ok=True)
    w = wave.open("/tmp/m.wav", "wb"); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((y * 32767).astype(np.int16).tobytes()); w.close()
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", "/tmp/m.wav", "-c:a", "libvorbis", "-q:a", "1", path + ".ogg"], check=True)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", "/tmp/m.wav", "-c:a", "libmp3lame", "-b:a", "48k", path + ".mp3"], check=True)


def track(name, bpm, root, lead, perc, seed, path, chords=((0, 4, 7), (9, 12, 16), (5, 9, 12), (7, 11, 14))):
    beat = 60 / bpm; bars = 16; L = bars * 4 * beat; m = Mix(L)
    # harmony: one chord per 2 bars (I – vi – IV – V feel, kept pentatonic-friendly), pad + bass
    for b in range(0, bars, 2):
        ch = chords[(b // 2) % len(chords)]
        m.put(b * 4 * beat, pad([hz(root - 12 + c) for c in ch], 8 * beat), .22)
        for k in range(8):
            if perc != "lobby" or k % 2 == 0:
                m.put((b * 4 + k) * beat, bass(hz(root - 24 + ch[0] + (7 if k % 4 == 2 else 0)), beat * .9), .45)
    # drone (tanpura-like Pa-Sa-Sa-Sa pluck every bar)
    for b in range(bars):
        for k, iv in enumerate((7, 12, 12, 0)):
            m.put((b * 4 + k) * beat, ks(hz(root - 12 + iv), 2.5 * beat, .3, .3), .12)
    # melody: A section, then B = new motif an octave-ish higher with call/response
    A = melody(seed, 8); B = melody(seed + 1, 8, density=.8, start_deg=3)
    for part, off, oct_ in ((A, 0, 12), (B, 8, 12)):
        for bt, ln, d in part:
            f = hz(deg2midi(root + oct_, d)); t0 = (off * 4 + bt) * beat; dur = ln * beat * 1.1
            if lead == "sitar": m.put(t0, ks(f, max(dur, .35), .6, .5), .55)
            elif lead == "mallet": m.put(t0, mallet(f, max(dur, .4)), .5)
            elif lead == "brass": m.put(t0, brass(f, dur), .38)
            else: m.put(t0, ks(f, max(dur, .5), .35), .5)
    # percussion
    for b in range(bars):
        for s in range(16):  # 16th grid
            t0 = (b * 4 + s / 4) * beat
            if perc == "bhangra":  # driving dhol chaal
                if s in (0, 6, 8, 14): m.put(t0, dhol_low(), .7)
                if s in (3, 4, 11, 12): m.put(t0, tabla_hi(600), .35)
                if s % 2 == 0: m.put(t0, shaker(), .25)
            elif perc == "stadium":
                if s in (0, 8, 10): m.put(t0, dhol_low(), .75)
                if s in (4, 12): m.put(t0, clap(), .6)
                if s % 4 == 2: m.put(t0, tabla_hi(700), .25)
                if s % 2 == 1: m.put(t0, shaker(), .18)
            elif perc == "playful":
                if s in (0, 10): m.put(t0, dhol_low(.25), .45)
                if s in (4, 12): m.put(t0, tabla_hi(480), .4)
                if s in (7, 15): m.put(t0, tabla_hi(760, .1), .25)
                if s % 2 == 0: m.put(t0, shaker(.04), .22)
            else:  # lobby: gentle tabla theka
                if s in (0, 12): m.put(t0, dhol_low(.4), .35)
                if s in (4, 6, 10): m.put(t0, tabla_hi(540), .22)
                if s in (8,): m.put(t0, tabla_hi(680, .12), .18)
    y = m.loop(L)
    write(path, y)
    return L


if __name__ == "__main__":
    out = [
        ("lobby", 92, 62, "pluck", "lobby", 7, f"{ROOT}/content/art/music/lobby"),
        ("runner", 132, 64, "sitar", "bhangra", 11, f"{ROOT}/games/runner/assets/audio/music"),
        ("match3", 108, 65, "mallet", "playful", 23, f"{ROOT}/games/match3/assets/audio/music"),
        ("cricket", 120, 67, "brass", "stadium", 31, f"{ROOT}/games/cricket/assets/audio/music"),
    ]
    for name, bpm, root, lead, perc, seed, path in out:
        L = track(name, bpm, root, lead, perc, seed, path)
        print(f"{name}: {L:.1f}s loop ->", path, os.path.getsize(path + ".ogg") // 1024, "KB ogg,", os.path.getsize(path + ".mp3") // 1024, "KB mp3")
