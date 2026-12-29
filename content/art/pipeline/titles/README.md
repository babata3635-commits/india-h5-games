# 标题牌 + 分章选关素材

各款游戏主页共用一套标题牌（两行立体字 + 主角小物件 + 印地语丝带），以及 Diya Glow（石阶点灯）、Rang Sort（柜子装瓶）的选关页素材。全部代码绘制、原创，小物件取自各游戏自己的图集。

```bash
cd content/art/pipeline/titles
NODE_PATH=$(npm root -g) python3 build.py /tmp/titles          # 全部
NODE_PATH=$(npm root -g) python3 build.py /tmp/titles jet      # 只出某款的标题牌
```

- `logo.js`：标题牌。加一款 = 在 `THEME` 里加一行（两行字、印地语名、两组渐变色、小物件）。
- `levels.js`：石阶、河面、柜子、号码牌、光芒、荷叶。
- 输出：`games/<id>/assets/logo.webp`、`games/{diya,rang}/assets/levels/`、`content/art/ui/levels.{webp,json}`。
- 游戏里用 `games/_kit/src/levelmap.ts` 的 `titleLogo` / `chapterPager`。油灯的火苗不烤进图，游戏里用会动的。
