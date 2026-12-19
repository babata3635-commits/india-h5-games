import Phaser from 'phaser';
import type { MinesView, RoundView, WagerInfo } from '@khelo/sun-sdk';
import { GAME_CONFIG } from '../../game.config';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { FONT, INK, burst, confetti, fadeIn, floatText } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { SunSDK } from '../../../_kit/src/sdk';
import { loadJSON, saveJSON } from '../../../_kit/src/storage';
import {
  iconButton,
  label,
  makeButton,
  makePanel,
  popIn,
  audioButtons,
  sunPill,
  toast,
  type GameButton,
  maxToggle,
} from '../../../_kit/src/ui';
import {
  Wager,
  ageGate,
  failText,
  footerNote,
  showModal,
  stakePicker,
  type WagerFail,
} from '../../../_kit/src/wager';
import { CHOICES, COLS, cellXY, multText, sweetOf } from '../box';

type Round = RoundView<MinesView>;
type Phase = 'idle' | 'busy' | 'playing' | 'over';

const STAKE_KEY = 'mines:stake';
const COUNT_KEY = 'mines:count';
const CELL = 124;

/**
 * Mithai Box：5×5 的点心盒。翻到点心奖池涨，翻到辣椒清零；随时可以收手。
 * 辣椒的位置只在服务端，这里每翻一格问一次服务端，对局结束后才拿到全部位置。
 */
export class PlayScene extends Phaser.Scene {
  private wager = new Wager<MinesView>(GAME_CONFIG.gameId);
  private info: WagerInfo | null = null;
  private round: Round | null = null;
  private phase: Phase = 'idle';
  private stake = 1000;
  private count = 3;

  private W = 720;
  private H = 1280;
  private gridY = 260;
  private cells: Array<{
    c: Phaser.GameObjects.Container;
    lid: Phaser.GameObjects.Image;
    open: boolean;
  }> = [];
  private title!: Phaser.GameObjects.Container;
  private idleUI!: Phaser.GameObjects.Container;
  private playUI!: Phaser.GameObjects.Container;
  private potText!: Phaser.GameObjects.Text;
  private nextText!: Phaser.GameObjects.Text;
  private leftText!: Phaser.GameObjects.Text;
  private potBox!: Phaser.GameObjects.Container;
  private collectBtn!: GameButton;
  private countChips: Array<{ v: number; draw: (on: boolean) => void }> = [];
  private limitText!: Phaser.GameObjects.Text;
  private luckyHint!: Phaser.GameObjects.Text;
  private shownPot = 0;
  private overlay: Phaser.GameObjects.Container | null = null;
  private openPause: () => void = () => {};

  constructor() {
    super('Play');
  }

  create() {
    const { width: W, height: H } = this.scale;
    this.W = W;
    this.H = H;
    this.phase = 'idle';
    this.round = null;
    this.overlay = null;
    this.cells = [];
    this.countChips = [];
    fadeIn(this);
    (window as unknown as { __mines?: PlayScene }).__mines = this;

    const bg = this.add.image(W / 2, H, 'bg').setOrigin(0.5, 1);
    bg.setScale(Math.max(W / bg.width, H / bg.height));

    this.title = this.add.container(W / 2, 150).setDepth(20);
    this.title.add(
      label(this, 0, 0, t('mines.title'), { size: 84, color: '#FFC93C', strokeThickness: 14 }),
    );
    this.title.setAngle(-2);

    this.buildGrid();
    this.buildPot();
    this.buildIdleUI();
    this.buildPlayUI();
    this.showIdle();

    sunPill(this, 20, 56);
    maxToggle(this, GAME_CONFIG.gameId, {
      canToggle: () => this.phase === 'idle' || this.phase === 'over',
    });
    audioButtons(this, W - 128, 56, 64).setDepth(500);
    iconButton(this, W - 52, 56, 'btn_pause', () => this.openPause(), 64).setDepth(500);
    iconButton(this, W - 272, 56, 'hint', () => this.showRules(), 58).setDepth(500);
    this.openPause = bindPause(this, { home: 'Play' });
    footerNote(this);

    void this.wager.info().then((info) => {
      this.info = info;
      if (info) this.applyInfo(info);
      ageGate(this, info, () => void this.tryResume());
    });
  }

