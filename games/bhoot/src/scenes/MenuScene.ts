import Phaser from 'phaser';
import { fadeIn, goto, INK } from '../../../_kit/src/fx';
import { ambient, glowPulse, vignette } from '../../../_kit/src/fx2';
import { num, t } from '../../../_kit/src/i18n';
import { roomFromUrl } from '../../../_kit/src/party';
import { autoJoin, openFriendsBattle, registerParty } from '../../../_kit/src/partyui';
import { coinPill } from '../../../_kit/src/tdui';
import {
  fitWidth,
  iconButton,
  label,
  makeButton,
  makePanel,
  soundButton,
  starRow,
  moreGamesPill,
  toast,
} from '../../../_kit/src/ui';
import { canBuy, LINES } from '../logic/karkhana';
import {
  bossArcheOf,
  CHAPTER_LEN,
  chapterIndex,
  CHAPTERS,
  ENDLESS_FROM,
  INTRO,
  MAX_STAGE,
  traitIdOf,
} from '../logic/stage';
import type { MobKind } from '../logic/world';
import { GAME_ID, loadMeta, loadSave } from '../store';
import { A, addChapterBg, AU, CH_TINT } from './common';

/** 主页：五章地图选关 + 工坊 / 图鉴 / 无尽 / 好友对战。 */
export class MenuScene extends Phaser.Scene {
  private ch = 0;
  private pick = 1;

  constructor() {
    super('Menu');
  }

  init(data: { stage?: number; ch?: number }) {
    const save = loadSave();
    const next = Math.min(MAX_STAGE, save.cleared + 1);
    this.pick = Math.max(1, Math.min(next, data.stage ?? next));
    this.ch = data.ch ?? chapterIndex(this.pick);
  }

