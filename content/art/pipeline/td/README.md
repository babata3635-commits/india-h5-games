# Qila Guard / Bagh Bachao 美术管线

全部代码绘制、原创，风格沿用 `content/art/style-guide.md`（深蓝描边、扁平、左上高光）。
合成的升级感：底座/花盆材质按等级换（木 → 石 → 铜 → 银 → 金 → 红宝石 → 钻石），高等级带光环；本体长大并换攻击形态（多一支箭、燃烧弹、双管……）；底部等级点。

```bash
cd content/art/pipeline/td
python3 art.py /tmp/td/svg                         # 两款游戏的 SVG
NODE_PATH=$(npm root -g) node render.cjs /tmp/td/svg /tmp/td/png ../../fonts/Baloo2-Variable.woff2
python3 pack.py /tmp/td/png ../../../..            # → games/{qila,bagh}/assets/*.{webp,json}、bg/*.webp
python3 sfx.py ../../../../games/qila/assets/audio qila
python3 sfx.py ../../../../games/bagh/assets/audio bagh
NODE_PATH=$(npm root -g) node lobby.cjs /tmp/td/png ../../fonts/Baloo2-Variable.woff2 /tmp/td/lobby   # 大厅封面/横幅/海报
```

背景里的路线（`QPATH`）和菜园网格（`GX/GY/CW/RH`）要和 `games/qila/src/scenes/GameScene.ts`、`games/bagh/src/scenes/GameScene.ts` 里的常量保持一致。
大厅图出来是 PNG，转 WebP 后放到 `apps/lobby/public/{covers,banners,posters}/{qila,bagh}.webp`。
