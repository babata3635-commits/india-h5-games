# 素材来源与许可证

| 素材 | 来源 | 许可证 | 备注 |
|---|---|---|---|
| 全部图像（UI、跑酷、三消、板球、背景）`content/art/src/**`、`content/art/ui/*`、`games/*/assets/*.webp` | khelo24 内容组原创（代码绘制的 SVG，`content/art/pipeline/art.py`、`chars.py`） | 项目自有 | 未使用任何第三方图像 |
| 全部音效 `content/art/audio/*`、`games/*/assets/audio/*` | khelo24 内容组原创（程序合成，`content/art/pipeline/sfx.py`） | 项目自有 | 占位级音效，可后续替换 |
| 背景音乐 `content/art/music/lobby.*`、`games/*/assets/audio/music.*` | 旋律、和声、节奏为 khelo24 原创（程序作曲，`content/art/pipeline/music_sf.py`）；乐器音色来自 FluidR3_GM SoundFont（Frank Wen） | 作曲项目自有；音色库 MIT | v3：大厅 + 19 款游戏各一首，欢快宝莱坞风；音色库许可证 `music/LICENSE-FluidR3_GM.txt`。旧版纯合成脚本 `pipeline/music.py` 保留备查 |
| Baloo 2 字体 `fonts/Baloo2-Variable.woff2` | Ek Type，github.com/google/fonts `ofl/baloo2` | SIL OFL 1.1 | 已裁剪子集；许可证 `fonts/OFL-Baloo2.txt` |
| Sun Mark 字体 `fonts/SunMark.woff2`（及 `apps/lobby/public/fonts/` 副本） | 自制，"S" 轮廓取自 Baloo 2 ExtraBold（`pipeline/sun_font.py` 生成） | SIL OFL 1.1 | 只含 U+2600 一个字形；许可证同 `fonts/OFL-Baloo2.txt` |
| Noto Sans `fonts/NotoSans-Variable.latin.woff2` | Google Noto，github.com/google/fonts `ofl/notosans` | SIL OFL 1.1 | 已裁剪子集；`fonts/OFL-NotoSans.txt` |
| Noto Sans Devanagari `fonts/NotoSansDevanagari-Variable.woff2` | Google Noto，github.com/google/fonts `ofl/notosansdevanagari` | SIL OFL 1.1 | 已裁剪子集；`fonts/OFL-NotoSansDevanagari.txt` |

OFL 要求：字体可以随游戏分发和修改，但不能单独出售；裁剪后的文件保留了原字体名（OFL 允许，未声明 Reserved Font Name）。合并时请把以上三条加入根目录 THIRD_PARTY_NOTICES.md（该文件归引擎组）。

以后如果引入 Kenney（CC0）或 OpenGameArt 素材，必须在本表逐条登记；CC-BY 素材还要在游戏"关于"页署名。

大厅封面/轮播横幅/详情海报（`content/art/src/lobby/**`，导出的 webp 在 `apps/lobby/public/{covers,banners,posters}/`）：khelo24 内容组原创，由 `content/art/pipeline/posters.py` 用游戏精灵的 SVG 源文件合成，项目自有。
