"""7 个人物头像（160×160，圆框半身，绘本感）+ 每人一个开心表情 <id>_happy。
原创人物：Dadi 奶奶、Bua 姑妈、Pinky 婚礼策划、Chintu 小表弟、Mama ji 舅舅、Priya 新娘、Arjun 新郎。"""
import math
from lib import *

P = 160
CX = 80


def head_path(w=1.0, chin=1.0, cy=0):
    l, r = 80 - 31 * w, 80 + 31 * w
    return (f'M{l:.1f} {66 + cy} C{l:.1f} {34 + cy} {r:.1f} {34 + cy} {r:.1f} {66 + cy} '
            f'C{r:.1f} {90 + cy} {80 + 18 * w:.1f} {106 * chin + cy:.1f} 80 {107 * chin + cy:.1f} C{80 - 18 * w:.1f} {106 * chin + cy:.1f} {l:.1f} {90 + cy} {l:.1f} {66 + cy}Z')


def eyes(happy, fem=False, old=False, glasses=False, iris='#3B2418', y=72, dx=13):
    s = ''
    for k in (-1, 1):
        x = 80 + k * dx
        if happy:
            s += f'<path d="M{x - 7} {y + 2} Q{x} {y - 7} {x + 7} {y + 2}" fill="none" stroke="{INK}" stroke-width="3.6" stroke-linecap="round"/>'
            if fem:
                s += f'<path d="M{x + k * 6} {y} L{x + k * 10} {y - 3}" stroke="{INK}" stroke-width="2.4" stroke-linecap="round"/>'
            continue
        s += f'<ellipse cx="{x}" cy="{y}" rx="6.6" ry="{7.6 if not old else 6.6}" fill="#fff" stroke="{INK}" stroke-width="2.4"/>'
        s += f'<circle cx="{x + 1}" cy="{y + 1}" r="5" fill="{iris}"/><circle cx="{x + 1}" cy="{y + 1.5}" r="2.6" fill="#140C10"/>'
        s += f'<circle cx="{x - 1}" cy="{y - 1.6}" r="1.9" fill="#fff"/><circle cx="{x + 3}" cy="{y + 3}" r=".9" fill="#fff"/>'
        if fem:
            s += f'<path d="M{x - 7.5} {y - 2} Q{x} {y - 10.5} {x + 7.5} {y - 2}" fill="none" stroke="{INK}" stroke-width="3.4" stroke-linecap="round"/>'
            s += f'<path d="M{x + k * 6.5} {y - 4} L{x + k * 10.5} {y - 7.5}" stroke="{INK}" stroke-width="2.4" stroke-linecap="round"/>'
        if old:
            s += f'<path d="M{x + k * 9} {y + 1} l{k * 4} -2 M{x + k * 9} {y + 4} l{k * 4} 1" stroke="#7A4A35" stroke-width="1.3" stroke-linecap="round" opacity=".7"/>'
    if glasses:
        for k in (-1, 1):
            x = 80 + k * dx
            s += f'<circle cx="{x}" cy="{y}" r="10.5" fill="#E8F6FF" fill-opacity=".18" stroke="{INK}" stroke-width="2.6"/>'
            s += f'<path d="M{x - 6} {y - 5} L{x - 2} {y - 8}" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".8"/>'
        s += f'<path d="M{80 - dx + 10.5} {y - 1} Q80 {y - 5} {80 + dx - 10.5} {y - 1}" fill="none" stroke="{INK}" stroke-width="2.4"/>'
    return s


def brows(col, y=58, dx=13, thick=3.4, lift=0, angry=0):
    return ''.join(f'<path d="M{80 + k * dx - 7} {y + 1 - (lift if k < 0 else lift)} Q{80 + k * dx} {y - 4 - lift} {80 + k * dx + 7} {y + 1 - lift}" fill="none" stroke="{col}" stroke-width="{thick}" stroke-linecap="round"/>' for k in (-1, 1))


