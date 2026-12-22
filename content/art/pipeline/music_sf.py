"""Original background music for the lobby and games (v3, real-instrument timbres).

v2 (music.py) synthesised every instrument from raw waveforms, which sounded thin and "electronic".
v3 composes the same way (seeded, raga-flavoured, 16-bar seamless loop) but plays the notes with the
FluidR3 General MIDI SoundFont (MIT licence, Debian package `fluid-soundfont-gm`): sitar, shehnai,
bansuri-like flute, santoor-like dulcimer, strings, bongos/congas as tabla and dhol, etc.
All melodies, chords and rhythms are generated here, so the music itself is our own original work.

Two families, picked per track:
  festive  bright Bollywood/bhangra feel (dhol chaal, tabla, sitar/shehnai lead, strings) - lobby, action games
  chill    relaxed lo-fi feel (soft kit, electric piano, sitar and flute) - puzzle / merge / board games

Loop is seamless: the 16-bar piece is rendered twice and the second pass is kept, so reverb and
release tails at the loop start are exactly what the end of the loop leaves behind.

Usage:  python3 content/art/pipeline/music_sf.py <repo_root> [track ...]
Needs: fluidsynth, the FluidR3_GM.sf2 SoundFont, python `mido`, numpy, ffmpeg (libvorbis + libmp3lame).
    sudo apt-get install fluidsynth fluid-soundfont-gm && pip install mido
"""
import os, subprocess, sys, tempfile, wave
import numpy as np
import mido

SF2 = os.environ.get("SF2", "/usr/share/sounds/sf2/FluidR3_GM.sf2")
SR = 44100
OUT_SR = 32000
ROOT = sys.argv[1] if len(sys.argv) > 1 else "."
ONLY = set(sys.argv[2:])
TPB = 480            # ticks per beat
S16 = TPB // 4       # ticks per 16th
BAR = 16 * S16

# General MIDI programs (0-based)
P = dict(piano=0, epiano=4, dulcimer=15, accordion=21, harmonium=20, nylon=24, bass=33, pick_bass=34,
         strings=48, slow_strings=49, pizz=45, choir=52, brass=61, flute=73, pan=75, sitar=104,
         kalimba=108, shehnai=111, marimba=12, vibes=11, celesta=8, pad=89, bell=14)
# GM drum keys (channel 10)
D = dict(kick=36, rim=37, snare=38, clap=39, hat=42, ohat=46, tamb=54, hbongo=60, lbongo=61,
         mconga=62, oconga=63, lconga=64, shaker=70, cabasa=69, ltom=45, htimb=65, ltimb=66, tri=81)

MODES = {"major": [0, 2, 4, 5, 7, 9, 11], "khamaj": [0, 2, 4, 5, 7, 9, 10],
         "minor": [0, 2, 3, 5, 7, 8, 10], "kafi": [0, 2, 3, 5, 7, 9, 10]}
PENTA = {"major": [0, 1, 2, 4, 5], "khamaj": [0, 1, 2, 4, 5], "minor": [0, 2, 3, 4, 6], "kafi": [0, 2, 3, 4, 6]}

RHY = {  # melody rhythms, one bar in 16ths
    "festive": [[2, 2, 4, 4, 4], [4, 2, 2, 4, 4], [3, 3, 2, 4, 4], [2, 2, 2, 2, 8], [4, 4, 2, 2, 4],
                [6, 2, 4, 4], [2, 2, 4, 2, 2, 4]],
    "chill": [[6, 2, 8], [4, 4, 8], [8, 4, 4], [3, 3, 2, 8], [4, 2, 2, 8], [12, 4], [2, 2, 4, 8]],
}
END_RHY = {"festive": [[4, 4, 8], [2, 2, 12], [4, 12]], "chill": [[4, 12], [16], [8, 8]]}