  // ------------------------------------------------------------ 画面元素

  private buildGrid() {
    const g = this.add.graphics().setDepth(8);
    const w = COLS * CELL + 36;
    const x0 = this.W / 2 - w / 2;
    const y0 = this.gridY - 18;
    g.fillStyle(0x1d2b53, 0.35).fillRoundedRect(x0 + 4, y0 + 10, w, w, 36);
    g.fillStyle(0x7a2f58, 1).fillRoundedRect(x0, y0, w, w, 36);
    g.lineStyle(6, 0x1d2b53, 1).strokeRoundedRect(x0, y0, w, w, 36);
    g.lineStyle(4, 0xffc93c, 1).strokeRoundedRect(x0 + 10, y0 + 10, w - 20, w - 20, 28);
    for (let i = 0; i < COLS * COLS; i++) {
      const { x, y } = cellXY(i, this.W, this.gridY, CELL);
      const c = this.add.container(x, y).setDepth(10);
      const lid = this.add.image(0, 0, 'mines', 'lid').setScale(CELL / 132);
      c.add(lid);
      c.setSize(CELL, CELL).setInteractive({ useHandCursor: true });
      c.on('pointerup', () => void this.pick(i));
      this.cells.push({ c, lid, open: false });
    }
  }

  private resetGrid() {
    this.cells.forEach((cell, i) => {
      cell.c.removeAll(true);
      cell.lid = this.add.image(0, 0, 'mines', 'lid').setScale(CELL / 132);
      cell.c.add(cell.lid);
      cell.c.setAlpha(1).setScale(0.6);
      cell.open = false;
      this.tweens.add({
        targets: cell.c,
        scale: 1,
        delay: (i % COLS) * 25 + Math.floor(i / COLS) * 25,
        duration: 240,
        ease: 'Back.Out',
      });
    });
  }

  /** 把一格翻开成点心 / 金色点心 / 辣椒。dim：对局结束后揭晓的、玩家没翻的格子。 */
  private openCell(i: number, what: 'sweet' | 'gold' | 'chili', animate: boolean, dim = false) {
    const cell = this.cells[i]!;
    if (cell.open) return;
    cell.open = true;
    const frame =
      what === 'chili'
        ? 'chili'
        : what === 'gold'
          ? 'sweet_gold'
          : `sweet_${sweetOf(i, this.round?.roundId ?? '')}`;
    const show = () => {
      cell.c.removeAll(true);
      const bg = this.add.image(0, 0, 'mines', 'cell').setScale(CELL / 132);
      if (what === 'chili' && !dim) bg.setTint(0xffb3a8);
      if (what === 'gold') bg.setTint(0xfff1b0);
      const img = this.add.image(0, 0, 'mines', frame).setScale((CELL / 132) * 0.92);
      cell.c.add([bg, img]);
      if (dim) cell.c.setAlpha(0.55);
    };
    if (!animate) return show();
    this.tweens.add({
      targets: cell.c,
      scaleX: 0,
      duration: 110,
      onComplete: () => {
        show();
        this.tweens.add({ targets: cell.c, scaleX: 1, duration: 150, ease: 'Back.Out' });
      },
    });
  }