def mouth(happy, lip='#C8485A', y=93, w=9, teeth_gap=False):
    if happy:
        s = (f'<path d="M{80 - w - 2} {y - 2} Q80 {y + 16} {80 + w + 2} {y - 2} Q80 {y + 2} {80 - w - 2} {y - 2}Z" fill="#7A1E2E" stroke="{INK}" stroke-width="2.6" stroke-linejoin="round"/>'
             f'<path d="M{80 - w + 1} {y - .5} Q80 {y + 2.5} {80 + w - 1} {y - .5} L{80 + w - 2} {y + 2} Q80 {y + 4.5} {80 - w + 2} {y + 2}Z" fill="#fff"/>'
             f'<ellipse cx="80" cy="{y + 8}" rx="{w * .5}" ry="3" fill="#F2727F"/>')
        if teeth_gap:
            s += f'<rect x="82" y="{y - 1}" width="3.4" height="3.6" fill="#7A1E2E"/>'
        return s
    return f'<path d="M{80 - w} {y} Q80 {y + 8} {80 + w} {y}" fill="none" stroke="{INK}" stroke-width="3" stroke-linecap="round"/>' + \
        (f'<path d="M{80 - w * .6} {y + 3} Q80 {y + 6.5} {80 + w * .6} {y + 3}" fill="none" stroke="{lip}" stroke-width="2.4" stroke-linecap="round" opacity=".8"/>' if lip else '')


def nose(skin, y=84):
    return f'<path d="M81 {y - 8} Q77 {y + 1} 81.5 {y + 2}" fill="none" stroke="{drk(skin, .5)}" stroke-width="2.4" stroke-linecap="round"/>'


def cheeks(op=.35, y=86):
    return ''.join(f'<ellipse cx="{80 + k * 21}" cy="{y}" rx="7" ry="4.2" fill="#FF6F7F" opacity="{op}" filter="url(#b1)"/>' for k in (-1, 1))


def ears(skin, y=74, w=1.0, ring=None):
    s = ''
    for k in (-1, 1):
        x = 80 + k * 31 * w
        s += vol(ell(x, y, 6, 8.5), skin, 'rad', sw=3, rim=False, d=1.6)
        if ring:
            s += ring(x, y + 9)
    return s


def bust(col, pattern=None, collar=None, trim=GOLD):
    sh = 'M14 162 C16 130 44 116 80 116 C116 116 144 130 146 162Z'
    pid, pd = pattern if pattern else (None, '')
    s = (f'<defs>{pd}</defs>' if pd else '') + vol(path(sh), col, sw=4.5, grad=f'url(#{pid})' if pid else None,
                                                    inner='<path d="M80 116 C116 116 144 130 146 162 L80 162Z" fill="#2A1A4A" opacity=".18"/>' + (collar or ''))
    return s


def neck(skin):
    return vol(path('M68 96 L92 96 L94 122 Q80 128 66 122Z'), drk(skin, .12), sw=3.6, rim=False) + \
        f'<path d="M68 104 Q80 112 92 104" fill="{drk(skin, .35)}" opacity=".35"/>'


def disk(c1, c2):
    gid = nid('g')
    rays_ = ''.join(f'<path d="M80 80 L{80 + math.cos(a) * 90:.1f} {80 + math.sin(a) * 90:.1f} L{80 + math.cos(a + .14) * 90:.1f} {80 + math.sin(a + .14) * 90:.1f}Z" fill="#fff" opacity=".1"/>' for a in [k * math.pi / 9 for k in range(18)])
    return (f'<defs><radialGradient id="{gid}" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="{lit(c1, .5)}"/><stop offset=".6" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></radialGradient></defs>'
            f'<circle cx="80" cy="80" r="76" fill="url(#{gid})"/>{rays_}'
            + ''.join(f'<circle cx="{80 + math.cos(k * math.pi / 12) * 66:.1f}" cy="{80 + math.sin(k * math.pi / 12) * 66:.1f}" r="2" fill="#fff" opacity=".35"/>' for k in range(24)))


