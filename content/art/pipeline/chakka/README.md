# Chakka Champs 美术管线

全部代码绘制、原创，风格沿用 `content/art/style-guide.md`（深蓝描边、扁平、左上高光）。

```bash
content/art/pipeline/chakka/build.sh /tmp/chakka-art
```

- `rig.py`：角色骨架（击球手背面 8 个姿势、投手/守场员/裁判正面）。
- `art.py`：所有精灵（三柱门、球、落点、时机圈、4/6/出局徽章、金币、击球手头像、logo）+ 调用 `venues.py`。
- `venues.py`：6 个场地的整屏背景（720×1280），地面透视和 `games/chakka/src/scenes/render/projection.ts`、
  边界尺寸和 `games/chakka/src/logic/field.ts` 一致，改了那边要重跑。
- 队服可换色：球衣/头盔用占位色画三遍，`pack.py` 拆成底图 `<name>` + 遮罩 `<name>_m`，游戏里给遮罩 `setTint`。
- `pack.py` 输出 `games/chakka/assets/{chakka,batter}.{webp,json}` 和 `assets/bg/venue_*.webp`。
- `sfx.py`：程序合成的音效（击球、出局、欢呼、4/6 号角……）；背景音乐沿用 Gully Sixes 的 `music`。
- `lobby.cjs`：大厅封面/横幅/海报 → `apps/lobby/public/{covers,banners,posters}/chakka.webp`。
