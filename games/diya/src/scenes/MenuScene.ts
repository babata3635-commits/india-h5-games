import Phaser from 'phaser';
import { fadeIn, goto } from '../../../_kit/src/fx';
import { t } from '../../../_kit/src/i18n';
import {
  LV,
  PER_PAGE,
  chapterPager,
  levelHit,
  levelPlate,
  levelStars,
  levelState,
  titleLogo,
  type LevelState,
} from '../../../_kit/src/levelmap';
import { makeButton, audioButtons, moreGamesPill } from '../../../_kit/src/ui';
import { LEVELS, loadProgress, type Progress } from '../levels';
import { roomFromUrl } from '../../../_kit/src/party';
import { autoJoin, openFriendsBattle } from '../../../_kit/src/partyui';
import { WICK, addBackground, addFlame } from './lamp';

/** 灯光的暖色 */
const WARM = 0xffb45a;

/** 一章 10 盏灯在石阶上的位置（设计稿坐标），从河边往上走。 */
const SPOTS: [number, number][] = [
  [140, 1076],
  [340, 1076],
  [540, 1076],
  [600, 914],
  [410, 914],
  [220, 914],
  [130, 752],
  [320, 752],
  [510, 752],
  [360, 606],
];

/** 主页 = 标题 + 关卡选择。 */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create() {
    // 点邀请链接进来：直接进房间
    if (autoJoin(this, roomFromUrl())) return;
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    addBackground(this);
    const prog = loadProgress();

    // 标题牌：两边的油灯点着真的火苗
    const title = titleLogo(this);
    for (const side of [-1, 1]) {
      const f = addFlame(this, side * 187 + WICK.x * 0.95, 27 + WICK.y * 0.95, 0.9);
      title.add([f.glow.setTint(WARM), f.flame]);
    }

    this.ghat(H, prog);

    const next = Math.min(prog.unlocked, LEVELS.length);
    makeButton(
      this,
      W / 2 - 110,
      H - 92,
      t('common.level', { level: next, n: next }),
      () => goto(this, 'Game', { level: next }),
      { width: 380, height: 116, icon: 'btn_play' },
    );
    // 好友对战：同一串关卡，限时比谁点亮得多
    makeButton(this, W / 2 + 205, H - 92, `⚔ ${t('party.battle')}`, () => openFriendsBattle(this), {
      width: 230,
      height: 116,
      fontSize: 26,
    });

    moreGamesPill(this, 20, 62);
    audioButtons(this, W - 62, 62, 76);
  }
  /** 选关：河边石阶，一章 10 盏灯，过一关点亮一盏，灯串跟着亮上去。矮屏整体缩一点。 */
  private ghat(H: number, prog: Progress) {
    const W = this.scale.width;
    const top = 462;
    const k = Math.min(1, (H - 158 - top) / 706);
    const at = (x: number, y: number) => ({ x: W / 2 + (x - 360) * k, y: top + (y - top) * k });

    const riverY = top + 714 * k;
    const river = this.add.image(W / 2, riverY, 'river').setOrigin(0.5, 0);
    river.setDisplaySize(W, Math.max(river.height, H - riverY));
    const steps = this.add
      .image(W / 2, top, 'ghat')
      .setOrigin(0.5, 0)
      .setScale(k);
    // 河上漂的小灯
    for (const [i, [x, dy]] of (
      [
        [150, 78],
        [590, 72],
        [372, 100],
      ] as const
    ).entries()) {
      const y = riverY + dy * k;
      if (y > H - 160) continue;
      const f = addFlame(this, 22, -8, 0.42);
      const boat = this.add.container(x, y, [
        this.add.image(0, 14, LV, 'leaf'),
        f.glow.setTint(WARM),
        this.add.image(0, 0, 'diya', 'diya_on').setScale(0.5),
        f.flame,
      ]);
      this.tweens.add({
        targets: boat,
        x: x + 16,
        y: y + 5,
        duration: 2600 + i * 500,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    }

    chapterPager(this, {
      y: 424,
      total: LEVELS.length,
      progress: prog,
      names: ['a', 'b', 'c'].map((c) => t(`diya.chapters.${c}`)),
      build: (page, layer) => {
        // 每一章换一种夜色
        steps.setTint([0xffffff, 0xa8d4ff, 0xffc0cf][page] ?? 0xffffff);
        river.setTint([0xffffff, 0xb0ffe8, 0xe0b8ff][page] ?? 0xffffff);
        const spots = SPOTS.map(([x, y]) => at(x, y));
        const states = SPOTS.map((_, i) => levelState(page * PER_PAGE + i + 1, prog));
        layer.add(this.wire(spots, states, k));
        spots.forEach(({ x, y }, i) => {
          const level = page * PER_PAGE + i + 1;
          if (level <= LEVELS.length)
            this.lamp(layer, x, y, k, level, states[i]!, prog.stars[level] ?? 0);
        });
      },
    });
  }

  /** 灯与灯之间的灯串：点到哪关就亮到哪。 */
  private wire(spots: { x: number; y: number }[], states: LevelState[], k: number) {
    const g = this.add.graphics();
    for (let i = 0; i < spots.length - 1; i++) {
      const a = spots[i]!;
      const b = spots[i + 1]!;
      const lit = states[i] === 'done' && states[i + 1] !== 'lock';
      const v = (x: number, y: number) => new Phaser.Math.Vector2(x, y);
      const from = v(a.x, a.y + 24 * k);
      const to = v(b.x, b.y + 24 * k);
      // 同一级台阶上垂下去一点；上台阶从外侧绕
      const side = (i === 5 ? -96 : 96) * k;
      const curve =
        Math.abs(a.y - b.y) < 20
          ? new Phaser.Curves.QuadraticBezier(from, v((a.x + b.x) / 2, a.y + 54 * k), to)
          : new Phaser.Curves.CubicBezier(
              from,
              v(a.x + side, a.y - 10 * k),
              v(b.x + side, b.y + 70 * k),
              to,
            );
      const pts = curve.getSpacedPoints(24);
      g.lineStyle(13 * k, 0x1d2b53).strokePoints(pts);
      g.lineStyle(7 * k, lit ? 0xffb52e : 0x6a6296).strokePoints(pts);
      g.fillStyle(lit ? 0xfff0b0 : 0x8d86b8);
      for (const p of curve.getSpacedPoints(Math.round(curve.getLength() / (17 * k))))
        g.fillCircle(p.x, p.y, 3.5 * k);
    }
    return g;
  }

  private lamp(
    layer: Phaser.GameObjects.Container,
    x: number,
    y: number,
    k: number,
    level: number,
    state: LevelState,
    stars: number,
  ) {
    const now = state === 'now';
    const lit = state !== 'lock';
    const grand = level % PER_PAGE === 0; // 每章最后一盏是大铜灯
    const node = this.add.container(x, y).setScale(k);
    node.add(this.add.ellipse(0, 30, 128, 34, lit ? 0xffb84a : 0x140e30, lit ? 0.3 : 0.4));
    const flame = (fx: number, fy: number, s: number) => {
      const f = addFlame(this, fx, fy, s);
      node.addAt(f.glow.setTint(WARM), 1);
      node.add(f.flame);
    };
    if (now) {
      const rays = this.add.image(0, -14, LV, 'rays');
      node.add(rays);
      this.tweens.add({ targets: rays, angle: 360, duration: 16000, repeat: -1 });
    }
    const s = now ? 1.28 : 1.02;
    const plateY = now ? 52 : 44;
    if (grand) {
      const big = this.add.image(0, -36, 'diya', 'source').setScale(0.86);
      if (!lit) big.setTint(0x8a80a8);
      node.add(big);
      if (lit) flame(0, -92, 0.9);
    } else {
      const body = this.add.image(0, -4, 'diya', lit ? 'diya_on' : 'diya_off').setScale(s);
      if (!lit) body.setTint(0xa8a0c4);
      node.add(body);
      if (lit) flame(WICK.x * s, -4 + WICK.y * s, s * 0.95);
    }
    const plate = levelPlate(this, 0, plateY, level, state);
    node.add(plate);
    if (state === 'done') node.add(levelStars(this, 0, 76, stars));
    if (now)
      this.tweens.add({
        targets: plate,
        scale: 1.12,
        duration: 600,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    layer.add(node);
    levelHit(this, node, 150, 170, !lit, () => goto(this, 'Game', { level }));
  }
}
