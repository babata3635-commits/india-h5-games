# Bhoot Bhagao（भूत भगाओ）设计稿 v1

gameId `bhoot`，目录 games/bhoot，dev 端口 5201，分类 Shooting，迁移 0023。720×1280 竖屏，Phaser 3.90，套 games/_kit（stageui 关卡菜单、race 好友比分、sdk 扣费）。
与 Qila Guard（摆炮合成塔防）区分：这里**只有一门炮、玩家亲手操作**，乐趣来自每局内的**肉鸽三选一构筑**。

## 场景

夜晚的村口小巷，满月、萤火虫。屏幕底部是自家院墙（deewar，带陶土油灯和晾衣绳），墙上一辆小推车炮 **Mirchi Tope**，
小主角 **Chhotu**（头戴手电头箍的小孩）推着它。可爱风的民间小鬼从屏幕上方（老罗望子树那头）一波波飘下来，碰到墙就啃墙。
不血腥：鬼被打败是"噗"一声变成一团烟 + 一只萤火虫飞向炮台（经验）。避讳：不用神祇、宗教符号、牛猴蛇象、骷髅/断头/血。

## 操作

- 手指在屏幕任意处左右拖：炮车沿墙左右移动（相对位移 ×1.25，同 jet）。电脑方向键/AD。
- 炮自动开火：默认朝正上方，带 ±20° 自动微瞄（锁离墙最近、在锥内的鬼）。所以走位决定火力覆盖。
- 主角和炮不会受伤；**墙有血**，墙血归零 = 失败。

## 一关的结构

- 每关 = 若干波（第 1 关 3 波约 60 秒，后面逐步到 8 波约 3 分钟），波间有 1.5 秒喘息；第 5n 关末尾小 Boss，第 10n 关大 Boss。
- 敌人掉经验萤火虫 → 经验满升级 → **暂停，三张技能卡选一**（局内成长，下一关清零）。每关保底升 4–8 次。
- 过关星级：墙血 ≥70% 三星、≥35% 两星、过了一星。
- 第 10 关后开无尽模式（波数不停、比分数），好友对战用无尽模式比分。

## 技能卡（局内，每张最多 5 级，最多同时持有 6 种主动类 + 不限被动）

流派（子弹附加效果，可叠）：

- **Agni** 火：命中点燃，持续伤害；5 级：燃烧的鬼死时小爆炸。
- **Kulfi** 冰：命中减速；5 级：一定概率冻住 1.5 秒。
- **Bijli** 雷：命中有几率放连锁闪电，跳 N 个。
- **Lahsun** 蒜：命中留一小团蒜味毒雾，叠层持续伤害。
  弹道：
- **Rai Split** 分裂：子弹命中后分裂成 2–3 颗小弹。
- **Do-Nali** 多管：+1 发（扇形）。
- **Nimbu Teer** 穿透：+1 穿透。
- **Tappa** 弹射：子弹碰到屏幕边或打中后弹向另一只鬼。
- **Tez Haath** 射速 +，**Mirchi Power** 伤害 +，**Teekha** 暴击率/暴伤。
  伙伴/装置：
- **Jugnu** 萤火虫环：几只萤火虫绕炮车转，撞到鬼造成伤害。
- **Patang** 风筝：一只风筝在上空飞，定时往鬼堆扔小鞭炮。
- **Namak Rekha** 盐线：墙前一条盐线，鬼踩上去持续掉血、减速。
- **Dhol** 鼓：每几秒一圈冲击波，把靠墙的鬼往回推。
  墙：
- **Deewar** 墙加固：最大血 + 立即回血；**Lepa** 墙自动回血。
  进化（两张卡都满足条件后，升级时会出金色进化卡）：
- Agni 5 + Rai Split → **Anaar**（火花喷泉：分裂弹全带火、爆炸范围大）
- Kulfi 5 + Bijli → **Toofan**（冻住的鬼被闪电打中会碎裂溅射）
- Jugnu 5 + Lahsun → **Jugnu Jhund**（萤火虫带毒、数量翻倍）
- Patang 5 + Do-Nali → **Patang Baazi**（三只风筝）
- Dhol 5 + Namak Rekha → **Dhol Nagada**（冲击波带盐，击退加伤害）
  卡有稀有度（普通/稀有/史诗）；同一局里流派越专精，相关卡出现概率越高（构筑感）。

