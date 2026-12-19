# Masala Match 素材（三消）

加载：`this.load.atlas('match3', 'assets/match3.webp', 'assets/match3.json')`。图块 128×128，建议在 720 宽设计分辨率下以 88px 显示。

| 帧名 | 用途 |
|---|---|
| tile_chili, tile_marigold, tile_mango, tile_leaf, tile_drop, tile_brinjal | 6 种普通图块（关卡 `colors: N` 取前 N 种，顺序即此顺序）；形状各不相同，色弱玩家也能分辨 |
| ov_line_h / ov_line_v / ov_bomb | 特殊块叠加层（直线消除、炸弹），叠在普通图块上 |
| tile_rainbow | 五消产生的彩虹块 |
| cell_light / cell_dark | 棋盘格底 |
| jelly | 果冻层（画在格子上、图块下） |
| crate_2 / crate_1 | 2 血/1 血木箱 |
| stone | 预留：不可破坏障碍（当前关卡未使用） |
| sel_ring / hint_glow / fx_spark | 选中框、提示高亮、消除火花 |

背景：`assets/bg/bg_board.webp`（720×1280）。音效：swap、match、combo、crate_break、special、invalid。背景音乐 `audio/music`（36 秒循环，木琴风旋律 + 轻快手鼓）。
