"""Character rig: chibi proportions, gradients, tapered limbs. Original artwork."""
import math

INK = "#1D2B53"


def rot(px, py, ang, cx, cy):
    a = math.radians(ang)
    dx, dy = px - cx, py - cy
    return cx + dx * math.cos(a) - dy * math.sin(a), cy + dx * math.sin(a) + dy * math.cos(a)


def seg(pts, col, w, ow=7):
    d = "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in pts)
    return (f'<path d="{d}" fill="none" stroke="{INK}" stroke-width="{w + ow}" stroke-linecap="round" stroke-linejoin="round"/>'
            f'<path d="{d}" fill="none" stroke="{col}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>')


def limb_pts(x, y, ang, bend, l1, l2):
    a1 = math.radians(ang)
    kx, ky = x + l1 * math.sin(a1), y + l1 * math.cos(a1)
    a2 = math.radians(ang + bend)
    return (x, y), (kx, ky), (kx + l2 * math.sin(a2), ky + l2 * math.cos(a2)), ang + bend


def leg(hip, ang, bend, skin, shorts, shoe, sole="#fff", sock=None):
    (x, y), k, e, fa = limb_pts(hip[0], hip[1], ang, -bend, 26, 26)
    mid = ((x + k[0]) / 2 + (k[0] - x) * .15, (y + k[1]) / 2 + (k[1] - y) * .15)
    s = seg([(x, y), k, e], skin, 13) + seg([(x, y), mid], shorts, 17, 6)
    if sock:
        s += seg([((k[0] + e[0] * 2) / 3, (k[1] + e[1] * 2) / 3), e], sock, 13, 0)
    # shoe oriented along foot angle + 90
    fang = fa - 90
    s += (f'<g transform="translate({e[0]:.1f} {e[1]:.1f}) rotate({-fang + 0:.1f})">'
          f'<path d="M-9 -7 h14 q12 0 13 9 v4 h-28Z" fill="{shoe}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
          f'<rect x="-10" y="4" width="29" height="5" rx="2" fill="{sole}" stroke="{INK}" stroke-width="3"/></g>')
    return s


def arm(sh, ang, bend, skin, sleeve, glove=None):
    (x, y), k, e, _ = limb_pts(sh[0], sh[1], ang, bend, 19, 18)
    mid = (x + (k[0] - x) * .5, y + (k[1] - y) * .5)
    s = seg([(x, y), k, e], skin, 11) + seg([(x, y), mid], sleeve, 15, 6)
    s += f'<circle cx="{e[0]:.1f}" cy="{e[1]:.1f}" r="7.5" fill="{glove or skin}" stroke="{INK}" stroke-width="4"/>'
    return s, e


def head(cx, cy, tilt, o):
    skin, hair, cap, capd, face = o["skin"], o["hair"], o.get("cap"), o.get("capd"), o.get("face", "happy")
    g = [f'<g transform="rotate({tilt:.1f} {cx:.1f} {cy:.1f})">']
    # hair back + ear
    g.append(f'<path d="M{cx - 27} {cy + 2} q-4 -30 22 -33 q30 -2 32 26 q-12 -10 -30 -8 q-12 8 -24 15Z" fill="{hair}" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>')
    g.append(f'<ellipse cx="{cx}" cy="{cy + 2}" rx="26" ry="25" fill="url(#skinG)" stroke="{INK}" stroke-width="5"/>')
    g.append(f'<ellipse cx="{cx - 13}" cy="{cy + 6}" rx="6" ry="7.5" fill="{o["skind"]}" stroke="{INK}" stroke-width="3.5"/>')
    # front hair tuft
    if not cap:
        g.append(f'<path d="M{cx - 22} {cy - 10} q8 -22 34 -18 q10 2 16 14 q-10 -4 -16 0 q-6 -6 -14 -2 q-8 -2 -20 6Z" fill="{hair}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>')
    else:
        g.append(f'<path d="M{cx - 25} {cy - 4} q0 -30 27 -30 q26 0 27 26Z" fill="{cap}" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
                 f'<path d="M{cx + 12} {cy - 6} q18 -4 30 4 q-2 5 -8 5 h-24Z" fill="{capd}" stroke="{INK}" stroke-width="4.5" stroke-linejoin="round"/>'
                 f'<circle cx="{cx + 3}" cy="{cy - 18}" r="6" fill="#FFC93C" stroke="{INK}" stroke-width="2.5"/>'
                 f'<path d="M{cx - 14} {cy - 22} q6 -6 14 -7" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".55"/>')
    ex, ey = cx + 11, cy + 2
    if face == "hurt":
        g.append(f'<path d="M{ex - 5} {ey - 5} l10 10 M{ex + 5} {ey - 5} l-10 10" stroke="{INK}" stroke-width="3.5" stroke-linecap="round"/>'
                 f'<ellipse cx="{cx + 15}" cy="{cy + 16}" rx="4" ry="5" fill="{INK}"/>')
    elif face == "sad":
        g.append(f'<path d="M{ex - 5} {ey + 1} q5 -5 10 0" fill="none" stroke="{INK}" stroke-width="3.5" stroke-linecap="round"/>'
                 f'<path d="M{cx + 9} {cy + 17} q6 -5 12 0" fill="none" stroke="{INK}" stroke-width="3" stroke-linecap="round"/>')
    else:
        g.append(f'<ellipse cx="{ex}" cy="{ey}" rx="5.5" ry="7" fill="#fff" stroke="{INK}" stroke-width="2.5"/>'
                 f'<circle cx="{ex + 1.8}" cy="{ey + 1}" r="3.4" fill="{INK}"/><circle cx="{ex + 2.8}" cy="{ey - 1}" r="1.3" fill="#fff"/>'
                 f'<path d="M{ex - 5} {ey - 11} q6 -4 12 0" fill="none" stroke="{INK}" stroke-width="3" stroke-linecap="round"/>')
        if face == "focus":
            g.append(f'<path d="M{cx + 10} {cy + 15} h10" stroke="{INK}" stroke-width="3" stroke-linecap="round"/>')
        else:
            g.append(f'<path d="M{cx + 6} {cy + 13} q8 9 16 0 q-8 3 -16 0Z" fill="#fff" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>')
    g.append(f'<ellipse cx="{cx + 2}" cy="{cy + 13}" rx="5" ry="3" fill="#F2542D" opacity=".35"/>')
    g.append("</g>")
    return "".join(g)


