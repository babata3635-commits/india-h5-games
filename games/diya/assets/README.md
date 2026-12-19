# Diya Glow 素材

由 `content/art/pipeline/diya/` 生成，全部原创。加载：`this.load.atlas('diya', diya.webp, diya.json)`。格子帧 160×160。

| 帧名 | 用途 |
|---|---|
| tile_a / tile_b | 地砖（棋盘格交替） |
| tile_glow | 接通后叠在地砖上的暖光 |
| wire_{end,straight,corner,tee,cross}_{off,on} | 灯串，基准朝向：end 朝北、straight 南北、corner 北东、tee 北东西；游戏里按 90° 旋转 |
| diya_off / diya_on / flame | 小油灯（叶子格）和火苗（运行时抖动） |
| source | 黄铜大灯（灯座，永远亮） |
| nails | 钉死的砖（四角铜钉） |
| pinned | 被提示锁定的砖（金框） |
| link | 连体砖的宝石（游戏里按组着色） |

背景 `bg/bg_night.webp`（720×1280，等比铺满）。音效：turn、locked、connect、ignite、all_lit、firework。
