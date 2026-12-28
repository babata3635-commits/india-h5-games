# 主页（选关页）背景

投流游戏的主页背景，代码画 SVG → Playwright 渲染 → webp（质量 82）。
StageGameDef 的 `menuBg` 引用；主页只盖 0.1 的底色（普通 bg 盖 0.4）。

```
python3 jet.py && python3 sadak.py && python3 kancha.py
node render.cjs out/jet_menu.svg out/jet_menu.png out/sadak_menu.svg out/sadak_menu.png out/kancha_menu.svg out/kancha_menu.png
# 转 webp 后放到 games/<id>/assets/bg/bg_<id>_menu.webp
```

- 画布 720×1560，顶端对齐，矮屏从底部裁；标题在 0–300，展示区 300 到 H-615，下面是选关面板和按钮。
- sadak：公路消失点 (360, 470)，半宽 22 + (y-470)*0.53，def.ts 里车道线/路边物件按同一公式算，改一边要改另一边。
- kancha：串灯灯泡位置输出到 out/kancha_bulbs.json，复制进 def.ts 的 BULBS。
