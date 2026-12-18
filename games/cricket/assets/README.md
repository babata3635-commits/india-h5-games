# Gully Sixes 素材（板球击球）

加载：`this.load.atlas('cricket', 'assets/cricket.webp', 'assets/cricket.json')`。侧视构图：击球手在左、投球手从右侧跑来。

| 帧名 | 用途 |
|---|---|
| bat_stance → bat_backlift → bat_swing → bat_follow | 击球动画（点击时从 backlift 播到 follow，约 180ms） |
| bat_out | 出局 |
| bowl_run_0, bowl_run_1, bowl_release | 投球手助跑 2 帧循环 + 出手 |
| ball | 球（32×32，可加旋转） |
| stumps / stumps_broken | 三柱门 / 被击倒 |
| fielder | 守场员（数量来自关卡 `fielders`） |
| target_ring | 击球时机圈 |
| badge_four / badge_six / badge_out | 结果徽章（数字是图形，不需要翻译；文字提示走 i18n `cricket.shot.*`） |

背景：`assets/bg/bg_gully.webp`（1024×768，竖屏时居中裁切）。音效：bat_hit、whoosh、wicket、crowd_cheer、four、six。