def frame_ring():
    return (f'<circle cx="80" cy="80" r="75" fill="none" stroke="{INK}" stroke-width="7"/>'
            f'<circle cx="80" cy="80" r="75" fill="none" stroke="{GOLD}" stroke-width="3.6"/>'
            f'<path d="M24 50 A64 64 0 0 1 60 14" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".75"/>')


def earring_jhumka(x, y, c=GOLD):
    return (vol(path(f'M{x} {y} Q{x - 6} {y + 2} {x - 6} {y + 10} L{x + 6} {y + 10} Q{x + 6} {y + 2} {x} {y}Z'), c, 'metal', sw=2, rim=False, d=1.2)
            + ''.join(f'<circle cx="{x + k * 4}" cy="{y + 12.5}" r="1.6" fill="#FFF6EA" stroke="{INK}" stroke-width=".8"/>' for k in (-1, 0, 1)))


def stud(x, y, c='#FFF6EA'):
    return f'<circle cx="{x}" cy="{y - 2}" r="3" fill="{c}" stroke="{INK}" stroke-width="1.4"/><circle cx="{x - 1}" cy="{y - 3}" r="1" fill="#fff"/>'


def hair(d, c, sw=4, inner=''):
    return vol(path(d), c, 'lin', sw=sw, inner=inner, rimk=.5, edgek=.2)


def hair_shine(d, c='#fff', op=.35, w=3):
    return f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{w}" stroke-linecap="round" opacity="{op}"/>'