def person(o, p, W=160, H=192, hip=(76, 120), shadow=True):
    """o: outfit dict; p: pose dict with lean, legF, legB, armF, armB, dy, tilt, prop(hand)->svg, bag."""
    hx, hy = hip[0], hip[1] + p.get("dy", 0)
    lean = p.get("lean", 6)
    sh = rot(hx + 2, hy - 38, lean, hx, hy)
    hc = rot(hx + 6, hy - 70, lean + p.get("tilt", 0) * .3, hx, hy)
    defs = (f'<defs><linearGradient id="skinG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{o["skinl"]}"/><stop offset="1" stop-color="{o["skin"]}"/></linearGradient>'
            f'<linearGradient id="shirtG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{o["shirtd"]}"/><stop offset=".55" stop-color="{o["shirt"]}"/><stop offset="1" stop-color="{o["shirtl"]}"/></linearGradient></defs>')
    s = [defs]
    if shadow:
        s.append(f'<ellipse cx="{hx}" cy="{H - 8}" rx="34" ry="6" fill="{INK}" opacity=".18"/>')
    s.append(arm(sh, *p["armB"], o["skind"], o["shirtd"], o.get("glove"))[0])
    s.append(leg((hx - 3, hy), *p["legB"], o["skind"], o["shortsd"], o["shoed"], sock=o.get("sockd")))
    if p.get("bag"):
        bx, by = rot(hx - 22, hy - 36, lean, hx, hy)
        s.append(f'<g transform="rotate({lean} {bx:.1f} {by:.1f})"><rect x="{bx - 16:.1f}" y="{by - 18:.1f}" width="30" height="40" rx="7" fill="#FF9F1C" stroke="{INK}" stroke-width="5"/>'
                 f'<rect x="{bx - 16:.1f}" y="{by - 18:.1f}" width="30" height="10" rx="5" fill="#F2542D" stroke="{INK}" stroke-width="4"/>'
                 f'<circle cx="{bx - 1:.1f}" cy="{by + 7:.1f}" r="7" fill="#FFC93C" stroke="{INK}" stroke-width="3"/></g>')
    # torso
    s.append(f'<g transform="rotate({lean} {hx} {hy})">'
             f'<path d="M{hx - 17} {hy + 4} q-3 -26 2 -40 q16 -9 32 0 q5 14 2 40 q-18 6 -36 0Z" fill="url(#shirtG)" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
             f'<path d="M{hx - 6} {hy - 38} l8 10 l8 -10" fill="none" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round"/>'
             + (f'<path d="M{hx - 8} {hy - 26} q8 3 16 0" fill="none" stroke="{o["stripe"]}" stroke-width="5"/>' if o.get("stripe") else "")
             + f'<path d="M{hx - 18} {hy - 4} q18 7 37 0 l1 10 q-20 6 -39 0Z" fill="{o["shorts"]}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/></g>')
    s.append(head(hc[0], hc[1], lean * .5 + p.get("tilt", 0), o))
    s.append(leg((hx + 3, hy), *p["legF"], o["skin"], o["shorts"], o["shoe"], sock=o.get("sock")))
    a, hand = arm(sh, *p["armF"], o["skin"], o["shirt"], o.get("glove"))
    if p.get("prop_under"):
        s.append(p["prop"](hand))
        s.append(a)
    else:
        s.append(a)
        if p.get("prop"):
            s.append(p["prop"](hand))
    if p.get("prop_after"):
        s.append(p["prop_after"](hand))
    body = "".join(s)
    if p.get("rotate"):
        r, cx, cy, tx, ty = p["rotate"]
        body = f'<g transform="translate({tx} {ty}) rotate({r} {cx} {cy})">{body}</g>'
    return body


RIDER = dict(skin="#B9784A", skinl="#D9A06E", skind="#94592F", hair="#2B2238", cap="#FF9F1C", capd="#F2542D",
             shirt="#1FA398", shirtl="#3CC7B8", shirtd="#16807A", stripe="#FFC93C", shorts="#2C3E73", shortsd="#1F2C55",
             shoe="#E84A7F", shoed="#B8325E")
BATTER = dict(skin="#A86A3E", skinl="#CF915F", skind="#83502B", hair="#231B2E", cap="#2F80ED", capd="#1D5FB8",
              shirt="#FFFFFF", shirtl="#FFFFFF", shirtd="#D9DEE8", stripe="#FF9F1C", shorts="#E9EDF5", shortsd="#C5CCDA",
              shoe="#FFFFFF", shoed="#D9DEE8", glove="#FFFFFF", sock="#FFFFFF", sockd="#D9DEE8")
BOWLER = dict(skin="#C68A5A", skinl="#E0AC7E", skind="#9C653A", hair="#1E1A26", cap=None,
              shirt="#5BBA47", shirtl="#7ED46B", shirtd="#3F8F30", stripe="#FFFFFF", shorts="#2C3E73", shortsd="#1F2C55",
              shoe="#FFFFFF", shoed="#D9DEE8")
