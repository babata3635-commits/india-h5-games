"""Shaadi Sajao 背景音乐：沿用仓库的 music_sf.py（v3，FluidR3 GM 音色、原创旋律、16 小节无缝循环），
只在这里加两首曲子的参数。响度规则照 v3：游戏内音乐 -18 LUFS + 3 kHz 凹陷，压在音效下面（kit 播放音量 0.35，音效 0.8）。
  music        棋盘：轻快的婚礼 shehnai 主奏 + dhol/tabla 轻鼓（LIGHT 族）
  music_venue  装修场景：更抒情，长笛/sitar + 弦乐铺底 + 轻 tabla（calm 鼓）
用法：python3 music.py <仓库根>      需要 fluidsynth、FluidR3_GM.sf2、mido（见 music_sf.py 说明）"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import music_sf as M

ROOT = sys.argv[1] if len(sys.argv) > 1 else '.'
TRACKS = {
    'music': dict(M.LIGHT, out='games/shaadi/assets/audio/music', bpm=106, root=62, mode='khamaj', seed=211,
                  progA=[0, 3, 4, 0], progB=[5, 3, 6, 4], lead='shehnai', leadB='sitar', lead_vel=84, leadB_vel=86,
                  harm='accordion', counter='dulcimer', lufs=-18),
    'music_venue': dict(M.CHILL, out='games/shaadi/assets/audio/music_venue', bpm=84, root=65, mode='major', seed=223,
                        progA=[0, 5, 3, 4], progB=[3, 4, 2, 5], lead='flute', leadB='sitar', harm='harmonium', hstyle='hold',
                        harm_vel=46, counter='celesta', pad='slow_strings', drums='calm', lufs=-18),
}
for name, spec in TRACKS.items():
    if len(sys.argv) > 2 and name not in sys.argv[2:]: continue
    path = os.path.join(ROOT, spec['out'])
    dur = M.render(spec, path)
    print(f'{name:12s} {dur:5.1f}s  ogg {os.path.getsize(path + ".ogg") // 1024} KB  mp3 {os.path.getsize(path + ".mp3") // 1024} KB')
