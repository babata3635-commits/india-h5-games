import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { fadeIn, goto, INK } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { loadJSON, saveJSON } from '../../../_kit/src/storage';
import { addBackground } from '../../../_kit/src/tdui';
import { roomFromUrl } from '../../../_kit/src/party';
import { autoJoin, openFriendsBattle } from '../../../_kit/src/partyui';
import {
  audioButtons,
  dim,
  label,
  makeButton,
  makePanel,
  popIn,
  moreGamesPill,
} from '../../../_kit/src/ui';
import {
  DIFFICULTIES,
  defaultDifficulty,
  newSave,
  rankProgress,
  type CarromSave,
  type Difficulty,
} from '../logic/career';
import { RULE_LINES } from '../logic/rules';
import { ATLAS, BOARD_IMG, SAVE_KEY } from '../def';

export function loadSave(): CarromSave {
  const s = loadJSON<CarromSave>(SAVE_KEY, newSave());
  return s && s.v === 1 ? { ...newSave(), ...s } : newSave();
}

/** 主页：标题、斜放的小棋盘、段位卡、经典/快速/续玩、规则。 */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create() {
    // 点邀请链接进来：直接进房间
    if (autoJoin(this, roomFromUrl())) return;
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    addBackground(this, 'bg_carrom');
    this.add.rectangle(0, 0, W, H, 0x0d1b2a, 0.3).setOrigin(0);
    Sfx.music();
    const save = loadSave();

    const title = this.add.container(W / 2, 170);
    title.add(label(this, -150, 0, 'Carrom', { size: 104, color: '#FFFFFF', strokeThickness: 16 }));
    title.add(label(this, 178, 0, 'Adda', { size: 104, color: '#FFC93C', strokeThickness: 16 }));
    title.setScale(0).setAngle(-3);
    this.tweens.add({ targets: title, scale: 1, duration: 550, ease: 'Back.Out' });
    label(this, W / 2, 262, t('games.carrom.short'), { size: 28, color: '#FFF4DC', wrap: W - 100 });

    // 展示：斜放的棋盘，母子一杆把皇后打进洞，循环播放
    const top = 318;
    const bottom = H - 740;
    const size = Math.max(220, Math.min(460, bottom - top));
    const by = top + size / 2 + 4;
    const board = this.add.container(W / 2, by).setAngle(-6);
    const k = size / BOARD_IMG;
    board.add(this.add.image(0, 0, 'board').setScale(k));
    const P = (v: number) => (v - 500) * k;
    const ck = (26 * k) / 36;
    const coins: Phaser.GameObjects.Image[] = [];
    const ring: [number, number, string][] = [
      [500, 500, 'c_queen'],
      [553, 500, 'c_white'],
      [447, 500, 'c_black'],
      [526, 454, 'c_black'],
      [474, 454, 'c_white'],
      [526, 546, 'c_white'],
      [474, 546, 'c_black'],
    ];
    for (const [x, y, f] of ring) coins.push(this.add.image(P(x), P(y), ATLAS, f).setScale(ck));
    board.add(coins);
    const striker = this.add.image(P(380), P(840), ATLAS, 'striker').setScale((34 * k) / 48);
    board.add(striker);
    this.tweens.add({
      targets: board,
      angle: 6,
      duration: 3400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    const queen = coins[0]!;
    const loop = () => {
      striker.setPosition(P(380), P(840)).setAlpha(1);
      queen.setPosition(P(500), P(500)).setScale(ck).setAlpha(1);
      this.tweens.chain({
        targets: striker,
        tweens: [
          { x: P(620), duration: 700, ease: 'Sine.InOut', delay: 500 },
          { x: P(560), y: P(540), duration: 260, ease: 'Quad.In' },
        ],
        onComplete: () => {
          this.tweens.add({
            targets: striker,
            x: P(700),
            y: P(720),
            duration: 500,
            ease: 'Quad.Out',
          });
          this.tweens.add({
            targets: queen,
            x: P(60),
            y: P(60),
            duration: 650,
            ease: 'Quad.Out',
            onComplete: () =>
              this.tweens.add({ targets: queen, scale: ck * 0.3, alpha: 0, duration: 160 }),
          });
          this.time.delayedCall(1700, loop);
        },
      });
    };
    loop();
    const chai = this.add
      .image(W / 2 + size / 2 + 10, by + size / 2 - 30, ATLAS, 'chai')
      .setScale(0.9);
    this.tweens.add({
      targets: chai,
      angle: 4,
      duration: 1500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    // 段位卡
    const { rank, next, t: prog } = rankProgress(save.trophies);
    const card = this.add.container(W / 2, H - 630);
    card.add(makePanel(this, 620, 190));
    card.add(this.add.image(-236, -10, ATLAS, 'trophy').setScale(1.05));
    card.add(
      label(this, -170, -46, rank.name, {
        size: 40,
        color: INK,
        stroke: false,
        align: 'left',
        maxWidth: 300,
      }).setOrigin(0, 0.5),
    );
    card.add(
      label(this, 270, -46, t('carrom.rank', { n: rank.id + 1 }), {
        size: 24,
        color: '#5a6690',
        stroke: false,
      }).setOrigin(1, 0.5),
    );
    const g = this.add.graphics();
    g.fillStyle(0x1d2b53, 0.15).fillRoundedRect(-170, -12, 440, 30, 15);
    g.fillStyle(0xffc93c, 1).fillRoundedRect(-170, -12, Math.max(30, 440 * prog), 30, 15);
    g.lineStyle(3, 0x1d2b53, 1).strokeRoundedRect(-170, -12, 440, 30, 15);
    card.add(g);
    card.add(
      label(
        this,
        50,
        3,
        next ? `${num(save.trophies)} / ${num(next.trophies)}` : num(save.trophies),
        {
          size: 22,
          color: '#FFFFFF',
        },
      ),
    );
    card.add(
      label(
        this,
        -170,
        52,
        `${t('carrom.wins')}: ${num(save.wins)}   ·   ${t('carrom.queens')}: ${num(save.queens)}   ·   ${t('common.best')}: ${num(save.bestScore)}`,
        { size: 22, color: '#5a6690', stroke: false, align: 'left', maxWidth: 440 },
      ).setOrigin(0, 0.5),
    );

    // 按钮
    // 难度：低 / 中 / 高（记在存档里，下次进来还是这个）
    let diff: Difficulty = save.difficulty ?? defaultDifficulty(rank.id);
    const dy = H - 482;
    label(this, 60, dy, t('carrom.diff.title'), { size: 28, color: '#FFF4DC' }).setOrigin(0, 0.5);
    const segs: { g: Phaser.GameObjects.Graphics; tx: Phaser.GameObjects.Text; d: Difficulty }[] =
      [];
    const SW = 150;
    const x0 = W - 40 - SW * 3;
    const paint = () =>
      segs.forEach(({ g, tx, d }, i) => {
        const on = d === diff;
        g.clear()
          .fillStyle(on ? 0xffc93c : 0x0d1b2a, on ? 1 : 0.6)
          .fillRoundedRect(x0 + i * SW + 4, dy - 30, SW - 8, 60, 30)
          .lineStyle(3, on ? 0x1d2b53 : 0xfff4dc, on ? 1 : 0.35)
          .strokeRoundedRect(x0 + i * SW + 4, dy - 30, SW - 8, 60, 30);
        tx.setColor(on ? INK : '#FFF4DC');
      });
    DIFFICULTIES.forEach((d, i) => {
      const g = this.add.graphics();
      const tx = label(this, x0 + i * SW + SW / 2, dy, t(`carrom.diff.${d}`), {
        size: 28,
        color: '#FFF4DC',
        stroke: false,
      });
      const hit = this.add
        .zone(x0 + i * SW + SW / 2, dy, SW, 64)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => {
        if (diff === d) return;
        diff = d;
        const cur = loadSave();
        cur.difficulty = d;
        saveJSON(SAVE_KEY, cur);
        Sfx.play('ui_click');
        paint();
      });
      segs.push({ g, tx, d });
    });
    paint();

    let y = H - 378;
    const resume = !!(save.resume && save.resume.phase !== 'over');
    if (resume) {
      makeButton(this, W / 2, y, t('carrom.continue'), () => goto(this, 'Game', { resume: true }), {
        width: 460,
        height: 96,
        icon: 'btn_play',
      });
      y += 112;
    }
    const mode = (
      m: 'classic' | 'quick',
      text: string,
      sub: string,
      style: 'primary' | 'secondary',
      yy: number,
    ) =>
      makeButton(this, W / 2, yy, `${text}  ·  ${sub}`, () => goto(this, 'Game', { mode: m }), {
        width: 520,
        height: 96,
        style,
        fontSize: 36,
        icon: style === 'primary' ? 'btn_play' : undefined,
      });
    // 还没打完过一局的新玩家：快速 5 子放在第一位、做主按钮（一局短，先让人打完一局）
    const lead = resume ? 'secondary' : 'primary';
    if (save.matches === 0) {
      mode('quick', t('carrom.quick'), t('carrom.quickSub'), lead, y);
      mode('classic', t('carrom.classic'), t('carrom.classicSub'), 'secondary', y + 112);
    } else {
      mode('classic', t('carrom.classic'), t('carrom.classicSub'), lead, y);
      mode('quick', t('carrom.quick'), t('carrom.quickSub'), 'secondary', y + 112);
    }

    moreGamesPill(this, 20, 62);
    audioButtons(this, W - 56, 62, 72);
    makeButton(this, W / 2 - 145, H - 62, t('carrom.rulesBtn'), () => showRules(this), {
      width: 250,
      height: 70,
      style: 'secondary',
      fontSize: 28,
    });
    // 好友对战：两人轮流出杆，服务器判定
    makeButton(this, W / 2 + 140, H - 62, `⚔ ${t('party.battle')}`, () => openFriendsBattle(this), {
      width: 290,
      height: 70,
      fontSize: 28,
    });
  }
}

/** 规则弹窗：RULE_LINES 的本地化版本。 */
export function showRules(scene: Phaser.Scene, onClose?: () => void) {
  const { width: W, height: H } = scene.scale;
  const shade = dim(scene, 0.6).setDepth(900).setInteractive();
  const panel = scene.add.container(W / 2, H / 2).setDepth(901);
  const ph = 1000;
  panel.add(makePanel(scene, 640, ph));
  panel.add(
    label(scene, 0, -ph / 2 + 64, t('carrom.rulesTitle'), { size: 46, color: INK, stroke: false }),
  );
  let y = -ph / 2 + 130;
  for (const r of RULE_LINES) {
    panel.add(
      scene.add
        .image(
          -270,
          y + 18,
          ATLAS,
          r.key === 'queen' ? 'c_queen' : r.key === 'opp' ? 'c_black' : 'c_white',
        )
        .setScale(0.4),
    );
    const tx = label(scene, -235, y, t(`carrom.rules.${r.key}`), {
      size: 25,
      color: INK,
      stroke: false,
      align: 'left',
      wrap: 520,
    }).setOrigin(0, 0);
    panel.add(tx);
    y += tx.height + 22;
  }
  const close = () => {
    shade.destroy();
    panel.destroy();
    onClose?.();
  };
  panel.add(
    makeButton(scene, 0, ph / 2 - 70, t('common.ok'), close, {
      width: 240,
      height: 90,
      fontSize: 34,
    }),
  );
  popIn(scene, panel);
}
