# khelo24 视觉风格指南（v1 草案）

一句话：**阳光、热闹的印度街头卡通**。扁平矢量 + 统一深蓝描边 + 一道高光，角色大头、表情生动。大厅和所有游戏共用这一套。

## 1. 配色
| 名称 | 色值 | 用途 |
|---|---|---|
| Sun Gold | `#FFC93C` | Sun 图标、金币、星星、高亮 |
| Saffron | `#FF9F1C` | 主按钮、强调 |
| Deep Orange | `#F2542D` | 按钮阴影、警示 |
| Ink Navy | `#1D2B53` | **所有描边**、正文文字、深色底 |
| Teal | `#1FA398` | 次按钮、跑酷主角衣服 |
| Sky | `#7FD1F2` | 天空、护盾 |
| Leaf | `#5BBA47` | 成功、加号 |
| Rose | `#E84A7F` | 复活（心形）、标签 |
| Purple | `#7B4FC9` | 加步数、设置 |
| Cream | `#FFF4DC` | 面板、卡片底 |

规则：同屏最多 3 个主色 + Ink Navy；文字对比度 ≥ 4.5:1（白字只放在 Teal/Orange/Purple/Navy 上）。

## 2. 字体（均为 OFL，可商用）
- 标题/数字：**Baloo 2**（800/700），同时支持英文和天城文，圆润有活力。
- 正文：**Noto Sans**（英文）+ **Noto Sans Devanagari**（印地语），400/600。
- 文件：`content/art/fonts/*.woff2`（已裁剪子集：拉丁 + 天城文 + ₹），共约 260KB。大厅首屏只需预加载 Baloo 2。
- CSS：`font-family: "Baloo 2", "Noto Sans", "Noto Sans Devanagari", sans-serif;`
- 印地语比英语长 20–40%，按钮按最长文案留空间；不要对天城文使用 letter-spacing。
- 数字用 `Intl.NumberFormat('en-IN')`（1,00,000 的印度分组）。

## 3. 线条与形状
- 描边：Ink Navy，按 128px 画布 5px（约 4%）；缩放时同比例。
- 圆角：按钮全圆角（胶囊），面板 28px，图块 18px。
- 高光：左上一枚白色椭圆，透明度 35–45%。
- 阴影：按钮用同色系深色底边（下移 6–8px），不用模糊阴影（省性能）。

## 4. Sun 图标
`ui/sun`（带笑脸，用于品牌、引导、弹窗）和 `ui/sun_plain`（无脸，用于小尺寸 ≤ 24px）、`ui/sun_coin`（游戏内可拾取的金币、价格标签）。价格显示统一为「☀ 图标 + 数字」，不写 "Sun" 字样以省空间。

## 5. 道具图标对照（与钱包 API 的 item 对应）
| item | 图标 |
|---|---|
| revive | `ui/revive`（粉色心 + 白十字） |
| skip_level | `ui/skip_level`（青色快进） |
| extra_moves | `ui/extra_moves`（紫底闪电 + 绿加号） |
| hint | `ui/hint`（灯泡） |
| reroll | `ui/reroll`（骰子 + 回转箭头；板球里叫"重打本球"） |
| 开局护盾（跑酷） | `ui/shield` |

## 6. 角色
- 比例：头约占身高 40%，眼睛大、有高光；肤色多样、贴近印度用户。
- 跑酷主角 **Tinku**：橙色帽、青色 T 恤、橙色保温外卖包（原创形象）。
- 板球：击球手白衣蓝帽，投球手绿衣；对手名字 Raju / Meena / Vikram / Salma / Kabir（文案 key 在 i18n）。
- 禁止：任何真实球队、球员、IPL 或其他品牌的标志和配色组合。

## 7. 尺寸与导出
- 设计分辨率 720×1280（竖屏），素材按 2 倍 DPR 绘制（128px 图块 ≈ 屏幕上 64pt）。
- 图集：WebP（质量 88），Phaser JSON Hash 格式，单张 ≤ 1024×2048，每帧 2px 间距 + 1px 外扩防止缝隙。
- 背景：单独 WebP，可横向平铺（跑酷 1024 宽）。
- 音效：OGG（Vorbis q3）+ MP3（64k）双格式。
- 目前三款游戏的图集+背景+音效合计约 0.6MB，远低于首包 3MB 预算。

## 8. 源文件与重新生成
所有素材是代码绘制的 SVG（`content/art/src/`），由 `content/art/pipeline/` 生成：
```
python3 art.py build/svg          # 生成 SVG
node render.cjs build/svg build/png fonts/Baloo2-Variable.woff2   # Playwright 渲染 PNG
python3 pack.py build/png <repo>  # 打包图集 WebP + JSON
python3 sfx.py <repo>             # 合成音效
python3 music.py <repo>           # 合成背景音乐（大厅 + 三款游戏，无缝循环）
```
改颜色、改角色姿势都改 `art.py` / `chars.py` 后重新生成即可，风格会保持一致。