# ───────────────────────────── 人物
def person(pid, happy):
    s = ''
    if pid == 'dadi':  # 奶奶：灰白发髻、圆眼镜、奶油色纱丽配栗色边搭在肩上
        skin = '#C98A5E'
        s += disk('#F7C66B', '#E0873A')
        s += vol(circ(80, 40, 16), '#D8D8DE', 'rad', sw=4)  # 发髻
        s += hair('M44 72 Q40 34 80 30 Q120 34 116 72 Q112 54 80 50 Q48 54 44 72Z', '#D8D8DE')
        s += neck(skin)
        pid_, pd = pattern_def('dots', '#FFF1D6', '#E8B07A', 9)
        s += bust('#FFF1D6', (pid_, pd), zari('M30 140 Q60 120 92 162', '#8E1F3A', 6) + zari('M30 140 Q60 120 92 162', GOLD, 1.6))
        s += ears(skin, ring=lambda x, y: stud(x, y))
        s += vol(path(head_path(.98)), skin, 'rad', sw=4.5)
        s += hair('M48 68 Q48 40 80 38 Q112 40 112 68 Q104 50 82 50 Q80 56 78 50 Q56 50 48 68Z', '#E4E4EA', inner=hair_shine('M58 50 Q68 44 78 46', '#fff', .6))
        s += brows('#B8B8C2', 59, lift=-1)
        s += eyes(happy, old=True, glasses=True)
        s += nose(skin) + cheeks(.3)
        s += f'<path d="M64 88 Q62 94 66 98 M96 88 Q98 94 94 98" fill="none" stroke="{drk(skin, .35)}" stroke-width="1.6" stroke-linecap="round" opacity=".6"/>'
        s += mouth(happy, '#B5485A', 94, 8)
        # 纱丽 palla 搭肩
        s += vol(path('M108 96 Q132 104 140 162 L118 162 Q116 120 104 108Z'), '#8E1F3A', sw=4, inner=zari('M110 100 Q128 110 132 162', GOLD, 2.6))
    elif pid == 'bua':  # 姑妈：黑发低髻带一缕灰、大 jhumka、紫色纱丽、热情
        skin = '#B87850'
        s += disk('#C9A5F2', '#7B4FC9')
        s += hair('M42 80 Q36 34 80 28 Q124 34 118 80 Q122 104 112 112 L110 76 Q100 50 80 52 Q60 50 50 76 L48 112 Q38 104 42 80Z', '#2A1E2A')
        s += neck(skin)
        pid_, pd = pattern_def('paisley', '#8A3FD0', '#B98AF0', 16)
        s += bust('#8A3FD0', (pid_, pd), zari('M24 150 Q50 124 80 120', GOLD, 4) + f'<path d="M64 118 Q80 134 96 118" fill="#5B2A8E"/>')
        s += ears(skin, ring=lambda x, y: earring_jhumka(x, y - 2))
        s += vol(path(head_path(1.04, 1.0)), skin, 'rad', sw=4.5)
        s += hair('M46 72 Q44 38 80 36 Q116 38 114 72 Q108 50 84 46 Q66 48 58 60 Q52 64 46 72Z', '#2A1E2A', inner=hair_shine('M60 46 Q72 40 88 42', '#9A8AA8', .6) + hair_shine('M84 46 Q100 48 108 60', '#C8C8D0', .9, 3.4))
        s += brows('#2A1E2A', 58, thick=3.8, lift=1)
        s += eyes(happy, fem=True)
        s += nose(skin) + f'<circle cx="86" cy="85" r="1.8" fill="{GOLD}" stroke="{INK}" stroke-width=".8"/>' + cheeks(.45, 88)
        s += mouth(happy, '#D0305A', 95, 9)
    elif pid == 'pinky':  # 婚礼策划：高马尾、耳麦、粉色外套、元气
        skin = '#D9A07A'
        s += disk('#FFB3D0', '#E84A7F')
        s += hair('M104 44 Q140 40 138 80 Q136 108 120 118 Q128 88 116 64Z', '#3A2230')  # 马尾
        s += neck(skin)
        s += bust('#F25A8F', None, f'<path d="M62 118 L80 146 L98 118" fill="#FFF4DC" stroke="{INK}" stroke-width="3"/>' + zari('M62 118 L80 146 L98 118', GOLD, 1.6) +
                  f'<rect x="104" y="132" width="20" height="26" rx="3" fill="#FFF4DC" stroke="{INK}" stroke-width="3"/><rect x="108" y="128" width="12" height="6" rx="2" fill="{GOLD}" stroke="{INK}" stroke-width="2"/>')
        s += ears(skin, ring=lambda x, y: stud(x, y, '#FF8FB8'))
        s += vol(path(head_path(.98)), skin, 'rad', sw=4.5)
        s += hair('M46 74 Q42 34 82 30 Q118 32 116 66 Q106 46 90 44 Q86 56 66 58 Q54 60 46 74Z', '#3A2230', inner=hair_shine('M62 40 Q76 34 94 36', '#C88AA8', .6))
        s += vol(path('M100 38 Q108 30 116 38 L112 46 L102 46Z'), '#FF6FA8', sw=2.6)  # 发圈
        s += brows('#3A2230', 58, thick=3.2, lift=2)
        s += eyes(happy, fem=True)
        s += nose(skin) + cheeks(.45)
        s += mouth(happy, '#E0466E', 94, 9)
        # 耳麦
        s += f'<path d="M48 64 Q40 30 80 26 Q120 30 112 64" fill="none" stroke="{INK}" stroke-width="6"/><path d="M48 64 Q40 30 80 26 Q120 30 112 64" fill="none" stroke="#5A5F6E" stroke-width="3"/>'
        s += vol(rect(42, 64, 10, 16, 4), '#5A5F6E', sw=2.6) + f'<path d="M47 78 Q50 96 66 98" fill="none" stroke="{INK}" stroke-width="2.6"/>' + vol(circ(67, 98, 3.4), '#2A2F45', 'rad', sw=1.6)
    elif pid == 'chintu':  # 小表弟：刺猬头、大耳朵、缺牙笑、黄色小坎肩
        skin = '#A86A44'
        s += disk('#9EE6A0', '#3FA35A')
        s += neck(skin)
        s += bust('#2FB5A6', None, f'<path d="M58 116 L80 128 L102 116 L102 162 L58 162Z" fill="#FFD23C"/>' + line('M80 128 L80 162', INK, 2) +
                  ''.join(f'<circle cx="86" cy="{y}" r="2.2" fill="#fff" stroke="{INK}" stroke-width="1"/>' for y in (138, 150)) + zari('M58 116 L58 162', GOLD, 2) + zari('M102 116 L102 162', GOLD, 2))
        s += ears(skin, 76, 1.06)
        s += vol(path(head_path(1.0, 1.0, 4)), skin, 'rad', sw=4.5)
        spikes = 'M46 76 Q38 58 46 52 L40 40 L56 42 L54 26 L68 36 L74 20 L84 34 L96 22 L98 38 L114 32 L110 46 L120 50 L112 58 Q120 66 114 76 Q108 54 80 54 Q52 54 46 76Z'
        s += hair(spikes, '#22161C', inner=hair_shine('M60 42 Q72 34 86 38', '#7A6A78', .7))
        s += brows('#22161C', 61, thick=3.6, lift=3)
        s += eyes(happy, y=74)
        s += nose(skin, 87) + cheeks(.4, 90)
        s += mouth(True, None, 96, 10, teeth_gap=True) if happy else (mouth(False, None, 96, 9) + f'<path d="M84 98 L84 101" stroke="#fff" stroke-width="3"/>')
        s += f'<circle cx="62" cy="92" r="1.2" fill="{drk(skin, .4)}"/><circle cx="66" cy="94" r="1.2" fill="{drk(skin, .4)}"/><circle cx="96" cy="93" r="1.2" fill="{drk(skin, .4)}"/>'
    elif pid == 'mamaji':  # 舅舅：彩色婚礼头巾 safa、大胡子、圆框眼镜、Bandhgala 外套
        skin = '#9E6440'
        s += disk('#FFD08A', '#F2862D')
        s += neck(skin)
        s += bust('#1F6E8C', None, zari('M80 118 L80 162', GOLD, 3) + ''.join(f'<circle cx="86" cy="{y}" r="2.6" fill="{GOLD}" stroke="{INK}" stroke-width="1.2"/>' for y in (130, 142, 154)) +
                  f'<path d="M64 116 Q80 124 96 116 L94 124 Q80 130 66 124Z" fill="#17566E" stroke="{INK}" stroke-width="2"/>')
        s += f'<circle cx="112" cy="134" r="6" fill="#E23B4E" stroke="{INK}" stroke-width="2"/><circle cx="112" cy="134" r="2.4" fill="{GOLD}"/>'
        s += ears(skin, 76, 1.08)
        s += vol(path(head_path(1.08, 1.03, 2)), skin, 'rad', sw=4.5)
        # safa 头巾：一层层斜褶 + 点染花纹 + 尾巴
        pid_, pd = pattern_def('dots', '#FF7A3D', '#FFD23C', 10)
        s += f'<defs>{pd}</defs>' + vol(path('M42 66 Q36 26 80 20 Q126 24 120 66 Q100 52 80 54 Q58 52 42 66Z'), '#FF7A3D', sw=4.5, grad=f'url(#{pid_})',
                                       inner=''.join(line(f'M{44 + k * 4} {62 - k * 8} Q80 {38 - k * 10} {118 - k * 3} {60 - k * 8}', '#C2471A', 2.4, .7) for k in range(4)))
        s += vol(path('M116 48 Q136 60 132 92 L122 90 Q124 66 112 58Z'), '#FF7A3D', sw=3.4, grad=f'url(#{pid_})')
        s += vol(circ(80, 38, 6), GOLD, 'rad', sw=2.4) + f'<circle cx="80" cy="38" r="2.6" fill="#E23B4E"/>'
        s += brows('#2A1A1A', 61, thick=4.2, lift=0)
        s += eyes(happy, glasses=True, y=72, dx=14)
        s += nose(skin, 86) + cheeks(.3, 90)
        s += mouth(happy, None, 99, 8)
        # 大胡子
        s += vol(path('M80 92 Q70 86 58 92 Q50 96 46 90 Q46 100 58 100 Q70 100 80 96 Q90 100 102 100 Q114 100 114 90 Q110 96 102 92 Q90 86 80 92Z'), '#2A1A1A', sw=2.6, rimk=.4)
    elif pid == 'priya':  # 新娘：红色 dupatta 盖头配金边、maang tikka、鼻环、大耳环
        skin = '#C68A62'
        s += disk('#FFB0A0', '#D6337F')
        pid_, pd = pattern_def('dots', '#D81E3A', '#FFC93C', 9)
        s += f'<defs>{pd}</defs>' + vol(path('M30 162 Q24 90 44 52 Q60 24 80 22 Q100 24 116 52 Q136 90 130 162Z'), '#D81E3A', sw=4.5, grad=f'url(#{pid_})',
                                       inner='<path d="M80 22 Q100 24 116 52 Q136 90 130 162 L80 162Z" fill="#5B2A6E" opacity=".2"/>')
        s += hair('M46 82 Q40 40 80 36 Q120 40 114 82 Q118 100 110 108 L108 74 L52 74 L50 108 Q42 100 46 82Z', '#1E1418')
        s += neck(skin)
        s += bust('#C8102E', None, zari('M50 124 Q80 150 110 124', GOLD, 5) + ''.join(f'<circle cx="{80 + math.sin(k / 6 * math.pi - math.pi / 2) * 28:.1f}" cy="{124 + math.cos(k / 6 * math.pi - math.pi / 2) * 0 + 14 * math.sin(k / 6 * math.pi):.1f}" r="2.4" fill="#1FA36A" stroke="{INK}" stroke-width="1"/>' for k in range(1, 6)) +
                  f'<circle cx="80" cy="140" r="5" fill="#D81E4A" stroke="{GOLD}" stroke-width="2.4"/>')
        s += ears(skin, ring=lambda x, y: earring_jhumka(x, y - 2))
        s += vol(path(head_path(.96)), skin, 'rad', sw=4.5)
        s += hair('M48 72 Q46 40 80 38 Q114 40 112 72 Q106 52 82 48 L80 44 L78 48 Q54 52 48 72Z', '#1E1418', inner=hair_shine('M58 50 Q68 42 78 44', '#7A5A6A', .6) + hair_shine('M84 44 Q96 44 104 54', '#7A5A6A', .5))
        # maang tikka
        s += line('M80 30 L80 46', GOLD, 2.4) + vol(circ(80, 50, 5), GOLD, 'metal', sw=2) + f'<circle cx="80" cy="50" r="2.4" fill="#D81E4A"/>' + f'<circle cx="80" cy="57" r="1.8" fill="#FFF6EA" stroke="{INK}" stroke-width=".8"/>'
        # dupatta 前沿金边
        s += zari('M38 120 Q36 60 58 36 Q80 18 102 36 Q124 60 122 120', GOLD, 4.5)
        s += brows('#1E1418', 60, thick=3, lift=1)
        s += eyes(happy, fem=True)
        s += nose(skin) + cheeks(.45)
        s += f'<circle cx="74" cy="86" r="5" fill="none" stroke="{GOLD}" stroke-width="2"/><circle cx="71" cy="90" r="1.6" fill="#FFF6EA"/>'  # 鼻环
        s += mouth(happy, '#C8102E', 95, 8)
    elif pid == 'arjun':  # 新郎：奶油色 sherwani、酒红金色 safa + 羽饰别针、短胡茬
        skin = '#B07A52'
        s += disk('#9FD8F7', '#3F7FD0')
        s += neck(skin)
        pid_, pd = pattern_def('paisley', '#FFF1D6', '#F0D9A8', 14)
        s += bust('#FFF1D6', (pid_, pd), zari('M80 120 L80 162', GOLD, 3.4) + f'<path d="M62 116 Q80 124 98 116 L96 126 Q80 132 64 126Z" fill="#F0D9A8" stroke="{INK}" stroke-width="2"/>' + zari('M64 126 Q80 132 96 126', GOLD, 1.6) +
                  ''.join(f'<circle cx="80" cy="{y}" r="2.4" fill="#D81E4A" stroke="{GOLD}" stroke-width="1.2"/>' for y in (136, 148)) +
                  ''.join(f'<circle cx="{80 + math.cos(a) * 30:.1f}" cy="{112 + math.sin(a) * 34:.1f}" r="3.2" fill="#FFF6EA" stroke="{INK}" stroke-width="1.2"/>' for a in [math.pi * (.18 + k * .064) for k in range(11)]))
        s += ears(skin, 76, 1.02)
        s += vol(path(head_path(1.0, 1.02, 2)), skin, 'rad', sw=4.5)
        s += f'<path d="M58 92 Q60 108 80 110 Q100 108 102 92 Q98 102 80 104 Q62 102 58 92Z" fill="#3A2A2A" opacity=".18"/>'  # 胡茬
        s += hair('M48 70 Q46 56 52 52 L108 52 Q114 56 112 70 Q106 60 80 60 Q54 60 48 70Z', '#1A1216')
        pid2, pd2 = pattern_def('dots', '#9E1F3A', '#FFC93C', 9)
        s += f'<defs>{pd2}</defs>' + vol(path('M44 62 Q38 22 80 16 Q124 20 116 62 Q100 50 80 52 Q60 50 44 62Z'), '#9E1F3A', sw=4.5, grad=f'url(#{pid2})',
                                        inner=''.join(line(f'M{44 + k * 4} {60 - k * 8} Q80 {36 - k * 10} {116 - k * 3} {58 - k * 8}', '#5A0F22', 2.4, .6) for k in range(4)) + zari('M46 56 Q80 42 114 56', GOLD, 3))
        s += vol(path('M84 36 Q92 8 104 4 Q100 18 94 36Z'), '#FFF6EA', sw=2.6, inner=line('M88 34 Q94 16 102 6', '#E8D8C0', 1.4))  # 羽饰
        s += vol(circ(86, 40, 7), GOLD, 'metal', sw=2.4) + f'<circle cx="86" cy="40" r="3.2" fill="#1FA36A"/>' + ''.join(f'<circle cx="{86 + k * 4}" cy="49" r="1.6" fill="#FFF6EA" stroke="{INK}" stroke-width=".7"/>' for k in (-1, 0, 1))
        s += brows('#1A1216', 61, thick=4, lift=1)
        s += eyes(happy, y=73)
        s += nose(skin, 86) + cheeks(.28, 90)
        s += mouth(happy, None, 96, 9)
    # 圆形裁切：除了外环，人物不出框
    cid = nid('c')
    return f'<defs><clipPath id="{cid}"><circle cx="80" cy="80" r="76"/></clipPath></defs><g clip-path="url(#{cid})">{s}</g>' + frame_ring() + (sparkle(132, 30, 7) + sparkle(24, 120, 5) + sparkle(142, 112, 4.5, GOLD) if happy else '')


PEOPLE = ['dadi', 'bua', 'pinky', 'chintu', 'mamaji', 'priya', 'arjun']


def build(out):
    for p in PEOPLE:
        out.save('main', f'p_{p}', P, P, person(p, False))
        out.save('main', f'p_{p}_happy', P, P, person(p, True))
