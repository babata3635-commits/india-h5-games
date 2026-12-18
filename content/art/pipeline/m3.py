"""Match-3 level generator + bot simulator. Tunes each level's move budget so a greedy bot
(no special tiles, no boosters) wins at a target rate. Real players with specials win more often.
Usage: python3 m3.py <out_dir>"""
import json, random, sys, os, statistics

TILES = ["chili", "marigold", "mango", "leaf", "drop", "brinjal"]
SCORE = {3: 60, 4: 120, 5: 200}
MAXMOVES = 90


class Board:
    def __init__(self, lv, rng):
        self.R, self.C = lv["board"]["rows"], lv["board"]["cols"]
        self.n = lv["colors"]; self.rng = rng
        g = lv["board"]["grid"]
        self.hole = [[g[r][c] == "#" for c in range(self.C)] for r in range(self.R)]
        self.jelly = [[g[r][c] == "j" for c in range(self.C)] for r in range(self.R)]
        self.crate = [[{"b": 1, "B": 2}.get(g[r][c], 0) for c in range(self.C)] for r in range(self.R)]
        self.t = [[None] * self.C for _ in range(self.R)]
        for r in range(self.R):
            for c in range(self.C):
                if self.free(r, c):
                    while True:
                        v = rng.randrange(self.n); self.t[r][c] = v
                        if not self.match_at(r, c): break
        self.score = 0; self.collected = [0] * 6; self.crates_broken = 0

    def free(self, r, c):
        return not self.hole[r][c] and not self.crate[r][c]

    def match_at(self, r, c):
        v = self.t[r][c]
        if v is None: return False
        h = 1; k = c - 1
        while k >= 0 and self.t[r][k] == v: h += 1; k -= 1
        k = c + 1
        while k < self.C and self.t[r][k] == v: h += 1; k += 1
        if h >= 3: return True
        h = 1; k = r - 1
        while k >= 0 and self.t[k][c] == v: h += 1; k -= 1
        k = r + 1
        while k < self.R and self.t[k][c] == v: h += 1; k += 1
        return h >= 3

    def find(self):
        groups = []
        for r in range(self.R):
            c = 0
            while c < self.C:
                v = self.t[r][c]; e = c
                while e + 1 < self.C and v is not None and self.t[r][e + 1] == v: e += 1
                if v is not None and e - c >= 2: groups.append([(r, k) for k in range(c, e + 1)])
                c = e + 1
        for c in range(self.C):
            r = 0
            while r < self.R:
                v = self.t[r][c]; e = r
                while e + 1 < self.R and v is not None and self.t[e + 1][c] == v: e += 1
                if v is not None and e - r >= 2: groups.append([(k, c) for k in range(r, e + 1)])
                r = e + 1
        return groups

    def swaps(self):
        out = []
        for r in range(self.R):
            for c in range(self.C):
                if not self.free(r, c): continue
                for dr, dc in ((0, 1), (1, 0)):
                    r2, c2 = r + dr, c + dc
                    if r2 < self.R and c2 < self.C and self.free(r2, c2):
                        self._sw(r, c, r2, c2)
                        if self.match_at(r, c) or self.match_at(r2, c2): out.append((r, c, r2, c2))
                        self._sw(r, c, r2, c2)
        return out

    def _sw(self, a, b, c, d):
        self.t[a][b], self.t[c][d] = self.t[c][d], self.t[a][b]

    def eval_swap(self, s, goals):
        self._sw(*s); gs = self.find(); self._sw(*s)
        cells = {p for g in gs for p in g}; val = sum(SCORE.get(min(len(g), 5), 60) for g in gs) / 60
        for gl in goals:
            if gl["type"] == "jelly": val += 3 * sum(self.jelly[r][c] for r, c in cells)
            if gl["type"] == "collect":
                ti = TILES.index(gl["tile"]); self._sw(*s)
                val += 2 * sum(self.t[r][c] == ti for r, c in cells); self._sw(*s)
            if gl["type"] == "crate":
                val += 3 * len({(r + dr, c + dc) for r, c in cells for dr, dc in ((0, 1), (1, 0), (0, -1), (-1, 0))
                                if 0 <= r + dr < self.R and 0 <= c + dc < self.C and self.crate[r + dr][c + dc]})
        # prefer lower rows slightly (more cascades)
        val += 0.05 * max(r for r, _ in cells)
        return val + self.rng.random() * 0.3

    def resolve(self, s):
        self._sw(*s); depth = 0
        while True:
            gs = self.find()
            if not gs: break
            depth += 1; cells = set()
            for g in gs:
                self.score += SCORE.get(min(len(g), 5), 60) * depth; cells |= set(g)
            hit = set()
            for r, c in cells:
                self.collected[self.t[r][c]] += 1
                self.jelly[r][c] = False
                for dr, dc in ((0, 1), (1, 0), (0, -1), (-1, 0)):
                    rr, cc = r + dr, c + dc
                    if 0 <= rr < self.R and 0 <= cc < self.C and self.crate[rr][cc]: hit.add((rr, cc))
            for r, c in cells: self.t[r][c] = None
            for r, c in hit:
                self.crate[r][c] -= 1
                if self.crate[r][c] == 0: self.crates_broken += 1; self.t[r][c] = None
            self.gravity()

    def gravity(self):
        for c in range(self.C):
            # fall within segments separated by holes/crates
            r = self.R - 1
            while r >= 0:
                if not self.free(r, c): r -= 1; continue
                bottom = r
                while r >= 0 and self.free(r, c): r -= 1
                seg = [self.t[k][c] for k in range(bottom, r, -1) if self.t[k][c] is not None]
                top_open = r < 0  # new tiles only enter segments open to the top
                k = bottom
                for v in seg: self.t[k][c] = v; k -= 1
                while k > r:
                    self.t[k][c] = self.rng.randrange(self.n) if top_open else None; k -= 1

    def shuffle_if_stuck(self):
        tries = 0
        while not self.swaps() and tries < 50:
            vals = [self.t[r][c] for r in range(self.R) for c in range(self.C) if self.free(r, c) and self.t[r][c] is not None]
            self.rng.shuffle(vals); i = 0
            for r in range(self.R):
                for c in range(self.C):
                    if self.free(r, c) and self.t[r][c] is not None: self.t[r][c] = vals[i]; i += 1
            tries += 1

    def done(self, goals):
        for g in goals:
            if g["type"] == "score" and self.score < g["target"]: return False
            if g["type"] == "jelly" and any(any(row) for row in self.jelly): return False
            if g["type"] == "crate" and any(any(row) for row in self.crate): return False
            if g["type"] == "collect" and self.collected[TILES.index(g["tile"])] < g["count"]: return False
        return True


