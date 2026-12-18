# Tiffin Dash 素材（侧视跑酷）

加载：`this.load.atlas('runner', 'assets/runner.webp', 'assets/runner.json')`，共享 UI 图集在 `content/art/ui/ui.{webp,json}`。

| 帧名 | 尺寸 | 用途 |
|---|---|---|
| hero_run_0…5 | 160×200 | 跑步循环，建议 12fps；脚底在 y≈184，阴影已画在帧里 |
| hero_jump | 160×200 | 起跳到落地全程（无阴影，阴影由引擎单独画） |
| hero_slide | 192×160 | 滑铲 |
| hero_hit | 160×200 | 撞到障碍（随后弹复活弹窗） |
| obs_barrier / obs_cone / obs_crates / obs_puddle | — | 需要**跳**的障碍 |
| obs_banner / obs_clothesline | — | 需要**滑**的障碍（底边留出滑行空间） |
| obs_dog_0, obs_dog_1 | 148×96 | 迎面跑来的狗，2 帧交替 8fps |
| pick_tiffin / pick_magnet | 96×96 | 拾取物；护盾拾取物用 `ui/shield`，金币用 `ui/sun_coin` |
| fx_shield_bubble | 192×192 | 护盾生效时罩在主角身上 |

| cust_aunty_*, cust_uncle_*, cust_kid_* | 140×200 | 收件顾客，`_wait`（等待）/`_happy`（收到外卖挥手），已朝左（面向跑来的主角） |
| door | 160×220 | 顾客站的家门 |
| bubble_heart | 96×88 | 送达时冒出的爱心气泡 |

背景 `assets/bg/`：bg_sky（拉伸铺满）、bg_far（视差 0.2）、bg_near（视差 0.5）、ground（1.0，可平铺）。
音效 `assets/audio/`：coin、jump、slide、hit、revive、powerup、bark（各 .ogg + .mp3）；背景音乐 `music`（29 秒循环，bhangra 节奏 + 西塔琴风拨弦）。

关于车道：任务书写的是"三车道/跳跃躲避"，这套素材按**侧视跳跃+滑铲**画的（2D 侧视更容易做得精致、手机上操作简单）。如果玩法组决定做三车道俯视/后视，请告诉内容组，角色需要重画背面视角。