  create() {
    const { width: W, height: H } = this.scale;
    registerParty({
      gameId: GAME_ID,
      menu: 'Menu',
      play: 'Game',
      background: (s) => {
        addChapterBg(s, 'mela');
        s.add.rectangle(0, 0, W, s.scale.height, 0x101a36, 0.45).setOrigin(0).setDepth(5);
      },
    });
    if (autoJoin(this, roomFromUrl())) return;
    fadeIn(this);
    const save = loadSave();
    const meta = loadMeta();
    const chId = CHAPTERS[this.ch]!;
    const first = this.ch * CHAPTER_LEN + 1;
    const next = Math.min(MAX_STAGE, save.cleared + 1);
    if (this.pick < first || this.pick >= first + CHAPTER_LEN)
      this.pick = Math.max(first, Math.min(next, first + CHAPTER_LEN - 1));
    const locked = first > next;

    addChapterBg(this, chId);
    this.add.rectangle(0, 0, W, H, 0x120c30, 0.3).setOrigin(0).setDepth(1);
    ambient(this, 'fireflies', { depth: 6, count: 16 });
    vignette(this, { depth: 5 });

    // 顶栏
    moreGamesPill(this, 20, 56);
    const coins = coinPill(this, 268, 56, ['fx-coin', '__BASE'], save.gold);
    coins.icon.setScale(0.72);
    soundButton(this, W - 58, 56, 76).setDepth(20);

    // 标题：两行挂牌字，一只小鬼从字后面探头
    const ty = 176 + (H - 1280) * 0.18;
    const title = this.add.container(W / 2, ty).setDepth(20);
    const peek = this.add.image(150, -96, A, 'g_chhota').setScale(0.8).setAngle(14);
    title.add(peek);
    title.add(
      fitWidth(
        label(this, 0, -34, t('bhoot.title1'), {
          size: 104,
          color: '#F4F0FF',
          strokeThickness: 18,
        }),
        W - 80,
      ),
    );
    title.add(
      fitWidth(
        label(this, 0, 58, t('bhoot.title2'), {
          size: 104,
          color: '#FFC93C',
          strokeThickness: 18,
        }),
        W - 80,
      ),
    );
    title.setScale(0).setAngle(-3);
    this.tweens.add({ targets: title, scale: 0.94, duration: 520, ease: 'Back.Out' });
    this.tweens.add({
      targets: peek,
      y: -116,
      angle: 6,
      duration: 1300,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    this.parade(first, save.cleared, ty + 104, H - 770 - 34);
    this.map(first, next, locked, save.stars, H - 770);

    // 本关说明
    const py = H - 412;
    const panel = this.add.container(W / 2, py).setDepth(20);
    panel.add(makePanel(this, 640, 118));
    if (locked) {
      panel.add(
        label(this, 0, 0, t('bhoot.chLocked', { n: num(first - 1) }), {
          size: 30,
          color: '#5a6690',
          stroke: false,
          maxWidth: 580,
        }),
      );
    } else {
      panel.add(
        label(this, 0, -24, `${t('td.stage', { n: num(this.pick) })} · ${this.traitName()}`, {
          size: 36,
          color: INK,
          stroke: false,
          maxWidth: 580,
        }),
      );
      panel.add(
        label(this, 0, 24, t(`bhoot.trait.${traitIdOf(this.pick)}.d`), {
          size: 25,
          color: '#5a6690',
          stroke: false,
          maxWidth: 590,
        }),
      );
    }

    const play = makeButton(
      this,
      W / 2,
      H - 286,
      t('common.play'),
      () => goto(this, 'Game', { stage: this.pick }),
      { width: 420, height: 112, icon: 'btn_play' },
    ).setDepth(20);
    play.setEnabled(!locked);
    if (!locked)
      this.tweens.add({
        targets: play,
        scale: 1.035,
        duration: 760,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });

    // 四个入口
    const y1 = H - 172;
    const y2 = H - 72;
    const small = { width: 316, height: 86, fontSize: 30, style: 'secondary' as const };
    const shop = makeButton(
      this,
      W / 2 - 166,
      y1,
      t('td.workshop'),
      () => goto(this, 'Workshop'),
      small,
    ).setDepth(20);
    // 有买得起的升级：红点提醒
    if (LINES.some((l) => canBuy(save, l.id))) {
      const dot = this.add.circle(142, -30, 14, 0xff3b5c).setStrokeStyle(4, 0xffffff);
      shop.add(dot);
      this.tweens.add({ targets: dot, scale: 1.25, duration: 480, yoyo: true, repeat: -1 });
    }
    makeButton(this, W / 2 + 166, y1, t('bhoot.codex'), () => goto(this, 'Codex'), small).setDepth(
      20,
    );
    const elock = save.cleared < ENDLESS_FROM;
    const endless = makeButton(
      this,
      W / 2 - 166,
      y2,
      meta.best > 0 ? `${t('td.endless')} · ${num(meta.best)}` : t('td.endless'),
      () => {
        if (elock) toast(this, t('td.endlessLocked', { n: ENDLESS_FROM }));
        else goto(this, 'Game', { endless: true });
      },
      small,
    ).setDepth(20);
    if (elock) endless.setAlpha(0.6);
    makeButton(
      this,
      W / 2 + 166,
      y2,
      `⚔ ${t('party.battle')}`,
      () => openFriendsBattle(this),
      small,
    ).setDepth(20);
  }

  private traitName() {
    return t(`bhoot.trait.${traitIdOf(this.pick)}.n`);
  }

  /**
   * 开始画面主角是本章大 Boss：顶到标题下面、脚压在选关地图后面，身边一队小鬼；
   * Boss 隔一会儿吼一下（放大、晃、震屏），小鬼跟着跳。没见过的画成剪影。
   */
  private parade(first: number, cleared: number, titleBottom: number, mapTop: number) {
    const W = this.scale.width;
    const room = Phaser.Math.Clamp(mapTop + 70 - titleBottom, 230, 420);
    const boss = this.add.image(W / 2, 0, A, `boss_${bossArcheOf(first)}`).setDepth(11);
    const bs = room / boss.height;
    const by = titleBottom + room / 2;
    boss.setPosition(W / 2, by - 260).setScale(bs);
    const unseen = first > cleared + 1;
    if (unseen) boss.setTint(0x2a2458);
    else glowPulse(boss, { color: 0xb06bff, scale: 1.18 });
    // 地上一片影子，Boss 落地时扩开
    const shadow = this.add
      .ellipse(W / 2, by + room * 0.46, boss.width * bs * 0.8, 34 * bs, 0x0c0a28, 0.45)
      .setDepth(10)
      .setScale(0.2);
    this.tweens.add({ targets: shadow, scale: 1, duration: 520, delay: 160, ease: 'Back.Out' });
    this.tweens.add({
      targets: boss,
      y: by,
      duration: 560,
      delay: 160,
      ease: 'Bounce.Out',
      onComplete: () => {
        this.cameras.main.shake(180, 0.006);
        this.tweens.add({
          targets: boss,
          y: by - 10,
          duration: 1500,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
        });
      },
    });

    // 本章会出的小鬼，不够 4 只就重复前面的，凑满两边
    const seen = (Object.keys(INTRO) as MobKind[])
      .filter((k) => INTRO[k] < first + CHAPTER_LEN)
      .slice(-4);
    const kinds = [0, 1, 2, 3].map((i) => seen[i % seen.length]!);
    const mobs: Phaser.GameObjects.Image[] = [];
    kinds.forEach((k, i) => {
      const side = i % 2 ? 1 : -1;
      const x = W / 2 + side * (i < 2 ? 200 : 292);
      const y = by + room * (i < 2 ? 0.22 : -0.08);
      const im = this.add.image(x, y, A, `g_${k}`).setDepth(12).setScale(0);
      const s = 132 / Math.max(im.width * 0.8, im.height);
      if (k === 'jhaadu') im.setFlipX(side < 0);
      if (unseen) im.setTint(0x2a2458);
      mobs.push(im);
      this.tweens.add({
        targets: im,
        scale: s,
        duration: 380,
        delay: 520 + i * 90,
        ease: 'Back.Out',
      });
      this.tweens.add({
        targets: im,
        y: y - 16,
        angle: side * 6,
        duration: 1000 + i * 170,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    });

    // 吼：Boss 鼓一下、左右晃，小鬼跟着往上蹦
    this.time.addEvent({
      delay: 2600,
      startAt: 900,
      loop: true,
      callback: () => {
        this.tweens.add({
          targets: boss,
          scaleX: bs * 1.08,
          scaleY: bs * 1.1,
          angle: { from: -4, to: 4 },
          duration: 110,
          yoyo: true,
          repeat: 2,
          ease: 'Sine.InOut',
          onComplete: () => boss.setAngle(0).setScale(bs),
        });
        if (!unseen) {
          boss.setFrame(`boss_${bossArcheOf(first)}_hit`);
          this.time.delayedCall(330, () => boss.setFrame(`boss_${bossArcheOf(first)}`));
        }
        this.cameras.main.shake(200, 0.004);
        mobs.forEach((m, i) =>
          this.tweens.add({
            targets: m,
            scaleX: m.scaleX * 1.12,
            scaleY: m.scaleY * 0.9,
            duration: 90,
            delay: 60 + i * 50,
            yoyo: true,
          }),
        );
      },
    });
  }

  /** 6 个关卡节点沿一条发光的小路排开，第 3、6 个是 Boss。 */
  private map(first: number, next: number, locked: boolean, stars: number[], top: number) {
    const W = this.scale.width;
    const tint = CH_TINT[CHAPTERS[this.ch]!];
    // 章名横幅 + 左右翻章
    const g = this.add.graphics().setDepth(18);
    g.fillStyle(0x1a1444, 0.86).fillRoundedRect(W / 2 - 230, top - 34, 460, 68, 34);
    g.lineStyle(4, tint, 1).strokeRoundedRect(W / 2 - 230, top - 34, 460, 68, 34);
    label(this, W / 2, top - 2, `${num(this.ch + 1)} · ${t(`bhoot.ch.${CHAPTERS[this.ch]!}`)}`, {
      size: 34,
      color: '#FFF4DC',
      maxWidth: 410,
    }).setDepth(19);
    const turn = (d: number) =>
      this.scene.restart({ ch: Phaser.Math.Wrap(this.ch + d, 0, CHAPTERS.length) });
    iconButton(this, 62, top, 'btn_play', () => turn(-1), 70)
      .setFlipX(true)
      .setDepth(19);
    iconButton(this, W - 62, top, 'btn_play', () => turn(1), 70).setDepth(19);

    const pos = [
      [116, 94],
      [238, 156],
      [360, 94],
      [482, 156],
      [604, 94],
      [604, 232],
    ].map(([x, y]) => ({ x: x!, y: top + y! }));
    // 最后一个大 Boss 节点放到左下的大圆里更醒目：路线 1-2-3-4-5 之字形，6 在右下
    pos[5] = { x: 360, y: top + 228 };
    const path = this.add.graphics().setDepth(17);
    for (let i = 0; i < 5; i++) {
      const a = pos[i]!;
      const b = pos[i + 1]!;
      const on = first + i + 1 <= next;
      const n = Math.floor(Phaser.Math.Distance.BetweenPoints(a, b) / 20);
      for (let k = 1; k < n; k++) {
        path.fillStyle(on ? 0xffd97a : 0x5a5688, on ? 0.95 : 0.7);
        path.fillCircle(
          Phaser.Math.Linear(a.x, b.x, k / n),
          Phaser.Math.Linear(a.y, b.y, k / n),
          on ? 5 : 4,
        );
      }
    }
    pos.forEach((p, i) => {
      const n = first + i;
      const open = !locked && n <= next;
      const boss = i === 2 || i === 5;
      const r = i === 5 ? 58 : boss ? 48 : 42;
      const c = this.add.container(p.x, p.y).setDepth(19);
      const d = this.add.graphics();
      d.fillStyle(0x0c0a28, 0.45).fillEllipse(0, r + 4, r * 1.7, 18);
      const face = !open ? 0x4a477a : n === this.pick ? 0xffc93c : boss ? 0xd8436c : 0x3f7fd8;
      d.fillStyle(0x1d2b53, 1).fillCircle(0, 0, r + 5);
      d.fillStyle(Phaser.Display.Color.IntegerToColor(face).darken(22).color, 1).fillCircle(
        0,
        3,
        r,
      );
      d.fillStyle(face, 1).fillCircle(0, -2, r - 3);
      d.fillStyle(0xffffff, 0.3).fillEllipse(-r * 0.25, -r * 0.5, r * 0.9, r * 0.45);
      c.add(d);
      if (boss) {
        const im = this.add.image(0, -4, A, `boss_${bossArcheOf(n)}`);
        im.setScale((r * 2.1) / im.height);
        if (!open) im.setTint(0x4a4490);
        c.add(im);
      } else
        c.add(
          label(this, 0, -3, num(n), {
            size: 38,
            color: open ? '#FFFFFF' : '#9a97c4',
            strokeThickness: 6,
          }),
        );
      if (n < next || (stars[n - 1] ?? 0) > 0)
        c.add(starRow(this, 0, r + 4, stars[n - 1] ?? 0, 26));
      if (!open) return;
      c.setSize(r * 2.3, r * 2.3).setInteractive({ useHandCursor: true });
      c.on('pointerup', () => this.scene.restart({ stage: n }));
      if (n === this.pick) {
        glowPulse(c, { color: 0xffe08a, scale: 1.5 });
        const cart = this.add
          .image(p.x, p.y - r - 30, AU, 'kk_tope')
          .setDepth(21)
          .setScale(0.42);
        this.tweens.add({
          targets: cart,
          y: cart.y - 12,
          duration: 520,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
        });
      }
    });
  }
}
