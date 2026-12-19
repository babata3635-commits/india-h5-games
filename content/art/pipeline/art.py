"""Original vector art for khelo24 Sun games. Emits SVG sources to <out>/<pack>/<name>.svg
plus manifest.json [{pack,name,w,h}]. All shapes are drawn here from scratch (original work)."""
import json, math, os, sys

OUT = sys.argv[1]
INK = "#1D2B53"
C = dict(gold="#FFC93C", saffron="#FF9F1C", orange="#F2542D", ink=INK, sky="#7FD1F2",
         teal="#1FA398", leaf="#5BBA47", rose="#E84A7F", purple="#7B4FC9", cream="#FFF4DC",
         white="#FFFFFF", skin="#C98B5E", skin_d="#A86F45", grey="#9AA5B8", lgrey="#D9DEE8",
         brown="#8A5A3B", blue="#2F80ED", red="#E23B3B", dgreen="#2E7D32")
SW = 5
items = []


def svg(w, h, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{body}</svg>'


def add(pack, name, w, h, body):
    d = os.path.join(OUT, pack)
    os.makedirs(d, exist_ok=True)
    open(os.path.join(d, name + ".svg"), "w").write(svg(w, h, body))
    items.append(dict(pack=pack, name=name, w=w, h=h))


def st(fill, sw=SW, extra=""):
    return f'fill="{fill}" stroke="{INK}" stroke-width="{sw}" stroke-linejoin="round" stroke-linecap="round" {extra}'


def star_pts(cx, cy, n, r1, r2, rot=-90):
    pts = []
    for i in range(n * 2):
        r = r1 if i % 2 == 0 else r2
        a = math.radians(rot + i * 180 / n)
        pts.append(f"{cx + r * math.cos(a):.1f},{cy + r * math.sin(a):.1f}")
    return " ".join(pts)


def shine(cx, cy, rx, ry, rot=-30, op=0.45):
    return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="#fff" opacity="{op}" transform="rotate({rot} {cx} {cy})"/>'


# ---------------------------------------------------------------- common UI
def sun_body(cx, cy, r, face=True):
    rays = f'<polygon points="{star_pts(cx, cy, 12, r * 1.45, r * 1.05, -90)}" {st(C["saffron"])}/>'
    disc = f'<circle cx="{cx}" cy="{cy}" r="{r}" {st(C["gold"])}/>'
    f = ""
    if face:
        e = r * 0.28
        f = (f'<circle cx="{cx - e}" cy="{cy - r * 0.12}" r="{r * 0.09}" fill="{INK}"/>'
             f'<circle cx="{cx + e}" cy="{cy - r * 0.12}" r="{r * 0.09}" fill="{INK}"/>'
             f'<path d="M{cx - r * 0.33} {cy + r * 0.18} Q{cx} {cy + r * 0.52} {cx + r * 0.33} {cy + r * 0.18}" fill="none" stroke="{INK}" stroke-width="{SW}" stroke-linecap="round"/>'
             f'<circle cx="{cx - r * 0.55}" cy="{cy + r * 0.2}" r="{r * 0.12}" fill="{C["orange"]}" opacity=".5"/>'
             f'<circle cx="{cx + r * 0.55}" cy="{cy + r * 0.2}" r="{r * 0.12}" fill="{C["orange"]}" opacity=".5"/>')
    return rays + disc + shine(cx - r * 0.4, cy - r * 0.45, r * 0.25, r * 0.12) + f


add("ui", "sun", 128, 128, sun_body(64, 64, 38))
add("ui", "sun_plain", 128, 128, sun_body(64, 64, 38, face=False))
# Sun 货币符号（方案 A「太阳 S」）：sun_mark 用于价格/余额，sun_coin 是游戏里可拾取的金币。
# sun / sun_plain 保留为装饰用的太阳（如跑酷天空），不再代表货币。
from sun_symbol import icon as sun_mark_icon
add("ui", "sun_mark", 128, 128, sun_mark_icon(128))
add("ui", "sun_coin", 96, 96, sun_mark_icon(96))
add("ui", "star", 96, 96, f'<polygon points="{star_pts(48, 50, 5, 40, 18)}" {st(C["gold"])}/>' + shine(38, 32, 8, 4))
add("ui", "star_empty", 96, 96, f'<polygon points="{star_pts(48, 50, 5, 40, 18)}" {st(C["lgrey"])}/>')
heart = "M64 108 C20 78 10 54 22 36 C34 18 56 22 64 40 C72 22 94 18 106 36 C118 54 108 78 64 108Z"
add("ui", "revive", 128, 128, f'<path d="{heart}" {st(C["rose"])}/>' + shine(40, 42, 10, 6) +
    f'<path d="M64 52 v32 M48 68 h32" stroke="#fff" stroke-width="10" stroke-linecap="round"/>')
add("ui", "skip_level", 128, 128,
    f'<rect x="10" y="10" width="108" height="108" rx="26" {st(C["teal"])}/>'
    f'<path d="M34 40 L60 64 L34 88Z M62 40 L88 64 L62 88Z" {st("#fff", 4)}/>'
    f'<rect x="90" y="40" width="9" height="48" rx="3" {st("#fff", 4)}/>')
add("ui", "extra_moves", 128, 128,
    f'<rect x="10" y="10" width="108" height="108" rx="26" {st(C["purple"])}/>'
    f'<path d="M40 36 h48 l-10 22 h10 l-48 40 l12 -30 h-14Z" fill="{C["gold"]}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
    f'<circle cx="96" cy="96" r="20" {st(C["leaf"], 4)}/><path d="M96 86 v20 M86 96 h20" stroke="#fff" stroke-width="6" stroke-linecap="round"/>')
add("ui", "hint", 128, 128,
    f'<path d="M64 14 C36 14 24 36 28 56 C31 70 42 76 44 90 h40 C86 76 97 70 100 56 C104 36 92 14 64 14Z" {st(C["gold"])}/>'
    f'<rect x="44" y="90" width="40" height="12" rx="4" {st(C["grey"], 4)}/><rect x="48" y="102" width="32" height="12" rx="5" {st(C["grey"], 4)}/>'
    f'<path d="M56 74 L64 50 L72 74" fill="none" stroke="{C["saffron"]}" stroke-width="5" stroke-linecap="round"/>' + shine(48, 36, 10, 6))
add("ui", "reroll", 128, 128,
    f'<rect x="20" y="20" width="88" height="88" rx="20" {st("#fff")}/>'
    + "".join(f'<circle cx="{x}" cy="{y}" r="8" fill="{C["orange"]}"/>' for x, y in [(44, 44), (84, 44), (64, 64), (44, 84), (84, 84)])
    + f'<path d="M104 18 a50 50 0 0 1 8 36" fill="none" stroke="{C["teal"]}" stroke-width="7" stroke-linecap="round"/><path d="M104 56 l10 -4 l2 -12" fill="none" stroke="{C["teal"]}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>')
add("ui", "shield", 128, 128,
    f'<path d="M64 10 L108 26 C108 72 92 100 64 118 C36 100 20 72 20 26Z" {st(C["sky"])}/>'
    f'<path d="M64 24 L94 35 C94 68 83 88 64 102Z" fill="#fff" opacity=".45"/>'
    f'<circle cx="64" cy="60" r="16" {st(C["gold"], 4)}/>')
add("ui", "key", 128, 128,
    f'<circle cx="40" cy="64" r="24" {st(C["gold"])}/><circle cx="40" cy="64" r="9" {st(C["cream"], 4)}/>'
    f'<path d="M62 56 h50 v16 h-8 v12 h-12 v-12 h-8 v10 h-12 v-10 h-10Z" {st(C["gold"])}/>' + shine(32, 50, 8, 4))
add("ui", "lock", 128, 128,
    f'<path d="M40 58 v-14 a24 24 0 0 1 48 0 v14" fill="none" stroke="{INK}" stroke-width="16"/>'
    f'<path d="M40 58 v-14 a24 24 0 0 1 48 0 v14" fill="none" stroke="{C["grey"]}" stroke-width="7"/>'
    f'<rect x="26" y="56" width="76" height="60" rx="12" {st(C["saffron"])}/><circle cx="64" cy="80" r="7" fill="{INK}"/><rect x="61" y="82" width="6" height="18" rx="3" fill="{INK}"/>')


def round_btn(name, fill, glyph):
    add("ui", name, 96, 96, f'<circle cx="48" cy="51" r="40" fill="{INK}"/><circle cx="48" cy="46" r="40" {st(fill)}/>' + shine(34, 28, 12, 6, op=.35) + glyph)


W = 'stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"'
round_btn("btn_pause", C["teal"], f'<path d="M38 30 v32 M58 30 v32" {W}/>')
round_btn("btn_play", C["leaf"], f'<path d="M38 28 L66 46 L38 64Z" fill="#fff" {W}/>')
round_btn("btn_close", C["orange"], f'<path d="M34 32 L62 60 M62 32 L34 60" {W}/>')
round_btn("btn_home", C["teal"], f'<path d="M28 48 L48 30 L68 48 M34 44 v20 h28 v-20" fill="none" {W}/>')
round_btn("btn_retry", C["saffron"], f'<path d="M66 46 a18 18 0 1 1 -6 -13" fill="none" {W}/><path d="M62 24 v11 h-11" fill="none" {W}/>')
round_btn("btn_settings", C["purple"], f'<circle cx="48" cy="46" r="10" fill="none" {W}/>' + "".join(
    f'<path d="M{48 + 16 * math.cos(math.radians(a)):.1f} {46 + 16 * math.sin(math.radians(a)):.1f} L{48 + 24 * math.cos(math.radians(a)):.1f} {46 + 24 * math.sin(math.radians(a)):.1f}" {W}/>' for a in range(0, 360, 60)))
round_btn("btn_sound_on", C["teal"], f'<path d="M28 38 h10 l12 -10 v36 l-12 -10 h-10Z" fill="#fff" {W}/><path d="M60 36 q8 10 0 20 M66 30 q14 16 0 32" fill="none" {W}/>')
round_btn("btn_sound_off", C["grey"], f'<path d="M28 38 h10 l12 -10 v36 l-12 -10 h-10Z" fill="#fff" {W}/><path d="M60 36 l14 20 M74 36 l-14 20" {W}/>')
NOTE = (f'<path d="M40 60 V30 L66 24 V54" fill="none" {W}/><path d="M40 33 L66 27" stroke="#fff" stroke-width="10" stroke-linecap="round"/>'
        f'<ellipse cx="33" cy="61" rx="9" ry="7" fill="#fff" transform="rotate(-20 33 61)"/><ellipse cx="59" cy="55" rx="9" ry="7" fill="#fff" transform="rotate(-20 59 55)"/>')
round_btn("btn_music_on", C["saffron"], NOTE)
round_btn("btn_music_off", C["grey"], NOTE + f'<path d="M24 24 L72 70" stroke="{C["grey"]}" stroke-width="16" stroke-linecap="round"/><path d="M24 24 L72 70" {W}/>')
for nm, fill, sh in [("btn_primary", C["saffron"], C["orange"]), ("btn_secondary", C["teal"], "#167A72"), ("btn_disabled", C["lgrey"], C["grey"])]:
    add("ui", nm, 240, 96, f'<rect x="4" y="12" width="232" height="80" rx="40" fill="{sh}" stroke="{INK}" stroke-width="{SW}"/>'
        f'<rect x="4" y="4" width="232" height="78" rx="39" {st(fill)}/><rect x="28" y="14" width="150" height="14" rx="7" fill="#fff" opacity=".35"/>')
add("ui", "panel", 192, 192, f'<rect x="4" y="4" width="184" height="184" rx="28" {st(C["cream"])}/><rect x="16" y="16" width="160" height="160" rx="20" fill="none" stroke="{C["gold"]}" stroke-width="3" stroke-dasharray="2 8"/>')
add("ui", "pill_balance", 240, 72, f'<rect x="4" y="6" width="232" height="60" rx="30" fill="{INK}" opacity=".85"/><rect x="4" y="6" width="232" height="60" rx="30" fill="none" stroke="{C["gold"]}" stroke-width="4"/>')
add("ui", "badge_new", 96, 96, f'<polygon points="{star_pts(48, 48, 14, 44, 36)}" {st(C["rose"], 4)}/>')

# ---------------------------------------------------------------- runner (side view, "tiffin dash")
def limb(x, y, ang, l1, l2, bend, color, w=12, foot=None):
    """two-segment limb from (x,y); ang in degrees from straight down; bend = knee/elbow angle."""
    a1 = math.radians(ang)
    kx, ky = x + l1 * math.sin(a1), y + l1 * math.cos(a1)
    a2 = math.radians(ang + bend)
    ex, ey = kx + l2 * math.sin(a2), ky + l2 * math.cos(a2)
    s = (f'<path d="M{x:.1f} {y:.1f} L{kx:.1f} {ky:.1f} L{ex:.1f} {ey:.1f}" fill="none" stroke="{INK}" stroke-width="{w + 8}" stroke-linecap="round" stroke-linejoin="round"/>'
         f'<path d="M{x:.1f} {y:.1f} L{kx:.1f} {ky:.1f} L{ex:.1f} {ey:.1f}" fill="none" stroke="{color}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>')
    if foot:
        s += f'<ellipse cx="{ex + 6:.1f}" cy="{ey + 2:.1f}" rx="12" ry="7" {st(foot, 4)}/>'
    return s


from chars import person, RIDER, BATTER, BOWLER
run_cycle = [  # legF, legB, armF, armB, dy
    ((-45, 70), (40, 20), (45, -80), (-50, -50), 0),
    ((-15, 95), (25, 35), (25, -80), (-30, -50), -4),
    ((20, 60), (-5, 70), (-10, -70), (15, -70), -7),
    ((40, 20), (-45, 70), (-50, -50), (45, -80), 0),
    ((25, 35), (-15, 95), (-30, -50), (25, -80), -4),
    ((-5, 70), (20, 60), (15, -70), (-10, -70), -7)]
for i, (lf, lb, af, ab, dy) in enumerate(run_cycle):
    add("runner", f"hero_run_{i}", 160, 200, person(RIDER, dict(lean=12, legF=lf, legB=lb, armF=af, armB=ab, dy=dy, bag=True), H=200, hip=(76, 124)))
add("runner", "hero_jump", 160, 200, person(RIDER, dict(lean=4, legF=(40, 100), legB=(-30, 110), armF=(150, -30), armB=(-150, 30), dy=-14, bag=True), H=200, hip=(76, 124), shadow=False))
add("runner", "hero_slide", 192, 160, person(RIDER, dict(lean=-62, legF=(80, 15), legB=(95, 0), armF=(-100, 30), armB=(-60, 10), bag=False, tilt=30,
                                                         rotate=(0, 0, 0, 30, -20)), W=192, H=160, hip=(76, 140), shadow=False))
add("runner", "hero_hit", 160, 200, person(dict(RIDER, face="hurt"), dict(lean=-16, legF=(30, 30), legB=(-20, 20), armF=(160, -20), armB=(-160, 20), bag=True, tilt=-10), H=200, hip=(76, 124)))

# obstacles
add("runner", "obs_barrier", 160, 112,
    f'<rect x="24" y="40" width="12" height="68" {st(C["grey"], 4)}/><rect x="124" y="40" width="12" height="68" {st(C["grey"], 4)}/>'
    f'<rect x="8" y="22" width="144" height="34" rx="6" {st("#fff")}/>'
    + "".join(f'<path d="M{20 + i * 30} 25 l18 0 l-14 28 l-18 0Z" fill="{C["orange"]}"/>' for i in range(5))
    + f'<rect x="8" y="22" width="144" height="34" rx="6" fill="none" stroke="{INK}" stroke-width="{SW}"/>')
add("runner", "obs_cone", 80, 104,
    f'<path d="M40 6 L66 90 H14Z" {st(C["saffron"])}/><path d="M30 40 h20 l4 14 h-28Z" fill="#fff"/>'
    f'<rect x="4" y="86" width="72" height="14" rx="5" {st(C["saffron"])}/>')
add("runner", "obs_crates", 128, 128,
    "".join(f'<rect x="{x}" y="{y}" width="56" height="56" rx="5" {st(C["brown"])}/><path d="M{x + 6} {y + 6} L{x + 50} {y + 50} M{x + 50} {y + 6} L{x + 6} {y + 50}" stroke="#6B4226" stroke-width="5"/>'
            for x, y in [(8, 68), (64, 68), (36, 14)]))
add("runner", "obs_puddle", 160, 48, f'<ellipse cx="80" cy="26" rx="74" ry="17" {st("#4FA3D1")}/><ellipse cx="60" cy="22" rx="26" ry="5" fill="#fff" opacity=".5"/>')
add("runner", "obs_banner", 192, 160,
    f'<rect x="10" y="0" width="10" height="160" {st(C["brown"], 4)}/><rect x="172" y="0" width="10" height="160" {st(C["brown"], 4)}/>'
    f'<path d="M14 40 Q96 64 178 40 L178 92 Q96 116 14 92Z" {st(C["rose"])}/>'
    + "".join(f'<polygon points="{star_pts(52 + i * 44, 76, 6, 12, 6)}" fill="{C["gold"]}"/>' for i in range(3)))
add("runner", "obs_clothesline", 224, 112,
    f'<path d="M0 20 Q112 44 224 20" fill="none" stroke="{INK}" stroke-width="4"/>'
    + "".join(f'<path d="M{x} {28 + (x - 112) ** 2 / -1400 + 14} h{wd} v{ht} h-{wd}Z" {st(col, 4)}/>' for x, wd, ht, col in
              [(24, 44, 56, C["sky"]), (82, 50, 70, C["gold"]), (148, 46, 52, C["leaf"])]))
dog = lambda legs: (f'<ellipse cx="68" cy="52" rx="38" ry="20" {st("#C49A6C")}/>'
                    f'<circle cx="108" cy="36" r="18" {st("#C49A6C")}/><ellipse cx="124" cy="44" rx="12" ry="8" {st("#D8B68C", 4)}/><path d="M98 22 q-8 4 -6 24 q10 -4 12 -20Z" {st("#8A5A3B", 4)}/>'
                    f'<circle cx="114" cy="34" r="3" fill="{INK}"/><ellipse cx="134" cy="40" rx="5" ry="4" fill="{INK}"/>'
                    f'<path d="M30 44 q-20 -14 -18 -30" fill="none" stroke="{INK}" stroke-width="9" stroke-linecap="round"/><path d="M30 44 q-20 -14 -18 -30" fill="none" stroke="#C49A6C" stroke-width="4" stroke-linecap="round"/>'
                    + "".join(f'<path d="M{x} 64 l{dx} 24" stroke="{INK}" stroke-width="11" stroke-linecap="round"/><path d="M{x} 64 l{dx} 24" stroke="#C49A6C" stroke-width="5" stroke-linecap="round"/>' for x, dx in legs))
add("runner", "obs_dog_0", 148, 96, dog([(44, -10), (54, 8), (86, -8), (96, 10)]))
add("runner", "obs_dog_1", 148, 96, dog([(44, 10), (54, -8), (86, 8), (96, -10)]))
add("runner", "pick_tiffin", 96, 96,
    f'<path d="M30 20 q18 -16 36 0" fill="none" stroke="{INK}" stroke-width="5"/>'
    + "".join(f'<rect x="22" y="{y}" width="52" height="22" rx="6" {st(C["lgrey"], 4)}/>' for y in (22, 44, 66))
    + f'<rect x="22" y="30" width="52" height="4" fill="{C["saffron"]}"/><rect x="22" y="52" width="52" height="4" fill="{C["saffron"]}"/><rect x="22" y="74" width="52" height="4" fill="{C["saffron"]}"/>')
add("runner", "pick_magnet", 96, 96,
    f'<path d="M22 20 v34 a26 26 0 0 0 52 0 v-34 h-18 v34 a8 8 0 0 1 -16 0 v-34Z" {st(C["red"])}/>'
    f'<rect x="22" y="14" width="18" height="16" {st("#fff", 4)}/><rect x="56" y="14" width="18" height="16" {st("#fff", 4)}/>')
add("runner", "fx_shield_bubble", 192, 192, f'<circle cx="96" cy="96" r="88" fill="{C["sky"]}" fill-opacity=".25" stroke="{C["sky"]}" stroke-width="6"/>' + shine(60, 50, 26, 12, op=.5))

# backgrounds (tile horizontally, 1024 wide)
sky = (f'<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7FD1F2"/><stop offset="1" stop-color="#FFE7B0"/></linearGradient></defs>'
       f'<rect width="512" height="1024" fill="url(#g)"/>')
add("runner_bg", "bg_sky", 512, 1024, sky)
import random
random.seed(7)
far = ""
x = 0
while x < 1024:
    w = random.randint(60, 120); h = random.randint(120, 300)
    far += f'<rect x="{x}" y="{400 - h}" width="{w}" height="{h}" fill="#B9A6D6"/>'
    if random.random() < .3:
        far += f'<path d="M{x + w / 2 - 22} {400 - h} a22 22 0 0 1 44 0Z" fill="#B9A6D6"/><rect x="{x + w / 2 - 2}" y="{400 - h - 38}" width="4" height="16" fill="#B9A6D6"/>'
    x += w
add("runner_bg", "bg_far", 1024, 400, far)
near = ""
x = 0
cols = [C["rose"], C["sky"], C["gold"], C["leaf"], "#F5A6C0", C["saffron"]]
i = 0
while x < 1024:
    w = 128 if x + 128 <= 1024 else 1024 - x
    h = [250, 300, 220, 280][i % 4]
    c = cols[i % len(cols)]
    near += (f'<rect x="{x}" y="{360 - h}" width="{w}" height="{h}" fill="{c}" stroke="{INK}" stroke-width="4"/>'
             f'<rect x="{x + 18}" y="{360 - h + 30}" width="34" height="40" rx="17" fill="#FFF4DC" stroke="{INK}" stroke-width="3"/>'
             f'<rect x="{x + 72}" y="{360 - h + 30}" width="34" height="40" rx="17" fill="#FFF4DC" stroke="{INK}" stroke-width="3"/>'
             f'<path d="M{x + 6} 250 h{w - 12} l-10 24 h-{w - 32}Z" fill="{["#fff", C["teal"]][i % 2]}" stroke="{INK}" stroke-width="3"/>'
             f'<rect x="{x + 34}" y="282" width="60" height="78" fill="#4B3B6B"/>')
    x += w; i += 1
add("runner_bg", "bg_near", 1024, 360, near)
add("runner_bg", "ground", 256, 160,
    f'<rect width="256" height="160" fill="#6B6F80"/><rect width="256" height="18" fill="#C9C3B3"/><rect y="18" width="256" height="6" fill="{INK}"/>'
    f'<rect x="20" y="86" width="90" height="10" rx="5" fill="#fff" opacity=".8"/><rect x="148" y="86" width="90" height="10" rx="5" fill="#fff" opacity=".8"/>')

# ---------------------------------------------------------------- match3 tiles (128)
def tile(name, body):
    add("match3", name, 128, 128, body)


tile("tile_chili", f'<path d="M30 40 C30 80 64 112 104 108 C84 100 60 80 52 40Z" {st(C["red"])}/>'
     f'<path d="M30 40 q8 -12 22 0 q-2 -18 10 -24" fill="none" stroke="{INK}" stroke-width="12" stroke-linecap="round"/>'
     f'<path d="M30 40 q8 -12 22 0 q-2 -18 10 -24" fill="none" stroke="{C["leaf"]}" stroke-width="5" stroke-linecap="round"/>' + shine(46, 66, 6, 16, rot=-35))
tile("tile_marigold", "".join(f'<circle cx="{64 + 30 * math.cos(math.radians(a)):.1f}" cy="{64 + 30 * math.sin(math.radians(a)):.1f}" r="20" {st(C["saffron"], 4)}/>' for a in range(0, 360, 40))
     + f'<circle cx="64" cy="64" r="24" {st(C["orange"], 4)}/><circle cx="58" cy="58" r="7" fill="#fff" opacity=".4"/>')
tile("tile_mango", f'<path d="M64 18 C100 22 112 60 100 88 C88 114 46 116 30 92 C16 70 34 52 46 40 C52 30 54 20 64 18Z" {st(C["gold"])}/>'
     f'<path d="M64 18 q10 -8 24 -4 q-8 12 -24 4Z" {st(C["leaf"], 4)}/>' + shine(84, 50, 8, 14, rot=20))
tile("tile_leaf", f'<path d="M20 108 C20 50 54 18 112 16 C110 74 78 108 20 108Z" {st(C["leaf"])}/>'
     f'<path d="M24 104 L96 32 M50 78 l-2 -22 M70 58 l-2 -20 M50 78 l22 2 M70 58 l20 2" fill="none" stroke="{C["dgreen"]}" stroke-width="4" stroke-linecap="round"/>')
tile("tile_drop", f'<path d="M64 12 C80 40 104 60 104 82 a40 40 0 0 1 -80 0 C24 60 48 40 64 12Z" {st(C["blue"])}/>'
     f'<ellipse cx="64" cy="82" rx="18" ry="20" fill="{C["teal"]}" stroke="{INK}" stroke-width="3"/><circle cx="64" cy="84" r="8" fill="{INK}"/>' + shine(50, 54, 6, 12, rot=20))
tile("tile_brinjal", f'<path d="M60 36 C96 34 112 70 100 98 C90 118 52 120 38 96 C26 76 30 50 60 36Z" {st(C["purple"])}/>'
     f'<path d="M44 40 q16 -10 32 0 q-6 -8 -16 -10 l2 -18 h-8 l2 18 q-10 2 -12 10Z" {st(C["leaf"], 4)}/>' + shine(56, 70, 7, 16, rot=30))
tile("cell_light", f'<rect x="2" y="2" width="124" height="124" rx="18" fill="#FFF4DC" opacity=".92"/>')
tile("cell_dark", f'<rect x="2" y="2" width="124" height="124" rx="18" fill="#F3DFB7" opacity=".92"/>')
tile("jelly", f'<rect x="4" y="4" width="120" height="120" rx="20" fill="{C["rose"]}" fill-opacity=".45" stroke="{C["rose"]}" stroke-width="5"/>' + shine(36, 26, 18, 6, rot=0, op=.6))
tile("crate_2", f'<rect x="6" y="6" width="116" height="116" rx="12" {st(C["brown"])}/><rect x="20" y="20" width="88" height="88" rx="6" fill="#A0704C" stroke="#6B4226" stroke-width="5"/>'
     f'<path d="M22 22 L106 106 M106 22 L22 106" stroke="#6B4226" stroke-width="8"/>' + "".join(f'<circle cx="{x}" cy="{y}" r="5" fill="{INK}"/>' for x, y in [(16, 16), (112, 16), (16, 112), (112, 112)]))
tile("crate_1", f'<rect x="6" y="6" width="116" height="116" rx="12" {st(C["brown"])}/><rect x="20" y="20" width="88" height="88" rx="6" fill="#A0704C" stroke="#6B4226" stroke-width="5"/>'
     f'<path d="M22 22 L106 106" stroke="#6B4226" stroke-width="8"/><path d="M40 14 l14 30 l-12 18 l18 30 l-6 30" fill="none" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>')
tile("stone", f'<path d="M14 40 L40 12 H92 L116 44 L110 100 L80 118 H40 L14 96Z" {st(C["grey"])}/><path d="M36 40 l20 -10 M70 90 l24 -6" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".5"/>')
tile("sel_ring", f'<rect x="4" y="4" width="120" height="120" rx="22" fill="none" stroke="#fff" stroke-width="8"/><rect x="4" y="4" width="120" height="120" rx="22" fill="none" stroke="{C["gold"]}" stroke-width="4"/>')
tile("hint_glow", f'<defs><radialGradient id="h"><stop offset=".5" stop-color="#FFF6C8" stop-opacity="0"/><stop offset="1" stop-color="#FFE066" stop-opacity=".95"/></radialGradient></defs><rect x="0" y="0" width="128" height="128" rx="24" fill="url(#h)"/>')
tile("ov_line_h", f'<path d="M8 64 h112" stroke="#fff" stroke-width="16" stroke-linecap="round" opacity=".85"/><path d="M8 64 h112" stroke="{INK}" stroke-width="4" stroke-dasharray="10 10" stroke-linecap="round"/>')
tile("ov_line_v", f'<path d="M64 8 v112" stroke="#fff" stroke-width="16" stroke-linecap="round" opacity=".85"/><path d="M64 8 v112" stroke="{INK}" stroke-width="4" stroke-dasharray="10 10" stroke-linecap="round"/>')
tile("ov_bomb", f'<polygon points="{star_pts(64, 64, 8, 60, 40)}" fill="none" stroke="#fff" stroke-width="8" stroke-linejoin="round"/><polygon points="{star_pts(64, 64, 8, 60, 40)}" fill="none" stroke="{C["orange"]}" stroke-width="4" stroke-linejoin="round"/>')
tile("tile_rainbow", f'<circle cx="64" cy="64" r="50" {st("#fff")}/>' + "".join(
    f'<path d="M64 64 L{64 + 46 * math.cos(math.radians(a)):.1f} {64 + 46 * math.sin(math.radians(a)):.1f} A46 46 0 0 1 {64 + 46 * math.cos(math.radians(a + 60)):.1f} {64 + 46 * math.sin(math.radians(a + 60)):.1f}Z" fill="{c}"/>'
    for a, c in zip(range(0, 360, 60), [C["red"], C["saffron"], C["gold"], C["leaf"], C["blue"], C["purple"]])) + f'<circle cx="64" cy="64" r="16" {st("#fff", 4)}/>')
tile("fx_spark", f'<polygon points="{star_pts(64, 64, 4, 56, 10)}" fill="#fff"/><polygon points="{star_pts(64, 64, 4, 30, 6, -45)}" fill="{C["gold"]}"/>')
add("match3_bg", "bg_board", 720, 1280,
    f'<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFB347"/><stop offset="1" stop-color="#E84A7F"/></linearGradient>'
    f'<pattern id="p" width="120" height="120" patternUnits="userSpaceOnUse"><polygon points="{star_pts(60, 60, 8, 22, 10)}" fill="#fff" opacity=".12"/></pattern></defs>'
    f'<rect width="720" height="1280" fill="url(#g)"/><rect width="720" height="1280" fill="url(#p)"/>')

# ---------------------------------------------------------------- cricket (side view, gully cricket)
def batprop(ang):
    def f(h):
        x, y = h
        return (f'<g transform="translate({x:.1f} {y:.1f}) rotate({ang})">'
                f'<rect x="-4.5" y="-10" width="9" height="26" rx="3" fill="#2B2238" stroke="{INK}" stroke-width="3"/>'
                f'<path d="M-10 14 h20 v58 q0 10 -10 10 q-10 0 -10 -10Z" fill="#F0CF8E" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
                f'<path d="M-3 22 v50" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".6"/></g>')
    return f


def batter(bat, lean, legF, legB, armF, armB, face="focus", under=False):
    return person(dict(BATTER, face=face), dict(lean=lean, legF=legF, legB=legB, armF=armF, armB=armB, prop=batprop(bat), prop_under=under),
                  W=240, H=248, hip=(100, 164))


add("cricket", "bat_stance", 240, 248, batter(20, 8, (12, -4), (-14, 4), (25, -55), (35, -45), under=True))
add("cricket", "bat_backlift", 240, 248, batter(150, 0, (10, -4), (-16, 4), (-30, -120), (-20, -110)))
add("cricket", "bat_swing", 240, 248, batter(-95, 10, (35, -30), (-22, 10), (75, -10), (70, -5)))
add("cricket", "bat_follow", 240, 248, batter(-170, 14, (40, -40), (-26, 20), (150, -40), (140, -30)))
add("cricket", "bat_out", 240, 248, batter(10, -6, (6, 0), (-6, 0), (10, -10), (20, -10), face="sad", under=True))


def ballprop(h):
    return f'<circle cx="{h[0]:.1f}" cy="{h[1]:.1f}" r="7" fill="#E23B3B" stroke="{INK}" stroke-width="3"/>'


def bowler(armF, armB, legF, legB, lean, ball=True, face="focus"):
    return person(dict(BOWLER, face=face), dict(lean=lean, legF=legF, legB=legB, armF=armF, armB=armB, prop=ballprop if ball else None),
                  W=176, H=216, hip=(84, 146))


add("cricket", "bowl_run_0", 176, 216, bowler((-40, -40), (40, -60), (-40, 70), (40, 20), 10))
add("cricket", "bowl_run_1", 176, 216, bowler((30, -60), (-40, -40), (40, 20), (-40, 70), 10))
add("cricket", "bowl_release", 176, 216, bowler((175, 0), (-60, -20), (35, -10), (-35, 40), -6, ball=False))
add("cricket", "ball", 32, 32, f'<circle cx="16" cy="16" r="12" {st(C["red"], 3)}/><path d="M8 10 q8 6 16 12" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="2 2"/>')
stumps = lambda broken: (
    "".join(f'<rect x="{x}" y="30" width="10" height="110" rx="3" {st("#F5E6C8", 4)}/>' for x in (20, 43, 66)) if not broken else
    f'<rect x="20" y="40" width="10" height="100" rx="3" transform="rotate(-18 25 140)" {st("#F5E6C8", 4)}/><rect x="43" y="40" width="10" height="100" rx="3" transform="rotate(8 48 140)" {st("#F5E6C8", 4)}/><rect x="66" y="40" width="10" height="100" rx="3" transform="rotate(24 71 140)" {st("#F5E6C8", 4)}/>')
add("cricket", "stumps", 96, 144, stumps(False) + f'<rect x="18" y="24" width="30" height="7" rx="3" {st(C["saffron"], 3)}/><rect x="48" y="24" width="30" height="7" rx="3" {st(C["saffron"], 3)}/>')
add("cricket", "stumps_broken", 96, 144, stumps(True) + f'<rect x="4" y="8" width="30" height="7" rx="3" transform="translate(0 14) rotate(-30 19 11)" {st(C["saffron"], 3)}/><rect x="60" y="2" width="30" height="7" rx="3" transform="translate(-6 14) rotate(40 75 5)" {st(C["saffron"], 3)}/>')
add("cricket", "fielder", 80, 120, f'<ellipse cx="40" cy="114" rx="26" ry="5" fill="{INK}" opacity=".25"/><rect x="24" y="44" width="32" height="44" rx="12" {st(C["purple"])}/>'
    f'<rect x="26" y="84" width="10" height="28" rx="4" {st("#fff", 3)}/><rect x="44" y="84" width="10" height="28" rx="4" {st("#fff", 3)}/><circle cx="40" cy="30" r="16" {st(C["skin"])}/>')
for n, col in (("badge_four", C["teal"]), ("badge_six", C["saffron"])):
    digit = "4" if n == "badge_four" else "6"
    add("cricket", n, 192, 192, f'<polygon points="{star_pts(96, 96, 16, 88, 72)}" {st(col)}/><circle cx="96" cy="96" r="60" fill="#fff" opacity=".2"/>'
        f'<text x="96" y="132" text-anchor="middle" font-family="&quot;Baloo 2&quot;" font-weight="800" font-size="110" fill="#fff" stroke="{INK}" stroke-width="6" paint-order="stroke">{digit}</text>')
add("cricket", "badge_out", 192, 192, f'<polygon points="{star_pts(96, 96, 16, 88, 72)}" {st(C["red"])}/>'
    f'<path d="M60 60 L132 132 M132 60 L60 132" stroke="{INK}" stroke-width="26" stroke-linecap="round"/><path d="M60 60 L132 132 M132 60 L60 132" stroke="#fff" stroke-width="14" stroke-linecap="round"/>')
add("cricket", "target_ring", 128, 128, f'<circle cx="64" cy="64" r="56" fill="none" stroke="#fff" stroke-width="6" stroke-dasharray="14 10"/><circle cx="64" cy="64" r="22" fill="{C["gold"]}" fill-opacity=".5" stroke="{C["gold"]}" stroke-width="4"/>')
# gully background 1024x768: street, walls, windows, water tank, kite in sky
g = (f'<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8FD8F5"/><stop offset="1" stop-color="#FFEAB8"/></linearGradient></defs>'
     f'<rect width="1024" height="768" fill="url(#s)"/>')
for i, (x, w, h, c) in enumerate([(0, 220, 420, "#F2B5A0"), (220, 180, 360, "#A9D8B8"), (400, 240, 450, "#F6D58E"), (640, 170, 380, "#B8C7F0"), (810, 214, 430, "#F2B5A0")]):
    g += f'<rect x="{x}" y="{560 - h}" width="{w}" height="{h}" fill="{c}" stroke="{INK}" stroke-width="4"/>'
    for wy in range(560 - h + 40, 520, 90):
        for wx in range(x + 24, x + w - 50, 70):
            g += f'<rect x="{wx}" y="{wy}" width="40" height="50" rx="4" fill="#5A6B8C" stroke="{INK}" stroke-width="3"/><rect x="{wx - 4}" y="{wy + 46}" width="48" height="6" fill="{INK}" opacity=".5"/>'
g += f'<rect x="470" y="70" width="70" height="50" rx="8" fill="{C["lgrey"]}" stroke="{INK}" stroke-width="4"/>'
g += f'<path d="M150 120 l26 -30 l26 30 l-26 30Z" fill="{C["rose"]}" stroke="{INK}" stroke-width="3"/><path d="M176 150 q-10 40 20 80" fill="none" stroke="{INK}" stroke-width="2"/>'
g += f'<rect y="560" width="1024" height="208" fill="#C9B79C"/><rect y="560" width="1024" height="8" fill="{INK}" opacity=".4"/>'
g += f'<rect x="200" y="620" width="624" height="80" fill="#E3D2B4" stroke="#B49E7E" stroke-width="3"/><path d="M300 620 v80 M724 620 v80" stroke="#fff" stroke-width="5"/>'
add("cricket_bg", "bg_gully", 1024, 768, g)

# ---- round 2 (appended into art.py): cricket venues + runner customers ----
def _pitch(ground, strip, edge, crease="#fff"):
    return (f'<rect y="560" width="1024" height="208" fill="{ground}"/><rect y="560" width="1024" height="8" fill="{INK}" opacity=".25"/>'
            f'<rect x="200" y="620" width="624" height="80" fill="{strip}" stroke="{edge}" stroke-width="3"/><path d="M300 620 v80 M724 620 v80" stroke="{crease}" stroke-width="5"/>')


def _sky(top, bot, gid="s"):
    return (f'<defs><linearGradient id="{gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{top}"/><stop offset="1" stop-color="{bot}"/></linearGradient></defs>'
            f'<rect width="1024" height="768" fill="url(#{gid})"/>')


def _kite(x, y, col, s=1):
    return (f'<g transform="translate({x} {y}) scale({s})"><path d="M0 -26 L20 0 L0 26 L-20 0Z" fill="{col}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
            f'<path d="M0 -26 V26 M-20 0 H20" stroke="{INK}" stroke-width="1.5" opacity=".5"/><path d="M0 26 q-8 30 10 60" fill="none" stroke="{INK}" stroke-width="2"/></g>')


# Rooftop nets at sunset: distant rooftops with water tanks, kites, a parapet and practice net
rng2 = random.Random(11)
g = _sky("#F7A072", "#FFE0A3")
g += f'<circle cx="820" cy="300" r="70" fill="#FFD27A" opacity=".9"/>'
x = -20
while x < 1024:  # far roofline silhouettes
    w = rng2.randint(70, 140); h = rng2.randint(60, 170)
    g += f'<rect x="{x}" y="{470 - h}" width="{w}" height="{h + 100}" fill="#C98C8C" opacity=".75"/>'
    if rng2.random() < .5:
        g += f'<rect x="{x + 14}" y="{470 - h - 28}" width="30" height="28" rx="4" fill="#B57878"/>'
    x += w
x = -10
cols = ["#F2B5A0", "#E8C39E", "#D9A3B5", "#F6D58E"]
i = 0
while x < 1024:  # nearer rooftops with tanks + dish + clotheslines
    w = rng2.randint(150, 220); h = rng2.randint(70, 140); c = cols[i % 4]
    g += f'<rect x="{x}" y="{520 - h}" width="{w}" height="{h + 60}" fill="{c}" stroke="{INK}" stroke-width="4"/>'
    g += f'<rect x="{x}" y="{520 - h - 10}" width="{w}" height="12" fill="#fff" opacity=".5" stroke="{INK}" stroke-width="3"/>'
    if i % 2 == 0:
        g += (f'<rect x="{x + 24}" y="{520 - h - 58}" width="46" height="48" rx="8" fill="#3A4A7A" stroke="{INK}" stroke-width="4"/>'
              f'<rect x="{x + 24}" y="{520 - h - 58}" width="46" height="10" rx="5" fill="#4E62A0"/>')
    else:
        g += (f'<path d="M{x + w - 60} {520 - h - 40} a26 26 0 0 0 40 30Z" fill="#E9EDF5" stroke="{INK}" stroke-width="3"/>'
              f'<path d="M{x + w - 40} {520 - h - 10} v-14" stroke="{INK}" stroke-width="3"/>')
    for wx in range(x + 20, x + w - 30, 52):
        g += f'<rect x="{wx}" y="{520 - h + 26}" width="28" height="34" rx="3" fill="#FFE7A8" stroke="{INK}" stroke-width="3"/>'
    x += w; i += 1
g += _kite(150, 120, C["rose"]) + _kite(420, 70, C["teal"], .8) + _kite(640, 160, C["gold"], .7) + _kite(940, 110, C["purple"], .9)
# parapet wall + practice net posts behind pitch
g += f'<rect y="520" width="1024" height="44" fill="#E6D3BC" stroke="{INK}" stroke-width="4"/>' + "".join(
    f'<rect x="{px}" y="520" width="8" height="44" fill="#CDB89E"/>' for px in range(60, 1024, 120))
g += _pitch("#B99A84", "#7DA37A", "#5E7F5B")  # green practice mat on a terrace
g += "".join(f'<rect x="{tx}" y="{ty}" width="60" height="30" fill="none" stroke="#A3846E" stroke-width="2"/>' for tx in range(0, 1024, 60) for ty in (710, 740))
g += (f'<path d="M150 400 v220 M874 400 v220" stroke="#5A4A3A" stroke-width="8"/><path d="M150 400 H874" stroke="#5A4A3A" stroke-width="5"/>'
      f'<path d="M150 400 L150 620 M874 400 L874 620" stroke="{INK}" stroke-width="2"/>'
      + "".join(f'<path d="M{nx} 400 V560" stroke="#fff" stroke-width="1.5" opacity=".35"/>' for nx in range(170, 874, 22))
      + "".join(f'<path d="M150 {ny} H874" stroke="#fff" stroke-width="1.5" opacity=".35"/>' for ny in range(420, 560, 22)))
add("cricket_bg", "bg_rooftop", 1024, 768, g)

# Beach cup: sea, waves, palms, a snack stall with striped awning, umbrellas
g = _sky("#7FD8EE", "#E8FBFF")
g += f'<circle cx="160" cy="130" r="50" fill="#FFE27A"/><circle cx="160" cy="130" r="70" fill="#FFE27A" opacity=".3"/>'
for cx, cy, s in ((380, 120, 1), (700, 90, .8), (900, 170, .6)):
    g += f'<g transform="translate({cx} {cy}) scale({s})"><ellipse cx="0" cy="0" rx="60" ry="22" fill="#fff"/><ellipse cx="-30" cy="-12" rx="30" ry="20" fill="#fff"/><ellipse cx="25" cy="-14" rx="34" ry="24" fill="#fff"/></g>'
g += f'<rect y="380" width="1024" height="120" fill="#2FA4C9"/><rect y="380" width="1024" height="14" fill="#7FD1F2"/>'
g += "".join(f'<path d="M{wx} {wy} q20 -10 40 0" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".8"/>' for wx, wy in
             ((60, 420), (260, 450), (480, 415), (700, 455), (880, 425), (150, 480), (600, 485)))
g += f'<path d="M80 400 l40 -26 l0 26Z M90 400 h60 l-8 10 h-46Z" fill="#fff" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
g += f'<path d="M0 500 Q256 470 512 500 T1024 500 V560 H0Z" fill="#F2DCA2"/><path d="M0 500 Q256 470 512 500 T1024 500" fill="none" stroke="#fff" stroke-width="6" opacity=".8"/>'


def palm(x, y, s=1, flip=1):
    leaves = "".join(f'<path d="M0 0 q{flip * dx * .5} {-40 + dy * .2} {flip * dx} {dy}" fill="none" stroke="{INK}" stroke-width="16" stroke-linecap="round"/>'
                     f'<path d="M0 0 q{flip * dx * .5} {-40 + dy * .2} {flip * dx} {dy}" fill="none" stroke="#3E9E45" stroke-width="10" stroke-linecap="round"/>'
                     for dx, dy in ((90, 10), (-80, 20), (50, 50), (-40, 55), (110, -30), (-100, -20)))
    return (f'<g transform="translate({x} {y}) scale({s})"><path d="M0 0 q{-20 * flip} 120 {10 * flip} 240" fill="none" stroke="{INK}" stroke-width="26" stroke-linecap="round"/>'
            f'<path d="M0 0 q{-20 * flip} 120 {10 * flip} 240" fill="none" stroke="#B07A4A" stroke-width="18" stroke-linecap="round"/>{leaves}'
            f'<circle cx="-8" cy="8" r="9" fill="#7A4E2A" stroke="{INK}" stroke-width="3"/><circle cx="8" cy="10" r="9" fill="#7A4E2A" stroke="{INK}" stroke-width="3"/></g>')


g += palm(70, 300, 1.05) + palm(960, 320, .95, -1)
# snack stall
g += (f'<rect x="640" y="440" width="160" height="110" fill="#FFF4DC" stroke="{INK}" stroke-width="4"/>'
      f'<path d="M624 440 h192 l-14 -40 h-164Z" fill="#fff" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
      + "".join(f'<path d="M{638 + k * 32} 400 h16 l6 40 h-16Z" fill="{C["orange"]}"/>' for k in range(6))
      + f'<rect x="660" y="470" width="120" height="16" rx="6" fill="{C["gold"]}" stroke="{INK}" stroke-width="3"/>'
      + "".join(f'<circle cx="{672 + k * 24}" cy="508" r="9" fill="{c}" stroke="{INK}" stroke-width="3"/>' for k, c in enumerate([C["leaf"], C["saffron"], C["rose"], C["gold"], C["sky"]])))
for ux, col in ((300, C["rose"]), (480, C["teal"])):
    g += (f'<path d="M{ux} 548 v-90" stroke="{INK}" stroke-width="5"/>'
          f'<path d="M{ux - 70} 462 Q{ux} 400 {ux + 70} 462Z" fill="{col}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
          f'<path d="M{ux - 24} 462 Q{ux} 410 {ux + 24} 462" fill="#fff" opacity=".6"/>')
g += _pitch("#E6D09A", "#D8B979", "#B89A5E")
g += "".join(f'<circle cx="{sx}" cy="{sy}" r="{r}" fill="#C9AE76" opacity=".6"/>' for sx, sy, r in ((80, 600, 5), (900, 720, 6), (150, 740, 4), (960, 610, 4), (520, 740, 5)))
g += f'<path d="M60 720 l14 -10 l14 10 l-6 14 h-16Z" fill="{C["saffron"]}" stroke="{INK}" stroke-width="3"/>'  # starfish-ish shell
add("cricket_bg", "bg_beach", 1024, 768, g)

# Big maidan: wide green field, tree line, small pavilion with flags, stands with tiny crowd
g = _sky("#86D6E8", "#E9FFF2")
for cx, cy, s in ((200, 110, .9), (620, 70, 1.1), (900, 140, .7)):
    g += f'<g transform="translate({cx} {cy}) scale({s})"><ellipse cx="0" cy="0" rx="60" ry="22" fill="#fff"/><ellipse cx="-30" cy="-12" rx="30" ry="20" fill="#fff"/><ellipse cx="25" cy="-14" rx="34" ry="24" fill="#fff"/></g>'
for k in range(-1, 20):  # tree line
    tx = k * 58 + (k % 3) * 8; ty = 360 + (k % 2) * 10
    g += f'<circle cx="{tx}" cy="{ty}" r="{40 + (k % 3) * 8}" fill="{["#4FA65A", "#3E9150", "#5CB85F"][k % 3]}" stroke="{INK}" stroke-width="4"/>'
# pavilion
g += (f'<rect x="380" y="250" width="264" height="150" fill="#FFF4DC" stroke="{INK}" stroke-width="4"/>'
      f'<path d="M360 250 L512 190 L664 250Z" fill="{C["orange"]}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
      f'<circle cx="512" cy="228" r="14" fill="{C["gold"]}" stroke="{INK}" stroke-width="3"/>'
      + "".join(f'<rect x="{px}" y="290" width="34" height="50" rx="16" fill="#5A6B8C" stroke="{INK}" stroke-width="3"/>' for px in range(400, 640, 52))
      + "".join(f'<rect x="{px}" y="250" width="12" height="150" fill="#F1E2C4" stroke="{INK}" stroke-width="2"/>' for px in (380, 632)))
for fx, col in ((420, C["teal"]), (512, C["rose"]), (604, C["leaf"])):
    g += f'<path d="M{fx} 250 v-70" stroke="{INK}" stroke-width="3"/><path d="M{fx} 180 l32 9 l-32 9Z" fill="{col}" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/>'
# stands with crowd dots
rngc = random.Random(5)
for sx0, sx1 in ((0, 360), (664, 1024)):
    g += f'<path d="M{sx0} 470 L{sx0} 390 L{sx1} 420 L{sx1} 470Z" fill="#9AA5B8" stroke="{INK}" stroke-width="4"/>'
    for row in range(3):
        for k in range(sx0 + 14, sx1 - 10, 22):
            yy = 405 + row * 20 + (k - sx0) * 30 / (sx1 - sx0) * (1 if sx0 == 0 else 1)
            col = rngc.choice([C["rose"], C["gold"], C["teal"], C["saffron"], "#fff", C["purple"], C["leaf"]])
            g += f'<circle cx="{k}" cy="{yy:.0f}" r="7" fill="{col}" stroke="{INK}" stroke-width="2"/>'
g += f'<rect y="470" width="1024" height="90" fill="#7DBB66"/><path d="M0 470 H1024" stroke="#fff" stroke-width="5"/>'
g += "".join(f'<rect x="{k * 128}" y="470" width="64" height="90" fill="#8CC872"/>' for k in range(8))
g += _pitch("#93BF73", "#D9C58E", "#B8A266")
g += "".join(f'<rect x="{k * 128}" y="560" width="64" height="208" fill="#A0CC82" opacity=".6"/>' for k in range(8))
g += f'<rect x="200" y="620" width="624" height="80" fill="#D9C58E" stroke="#B8A266" stroke-width="3"/><path d="M300 620 v80 M724 620 v80" stroke="#fff" stroke-width="5"/>'
add("cricket_bg", "bg_maidan", 1024, 768, g)

# ---- runner customers (stand at the doorstep when a delivery completes) ----
from chars import person
CUST = {
    "aunty": dict(skin="#B9784A", skinl="#D9A06E", skind="#94592F", hair="#2B2238", cap=None, shirt="#E84A7F", shirtl="#F27AA3", shirtd="#B8325E",
                  stripe="#FFC93C", shorts="#E84A7F", shortsd="#B8325E", shoe="#FFC93C", shoed="#D9A030"),
    "uncle": dict(skin="#A86A3E", skinl="#CF915F", skind="#83502B", hair="#E9EDF5", cap=None, shirt="#FFF4DC", shirtl="#FFFFFF", shirtd="#E3D2B4",
                  stripe=None, shorts="#7B4FC9", shortsd="#5B3A99", shoe="#8A5A3B", shoed="#6B4226"),
    "kid": dict(skin="#C68A5A", skinl="#E0AC7E", skind="#9C653A", hair="#1E1A26", cap=None, shirt="#FFC93C", shirtl="#FFE07A", shirtd="#D9A030",
                stripe="#1FA398", shorts="#2F80ED", shortsd="#1D5FB8", shoe="#5BBA47", shoed="#3F8F30"),
}


for kind, o in CUST.items():
    for pose, (armF, armB, face) in {"wait": ((4, 6), (-4, 4), "focus"), "happy": ((95, 45), (-20, 10), "happy")}.items():
        body = person(dict(o, face=face), dict(lean=-2, legF=(6, 0), legB=(-6, 0), armF=armF, armB=armB, dy=0), W=140, H=200, hip=(70, 126))
        hx, hy = 76, 56  # head centre for this rig/hip
        if kind == "aunty":
            body += (f'<circle cx="{hx - 20}" cy="{hy - 20}" r="11" fill="#2B2238" stroke="{INK}" stroke-width="3"/>'
                     f'<circle cx="{hx + 9}" cy="{hy - 9}" r="2.8" fill="{C["red"]}"/>'
                     f'<circle cx="{hx - 12}" cy="{hy + 16}" r="3.5" fill="{C["gold"]}" stroke="{INK}" stroke-width="1.5"/>')
        elif kind == "uncle":
            body += (f'<path d="M{hx + 7} {hy + 10} q6 -4 12 0 q-6 3 -12 0Z" fill="#E9EDF5" stroke="{INK}" stroke-width="2"/>'
                     f'<circle cx="{hx + 11}" cy="{hy + 2}" r="8" fill="none" stroke="{INK}" stroke-width="2.5"/><path d="M{hx + 3} {hy} h-12" stroke="{INK}" stroke-width="2.5"/>')
        else:
            body += f'<path d="M{hx - 4} {hy - 26} q4 -12 12 -8 q-2 6 -12 8Z" fill="#1E1A26"/>'
        if pose == "happy":
            body += "".join(f'<path d="M{x0} {y0} l4 -10 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4Z" fill="{C["gold"]}" stroke="{INK}" stroke-width="2"/>' for x0, y0 in ((16, 30), (118, 24)))
        # customers face left, towards the runner coming in from the left
        add("runner", f"cust_{kind}_{pose}", 140, 200, f'<g transform="translate(140 0) scale(-1 1)">{body}</g>')
# doorstep prop the customer stands in front of
add("runner", "door", 160, 220,
    f'<rect x="10" y="10" width="140" height="200" rx="6" fill="#8A5A3B" stroke="{INK}" stroke-width="5"/>'
    f'<rect x="26" y="26" width="108" height="184" rx="4" fill="#A0704C" stroke="{INK}" stroke-width="4"/>'
    f'<path d="M26 26 h108 v20 h-108Z" fill="{C["saffron"]}"/>' + "".join(f'<circle cx="{34 + k * 13}" cy="36" r="5" fill="{[C["gold"], C["orange"]][k % 2]}"/>' for k in range(8))
    + f'<circle cx="116" cy="120" r="6" fill="{C["gold"]}" stroke="{INK}" stroke-width="3"/><rect x="0" y="206" width="160" height="12" rx="3" fill="#CDB89E" stroke="{INK}" stroke-width="3"/>')
add("runner", "bubble_heart", 96, 88, f'<path d="M10 10 h76 a8 8 0 0 1 8 8 v40 a8 8 0 0 1 -8 8 h-40 l-14 16 l-2 -16 h-20 a8 8 0 0 1 -8 -8 v-40 a8 8 0 0 1 8 -8Z" fill="#fff" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
    f'<path d="M48 54 C30 42 28 32 34 26 C40 20 46 24 48 30 C50 24 56 20 62 26 C68 32 66 42 48 54Z" fill="{C["rose"]}" stroke="{INK}" stroke-width="3"/>')

json.dump(items, open(os.path.join(OUT, "manifest.json"), "w"), indent=1)
print(len(items), "sprites")
