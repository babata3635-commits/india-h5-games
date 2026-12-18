"""Cricket chase levels + Monte Carlo tuning against an 'average player' timing model.
Usage: python3 cricket.py <out_dir>"""
import json, os, random, sys

TYPES = ["straight", "swing", "spin", "bouncer", "yorker"]
TYPE_SIGMA = dict(straight=1.0, swing=1.25, spin=1.2, bouncer=1.15, yorker=1.4)   # timing difficulty
TYPE_WICKET = dict(straight=.12, swing=.15, spin=.13, bouncer=.05, yorker=.22)    # P(out | miss)
BOWLERS = ["cricket.bowler.raju", "cricket.bowler.meena", "cricket.bowler.vikram", "cricket.bowler.salma", "cricket.bowler.kabir"]
VENUES = ["cricket.venue.gully", "cricket.venue.rooftop", "cricket.venue.beach", "cricket.venue.maidan"]


def ball(lv, rng, sigma0=42):
    """Mirrors games/cricket/src/logic/innings.ts (pickDelivery + resolveBall). Keep the two in sync."""
    t = rng.choices(TYPES, weights=[lv["deliveries"].get(k, 0) for k in TYPES])[0]
    lo, hi = lv["bowler"]["speedKmh"]
    spd = rng.uniform(lo, hi)
    if t == "spin": spd *= .86
    if t in ("bouncer", "yorker"): spd = min(hi * 1.04, spd * 1.06)
    sig = sigma0 * TYPE_SIGMA[t] * (spd / 120) ** 1.2
    e = rng.gauss(0, sig); err = abs(e); p, g = lv["timing"]["perfectMs"], lv["timing"]["goodMs"]
    f = lv["fielders"]
    if err <= p:                       # perfect: never out; the closer the further
        q = err / p
        return 6 if q <= .45 else 4 if q <= .85 else 2
    if err <= g:
        if e < 0:                      # early = lofted: can go for 4 but may be caught
            if rng.random() < .03 + .012 * f: return "W"
            return rng.choices([1, 2, 4], weights=[.2, .3, .5])[0]
        return rng.choices([1, 2, 4], weights=[.5, .4, .1])[0]   # late = along the ground, safe
    return "W" if rng.random() < TYPE_WICKET[t] else 0


def chase(lv, rng, revive=False):
    runs = 0; wk = lv["wickets"]; used_rev = False
    for b in range(lv["balls"]):
        r = ball(lv, rng)
        if r == "W":
            wk -= 1
            if wk == 0:
                if revive and not used_rev and b < lv["balls"] - 1: used_rev = True; wk = 1   # revive: one wicket back, once
                else: return False
        else:
            runs += r
        if runs >= lv["target"]: return True
    return False


def winrate(lv, n, seed, revive=False):
    rng = random.Random(seed)
    return sum(chase(lv, rng, revive) for _ in range(n)) / n


def lerp(a, b, t): return a + (b - a) * t


def main(out):
    os.makedirs(out, exist_ok=True); idx = []
    for i in range(1, 21):
        t = (i - 1) / 19
        balls = [6, 6, 6, 12, 12, 12, 12, 12, 12, 18, 18, 18, 18, 18, 18, 18, 24, 24, 24, 24][i - 1]
        wickets = 3 if i < 8 else 2   # fewer wickets later: getting out matters, so a revive is worth it
        mix = {"straight": round(lerp(1, .25, t), 2)}
        if i >= 3: mix["swing"] = round(lerp(.15, .25, t), 2)
        if i >= 5: mix["spin"] = round(lerp(.15, .2, t), 2)
        if i >= 8: mix["bouncer"] = .15
        if i >= 11: mix["yorker"] = round(lerp(.1, .2, t), 2)
        spd = [round(lerp(95, 125, t)), round(lerp(110, 148, t))]
        lv = {"$schema": "./level.schema.json", "id": i, "version": 1,
              "difficulty": "easy" if i <= 4 else "normal" if i <= 14 else "hard" if i < 20 else "super_hard",
              "venue": VENUES[(i - 1) // 5], "bowler": {"name": BOWLERS[(i - 1) % 5], "style": "spin" if mix.get("spin", 0) >= .2 and i % 2 == 0 else "pace", "speedKmh": spd},
              "balls": balls, "wickets": wickets, "target": 0, "deliveries": mix,
              "timing": {"perfectMs": round(lerp(55, 38, t)), "goodMs": round(lerp(120, 85, t))},
              "fielders": min(9, 2 + i // 3)}
        if i == 1: lv["tutorial"] = "cricket.tut.timing"
        if i == 3: lv["tutorial"] = "cricket.tut.swing"
        if i == 8: lv["tutorial"] = "cricket.tut.bouncer"
        if i == 11: lv["tutorial"] = "cricket.tut.yorker"
        goal = lerp(.97, .62, t) if i < 20 else .55
        # highest target whose win rate >= goal
        best = 1
        for tgt in range(1, balls * 6):
            lv["target"] = tgt
            if winrate(lv, 600, i) >= goal: best = tgt
            else: break
        lv["target"] = best
        w = winrate(lv, 3000, 999 + i); wr = winrate(lv, 3000, 999 + i, revive=True)
        lv["stars"] = {"2": {"ballsLeft": max(1, balls // 6)}, "3": {"ballsLeft": max(2, balls // 3), "wicketsLost": 0}}
        lv["sim"] = {"model": "avg-player-sigma42ms", "runs": 3000, "winRate": round(w, 2), "winRateWithRevive": round(wr, 2)}
        json.dump(lv, open(f"{out}/level-{i:03d}.json", "w"), indent=2)
        idx.append({"id": i, "file": f"level-{i:03d}.json", "difficulty": lv["difficulty"]})
        print(i, "balls", balls, "wk", wickets, "target", best, "win", round(w, 2), "w/revive", round(wr, 2))
    json.dump(idx, open(f"{out}/index.json", "w"), indent=2)


if __name__ == "__main__":
    main(sys.argv[1])
