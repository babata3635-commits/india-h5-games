import Phaser from 'phaser';
import { fadeIn, goto } from '../../../_kit/src/fx';
import { t } from '../../../_kit/src/i18n';
import {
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
import { addBackground } from './art';

/** 一章 10 瓶各装什么颜色（rang 图集的颜色编号）。 */
const SHADES = [1, 3, 6, 4, 8, 2, 5, 7, 9, 10];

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
    addBackground(this, 'bg_holi');
    const prog = loadProgress();

    titleLogo(this);
    this.cabinet(H, prog);

    const next = Math.min(prog.unlocked, LEVELS.length);
    makeButton(
      this,
      W / 2 - 110,
      H - 92,
      t('common.level', { level: next, n: next }),
      () => goto(this, 'Game', { level: next }),
      {
        width: 380,
        height: 116,
        icon: 'btn_play',
      },
    );
    // 好友对战：同一串关卡，限时比谁排得多
    makeButton(this, W / 2 + 205, H - 92, `⚔ ${t('party.battle')}`, () => openFriendsBattle(this), {
      width: 230,
      height: 116,
      fontSize: 26,
    });
    moreGamesPill(this, 20, 62);
    audioButtons(this, W - 62, 62, 76);
  }
  /** 选关：颜料铺的柜子，一章两层 10 瓶，过一关装满一瓶。矮屏把柜子压矮一点。 */
  private cabinet(H: number, prog: Progress) {
    const W = this.scale.width;
    const top = 456;
    const ky = Math.min(1, (H - 156 - top) / 854);
    const kx = Math.min(1, ky * 1.12);
    this.add
      .image(W / 2, top, 'cabinet')
      .setOrigin(0.5, 0)
      .setScale(kx, ky);
    for (const side of [-1, 1])
      this.add.image(W / 2 + side * 304 * kx, top + 844 * ky, 'rang', 'pot').setScale(0.9 * ky);

    chapterPager(this, {
      y: 420,
      total: LEVELS.length,
      progress: prog,
      names: ['a', 'b', 'c'].map((c) => t(`rang.chapters.${c}`)),
      build: (page, layer) => {
        for (let i = 0; i < PER_PAGE; i++) {
          const level = page * PER_PAGE + i + 1;
          if (level > LEVELS.length) break;
          const x = W / 2 + ((i % 5) - 2) * 124 * kx;
          const y = top + (i < 5 ? 269 : 616) * ky;
          this.bottle(layer, x, y, ky, level, levelState(level, prog), prog.stars[level] ?? 0);
        }
      },
    });
  }

  private bottle(
    layer: Phaser.GameObjects.Container,
    x: number,
    y: number,
    k: number,
    level: number,
    state: LevelState,
    stars: number,
  ) {
    const now = state === 'now';
    const node = this.add.container(x, y).setScale(k);
    if (now) {
      const glow = this.add
        .image(0, -6, 'fx-glow')
        .setTint(0xffc35a)
        .setBlendMode(Phaser.BlendModes.ADD);
      glow.setScale(320 / glow.width);
      node.add(glow);
      this.tweens.add({ targets: glow, alpha: 0.55, duration: 900, yoyo: true, repeat: -1 });
    }
    const tube = this.add.container(0, now ? -12 : 0).setScale(now ? 0.8 : 0.72);
    const back = this.add.image(0, 0, 'rang', 'tube_back');
    const front = this.add.image(0, 0, 'rang', 'tube_front');
    tube.add(back);
    if (state !== 'lock') {
      // 打过的一瓶一个颜色；当前关还是混着的
      const mixed = [3, 1, 6, 4];
      const color = SHADES[(level - 1) % SHADES.length]!;
      for (let i = 0; i < 4; i++)
        tube.add(
          this.add.image(
            0,
            109 - 60 * i,
            'rang',
            `${i ? 'layer' : 'layerb'}_${now ? mixed[i] : color}`,
          ),
        );
    }
    tube.add(front);
    if (state === 'done') tube.add(this.add.image(0, 0, 'rang', 'tube_done'));
    if (state === 'lock') tube.setAlpha(0.45);
    node.add(tube);
    if (state === 'done') node.add(levelStars(this, 0, -124, stars));
    if (now) {
      this.tweens.add({
        targets: tube,
        angle: { from: -2.5, to: 2.5 },
        duration: 700,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    }
    const plate = levelPlate(this, 0, 162, level, state);
    node.add(plate);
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
    levelHit(this, node, 118, 320, state === 'lock', () => goto(this, 'Game', { level }));
  }
}
