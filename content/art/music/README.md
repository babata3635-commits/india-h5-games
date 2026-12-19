# 背景音乐

全部原创：`content/art/pipeline/music.py` 用加法合成/模态合成/滤波噪声从零生成每个乐器和鼓（santoor、bansuri、sitar、shehnai 式簧管、tabla、dhol、nagara 等），不含任何第三方采样。每首 16 小节无缝循环（A A' B A''），立体声 + 跨循环点的混响，统一响度。

| 曲目 | 文件 | 风格 |
| --- | --- | --- |
| 大厅 | `content/art/music/lobby.*` | 86 BPM，Bhupali，笛子 + 扬琴琶音 + 轻 tabla |
| 各游戏 | `games/<slug>/assets/audio/music.*` | 每款一首，按游戏气质选调式/速度/乐器（见脚本里的 `TRACKS`） |

- 大厅：`apps/lobby/lib/music.ts` 播放（音量 0.3，首次点击后开始），collect-games 把文件拷到 `public/audio`。
- 游戏：`games/_kit` 的 `Sfx.music()` 在进游戏后**后台**下载解码再循环播放，不拖慢加载页。
- 开关（localStorage，大厅和所有游戏共用）：`khelo:music-off` 只关音乐（大厅页头 ♪、游戏里的音符按钮），`khelo:muted` 关全部声音（游戏里的喇叭按钮）。

重新生成全部：`python3 content/art/pipeline/music.py .`；只生成某几首：`python3 content/art/pipeline/music.py . lobby qila`。需要 numpy、scipy、ffmpeg。
