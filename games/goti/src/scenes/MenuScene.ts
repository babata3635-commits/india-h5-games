import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { fadeIn, goto, INK } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { loadJSON } from '../../../_kit/src/storage';
import { addBackground } from '../../../_kit/src/tdui';
import { audioButtons, label, makeButton, makePanel, moreGamesPill } from '../../../_kit/src/ui';
import { roomFromUrl } from '../../../_kit/src/party';
import { autoJoin, openFriendsBattle } from '../../../_kit/src/partyui';
import { rankProgress, newSave, type GotiSave } from '../logic/career';
import { ATLAS, SAVE_KEY } from '../def';

export function loadSave(): GotiSave {
  const s = loadJSON<GotiSave>(SAVE_KEY, newSave());
  return s && s.v === 1 ? { ...newSave(), ...s } : newSave();
}

/** 主页：标题、段位卡、经典/快速/续玩。 */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create() {
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    // 点好友的邀请链接进来：直接进房间
    if (autoJoin(this, roomFromUrl())) return;
    addBackground(this, 'bg_goti');
    this.add.rectangle(0, 0, W, H, 0x120c2a, 0.35).setOrigin(0);
    Sfx.music();
    const save = loadSave();

    // 标题 + 王冠
    const crown = this.add.image(W / 2, 92, ATLAS, 'crown').setScale(0.9);
    this.tweens.add({
      targets: crown,
      y: 84,
      duration: 1100,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    const title = this.add.container(W / 2, 222);
    title.add(label(this, -112, 0, 'Goti', { size: 112, color: '#FFFFFF', strokeThickness: 16 }));
    title.add(label(this, 128, 0, 'Raja', { size: 112, color: '#FFC93C', strokeThickness: 16 }));
    title.setScale(0).setAngle(-3);
    this.tweens.add({ targets: title, scale: 1, duration: 550, ease: 'Back.Out' });
    label(this, W / 2, 318, t('games.goti.short'), { size: 28, color: '#FFF4DC', wrap: W - 100 });

    // 展示：斜放的小棋盘，四色棋子在上面跳
    const top = 380;
    const bottom = H - 640;
    const size = Math.max(220, Math.min(460, bottom - top));
    const by = top + size / 2 + 10;
    const boardImg = this.add
      .image(W / 2, by, 'board')
      .setDisplaySize(size, size)
      .setAngle(-4);
    this.tweens.add({
      targets: boardImg,
      angle: 4,
      duration: 3200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    const cs = size / 15;
    const spots = [
      [6.5, 11.5],
      [3.5, 6.5],
      [8.5, 3.5],
      [11.5, 8.5],
    ];
    spots.forEach(([x, y], i) => {
      const g = this.add
        .image(W / 2 + (x! - 7.5) * cs, by + (y! - 7.5) * cs, ATLAS, `goti_${i}`)
        .setOrigin(0.5, 0.85)
        .setScale((cs * 1.5) / 88);
      this.tweens.add({
        targets: g,
        y: g.y - cs * 0.9,
        duration: 260,
        yoyo: true,
        repeat: -1,
        repeatDelay: 900,
        delay: i * 300,
        ease: 'Quad.Out',
      });
    });
    const die = this.add
      .image(W / 2 + size / 2 - 10, by + size / 2 - 20, ATLAS, 'die_6')
      .setScale(0.9);
    let f = 0;
    this.time.addEvent({
      delay: 1400,
      loop: true,
      callback: () => {
        f = (f % 6) + 1;
        die.setFrame(`die_${f}`);
        this.tweens.add({
          targets: die,
          angle: { from: -40, to: 0 },
          scale: { from: 1.1, to: 0.9 },
          duration: 300,
        });
      },
    });

    // 段位卡
    const { rank, next, t: prog } = rankProgress(save.trophies);
    const cardY = H - 530;
    const card = this.add.container(W / 2, cardY);
    card.add(makePanel(this, 620, 190));
    card.add(this.add.image(-236, -10, ATLAS, 'trophy').setScale(1.05));
    card.add(
      label(this, -170, -46, rank.name, {
        size: 42,
        color: INK,
        stroke: false,
        align: 'left',
      }).setOrigin(0, 0.5),
    );
    card.add(
      label(this, 270, -46, t('goti.vs', { n: rank.seats }), {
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
        `${t('goti.wins')}: ${num(save.wins)}   ·   ${t('goti.streak')}: ${num(save.bestStreak)}   ·   ${t('common.best')}: ${num(save.bestScore)}`,
        { size: 22, color: '#5a6690', stroke: false, align: 'left', maxWidth: 440 },
      ).setOrigin(0, 0.5),
    );

    // 按钮
    let y = H - 370;
    if (save.resume && save.resume.phase !== 'over') {
      const tokens = save.resume.tokens;
      makeButton(
        this,
        W / 2,
        y,
        t('goti.continue'),
        () => goto(this, 'Game', { resume: true, tokens }),
        {
          width: 460,
          height: 104,
          icon: 'btn_play',
        },
      );
      y += 122;
    }
    const mode = (
      tokens: 2 | 4,
      text: string,
      style: 'primary' | 'secondary',
      x: number,
      yy: number,
      w: number,
    ) => {
      makeButton(this, x, yy, text, () => goto(this, 'Game', { tokens }), {
        width: w,
        height: 104,
        style,
        fontSize: 36,
        icon: style === 'primary' ? 'btn_play' : undefined,
      });
    };
    const resumeShown = !!(save.resume && save.resume.phase !== 'over');
    if (resumeShown) {
      // 有未完对局：两种模式并排，给“好友对战”留位置
      mode(4, t('goti.classic'), 'secondary', W / 2 - 135, y, 256);
      mode(2, t('goti.quick'), 'secondary', W / 2 + 135, y, 256);
    } else {
      mode(4, `${t('goti.classic')}  ·  ${t('goti.classicSub')}`, 'primary', W / 2, y, 520);
      mode(2, `${t('goti.quick')}  ·  ${t('goti.quickSub')}`, 'secondary', W / 2, y + 122, 520);
      y += 122;
    }
    makeButton(this, W / 2, y + 122, `⚔ ${t('party.battle')}`, () => openFriendsBattle(this), {
      width: 520,
      height: 104,
      style: 'secondary',
      fontSize: 36,
    });

    moreGamesPill(this, 20, 62);
    audioButtons(this, W - 56, 62, 72);
  }
}