## 敌人（可爱风民间小鬼）

| kind    | 名字                    | 行为                                             |
| ------- | ----------------------- | ------------------------------------------------ |
| chhota  | Chhota Bhoot 小白布鬼   | 普通，直线飘下，轻微左右晃                       |
| chotli  | Chotli 长辫小鬼         | 快，之字形，血少                                 |
| matka   | Matka Bhoot 顶陶罐的鬼  | 罐子是护甲：罐碎前减伤 70%，罐碎后变小白布鬼速度 |
| lamboo  | Lamboo 高个瘦鬼         | 血厚、慢、啃墙疼                                 |
| jhaadu  | Jhaadu Chudail 骑扫帚的 | 横着俯冲穿过几道，免疫减速                       |
| gubbara | Gubbara 气球胖鬼        | 死了分裂成 3 只小鬼                              |
| lalten  | Lalten Pret 提灯鬼      | 给附近的鬼加护盾 / 回血，优先打                  |
| thooki  | Thooki 吐泡泡鬼         | 停在半屏，往墙吐绿泡泡（可被子弹打掉）           |
| ullu    | Ullu 猫头鹰鬼魂         | 成群小只，飞得快                                 |

Boss（5 个轮换，第 5n 关小版、10n 关大版）：

- **Imli Pret** 罗望子树精：扔罗望子荚（落地变小鬼），召唤
- **Bhootni Nani** 鬼奶奶：拿擀面杖冲锋，冲到半路砸地震墙
- **Pehelwan Pishach** 摔跤手鬼：超厚血，捶地让炮停火 1 秒（屏幕震）
- **Raja Bhoot** 鬼王：戴纸王冠，瞬移，召唤一排小鬼护驾
- **Dhundh Daitya** 雾巨人：放雾遮住一片区域，雾里的鬼看不清

## 辅助道具

局内主动按钮：

- **Patakha Ladi** 鞭炮串（炸弹）：全屏伤害 + 击退；每关免费 1 个。Sun `extra_moves` = +2 个，每局最多买 3 次。
- 换一批卡：每局免费 1 次；之后 Sun `reroll`，价格递增。
  Sun 道具（与钱包 item 对应）：
- `revive`：墙修好 60% + 清掉靠墙的鬼，4000 / 8000，每局 2 次（level 服务端按次数数）。
- `extra_moves`：+2 鞭炮串，2000，每局 3 次（买时暂停）。
- `reroll`：换一批技能卡，1500 / 3000 / 6000，每局 3 次。
- `skip_level`：10000。
  局外：**Karkhana** 工坊（金币升级，沿用 _kit/td.ts 的曲线）：炮威力、射速、墙血、开局多一张卡 —— 逻辑组定。

## 美术帧名约定（图集 `bhoot`）

主角/炮：`cart`（炮车底座）`barrel_0..3`（炮管随 Mirchi Power 档位变样）`chhotu` `chhotu_cheer` `muzzle`
墙：`wall`（整段 720 宽）`wall_crack_1..3` `diya`（墙头小油灯）`salt_line`
子弹：`b_mirchi` `b_mirchi_big` `b_seed`（分裂小弹）`b_fire` `b_ice` `b_split`；`spit`（敌人泡泡）
效果：`fire_0..3` `ice_crust` `bolt_seg` `garlic_cloud` `puff_0..3`（鬼消散烟）`xp`（萤火虫经验）`shock_ring` `freeze_shard`
伙伴：`jugnu` `patang` `patakha`（风筝扔的小鞭炮）`dhol`
敌人：`g_<kind>` + `g_<kind>_hit`（受击表情）；`matka_shard`；Boss：`boss_<arche>`（arche = imli/nani/pehelwan/raja/dhundh）
卡片图标：`sk_<skillId>`（每张卡一个圆形徽章图标）+ `card_common` `card_rare` `card_epic` `card_evo`（卡框）
UI：`btn_pause` `heart_ui` 等沿用 kit；`ladi`（鞭炮串按钮图标）`reroll_ui` `wall_bar`
背景：`bg_bhoot_0..3`（四种夜色：黄昏、满月、雾夜、灯会夜），720×1280

