"""Checks every runner pattern is physically passable at every stage speed it can appear in.
Usage: python3 validate_runner.py games/runner/levels"""
import json, sys
d = sys.argv[1]; P = json.load(open(f"{d}/patterns.json"))["patterns"]; S = json.load(open(f"{d}/stages.json"))
T = {"jump": S["player"]["jumpTimeS"], "slide": S["player"]["slideTimeS"]}; MARGIN = .15; bad = []
for st in S["stages"]:
    v = st["speed"]
    for name, pt in P.items():
        if str(pt["tier"]) not in st["tiers"]: continue
        obs = sorted([i for i in pt["items"] if "act" in i], key=lambda i: i["x"])
        for a, b in zip(obs, obs[1:]):
            rel = v + abs(b.get("moves", {}).get("speed", 0))
            if (b["x"] - a["x"]) / rel < T[a["act"]] + MARGIN: bad.append((st["fromM"], name, a["x"], b["x"]))
        if obs and (pt["len"] - obs[-1]["x"] + st["gapM"][0] + 5) / v < T[obs[-1]["act"]] + MARGIN: bad.append((st["fromM"], name, "boundary"))
print("OK" if not bad else bad); sys.exit(1 if bad else 0)