  private buildPot() {
    const { W } = this;
    const y = this.gridY + COLS * CELL + 78;
    const c = this.add.container(W / 2, y).setDepth(30);
    c.add(makePanel(this, 640, 124));
    c.add(
      this.add
        .text(-290, -32, t('mines.pot'), {
          fontFamily: FONT,
          fontSize: '26px',
          fontStyle: 'bold',
          color: '#7A6A55',
        })
        .setOrigin(0, 0.5),
    );
    this.potText = this.add
      .text(-290, 14, '0', { fontFamily: FONT, fontSize: '54px', fontStyle: 'bold', color: INK })
      .setOrigin(0, 0.5);
    this.nextText = this.add
      .text(290, -24, '', {
        fontFamily: FONT,
        fontSize: '28px',
        fontStyle: 'bold',
        color: '#1FA398',
        align: 'right',
      })
      .setOrigin(1, 0.5);
    this.leftText = this.add
      .text(290, 22, '', {
        fontFamily: FONT,
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#F2542D',
        align: 'right',
      })
      .setOrigin(1, 0.5);
    c.add([this.potText, this.nextText, this.leftText]);
    this.potBox = c;
  }

  private setPot(r: Round, animate: boolean) {
    const s = r.state;
    const from = this.shownPot;
    this.shownPot = s.pot;
    if (animate && s.pot !== from) {
      this.tweens.addCounter({
        from,
        to: s.pot,
        duration: 500,
        ease: 'Cubic.Out',
        onUpdate: (tw) => this.potText.setText(num(tw.getValue() ?? s.pot)),
      });
      this.tweens.add({
        targets: this.potBox,
        scale: { from: 1.06, to: 1 },
        duration: 260,
        ease: 'Back.Out',
      });
    } else this.potText.setText(num(s.pot));
    this.nextText.setText(
      s.next ? t('mines.next', { x: multText(s.next.x100), pot: num(s.nextPot) }) : '',
    );
    const safeLeft = COLS * COLS - s.count - s.picks.length;
    this.leftText.setText(t('mines.left', { chili: s.count, safe: safeLeft }));
  }

