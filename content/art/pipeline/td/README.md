# Qila Guard / Bagh Bachao 美术管线

全部代码绘制、原创，风格沿用 `content/art/style-guide.md`（深蓝描边、扁平、左上高光）。
合成的升级感：底座/花盆材质按等级换（木 → 石 → 铜 → 银 → 金 → 红宝石 → 钻石），高等级带光环；本体长大并换攻击形态（多一支箭、燃烧弹、双管……）；底部等级点。

```bash
cd content/art/pipeline/td
python3 art.py /tmp/td/svg                         # 两款游戏的 SVG（末尾 exec mobs.py：小怪/Boss/掉落/陷阱/第二章背景）
NODE_PATH=$(npm root -g) node render.cjs /tmp/td/svg /tmp/td/png ../../fonts/Baloo2-Variable.woff2
python3 pack.py /tmp/td/png ../../../..            # → games/{qila,bagh}/assets/*.{webp,json}、bg/*.webp、ch2/*
python3 sfx.py ../../../../games/qila/assets/audio qila
python3 sfx.py ../../../../games/bagh/assets/audio bagh
NODE_PATH=$(npm root -g) node lobby.cjs /tmp/td/png ../../fonts/Baloo2-Variable.woff2 /tmp/td/lobby   # 大厅封面/横幅/海报
```

背景里的路线（`QPATH`）和菜园网格（`GX/GY/CW/RH`）要和 `games/qila/src/scenes/GameScene.ts`、`games/bagh/src/scenes/GameScene.ts` 里的常量保持一致。
大厅图出来是 PNG，转 WebP 后放到 `apps/lobby/public/{covers,banners,posters}/{qila,bagh}.webp`。

## 100 关的角色（mobs.py）

风格按 `content/art/style-guide-v2.md`（三段渐变明暗、外粗内细描边、左上高光、接触阴影）。设定见各游戏的关卡设计文档。

- 小怪 `e_<id>_0..2`：三帧走路循环（腿、翅膀、身体起伏都不同）。Qila 朝右画，Bagh 朝左画。
  特殊帧：Qila `e_shieldless_*`（盾被打掉）、`e_digger_under`；Bagh `e_leafcutless_*`、`e_mole_under`、`e_parrot_peck`。
- Boss `b_<id>_0..2` + `b_<id>_cast`（放技能的姿势）。
- 掉落 `d_<id>`（72×72，带光圈），陷阱 `t_*`，技能特效 `fx_*`。
- 第一章（1–50 关）的怪、Boss、掉落、陷阱进主图集；第二章（51–100 关）的怪和 Boss 进
  `games/<id>/assets/ch2/<id>2.{webp,json}`，背景 `ch2/bg_<id>2.webp`，进第二章时再加载。
- 第二章背景的路线和网格与第一章完全相同（`bg_qila2()`、`bg_bagh2()` 复用 `QPATH`、`GX/GY/CW/RH`）。
- 图集高度取 16 的倍数（不再补到 2 的幂）。
