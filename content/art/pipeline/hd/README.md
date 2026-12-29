# 高画质档的 2 倍美术

给 `games/_kit/src/hd.ts` 用：高配手机/高分屏电脑进游戏后，后台下载这些图替换 1 倍贴图。
**不重新排版**：照着已提交的 1 倍图集 JSON 把每帧的 2 倍渲染放到 2 倍坐标上，所以 1 倍素材、帧名、锚点都不动。
改了某款游戏的美术、重新打了 1 倍图集后，要按下面重新生成 2 倍图。

```bash
cd content/art/pipeline
F=$PWD/../fonts/Baloo2-Variable.woff2
R="node hd/render.cjs"; export NODE_PATH=$(npm root -g)

# 克朗棋
python3 carrom/art.py /tmp/carrom/svg && $R /tmp/carrom/svg /tmp/carrom/png2 $F 2
G=../../../games/carrom/assets
python3 hd/pack_hd.py atlas $G/carrom.json /tmp/carrom/png2/carrom $G/hd/carrom.webp 90
python3 hd/pack_hd.py image $G/bg/board.webp /tmp/carrom/png2/carrom_board/board.png $G/hd/board.webp 90
python3 hd/pack_hd.py image $G/bg/bg_carrom.webp /tmp/carrom/png2/carrom_bg/bg_carrom.png $G/hd/bg_carrom.webp 90

# Bhoot Bhagao
python3 bhoot/art.py /tmp/bh/svg && $R /tmp/bh/svg /tmp/bh/png2 $F 2
G=../../../games/bhoot/assets
python3 hd/pack_hd.py atlas $G/bhoot.json /tmp/bh/png2/bhoot $G/hd/bhoot.webp 82
python3 hd/pack_hd.py atlas $G/bhoot_ui.json /tmp/bh/png2/bhoot_ui $G/hd/bhoot_ui.webp 86
for f in $G/bg/*.webp; do n=$(basename $f .webp); python3 hd/pack_hd.py image $f /tmp/bh/png2/bg/$n.png $G/hd/$n.webp 80; done

# Kancha Blast（jk 管线）
python3 jk/art.py /tmp/jk/svg && $R /tmp/jk/svg /tmp/jk/png2 $F 2
G=../../../games/kancha/assets
python3 hd/pack_hd.py atlas $G/kancha.json /tmp/jk/png2/kancha $G/hd/kancha.webp 88
for p in kancha_mon kancha_ch2; do python3 hd/pack_hd.py atlas $G/late/$p.json /tmp/jk/png2/$p $G/hd/$p.webp 84; done
for k in 2 3 4; do python3 hd/pack_hd.py image $G/late/bg_kancha_$k.webp /tmp/jk/png2/kancha_bg/bg_kancha_$k.png $G/hd/bg_kancha_$k.webp 80; done
python3 hd/pack_hd.py image $G/bg/bg_kancha.webp /tmp/jk/png2/kancha_bg/bg_kancha.png $G/hd/bg_kancha.webp 82

# Gulal Drop / Mithai Box
python3 wager2.py /tmp/w2/svg && $R /tmp/w2/svg /tmp/w2/png2 $F 2
for g in drop mines; do G=../../../games/$g/assets
  python3 hd/pack_hd.py atlas $G/$g.json /tmp/w2/png2/$g $G/hd/$g.webp 88
  python3 hd/pack_hd.py image $G/bg/bg.webp /tmp/w2/png2/${g}_bg/bg.png $G/hd/bg.webp 82
done

# Bazaar Jodi（货物图标要先按 2 倍尺寸统一大小）
(cd bazaar && python3 art.py /tmp/bz/svg) && $R /tmp/bz/svg /tmp/bz/png2 $F 2 && python3 bazaar/fit.py /tmp/bz/png2 2
G=../../../games/bazaar/assets
for p in bazaar items_a items_b foes; do python3 hd/pack_hd.py atlas $G/$p.json /tmp/bz/png2/$p $G/hd/$p.webp 86; done
python3 hd/pack_hd.py atlas $G/mela/mela.json /tmp/bz/png2/mela $G/hd/mela.webp 84
for i in 0 1; do python3 hd/pack_hd.py image $G/mela/bg_mela_$i.webp /tmp/bz/png2/bg_mela/bg_mela_$i.png $G/hd/bg_mela_$i.webp 80; done
for i in 0 1 2 3; do python3 hd/pack_hd.py image $G/bg/bg_bazaar_$i.webp /tmp/bz/png2/bg/bg_bazaar_$i.png $G/hd/bg_bazaar_$i.webp 80; done

# Shaadi Sajao
(cd shaadi && python3 art.py /tmp/sh/svg) && $R /tmp/sh/svg /tmp/sh/png2 $F 2
G=../../../games/shaadi/assets
python3 hd/pack_hd.py atlas $G/shaadi.json /tmp/sh/png2/main $G/hd/shaadi.webp 85
python3 hd/pack_hd.py image $G/bg/bg_board.webp /tmp/sh/png2/bg/bg_board.png $G/hd/bg_board.webp 80
for i in 1 2 3 4 5 6 7; do
  python3 hd/pack_hd.py atlas $G/venue/c$i.json /tmp/sh/png2/c$i $G/hd/c$i.webp 74
  python3 hd/pack_hd.py image $G/bg/venue_$i.webp /tmp/sh/png2/venue_bg/venue_$i.png $G/hd/venue_$i.webp 78
done

# Goti Raja
python3 goti/art.py /tmp/goti/svg && $R /tmp/goti/svg /tmp/goti/png2 $F 2
G=../../../games/goti/assets
python3 hd/pack_hd.py atlas $G/goti.json /tmp/goti/png2/goti $G/hd/goti.webp 88
python3 hd/pack_hd.py image $G/bg/board.webp /tmp/goti/png2/goti_board/board.png $G/hd/board.webp 88
python3 hd/pack_hd.py image $G/bg/bg_goti.webp /tmp/goti/png2/goti_bg/bg_goti.png $G/hd/bg_goti.webp 82

# Laddu Jod（jk 管线，和 Kancha Blast 同一次渲染）
G=../../../games/jod/assets
python3 hd/pack_hd.py atlas $G/jod.json /tmp/jk/png2/jod $G/hd/jod.webp 88
for p in jod_mon jod_ch2; do python3 hd/pack_hd.py atlas $G/late/$p.json /tmp/jk/png2/$p $G/hd/$p.webp 84; done
for k in 2 3 4; do python3 hd/pack_hd.py image $G/late/bg_jod_$k.webp /tmp/jk/png2/jod_bg/bg_jod_$k.png $G/hd/bg_jod_$k.webp 80; done
python3 hd/pack_hd.py image $G/bg/bg_jod.webp /tmp/jk/png2/jod_bg/bg_jod.png $G/hd/bg_jod.webp 82

# Chakka Champs（球衣可染色的帧要先拆成底图和遮罩）
(cd chakka && python3 art.py /tmp/ck/svg) && $R /tmp/ck/svg /tmp/ck/png2 $F 2
for p in chakka chakka_bat; do python3 chakka/tint.py /tmp/ck/png2/$p; done
G=../../../games/chakka/assets
python3 hd/pack_hd.py atlas $G/chakka.json /tmp/ck/png2/chakka $G/hd/chakka.webp 84
python3 hd/pack_hd.py atlas $G/batter.json /tmp/ck/png2/chakka_bat $G/hd/batter.webp 84
for f in $G/bg/*.webp; do n=$(basename $f .webp); python3 hd/pack_hd.py image $f /tmp/ck/png2/chakka_bg/$n.png $G/hd/$n.webp 78; done

# Jugaad Jet
python3 jet/art.py /tmp/jet/svg && $R /tmp/jet/svg /tmp/jet/png2 $F 2
G=../../../games/jet/assets
python3 hd/pack_hd.py atlas $G/jet.json /tmp/jet/png2/jet $G/hd/jet.webp 86
python3 hd/pack_hd.py atlas $G/space/jet2.json /tmp/jet/png2/jet2 $G/hd/jet2.webp 86
for f in $G/bg/{bg_jet_[0-3],clouds_*}.webp $G/space/*_[01].webp; do n=$(basename $f .webp); python3 hd/pack_hd.py image $f /tmp/jet/png2/jet_bg/$n.png $G/hd/$n.webp 80; done

# Sadak Rush
python3 sadak/art2.py /tmp/sadak/svg && $R /tmp/sadak/svg /tmp/sadak/png2 $F 2
cp /tmp/sadak/png2/sadak_gate/*.png /tmp/sadak/png2/sadak/
G=../../../games/sadak/assets
python3 hd/pack_hd.py atlas $G/sadak.json /tmp/sadak/png2/sadak $G/hd/sadak.webp 84
python3 hd/pack_hd.py atlas $G/x/sadakx.json /tmp/sadak/png2/sadakx $G/hd/sadakx.webp 84
python3 hd/pack_hd.py atlas $G/p2/sadak2.json /tmp/sadak/png2/sadak2 $G/hd/sadak2.webp 84
for n in fields city coast ghat desert night; do python3 hd/pack_hd.py image $G/bg/bg_$n.webp /tmp/sadak/png2/sadak_bg/bg_$n.png $G/hd/bg_$n.webp 80; done
for n in monsoon snow diwali neon; do python3 hd/pack_hd.py image $G/p2/bg_$n.webp /tmp/sadak/png2/sadak_bg2/bg_$n.png $G/hd/bg_$n.webp 80; done

# 主页背景（menu-bg，三款）
(cd menu-bg && mkdir -p out && for g in jet sadak kancha; do python3 $g.py && SCALE=2 node render.cjs out/${g}_menu.svg out/${g}_menu.png; done)
for g in jet sadak kancha; do G=../../../games/$g/assets; python3 hd/pack_hd.py image $G/bg/bg_${g}_menu.webp menu-bg/out/${g}_menu.png $G/hd/bg_${g}_menu.webp 80; done

# 标题牌（小物件从上面打好的 2 倍图集里取，所以放在最后）
SCALE=2 python3 titles/build.py /tmp/titles2 carrom bhoot kancha goti jod chakka jet sadak

# 共用 UI 图集
python3 art.py /tmp/ui/svg && $R /tmp/ui/svg /tmp/ui/png2 $F 2
python3 hd/pack_hd.py atlas ../ui/ui.json /tmp/ui/png2/ui ../ui/hd/ui.webp 88
```

新游戏要接：游戏的 `assets/hd/<贴图键>.webp` 放好，`main.ts` 里把它们作为 `hd` 传给 `startGame`（照抄 carrom/bhoot 的写法）。
整张背景（只有一帧的贴图）只在屏幕上用到时才下载、换上，不用时换回 1 倍。
按章节才加载的图集（shaadi 的 c1–c7）加载出来后会自动补上高清，游戏删掉贴图时高清图也一起放掉。
每张 2 倍图集排版时照的是哪一版 1 倍图集，记在 `assets/hd/layout.json`。1 倍图集重新打包（帧的位置变了）却没重做 2 倍图的话，
高画质下所有小图都会错位，`games/_kit/test/hdassets.test.ts` 会报错，按上面的命令重做那一款即可。
