# 旧款重做美术管线（Masala Match / Diya Glow / Rangoli Blocks / Rang Sort）

按美术规范 v2（`content/art/style-guide-v2.md`）重画的四款旧游戏素材，复用 `../bazaar` 的画件库（`kit.py`、`props.py`）和渲染脚本。

```bash
bash build.sh /tmp/classics masala,diya,blocks,rang   # 第二个参数可只写要重出的游戏
```

- `lib.py`：共用的字标、缎带、花边、rangoli、面板。
- `masala.py` / `diya.py` / `blocks.py` / `rang.py`：每款的图集帧和背景。帧名、尺寸和旧图集保持一致，游戏代码不用跟着改。
- `pack.py`：打成 WebP 图集（Phaser JSON hash）和背景图，直接写进 `games/<slug>/assets`。