def play(lv, seed):
    rng = random.Random(seed); b = Board(lv, rng)
    for m in range(1, MAXMOVES + 1):
        b.shuffle_if_stuck(); sw = b.swaps()
        if not sw: return MAXMOVES + 1, b.score
        best = max(sw, key=lambda s: b.eval_swap(s, lv["goals"]))
        b.resolve(best)
        if b.done(lv["goals"]): return m, b.score
    return MAXMOVES + 1, b.score


def grid(rows, cols, holes=(), jelly=(), crate1=(), crate2=()):
    g = [["."] * cols for _ in range(rows)]
    for ch, cells in (("#", holes), ("j", jelly), ("b", crate1), ("B", crate2)):
        for r, c in cells: g[r][c] = ch
    return ["".join(r) for r in g]


def rect(r0, r1, c0, c1):
    return [(r, c) for r in range(r0, r1 + 1) for c in range(c0, c1 + 1)]


R, Cc = 8, 7
corners = [(0, 0), (0, 6), (7, 0), (7, 6)]
diamond = [(r, c) for r in range(8) for c in range(7) if abs(c - 3) + abs(r - 3.5) > 6]
specs = [
    # id, colors, goals, grid kwargs, target win rate, tutorial key, difficulty tag
    (1, 4, [{"type": "score", "target": 1000}], {}, .99, "match3.tut.swap", "easy"),
    (2, 4, [{"type": "collect", "tile": "chili", "count": 15}], {}, .98, "match3.tut.collect", "easy"),
    (3, 4, [{"type": "score", "target": 2200}], {"holes": corners}, .97, None, "easy"),
    (4, 4, [{"type": "jelly"}], {"jelly": rect(6, 7, 1, 5)}, .97, "match3.tut.jelly", "easy"),
    (5, 5, [{"type": "collect", "tile": "mango", "count": 20}, {"type": "collect", "tile": "leaf", "count": 20}], {}, .95, None, "easy"),
    (6, 5, [{"type": "crate"}], {"crate1": rect(3, 3, 0, 6)}, .95, "match3.tut.crate", "easy"),
    (7, 5, [{"type": "jelly"}], {"jelly": rect(3, 4, 0, 6)}, .9, None, "normal"),
    (8, 5, [{"type": "score", "target": 4000}], {"holes": diamond}, .9, None, "normal"),
    (9, 5, [{"type": "collect", "tile": "drop", "count": 30}], {"crate1": [(4, 2), (4, 3), (4, 4)]}, .88, None, "normal"),
    (10, 5, [{"type": "jelly"}, {"type": "crate"}], {"jelly": rect(7, 7, 1, 5), "crate1": [(5, 2), (5, 4)]}, .8, None, "hard"),
    (11, 5, [{"type": "collect", "tile": "leaf", "count": 25}], {"holes": [(0, 3), (1, 3), (2, 3)]}, .9, None, "normal"),
    (12, 5, [{"type": "crate"}], {"crate2": [(2, 0), (2, 6)], "crate1": rect(3, 3, 0, 6)}, .85, None, "normal"),
    (13, 5, [{"type": "jelly"}], {"jelly": rect(0, 1, 0, 6)}, .85, None, "normal"),
    (14, 5, [{"type": "score", "target": 6000}, {"type": "collect", "tile": "marigold", "count": 25}], {}, .85, None, "normal"),
    (15, 5, [{"type": "jelly"}, {"type": "crate"}], {"jelly": rect(0, 7, 3, 3), "crate1": [(0, 0), (0, 6), (7, 0), (7, 6)]}, .75, None, "hard"),
    (16, 6, [{"type": "score", "target": 3500}], {}, .85, None, "normal"),
    (17, 6, [{"type": "collect", "tile": "chili", "count": 25}, {"type": "collect", "tile": "drop", "count": 25}], {"holes": corners}, .8, None, "normal"),
    (18, 6, [{"type": "jelly"}], {"jelly": rect(6, 7, 2, 4)}, .8, None, "normal"),
    (19, 6, [{"type": "crate"}], {"crate2": rect(4, 4, 1, 5)}, .78, None, "normal"),
    (20, 6, [{"type": "jelly"}, {"type": "crate"}], {"jelly": rect(0, 2, 0, 6), "crate1": rect(3, 3, 0, 6)}, .7, None, "hard"),
    (21, 6, [{"type": "collect", "tile": "leaf", "count": 30}], {"holes": diamond}, .8, None, "normal"),
    (22, 6, [{"type": "jelly"}], {"jelly": [(r, c) for r in range(5, 8) for c in range(1, 6) if (r + c) % 2 == 0]}, .78, None, "normal"),
    (23, 6, [{"type": "crate"}, {"type": "collect", "tile": "mango", "count": 20}], {"crate1": rect(7, 7, 0, 6)}, .75, None, "normal"),
    (24, 6, [{"type": "score", "target": 6000}], {"holes": [(3, 3), (4, 3)]}, .78, None, "normal"),
    (25, 6, [{"type": "jelly"}, {"type": "crate"}], {"jelly": rect(6, 7, 1, 5), "crate2": [(4, 2), (4, 4)]}, .65, None, "hard"),
    (26, 6, [{"type": "collect", "tile": "brinjal", "count": 35}, {"type": "collect", "tile": "chili", "count": 35}], {}, .75, None, "normal"),
    (27, 6, [{"type": "jelly"}], {"jelly": rect(2, 5, 1, 1) + rect(2, 5, 5, 5)}, .72, None, "normal"),
    (28, 6, [{"type": "crate"}], {"crate2": rect(2, 2, 0, 6), "crate1": rect(5, 5, 0, 6)}, .7, None, "normal"),
    (29, 6, [{"type": "jelly"}, {"type": "collect", "tile": "drop", "count": 30}], {"jelly": rect(2, 5, 1, 5), "holes": corners}, .7, None, "normal"),
    (30, 6, [{"type": "jelly"}, {"type": "crate"}], {"jelly": rect(3, 7, 1, 5), "crate2": [(2, 2), (2, 4), (5, 0), (5, 6)]}, .6, None, "super_hard"),
]