---

# v2 改动（用户 12-21 要求：少数关卡、一局更久、合成更强、道具更多）——与上文冲突时以这里为准

## 关卡

- **30 关**，5 章 × 6 关，每章一个场景：`gali` 小巷黄昏、`imli` 罗望子林月夜、`talab` 雾中池塘、`haveli` 废弃老宅、`mela` 灯会夜。第 6/12/18/24/30 关是大 Boss（imli nani pehelwan raja dhundh），每章第 3 关是小 Boss。
- 一局 4–7 分钟（第 1 关约 2.5 分钟，前 3 关短些），一局选卡 15–20 次（第 1 关约 8 次）。中段要有节奏变化：精英鬼、鬼潮、喘息。
- 通第 3 关后开无尽。好友对战（1/2/3 分钟）用无尽，但要有"快节奏"参数：升级更快，60 秒内至少能选 5 次。

## 合成（核心成就感）三层：技能 → 进化 → 终极

- 12 个主动技能**每个都有进化**（前者满级 + 后者 ≥1 级）：
  anaar=agni+rai 火花喷泉；toofan=kulfi+bijli 冰碎；garaj=bijli+mirchi 天雷劈下；chutney=lahsun+mirchi 沸腾辣蒜酱大毒潭；
  tadka=rai+teekha 爆芥子（命中炸出一圈小弹）；chaunali=donali+tez 四管炮；barchhi=nimbu+teekha 柠檬光矛（贯穿整列）；gilli=tappa+nimbu 大弹球（弹很多次、越弹越疼）；
  jhund=jugnu+lahsun；baazi=patang+donali；nagada=dhol+namak；sendha=namak+deewar 盐晶（从墙根周期性冒出一排晶刺）
- 两个进化再合成一个**终极**（金紫色卡，条件满足后下一次升级必出；一局一般能合成 1 个，运气和规划好能 2 个）：
  aatish=anaar+tadka 漫天烟花轰炸；barfani=toofan+garaj 冰雹雷暴；jungle=jhund+chutney 萤火虫风暴扫过全场；topkhana=chaunali+barchhi 周期性巨型光炮；mela=baazi+gilli 风筝弹球嘉年华；kila=nagada+sendha 要塞震波（全宽晶墙推着鬼往上走）
- 终极必须有明显独立的攻击（自己的事件给渲染层），不是只加数值。合成后两种材料效果都保留。
- 合成进度要能查：导出"现在离哪些合成最近"的函数，给选卡界面标"再拿 X 就能合成 Y"。

## 局内道具（精英鬼死后掉宝箱 / 小鬼低概率掉，落地后自动吸向炮车）

- 可存着点按使用（各有数量）：`ladi` 鞭炮串、`barf` 全场冰冻 4 秒、`kavach` 护墙 6 秒、`josh` 双倍火力 8 秒
- 立刻生效：`chumbak` 吸走全场经验、`chai` 墙回血、`tohfa` 礼盒（立刻免费选一次卡）、`patti` 免费换卡 +1
- 精英 `elite`：任意普通鬼的放大强化版（带金边），每关 3–6 只，必掉 `chest`（开出 1–3 个道具）
- Sun：`extra_moves` = 补给箱（ladi+2 barf+1 josh+1），每局 3 次；`shield` = kavach+2，每局 3 次；`reroll` 每局 3 次；`revive` 每局 2 次；`skip_level`

## 新增帧名

图标 `sk_<id>` 覆盖全部 18 技能 + 12 进化 + 6 终极；卡框另加 `card_maha`；道具 `it_ladi it_barf it_kavach it_josh it_chumbak it_chai it_tohfa it_patti chest chest_open`；
敌弹 `sp_bubble sp_pod sp_pin sp_bolt`；`fog` `aegis`（护盾罩）`elite_ring`；工坊 `kk_tope kk_tez kk_deewar kk_taleem`；
终极/进化专用：`lance`（光矛/光炮竖条）`gilli_ball` `crystal`（盐晶刺）`hail` `rocket`（烟花火箭）`chutney`（毒潭）
背景：`bg_bhoot_<gali|imli|talab|haveli|mela>` 各一张 720×1280，前景遮挡层 `fg_<章>`（可选）
