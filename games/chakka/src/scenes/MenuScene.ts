import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { fadeIn, goto } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import {
  label,
  makeButton,
  makePanel,
  audioButtons,
  moreGamesPill,
  toast,
} from '../../../_kit/src/ui';
import { roomFromUrl } from '../../../_kit/src/party';
import { autoJoin, openFriendsBattle } from '../../../_kit/src/partyui';
import { LEVELS } from '../levels';
import { BATTERS, MAX_UPGRADE, batterStats, upgradeCost } from '../logic/batters';
import { VENUES, VENUE_ORDER } from '../logic/field';
import { loadSave, selectBatter, unlockBatter, upgradeBatter } from '../store';

interface MenuData {
  /** 当前显示的场地页 / 击球手页 */
  venue?: number;
  batter?: number;
}

/** 主页：击球手选择/升级 + Super Over 入口 + 生涯地图（每个场地一页 10 关）。 */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create(data: MenuData) {
    const { width: W, height: H } = this.scale;
    // 点邀请链接进来：直接进房间
    if (autoJoin(this, roomFromUrl())) return;
    fadeIn(this);
    const save = loadSave();
    const vIdx = Phaser.Math.Clamp(
      data.venue ?? Math.floor((save.unlocked - 1) / 10),
      0,
      VENUE_ORDER.length - 1,
    );
    const venue = VENUES[VENUE_ORDER[vIdx]!];
    const bIdx = Phaser.Math.Clamp(
      data.batter ?? BATTERS.findIndex((b) => b.id === save.selected),
      0,
      BATTERS.length - 1,
    );
    const redraw = (d: MenuData) => this.scene.restart({ venue: vIdx, batter: bIdx, ...d });

    // 背景：当前场地页的场地图，压暗
    const bg = this.add.image(W / 2, 0, `venue_${venue.id}`).setOrigin(0.5, 0);
    bg.setScale(Math.max(W / bg.width, H / bg.height));
    const shade = this.add.graphics();
    shade.fillGradientStyle(0x0b1b33, 0x0b1b33, 0x0b1b33, 0x0b1b33, 0.25, 0.25, 0.75, 0.75);
    shade.fillRect(0, 0, W, H);

    // 标题 logo
    const logo = this.add.image(W / 2, 160, 'chakka', 'logo').setScale(0.82);
    this.tweens.add({
      targets: logo,
      scale: 0.87,
      yoyo: true,
      repeat: -1,
      duration: 1400,
      ease: 'Sine.InOut',
    });
    moreGamesPill(this, 20, 56);
    audioButtons(this, W - 56, 56, 72, 'down');
    // 金币（局内货币，不是 Sun）
    const coinG = this.add.graphics();
    coinG.fillStyle(0x0b1b33, 0.75).fillRoundedRect(W - 300, 30, 170, 52, 26);
    this.add.image(W - 274, 55, 'chakka', 'coin').setScale(0.62);
    label(this, W - 200, 56, num(save.coins), { size: 30, maxWidth: 104 });

    // ── 击球手卡片 ──
    const def = BATTERS[bIdx]!;
    const owned = def.id in save.batters;
    const lv = save.batters[def.id] ?? 0;
    const stats = batterStats(def, lv);
    const card = this.add.container(W / 2, 430);
    card.add(makePanel(this, 660, 280).setAlpha(0.96));
    const face = this.add.image(-258, -8, 'chakka', `face_${def.id}`).setScale(0.78);
    if (!owned) face.setTint(0x8a8fa3);
    card.add(face);
    card.add(
      label(this, -64, -96, t(`chakka.batter.${def.id}.name`), {
        size: 36,
        color: '#1D2B53',
        maxWidth: 250,
      }),
    );
    card.add(
      label(this, -64, -56, t(`chakka.batter.${def.id}.tag`), {
        size: 22,
        color: '#5B6785',
        stroke: false,
        maxWidth: 250,
      }),
    );
    const sg = this.add.graphics();
    card.add(sg);
    (['power', 'timing', 'running'] as const).forEach((k, i) => {
      const y = -8 + i * 40;
      card.add(
        label(this, -184, y, t(`chakka.stat.${k}`), {
          size: 21,
          color: '#1D2B53',
          maxWidth: 92,
        }).setOrigin(0, 0.5),
      );
      sg.fillStyle(0xd9dcea, 1).fillRoundedRect(-86, y - 9, 120, 18, 9);
      sg.fillStyle([0xff6b6b, 0x2ec4b6, 0x4d96ff][i]!, 1);
      sg.fillRoundedRect(-86, y - 9, 12 * stats[k], 18, 9);
      card.add(
        label(this, 52, y, stats[k].toFixed(1), { size: 19, color: '#1D2B53', stroke: false }),
      );
    });
    card.add(
      label(
        this,
        190,
        -96,
        owned ? t('chakka.menu.lv', { n: lv, max: MAX_UPGRADE }) : t('chakka.menu.locked'),
        {
          size: 28,
          color: '#B45309',
          stroke: false,
        },
      ),
    );
    // 按钮：解锁 / 选择 / 升级（金币）
    const coinBtn = (y: number, text: string, cost: number, action: () => boolean) =>
      card.add(
        makeButton(
          this,
          190,
          y,
          `${text} · ${num(cost)}`,
          () => {
            if (save.coins < cost)
              return toast(this, t('chakka.menu.needCoins', { n: num(cost - save.coins) }));
            if (action()) {
              Sfx.play('sun_gain');
              redraw({});
            }
          },
          { width: 250, height: 76, fontSize: 26 },
        ),
      );
    if (!owned) {
      coinBtn(-10, t('chakka.menu.unlock'), def.unlockCost, () => unlockBatter(def.id));
    } else {
      if (save.selected === def.id) {
        card.add(
          label(this, 190, -30, t('chakka.menu.selected'), {
            size: 28,
            color: '#15803D',
            stroke: false,
          }),
        );
      } else {
        card.add(
          makeButton(
            this,
            190,
            -30,
            t('chakka.menu.select'),
            () => {
              selectBatter(def.id);
              redraw({});
            },
            { width: 250, height: 76, style: 'secondary', fontSize: 28 },
          ),
        );
      }
      const cost = upgradeCost(def, lv);
      if (cost !== null) coinBtn(62, t('chakka.menu.upgrade'), cost, () => upgradeBatter(def.id));
      else card.add(label(this, 190, 62, t('chakka.menu.maxed'), { size: 28, color: '#1D2B53' }));
    }
    this.arrow(W / 2 - 350, 430, -1, () =>
      redraw({ batter: (bIdx + BATTERS.length - 1) % BATTERS.length }),
    );
    this.arrow(W / 2 + 350, 430, 1, () => redraw({ batter: (bIdx + 1) % BATTERS.length }));

    // ── Super Over ──
    makeButton(
      this,
      W / 2 - 120,
      640,
      `${t('chakka.menu.superOver')} · ${t('chakka.menu.best', { n: num(save.bestSuper) })}`,
      () => goto(this, 'Game', { mode: 'super' }),
      { width: 420, height: 92, style: 'secondary', fontSize: 26 },
    );
    // 好友对战：大家打同一个种子的 Super Over，限时比得分
    makeButton(this, W / 2 + 215, 640, `⚔ ${t('party.battle')}`, () => openFriendsBattle(this), {
      width: 230,
      height: 92,
      fontSize: 24,
    });
    label(this, W / 2, 706, t('chakka.menu.superDesc'), { size: 24, maxWidth: W - 60 });

    // ── 生涯：当前场地的 10 关 ──
    const py = 930;
    const panel = this.add.container(W / 2, py);
    panel.add(makePanel(this, 660, 360).setAlpha(0.96));
    panel.add(
      label(this, 0, -140, `${vIdx + 1}/6 · ${t(`chakka.venue.${venue.id}`)}`, {
        size: 36,
        color: '#1D2B53',
        maxWidth: 420,
      }),
    );
    const levels = LEVELS.slice(vIdx * 10, vIdx * 10 + 10);
    levels.forEach((lvCfg, i) => {
      const x = ((i % 5) - 2) * 122;
      const y = -50 + Math.floor(i / 5) * 124;
      const unlocked = lvCfg.id <= save.unlocked;
      const stars = save.stars[lvCfg.id] ?? 0;
      const c = this.add.container(x, y);
      const g = this.add.graphics();
      g.fillStyle(0x1d2b53, 1).fillCircle(0, 4, 50);
      g.fillStyle(
        !unlocked ? 0xc3c8d6 : lvCfg.boss ? 0xd62828 : stars > 0 ? 0x1fa398 : 0xff9f1c,
        1,
      );
      g.fillCircle(0, 0, 46);
      c.add(g);
      if (unlocked) {
        c.add(label(this, 0, -8, String(lvCfg.id), { size: 40, color: '#FFFFFF' }));
        for (let s = 0; s < 3; s++) {
          c.add(
            this.add
              .image((s - 1) * 24, 28, 'ui', s < stars ? 'star' : 'star_empty')
              .setScale(0.24),
          );
        }
        c.setSize(100, 100).setInteractive({ useHandCursor: true });
        c.on('pointerup', () => {
          Sfx.play('ui_click');
          goto(this, 'Game', { mode: 'career', level: lvCfg.id });
        });
      } else {
        c.add(this.add.image(0, 0, 'ui', 'lock').setScale(0.46));
      }
      panel.add(c);
    });
    if (vIdx > 0) this.arrow(W / 2 - 350, py, -1, () => redraw({ venue: vIdx - 1 }));
    if (vIdx < VENUE_ORDER.length - 1)
      this.arrow(W / 2 + 350, py, 1, () => redraw({ venue: vIdx + 1 }));

    const next = Math.min(save.unlocked, LEVELS.length);
    makeButton(
      this,
      W / 2,
      Math.min(H - 80, py + 270),
      t('common.level', { level: next, n: next }),
      () => goto(this, 'Game', { mode: 'career', level: next }),
      { width: 420, height: 110, icon: 'btn_play' },
    );

    const w = window as unknown as { __chakka?: unknown; __game?: Record<string, unknown> };
    w.__chakka = { scene: this, state: () => ({ scene: 'Menu', save: loadSave() }) };
    if (w.__game) w.__game.chakka = w.__chakka;
  }

  /** 翻页箭头 */
  private arrow(x: number, y: number, dir: -1 | 1, onClick: () => void) {
    const { width: W } = this.scale;
    const tx = this.add
      .image(Phaser.Math.Clamp(x, 28, W - 28), y, 'chakka', 'arrow')
      .setAngle(dir * 90)
      .setScale(0.75);
    tx.setInteractive({
      useHandCursor: true,
      hitArea: new Phaser.Geom.Rectangle(-20, -20, 104, 104),
      hitAreaCallback: Phaser.Geom.Rectangle.Contains,
    });
    this.tweens.add({ targets: tx, x: tx.x + dir * 6, yoyo: true, repeat: -1, duration: 600 });
    tx.on('pointerup', () => {
      Sfx.play('ui_click');
      onClick();
    });
    return tx;
  }
}