class Song:
    def __init__(s, spec):
        s.sp = spec
        s.rng = np.random.default_rng(spec["seed"])
        s.ev = {}            # ch -> list of (tick, msg)
        s.progs = {}

    def prog(s, ch, program, vol=100, pan=64, rev=50, cho=0):
        s.progs[ch] = (program, vol, pan, rev, cho)

    def note(s, ch, t, dur, n, vel, bend_from=0):
        dur = int(dur)
        jitter = 0 if ch == 9 else int(s.rng.integers(-6, 7))
        t = max(0, t + jitter)
        vel = int(np.clip(vel + s.rng.integers(-6, 7), 1, 127))
        L = s.ev.setdefault(ch, [])
        if bend_from:  # meend: slide into the note from bend_from semitones (range +-2)
            steps = 6
            for k in range(steps + 1):
                v = int(bend_from / 2 * 8191 * (1 - k / steps) ** 2)
                L.append((t + k * 12, mido.Message("pitchwheel", channel=ch, pitch=max(-8192, min(8191, v)))))
        L.append((t, mido.Message("note_on", channel=ch, note=int(n), velocity=vel)))
        L.append((t + max(10, dur - 8), mido.Message("note_off", channel=ch, note=int(n), velocity=0)))

    def midi(s, path, passes=2):
        mf = mido.MidiFile(ticks_per_beat=TPB)
        tr = mido.MidiTrack(); mf.tracks.append(tr)
        tr.append(mido.MetaMessage("set_tempo", tempo=mido.bpm2tempo(s.sp["bpm"])))
        allev = []
        for ch, (pg, vol, pan, rev, cho) in s.progs.items():
            for c, v in ((7, vol), (10, pan), (91, rev), (93, cho), (101, 0), (100, 0), (6, 2)):
                allev.append((0, mido.Message("control_change", channel=ch, control=c, value=v)))
            if ch != 9:
                allev.append((0, mido.Message("program_change", channel=ch, program=pg)))
        L = 16 * BAR
        for p in range(passes):
            for ch, evs in s.ev.items():
                for t, m in evs:
                    allev.append((t + p * L + 1, m))
        tail = passes * L + 4 * BAR
        allev.append((tail, mido.Message("control_change", channel=0, control=123, value=0)))
        allev.sort(key=lambda e: (e[0], 0 if e[1].type == "note_off" else 1))
        last = 0
        for t, m in allev:
            tr.append(m.copy(time=t - last)); last = t
        mf.save(path)


def deg(spec, d, octave=0):
    o, i = divmod(int(d), 7)
    return spec["root"] + 12 * (o + octave) + MODES[spec["mode"]][i]


def chord_tones(spec, c):  # scale-degree numbers of the triad on degree c
    return [c, c + 2, c + 4]


def compose_melody(S, prog, base, rhy_kind, lift=0):
    """4 bars over `prog` as (tick, dur, scale_degree). Bars 1-2 are a motif with an arch contour,
    bar 3 repeats bar 1 (shifted to suit its chord), bar 4 is a cadence that lands on a chord tone.
    Moves in the raga's pentatonic scale, mostly by step, reflecting off the range edges."""
    spec, rng = S.sp, S.rng
    pent = PENTA[spec["mode"]]
    allowed = sorted({p + 7 * o for o in (-1, 0, 1, 2) for p in pent})
    c0 = allowed.index(min(allowed, key=lambda x: abs(x - (base + lift))))
    lo, hi = c0 - 3, c0 + 5
    rhy_lib, end_lib = RHY[rhy_kind], END_RHY[rhy_kind]
    r1, r2 = (rhy_lib[i] for i in rng.choice(len(rhy_lib), 2, replace=False))
    rend = end_lib[rng.integers(len(end_lib))]

    def snap(i, c, tol=1):
        ct = {x % 7 for x in chord_tones(spec, c)}
        best = [j for j in range(max(0, i - tol), min(len(allowed), i + tol + 1)) if allowed[j] % 7 in ct]
        return min(best, key=lambda j: abs(j - i)) if best else i

    def line(rhythm, c, i, up):
        out, pos, d = [], 0, 1 if up else -1
        for k, L in enumerate(rhythm):
            if k:
                if rng.random() < .25: d = -d
                st = d * (2 if rng.random() < .2 else 1)
                if rng.random() < .06 and not (out and len(out) > 1 and out[-1][2] == out[-2][2]): st = 0
                i += st
                if i > hi: i, d = hi - 1, -1
                if i < lo: i, d = lo + 1, 1
            if pos % 8 == 0 or L >= 8: i = snap(i, c)
            out.append((pos, L, i)); pos += L
        return out, i

    i = snap(c0 + int(rng.integers(-1, 2)), prog[0])
    b1, i = line(r1, prog[0], i, True)
    b2, i = line(r2, prog[1], i, rng.random() < .4)
    shift = snap(b1[0][2], prog[2], 2) - b1[0][2]
    b3 = [(p, L, int(np.clip(j + shift, lo, hi))) for p, L, j in b1]
    j = b3[-1][2]
    b4, pos = [], 0
    for k, L in enumerate(rend):
        last = k == len(rend) - 1
        j = snap(j - 1 if k else j, prog[3], 2) if last else max(lo, j - 1)
        b4.append((pos, L, j)); pos += L
    out = []
    for bar, notes in enumerate((b1, b2, b3, b4)):
        for p, L, idx in notes:
            out.append((bar * BAR + p * S16, L, allowed[idx]))
    return out