  private buildIdleUI() {
    const { W, H } = this;
    const c = this.add.container(0, 0).setDepth(40);
    const stakes = [500, 1000, 2000, 5000, 10_000];
    const saved = loadJSON<number>(STAKE_KEY, 1000);
    this.stake = stakes.includes(saved) ? saved : 1000;
    const savedCount = loadJSON<number>(COUNT_KEY, 3);
    this.count = CHOICES.includes(savedCount) ? savedCount : 3;

    const y0 = this.gridY + COLS * CELL + 56;
    c.add(label(this, W / 2, y0, t('mines.chilies'), { size: 30 }));
    const cw = 146;
    CHOICES.forEach((v, i) => {
      const x = W / 2 + (i - (CHOICES.length - 1) / 2) * (cw + 12);
      const g = this.add.graphics();
      const ic = this.add.image(-34, -2, 'mines', 'chili_icon').setScale(0.62);
      const tx = this.add
        .text(18, -3, `×${v}`, {
          fontFamily: FONT,
          fontSize: '32px',
          fontStyle: 'bold',
          color: INK,
        })
        .setOrigin(0.5);
      const chip = this.add.container(x, y0 + 58, [g, ic, tx]).setSize(cw, 66);
      const draw = (on: boolean) => {
        g.clear();
        g.fillStyle(0x1d2b53, 1).fillRoundedRect(-cw / 2, -30, cw, 66, 33);
        g.fillStyle(on ? 0xffc93c : 0xfff4dc, 1).fillRoundedRect(-cw / 2, -34, cw, 62, 31);
        g.lineStyle(4, 0x1d2b53, 1).strokeRoundedRect(-cw / 2, -34, cw, 62, 31);
      };
      chip.setInteractive({ useHandCursor: true });
      chip.on('pointerup', () => {
        this.count = v;
        saveJSON(COUNT_KEY, v);
        Sfx.play('ui_click');
        this.countChips.forEach((ch) => ch.draw(ch.v === v));
        this.tweens.add({ targets: chip, scale: { from: 0.9, to: 1 }, duration: 180 });
      });
      draw(v === this.count);
      this.countChips.push({ v, draw });
      c.add(chip);
    });
    const ys = y0 + 148;
    const picker = stakePicker(this, W / 2, ys, stakes, this.stake, (v) => {
      this.stake = v;
      saveJSON(STAKE_KEY, v);
    });
    c.add(picker.container);
    c.setData('picker', picker);
    this.limitText = label(this, W / 2, ys + 54, '', { size: 22 }).setAlpha(0.9);
    c.add(this.limitText);
    const go = makeButton(
      this,
      W / 2,
      Math.max(ys + 130, H - 150),
      t('mines.start'),
      () => void this.start(),
      {
        width: 420,
        height: 108,
        icon: 'btn_play',
      },
    );
    this.tweens.add({
      targets: go,
      scale: 1.05,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    c.add(go);
    this.luckyHint = label(this, W / 2, this.gridY - 46, t('mines.luckyHint', { max: 10 }), {
      size: 28,
      color: '#FFE08A',
    });
    c.add(this.luckyHint);
    this.idleUI = c;
  }

  private applyInfo(info: WagerInfo) {
    const old = this.idleUI.getData('picker') as { container: Phaser.GameObjects.Container };
    const y = old.container.y;
    old.container.destroy();
    const stakes = info.stakes.length ? info.stakes : [info.minStake];
    if (!stakes.includes(this.stake)) this.stake = stakes[Math.min(1, stakes.length - 1)]!;
    const picker = stakePicker(this, this.W / 2, y, stakes, this.stake, (v) => {
      this.stake = v;
      saveJSON(STAKE_KEY, v);
    });
    this.idleUI.add(picker.container);
    this.idleUI.setData('picker', picker);
    const max = this.luckyMax();
    this.luckyHint.setVisible(max > 1).setText(t('mines.luckyHint', { max }));
    this.limitText.setText(
      info.dailyLossCap > 0
        ? t('wager.limitLine', { used: num(info.lossToday), cap: num(info.dailyLossCap) })
        : '',
    );
  }

  private buildPlayUI() {
    const c = this.add.container(0, 0).setDepth(40);
    this.collectBtn = makeButton(this, this.W / 2, this.collectY(), t('mines.collect'), () => {});
    c.add(this.collectBtn);
    this.playUI = c;
  }

  private collectY() {
    return Math.max(this.gridY + COLS * CELL + 220, this.H - 170);
  }

  // ------------------------------------------------------------ 状态切换

  private showIdle() {
    this.phase = 'idle';
    this.playUI.setVisible(false);
    this.potBox.setVisible(false);
    this.idleUI.setVisible(true);
    this.title.setVisible(true);
  }

  private showPlaying() {
    this.phase = 'playing';
    this.idleUI.setVisible(false);
    this.title.setVisible(true);
    this.playUI.setVisible(true);
    this.potBox.setVisible(true);
    this.refreshButtons();
  }

  private refreshButtons() {
    const r = this.round;
    if (!r) return;
    const busy = this.phase !== 'playing';
    this.collectBtn.destroy();
    this.collectBtn = makeButton(
      this,
      this.W / 2,
      this.collectY(),
      t('mines.collect'),
      () => void this.cashOut(),
      { width: 460, height: 108, price: r.state.pot },
    );
    this.playUI.add(this.collectBtn);
    this.collectBtn.setEnabled(r.state.canCashOut && !busy);
  }

  private setBusy(b: boolean) {
    if (b) this.phase = 'busy';
    else if (this.phase === 'busy') this.phase = 'playing';
    this.refreshButtons();
  }

  // ------------------------------------------------------------ 对局

  private async tryResume() {
    const r = await this.wager.current();
    if (!r || r.status !== 'open' || this.phase !== 'idle') return;
    this.enterRound(r, true);
    toast(this, t('wager.resumed'));
  }

  private async start() {
    if (this.phase !== 'idle') return;
    if (!this.wager.available) return toast(this, t('wager.offline'));
    this.phase = 'busy';
    const res = await this.wager.start({ stake: this.stake, count: this.count });
    if (!res.ok) {
      this.phase = 'idle';
      return this.onFail(res.fail);
    }
    Sfx.play('sun_spend');
    if (res.round.resumed) toast(this, t('wager.resumed'));
    this.enterRound(res.round, !!res.round.resumed);
  }

  private enterRound(r: Round, resumed: boolean) {
    this.round = r;
    this.resetGrid();
    r.state.picks.forEach((cell, k) =>
      this.openCell(cell, (r.state.boosts[k] ?? 1) > 1 ? 'gold' : 'sweet', false),
    );
    this.shownPot = resumed ? r.state.pot : r.state.stake;
    this.setPot(r, false);
    this.showPlaying();
  }

  private async pick(i: number) {
    const r = this.round;
    if (!r || this.phase !== 'playing' || this.cells[i]!.open) return;
    this.setBusy(true);
    const cell = this.cells[i]!;
    this.tweens.add({
      targets: cell.c,
      angle: { from: -5, to: 5 },
      duration: 70,
      yoyo: true,
      repeat: 3,
    });
    const res = await this.wager.act(r, { type: 'pick', cell: i });
    this.tweens.killTweensOf(cell.c);
    cell.c.setAngle(0).setScale(1);
    if (!res.ok) return this.onActFail(res.fail);
    const next = res.round;
    this.round = next;
    const { x, y } = cellXY(i, this.W, this.gridY, CELL);

    if (next.state.result === 'lost') {
      this.openCell(i, 'chili', true);
      Sfx.play('boom');
      vibrate([40, 40, 90]);
      this.cameras.main.shake(280, 0.012);
      floatText(this, this.W / 2, this.gridY - 40, t('mines.boom'), {
        size: 62,
        color: '#F2542D',
        hold: 800,
      });
      burst(this, x, y, 'fx-star', 20, {
        tint: [0xf2542d, 0xffc93c, 0xff9f1c],
        speed: { min: 200, max: 520 },
      });
      await this.wait(650);
      this.revealAll(next);
      await this.wait(500);
      return this.finish(next);
    }

    const boost = next.state.boosts[next.state.boosts.length - 1] ?? 1;
    this.openCell(i, boost > 1 ? 'gold' : 'sweet', true);
    if (boost > 1) {
      Sfx.play('lucky');
      vibrate([30, 30, 60]);
      this.cameras.main.flash(200, 255, 240, 190);
      floatText(this, this.W / 2, this.gridY - 40, t('mines.golden', { x: boost }), {
        size: 60,
        color: '#FFC93C',
        hold: 1000,
      });
      burst(this, x, y, 'fx-star', 32, {
        tint: [0xffc93c, 0xfff3b0, 0xffffff],
        speed: { min: 240, max: 680 },
      });
      if (boost >= 5) confetti(this, 100);
    } else {
      Sfx.play('pop', { rate: 1 + Math.min(next.state.picks.length, 10) * 0.04 });
      vibrate(15);
      burst(this, x, y, 'fx-star', 8, {
        tint: [0xffc93c, 0xffffff],
        speed: { min: 120, max: 300 },
      });
    }
    this.setPot(next, true);
    if (next.status === 'settled') {
      // 全部翻完或到达奖池上限：自动收手
      await this.wait(500);
      await this.winAnim(next.payout);
      this.revealAll(next);
      return this.finish(next);
    }
    this.setBusy(false);
  }

  private async cashOut() {
    const r = this.round;
    if (!r || this.phase !== 'playing' || !r.state.canCashOut) return;
    this.setBusy(true);
    const res = await this.wager.act(r, { type: 'cashout' });
    if (!res.ok) return this.onActFail(res.fail);
    this.round = res.round;
    await this.winAnim(res.round.payout);
    this.revealAll(res.round);
    this.finish(res.round);
  }

  /** 对局结束：把没翻的格子都揭开（半透明），让玩家看到辣椒藏在哪。 */
  private revealAll(r: Round) {
    const mines = r.state.mines ?? [];
    this.cells.forEach((cell, i) => {
      if (!cell.open) this.openCell(i, mines.includes(i) ? 'chili' : 'sweet', true, true);
    });
  }

  private finish(r: Round) {
    this.phase = 'over';
    this.wager.reveal();
    this.refreshButtons();
    this.playUI.setVisible(false);
    void this.wager.info().then((info) => {
      if (info) {
        this.info = info;
        this.applyInfo(info);
      }
    });
    this.time.delayedCall(700, () => this.resultPanel(r));
  }

  private resultPanel(r: Round) {
    const { W } = this;
    const won = r.payout > 0;
    const y = Math.min(this.H - 210, this.gridY + COLS * CELL + 190);
    const c = this.add.container(W / 2, y).setDepth(1500);
    c.add(makePanel(this, 660, 300));
    c.add(
      label(this, 0, -96, won ? t('wager.youWon', { amount: num(r.payout) }) : t('mines.lost'), {
        size: won ? 42 : 34,
        color: won ? '#1FA398' : '#F2542D',
        maxWidth: 600,
      }),
    );
    c.add(
      label(this, 0, -44, t('mines.opened', { n: r.state.picks.length - (won ? 0 : 1) }), {
        size: 26,
        color: INK,
      }),
    );
    const again = () => {
      c.destroy();
      this.overlay = null;
      this.potBox.setVisible(false);
      this.round = null;
    };
    c.add(
      makeButton(
        this,
        -160,
        70,
        t('wager.playAgain'),
        () => {
          again();
          this.phase = 'idle';
          void this.start();
        },
        { width: 290, height: 96, fontSize: 32, price: this.stake },
      ),
    );
    c.add(
      makeButton(
        this,
        160,
        70,
        t('wager.stake'),
        () => {
          again();
          this.resetGrid();
          this.showIdle();
        },
        { width: 290, height: 96, style: 'secondary', fontSize: 32 },
      ),
    );
    this.potBox.setVisible(false);
    this.overlay = c;
    popIn(this, c);
  }

  private async winAnim(amount: number) {
    Sfx.play('win');
    confetti(this, 90);
    const from = this.potBox;
    for (let i = 0; i < 14; i++) {
      const coin = this.add
        .image(from.x - 200, from.y, 'ui', 'sun_coin')
        .setScale(0.5)
        .setDepth(1200);
      this.tweens.add({
        targets: coin,
        x: 110 + Phaser.Math.Between(-20, 20),
        y: 56,
        scale: 0.3,
        delay: i * 45,
        duration: 650,
        ease: 'Cubic.In',
        onComplete: () => {
          coin.destroy();
          if (i % 3 === 0) Sfx.play('sun_gain', { volume: 0.4 });
        },
      });
    }
    floatText(this, this.W / 2, this.gridY - 40, `+${num(amount)}`, {
      size: 64,
      color: '#FFC93C',
      hold: 700,
    });
    await this.wait(1100);
  }

  // ------------------------------------------------------------ 其它

  private luckyMax() {
    const table = this.info?.lucky ?? [[10, 1]];
    return table.reduce((m, [x]) => Math.max(m, x), 1);
  }

  private onFail(f: WagerFail) {
    Sfx.play('error');
    if (f === 'insufficient') {
      showModal(this, {
        title: t('spend.insufficientTitle'),
        lines: [t('wager.insufficient')],
        ok: t('wager.getSun'),
        icon: 'key',
        onOk: () => SunSDK.openRedeem(),
      });
      return;
    }
    toast(this, failText(f), 2600);
  }

  private async onActFail(f: WagerFail) {
    this.onFail(f);
    const r = await this.wager.current();
    if (r && r.status === 'open') this.enterRound(r, true);
    else {
      this.round = null;
      this.resetGrid();
      this.showIdle();
    }
  }

  private showRules() {
    showModal(this, {
      title: t('wager.rules'),
      lines: [1, 2, 3, 4]
        .map((i) => t(`mines.rules${i}`))
        .concat(this.luckyMax() > 1 ? [t('mines.rules5', { max: this.luckyMax() })] : [])
        .concat(t('wager.gateNoCash')),
      ok: t('common.ok'),
      icon: 'hint',
    });
  }

  private wait(ms: number) {
    return new Promise<void>((r) => this.time.delayedCall(ms, r));
  }
}
