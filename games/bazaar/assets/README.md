# bazaar 素材

由 `content/art/pipeline/bazaar` 生成（`bash build.sh`），不要手改；改风格就改脚本重跑。

## 图集（Phaser JSON Hash，WebP q88）

- `items_a`：spice / sweets / bangles / toys / flowers / fruits 的货物，帧名 = kind id（`spice_01` … `fruits_16`），每帧 128×128。
- `items_b`：festival / textiles / kitchen / music / pottery / chai 的货物，同上。
- `bazaar`：通用件（见下）。

- `foes`（第 7 关起用，第 4 关起后台下载，见 `src/scenes/extra.ts`）：小怪 `bandar/kauwa/chuha/bakri_{0,1}`、第一章 Boss `boss_{id}_{0,1}`（0 平时、1 出招）、陷阱叠加 `ov_*`、`chain_*`、`fx_boom`、掉落道具 `b_lantern` / `b_cage`、血条 `hp_frame`、倒计时 `timer_badge`、气泡 `bubble`。
- `mela/`（第 51 关起，第 44 关起后台下载）：第二章 Boss、夜色牌面 `tile_n` / `tile_back_n`、两张背景 `bg_mela_{0,1}`（1 = Boss 关）。

货物画在牌面中心：牌 `tile` 120×132（上面 120×120 是牌面，下面 10px 是厚度），货物缩放 0.78–0.82 放在 (60, 60)。

## 通用件 `bazaar`

| 帧 | 尺寸 | 用法 |
|---|---|---|
| `tile` / `tile_back` / `tile_dim` | 120×132 | 牌 / 盖布背面 / 被压住的暗版（建议改用 `tile_mask` 叠加或 tint 0x8C8FB0，货物一起变暗） |
| `tile_mask` | 120×132 | 牌形深色遮罩，叠在 牌+货物 上，alpha 0.42 = 被压住 |
| `tile_gold` | 120×132 | 金牌框叠加（中间透明） |
| `ice` / `ice_crack` | 120×132 | 冰块叠加两态 |
| `lock` | 72×84 | 铜锁叠加，中心 (36, 57) 半径 15 的圆牌留给数字 |
| `shadow` | 144×156 | 牌下软阴影，左上对齐到牌的 (-12, -12) 再往下 4px |
| `tray` | 700×150 | 7 格货槽；第 i 格左上 (17 + 96i, 24)，格 90×96；牌缩 0.72（86×95）放进格里 |
| `tray_slot` | 98×104 | 单格（高亮/摆放用） |
| `tray_warn` | 740×190 | 快满警示发光框，比 tray 大 20px 一圈，放在 tray 的 (-20, -20)，建议做呼吸闪 |
| `thela` | 380×210 | 推车，上面放 3 张牌：牌宽 96（缩 0.8），牌底边对齐 y≈84，x 中心 74 / 170 / 266 |
| `tokri_back` / `tokri` | 180×150 | 篮子内壁 / 篮身。先画 back，再画一摞牌（缩 0.7，中心 x=90，最底层牌顶 y≈40，每层往上 8px 露出层边），再画 tokri；剩余层数用 `tokri_badge` 放在 (140, 90) 写数字 |
| `tokri_badge` | 52×52 | 篮子剩余层数角标底 |
| `b_magnet` `b_shuffle` `b_out` `b_undo` `b_revive` | 120×120 | 道具（圆底座 + 图标），`b_disabled` 是灰底座 |
| `b_lock_badge` / `b_plus_badge` | 48×48 | 右下角数量角标底（金）/ 没有了显示加号（绿） |
| `sign` | 440×150 | 普通关挂牌（布幅），文字中心约 (220, 76) |
| `boss_sign` | 540×230 | 大关牌，丝带上已写 BADA BAZAAR，关卡文字放中间深色框 (270, 148) |
| `star` / `star_empty` | 96×96 | 星星 |
| `coin` | 64×64 | 金币 |
| `th_<theme>` | 100×100 | 12 个主题小图标（选关） |
| `logo` | 640×330 | Bazaar Jodi + बाज़ार जोड़ी |
| `amb_bunting` | 720×70 | 彩旗串（环境动画：轻微摆动/上下浮） |
| `amb_petal` `amb_petal2` | 28×20 | 飘落花瓣粒子 |
| `amb_dust` `amb_glow` | 32 / 96 | 光尘粒子、灯笼光晕（夜市/黄昏闪烁） |
| `amb_bird0/1` | 40×22 | 飞鸟两帧（白天/黄昏） |
| `fx_star` `fx_ring` | 40 / 128 | 消除星屑、光环（kit fx 不够时用） |

## 背景 `bg/bg_bazaar_0..3.webp`（720×1280）

0 白天、1 黄昏、2 夜市、3 节庆。布局：0–230 顶部（远景楼房、中景摊位、彩旗），236–1006 舞台地毯（牌堆放这里），1010–1280 货槽和道具栏。

建议主题 → 背景映射（每 10 关一个主题，12 个主题循环）：

| 背景 | 主题 |
|---|---|
| `bg_bazaar_0` 白天 | spice、toys、fruits、kitchen |
| `bg_bazaar_1` 黄昏 | sweets、pottery、chai |
| `bg_bazaar_2` 夜市 | bangles、textiles、music |
| `bg_bazaar_3` 节庆 | flowers、festival，以及所有大关（第 10、20、30… 关，配 `boss_sign`） |

## 音频 `audio/`（OGG + MP3）

`tap_0` `tap_1` `tap_2`、`slot`、`match`、`combo`（连击时每级升半音播放）、`ice`、`unlock`、`reveal`、`gold`、`magnet`、`shuffle`、`out`、`undo`、`warn`、`win`、`lose`、`star`、`coin`；`music`（35.6 秒无缝循环）。
