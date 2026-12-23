# Gaon Raste 美术管线

全部代码绘制、原创，按精品美术规范 v2（`content/art/style-guide-v2.md`）：左上光源三段明暗、左上高光、右下暖色反光、接触阴影，陶土墙用 feTurbulence 颗粒。
五种人家用 **屋顶形状 + 颜色 + 门牌图标** 三重区分（照顾色弱）：蓝圆顶茅屋/水罐、橙瓦房/菜篮、玫红小圆顶/万寿菊、绿茅草四坡/麦穗、紫两层小楼/石板。
目的地：井、集市摊、白墙小殿（只画铜铃和花环，不画神像、宗教符号）、田、学校。不画牛猴蛇象：「牛车道」的演出是三轮车。
河、池塘、山坡、路都在游戏里运行时画（`GameScene.bakeGround` / `drawRoads`），这里只出贴图。

```bash
cd content/art/pipeline/gaon
python3 art.py /tmp/gaon/svg && python3 bg.py /tmp/gaon/svg
NODE_PATH=$(npm root -g) node render.cjs /tmp/gaon/svg /tmp/gaon/png ../../fonts/Baloo2-Variable.woff2
python3 pack.py /tmp/gaon/png ../../../..             # → games/gaon/assets/gaon.{webp,json}、bg/*.webp
python3 sfx.py ../../../../games/gaon/assets/audio    # 音效（程序合成，借用 jet/sfx.py 的合成函数）
python3 ../music.py ../../../.. gaon                  # 背景音乐（需要 scipy）
NODE_PATH=$(npm root -g) node lobby.cjs /tmp/gaon/png ../../fonts/Baloo2-Variable.woff2 /tmp/gaon/lobby   # 大厅封面/横幅/海报/分享图
```

大厅图出来是 PNG，转 WebP 放到 `apps/lobby/public/{covers,banners,posters}/gaon.webp`，分享图转 JPG 放 `apps/lobby/public/og/gaon.jpg`。