def vary(S, mel, prog):
    """Same rhythm, last bar answered differently (call and response)."""
    out = list(mel)
    tail = [m for m in out if m[0] >= 3 * BAR]
    if tail:
        t, L, d = tail[-1]
        out[out.index(tail[-1])] = (t, L, d + (2 if S.rng.random() < .5 else -2))
    return out


def play_mel(S, ch, mel, off, vel, octave, meend=False, double=None):
    spec = S.sp
    for t, L, d in mel:
        n = deg(spec, d, octave)
        bend = -2 if (meend and L >= 6 and S.rng.random() < .55) else 0
        acc = 10 if (t % BAR) == 0 else 0
        S.note(ch, off + t, L * 0.95 if L > 2 else L, n, vel + acc, bend)
        if double is not None:
            S.note(double[0], off + t, L * 0.95, deg(spec, d, double[1]), double[2])


def chords(S, ch, prog, off, vel, octave, style):
    spec = S.sp
    for b, c in enumerate(prog):
        notes = [deg(spec, x, octave) for x in chord_tones(spec, c)]
        t0 = off + b * BAR
        if style == "hold":
            for n in notes: S.note(ch, t0, BAR, n, vel)
        elif style == "offbeat":  # harmonium / pizz chops on the "and"
            for k in (2, 6, 10, 14):
                for n in notes: S.note(ch, t0 + k * S16, S16 * 1.6, n, vel - (0 if k in (6, 14) else 8))
        elif style == "lofi":     # e-piano: hit on 1, anticipate the 3
            for n in notes: S.note(ch, t0, 7 * S16, n, vel)
            for n in notes: S.note(ch, t0 + 7 * S16, 9 * S16, n, vel - 10)
        elif style == "arp":
            pat = spec.get("arp", [0, 1, 2, 1, 0, 2, 1, 2])
            for k, i in enumerate(pat):
                n = notes[i % 3] + 12 * (i // 3)
                S.note(ch, t0 + k * 2 * S16, 2 * S16, n, vel - (0 if k % 2 == 0 else 10))


def bass(S, ch, prog, off, vel, style):
    spec = S.sp
    for b, c in enumerate(prog):
        r = deg(spec, c, -2); f = deg(spec, c + 4, -2)
        if f - r > 9: f -= 12
        t0 = off + b * BAR
        if style == "bhangra":
            for k, n, L in ((0, r, 3), (3, r, 3), (6, f, 2), (8, r, 3), (11, r + 12, 2), (14, f, 2)):
                S.note(ch, t0 + k * S16, L * S16, n, vel - (0 if k in (0, 8) else 12))
        elif style == "lofi":
            for k, n, L in ((0, r, 6), (6, r, 2), (8, f, 6), (14, r, 2)):
                S.note(ch, t0 + k * S16, L * S16, n, vel - (0 if k in (0, 8) else 15))
        else:  # walk
            nxt = deg(spec, prog[(b + 1) % len(prog)], -2)
            for k, n in ((0, r), (4, f), (8, r + 12 if r + 12 - f < 8 else r), (12, nxt + (1 if nxt < r else -1))):
                S.note(ch, t0 + k * S16, 4 * S16, n, vel - (0 if k == 0 else 10))


def grid(S, key, pat, off, bar_i, vel, vel_o=None):
    for k, c in enumerate(pat):
        if c == ".": continue
        v = vel if c == "x" else (vel_o or vel - 30)
        S.note(9, off + bar_i * BAR + k * S16, S16, D[key], v)


def drums(S, kind, off, nbars, section):
    for b in range(nbars):
        fill = b == nbars - 1
        if kind == "festive":
            grid(S, "kick", "x..x..x.x..x..x." if not fill else "x..x..x.x.xxx.x.", off, b, 104)
            grid(S, "lconga", "x..o..x.x..o..x.", off, b, 92, 70)
            grid(S, "hbongo", "..x.o..x..x.o.xo" if not fill else "..x.oxx.xxx.xxxx", off, b, 84, 62)
            grid(S, "mconga", "....x.......x..." if section != "B" else "....x..x....x..x", off, b, 78)
            grid(S, "tamb", "o.o.x.o.o.o.x.o.", off, b, 66, 40)
            grid(S, "shaker", "oooooooooooooooo", off, b, 50, 34)
            if section == "B": grid(S, "clap", "....x.......x...", off, b, 82)
        elif kind == "action":
            grid(S, "kick", "x...x...x...x..." if not fill else "x...x...x.x.x.xx", off, b, 108)
            grid(S, "lconga", "x..x..x...x..x..", off, b, 92, 70)
            grid(S, "hbongo", "..xo..xo..xo.xxo", off, b, 82, 62)
            grid(S, "clap", "....x.......x...", off, b, 90)
            grid(S, "hat", "oxoxoxoxoxoxoxox", off, b, 64, 40)
            grid(S, "tamb", "..x...x...x...x.", off, b, 60)
        elif kind == "light":  # festive but relaxed: tabla + soft dhol, for puzzle / board games
            grid(S, "lconga", "x.....x...x.....", off, b, 80, 60)
            grid(S, "kick", "x.........x....." if not fill else "x.........x..x.x", off, b, 76)
            grid(S, "hbongo", "..o.x..o..o.x.oo" if not fill else "..o.x..o.xxxxxxx", off, b, 72, 52)
            grid(S, "mconga", "....x.......x...", off, b, 64)
            grid(S, "shaker", "o.o.o.o.o.o.o.o.", off, b, 40)
            grid(S, "tamb", "....x.......x..." if section == "B" else "................", off, b, 54)
        elif kind == "chill":
            grid(S, "kick", "x......x..x....." if b % 2 == 0 else "x.....x...x..x..", off, b, 84)
            grid(S, "rim", "....x.......x...", off, b, 72)
            grid(S, "hat", "x.o.x.o.x.o.x.oo", off, b, 52, 34)
            grid(S, "shaker", "..o...o...o...o.", off, b, 44)
            grid(S, "hbongo", "......o.......o." if section == "B" else "................", off, b, 60, 50)
        elif kind == "calm":
            grid(S, "lbongo", "x.......x...o...", off, b, 70, 50)
            grid(S, "hbongo", "....o.o.....o.oo", off, b, 56, 44)
            grid(S, "shaker", "o.o.o.o.o.o.o.o.", off, b, 38)
            if section == "B": grid(S, "tri", "x...............", off, b, 50)


def build(spec):
    S = Song(spec); fam = spec["family"]
    lead, leadB = spec["lead"], spec["leadB"]
    S.prog(0, P[lead], 108, 60, 55, 10)
    S.prog(1, P[leadB], 100, 68, 70, 20)
    S.prog(2, P[spec["harm"]], 70, 52, 60, 30)
    S.prog(3, P[spec.get("bass_inst", "bass")], 100, 64, 20)
    S.prog(4, P[spec.get("pad", "slow_strings")], 58, 76, 80, 40)
    S.prog(5, P[spec.get("counter", "dulcimer")], 66, 40, 60, 20)
    S.prog(9, 0, 100, 64, 25)
    A, B = spec["progA"], spec["progB"]
    rk = "festive" if fam in ("festive", "action") else "chill"
    base = spec.get("base", 4)
    mA = compose_melody(S, A, base, rk)
    mA2 = vary(S, mA, A)
    mB = compose_melody(S, B, base, rk, lift=2)
    mB2 = compose_melody(S, B, base, rk, lift=3)
    oc = spec.get("lead_oct", 0)
    sections = [("A", A, mA, 0), ("A", A, mA2, 4), ("B", B, mB, 8), ("A", A, mA2, 12)]
    if spec.get("b_twice"): sections[3] = ("B", B, mB2, 12)
    hstyle = spec.get("hstyle", "offbeat" if fam in ("festive", "action") else "lofi")
    bstyle = spec.get("bstyle", "bhangra" if fam in ("festive", "action") else "lofi")
    for idx, (sec, prog, mel, bar0) in enumerate(sections):
        off = bar0 * BAR
        if sec == "A":
            dbl = (5, oc + 1, 46) if idx == 3 and spec.get("double_last", True) else None
            play_mel(S, 0, mel, off, spec.get("lead_vel", 96), oc, meend=lead in ("sitar", "shehnai", "flute"), double=dbl)
            chords(S, 2, prog, off, spec.get("harm_vel", 62), 0, hstyle)
            if idx > 0: chords(S, 4, prog, off, 44, -1, "hold")
        else:
            play_mel(S, 1, mel, off, spec.get("leadB_vel", 92), oc + spec.get("leadB_oct", 0), meend=leadB in ("sitar", "shehnai", "flute"))
            chords(S, 4, prog, off, 60, -1, "hold")
            chords(S, 5, prog, off, spec.get("counter_vel", 56), 1, "arp")
            chords(S, 2, prog, off, spec.get("harm_vel", 62) - 10, 0, hstyle)
        bass(S, 3, prog, off, spec.get("bass_vel", 96), bstyle)
        drums(S, spec.get("drums", fam), off, 4, sec)
    return S


def render(spec, path):
    S = build(spec)
    tmp = tempfile.mkdtemp()
    mid, wav = os.path.join(tmp, "m.mid"), os.path.join(tmp, "m.wav")
    S.midi(mid)
    subprocess.run(["fluidsynth", "-ni", "-q", "-g", "0.5", "-r", str(SR), "-R", "1", "-C", "1",
                    "-F", wav, SF2, mid], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    w = wave.open(wav); y = np.frombuffer(w.readframes(w.getnframes()), "<i2").reshape(-1, 2); w.close()
    L = int(round(16 * 4 * 60 / spec["bpm"] * SR))
    loop = y[L:2 * L]
    w = wave.open(wav, "wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes(loop.astype("<i2").tobytes()); w.close()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    # In games the music sits under the sound effects: 2-4 kHz is dipped so hits, pops and coins cut
    # through, and games are mastered quieter than the lobby (the kit also plays music at 0.35 vs 0.8 for sfx).
    game = not spec["out"].startswith("content/")
    eq = "equalizer=f=3000:t=q:w=1.2:g=-4," if game else ""
    af = f"{eq}loudnorm=I={spec.get('lufs', -17 if game else -14.5)}:TP=-1.5:LRA=11:linear=true,aresample={OUT_SR}"
    norm = os.path.join(tmp, "n.wav")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", wav, "-af", af, norm], check=True)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", norm, "-c:a", "libvorbis", "-q:a", "1", path + ".ogg"], check=True)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", norm, "-c:a", "libmp3lame", "-b:a", "64k", path + ".mp3"], check=True)
    return L / SR


FEST = dict(family="festive", mode="major", lead="sitar", leadB="flute", harm="accordion", counter="dulcimer")
ACT = dict(FEST, family="action", harm="pizz", harm_vel=70)
LIGHT = dict(FEST, drums="light", hstyle="offbeat", harm="pizz", harm_vel=54, lead_vel=90, bass_vel=86,
             bstyle="walk", lufs=-18)
CHILL = dict(family="chill", mode="major", lead="sitar", leadB="flute", harm="epiano", counter="kalimba",
             bass_inst="bass", pad="pad", lead_vel=88)


def g(name, base, **kw):
    return dict(base, out=f"games/{name}/assets/audio/music", **kw)


# 12-21: user picked the festive Bollywood direction for everything. Action games get the punchier
# "action" groove, puzzle / board games the lighter tabla groove, all in the same festive colour.
TRACKS = {
    "lobby": dict(FEST, out="content/art/music/lobby", bpm=112, root=62, seed=7, progA=[0, 4, 5, 3], progB=[3, 4, 2, 5],
                  leadB="shehnai", leadB_vel=84),
    # action
    "cricket": g("cricket", ACT, bpm=128, root=64, mode="khamaj", seed=31, progA=[0, 6, 3, 0], progB=[3, 4, 0, 4],
                 lead="shehnai", leadB="sitar", lead_vel=86),
    "chakka": g("chakka", ACT, bpm=130, root=62, seed=41, progA=[0, 3, 4, 0], progB=[5, 3, 0, 4], lead="sitar",
                leadB="brass", leadB_vel=80, harm="accordion"),
    "runner": g("runner", ACT, bpm=136, root=64, mode="khamaj", seed=11, progA=[0, 6, 0, 4], progB=[3, 0, 6, 4],
                lead="flute", leadB="shehnai", leadB_vel=82),
    "sadak": g("sadak", ACT, bpm=140, root=65, seed=151, progA=[0, 5, 3, 4], progB=[3, 4, 5, 4], lead="sitar",
               leadB="brass", leadB_vel=78, counter="marimba"),
    "jet": g("jet", ACT, bpm=136, root=62, mode="kafi", seed=131, progA=[0, 6, 3, 0], progB=[2, 3, 6, 4],
             lead="shehnai", leadB="sitar", lead_vel=84),
    "rally": g("rally", ACT, bpm=132, root=63, seed=113, progA=[0, 4, 5, 3], progB=[3, 0, 4, 4], lead="sitar",
               leadB="flute"),
    "kancha": g("kancha", ACT, bpm=124, root=67, seed=181, progA=[0, 3, 0, 4], progB=[5, 3, 1, 4], lead="flute",
                leadB="sitar", counter="marimba"),
    "qila": g("qila", ACT, bpm=124, root=62, mode="kafi", seed=83, progA=[0, 3, 0, 6], progB=[2, 3, 6, 0],
              lead="shehnai", leadB="strings", leadB_vel=78, harm="accordion"),
    "bagh": g("bagh", ACT, bpm=118, root=64, mode="kafi", seed=97, progA=[0, 6, 3, 0], progB=[3, 6, 0, 4],
              lead="sitar", leadB="shehnai", leadB_vel=80, harm="accordion"),
    # 俏皮的夜晚冒险：小调 + 马林巴/拨弦，节奏跟动作类一样有劲
    "bhoot": g("bhoot", ACT, bpm=122, root=62, mode="minor", seed=211, progA=[0, 5, 3, 4], progB=[3, 6, 2, 4],
               lead="marimba", leadB="sitar", leadB_vel=90, harm="pizz", harm_vel=78, counter="celesta", counter_vel=52,
               double_last=True),
    # light festive: puzzle, merge, board, card
    "jod": g("jod", LIGHT, bpm=104, root=65, seed=17, progA=[0, 5, 3, 4], progB=[3, 4, 2, 5], lead="dulcimer",
             leadB="flute", counter="kalimba"),
    "match3": g("match3", LIGHT, bpm=110, root=65, seed=23, progA=[0, 4, 5, 3], progB=[3, 0, 4, 4], lead="sitar",
                leadB="flute"),
    "blocks": g("blocks", LIGHT, bpm=108, root=63, seed=61, progA=[0, 3, 4, 0], progB=[5, 3, 0, 4], lead="flute",
                leadB="dulcimer", counter="kalimba"),
    "rang": g("rang", LIGHT, bpm=102, root=66, seed=71, progA=[0, 5, 3, 4], progB=[3, 4, 0, 0], lead="dulcimer",
              leadB="sitar", counter="celesta"),
    "diya": g("diya", LIGHT, bpm=96, root=60, seed=53, progA=[0, 3, 0, 4], progB=[5, 3, 1, 4], lead="flute",
              leadB="sitar", harm="harmonium", hstyle="hold", harm_vel=44, counter="celesta"),
    "goti": g("goti", LIGHT, bpm=108, root=64, seed=139, progA=[0, 5, 3, 4], progB=[3, 4, 5, 0], lead="sitar",
              leadB="shehnai", leadB_vel=80, harm="accordion"),
    "carrom": g("carrom", LIGHT, bpm=100, root=62, seed=167, progA=[0, 3, 4, 3], progB=[5, 4, 3, 4], lead="sitar",
                leadB="flute", harm="accordion"),
    "mines": g("mines", LIGHT, bpm=112, root=62, mode="khamaj", seed=127, progA=[0, 6, 3, 0], progB=[3, 4, 6, 0],
               lead="dulcimer", leadB="shehnai", leadB_vel=80, counter="marimba"),
    "drop": g("drop", LIGHT, bpm=116, root=65, seed=141, progA=[0, 4, 5, 3], progB=[3, 4, 0, 4], lead="sitar",
              leadB="flute", counter="marimba"),
    "hilo": g("hilo", LIGHT, bpm=110, root=67, seed=101, progA=[0, 3, 4, 0], progB=[5, 3, 4, 4], lead="flute",
              leadB="sitar", harm="accordion"),
}

if __name__ == "__main__":
    for name, spec in TRACKS.items():
        if ONLY and name not in ONLY: continue
        path = os.path.join(ROOT, spec["out"])
        dur = render(spec, path)
        print(f"{name:8s} {dur:5.1f}s  ogg {os.path.getsize(path + '.ogg') // 1024} KB  mp3 {os.path.getsize(path + '.mp3') // 1024} KB")
