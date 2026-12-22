# 旧款重做美术管线（Masala Match / Diya Glow / Rangoli Blocks / Rang Sort）

按美术规范 v2（`content/art/style-guide-v2.md`）重画的四款旧游戏素材，复用 `../bazaar` 的画件库（`kit.py`、`props.py`）和渲染脚本。

```bash
bash build.sh /tmp/classics masala,diya,blocks,rang   # 第二个参数可只写要重出的游戏
```

- `lib.py`：共用的字标、缎带、花边、rangoli、面板。
- `masala.py` / `diya.py` / `blocks.py` / `rang.py`：每款的图集帧和背景。帧名、尺寸和旧图集保持一致，游戏代码不用跟着改。
- `pack.py`：打成 WebP 图集（Phaser JSON hash）和背景图，直接写进 `games/<slug>/assets`。

## 大厅封面、横幅、海报、分享图

```bash
node lobby.cjs <仓库根> /tmp/classics-lobby      # 直接读 games/<slug>/assets 的图集和背景来拼
python3 pack_lobby.py /tmp/classics-lobby <仓库根>
```

写到 `apps/lobby/public/{covers,banners,posters}/<slug>.webp` 和 `og/<slug>.jpg`。游戏素材改了以后重跑一遍，大厅图就跟着更新。