def main(out):
    os.makedirs(out, exist_ok=True); N = int(os.environ.get("SIMS", 160)); summary = []
    for lid, colors, goals, gk, target, tut, diff in specs:
        lv = {"id": lid, "board": {"rows": R, "cols": Cc, "grid": grid(R, Cc, **gk)}, "colors": colors, "goals": goals}
        pace = round(9 + (lid - 1) * 0.6)  # desired bot median moves: 9 at level 1 -> ~26 at level 30
        if all(g["type"] in ("score", "collect") for g in goals):
            for _ in range(6):
                probe = sorted(play(lv, lid * 777 + i)[0] for i in range(40))
                med = probe[len(probe) // 2]
                if abs(med - pace) <= 1: break
                f = max(0.5, min(2.5, pace / max(med, 1)))
                for g in goals:
                    if g["type"] == "score": g["target"] = int(round(g["target"] * f / 100.0)) * 100
                    else: g["count"] = max(8, int(round(g["count"] * f)))
        res = [play(lv, lid * 10000 + i) for i in range(N)]
        used = sorted(m for m, _ in res)
        idx = min(len(used) - 1, max(0, int(round(target * len(used))) - 1))
        moves = used[idx]
        if moves > MAXMOVES: moves = MAXMOVES
        moves = max(moves, 8)
        win = sum(m <= moves for m in used) / len(used)
        scores = sorted(s for m, s in res if m <= moves) or [0]
        med = statistics.median(scores)
        # stars: 1 = clear; 2/3 = score thresholds (bot median x1.15 / x1.5, rounded)
        r100 = lambda x: int(round(x / 100.0)) * 100
        base = max(g.get("target", 0) for g in goals) or r100(med * .8)
        stars = [base, max(base + 500, r100(med * 1.15)), max(base + 1000, r100(med * 1.5))]
        lv.update({"$schema": "./level.schema.json", "version": 1, "moves": moves, "stars": stars, "difficulty": diff})
        if tut: lv["tutorial"] = tut
        lv["sim"] = {"bot": "greedy-no-specials", "runs": N, "botWinRate": round(win, 2),
                     "botMedianMoves": used[len(used) // 2] if used[len(used) // 2] <= MAXMOVES else None}
        order = ["$schema", "id", "version", "difficulty", "board", "colors", "moves", "goals", "stars", "tutorial", "sim"]
        lv = {k: lv[k] for k in order if k in lv}
        json.dump(lv, open(f"{out}/level-{lid:03d}.json", "w"), indent=2, ensure_ascii=False)
        summary.append((lid, diff, moves, round(win, 2)))
        print(lid, diff, "moves", moves, "botWin", round(win, 2), "median", lv["sim"]["botMedianMoves"], flush=True)
    json.dump([{"id": i, "file": f"level-{i:03d}.json", "difficulty": d} for i, d, _, _ in summary],
              open(f"{out}/index.json", "w"), indent=2)


if __name__ == "__main__":
    main(sys.argv[1])
