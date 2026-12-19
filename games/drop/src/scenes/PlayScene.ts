import Phaser from 'phaser';
import { dropTable, type DropRisk } from '@khelo/sun-rounds';
import type { DropView, RoundView, WagerInfo } from '@khelo/sun-sdk';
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
import { ROWS, SLOTS, ballPoints, multText, pegsOf, slotColor, slotX, type Board } from '../board';

type Round = RoundView<DropView>;

const STAKE_KEY = 'drop:stake';
const RISK_KEY = 'drop:risk';
const BALLS_KEY = 'drop:balls';
const RISKS: DropRisk[] = ['low', 'mid', 'high'];
const BALL_CHOICES = [1, 3, 5];
const STEP_MS = 135;
const BALL_TINTS = [0xff7eb6, 0xffd34d, 0x6fe0d2, 0xb79af0];

// 没拿到服务端配置时，用和服务端默认一样的参数算倍数表
const DEFAULT_CFG = {
  rtpBps: 9600,
  lucky: [
    [2, 600],
    [3, 150],
    [5, 40],
  ] as Array<[number, number]>,
};

/**
 * Gulal Drop：彩粉球从 pichkari 里落下，穿过 10 排钉子掉进 11 个陶罐。
 * 每颗球的路线由服务端在下注时抽好并结算，这里只把路线演出来。
 */
export class PlayScene extends Phaser.Scene {
  private wager = new Wager<DropView>(GAME_CONFIG.gameId);
  private info: WagerInfo | null = null;
  private stake = 500;
  private risk: DropRisk = 'mid';
  private balls = 1;
  private busy = false;
  private inFlight = 0;

  private W = 720;
  private H = 1280;
  private board!: Board;
  private pegs: Phaser.GameObjects.Image[][] = [];
  private pots: Array<{
    c: Phaser.GameObjects.Container;
    img: Phaser.GameObjects.Image;
    tx: Phaser.GameObjects.Text;
  }> = [];
  private riskChips: Array<{ v: DropRisk; draw: (on: boolean) => void }> = [];
  private ballChips: Array<{ v: number; draw: (on: boolean) => void }> = [];
  private dropBtn!: GameButton;
  private lastText!: Phaser.GameObjects.Text;
  private limitText!: Phaser.GameObjects.Text;
  private luckyHint!: Phaser.GameObjects.Text;
  private picker!: { container: Phaser.GameObjects.Container };
  private controlsY = 900;
  private openPause: () => void = () => {};

  constructor() {
    super('Play');
  }

  create() {
    const { width: W, height: H } = this.scale;
    this.W = W;
    this.H = H;
    this.busy = false;
    this.inFlight = 0;
    this.pegs = [];
    this.pots = [];
    this.riskChips = [];
    this.ballChips = [];
    fadeIn(this);
    (window as unknown as { __drop?: PlayScene }).__drop = this;

    const bg = this.add.image(W / 2, 0, 'bg').setOrigin(0.5, 0);
    bg.setScale(Math.max(W / bg.width, H / bg.height));

    const dx = Math.min(58, (W - 60) / SLOTS);
    this.board = { cx: W / 2, top: 280, dx, dy: 54 };

    this.add
      .image(W / 2, this.board.top - 70, 'drop', 'pichkari')
      .setScale(0.5)
      .setDepth(15);
    label(this, W / 2, 124, t('drop.title'), {
      size: 68,
      color: '#FFFFFF',
      strokeThickness: 12,
    }).setDepth(20);
    this.luckyHint = label(this, W / 2, 176, t('drop.luckyHint', { max: 5 }), {
      size: 24,
      color: '#FFE08A',
    }).setDepth(20);

    this.buildBoard();
    this.buildPots();
    this.buildControls();
    this.refreshPots();

    sunPill(this, 20, 56);
    maxToggle(this, GAME_CONFIG.gameId, {
      canToggle: () => !this.busy,
    });
    audioButtons(this, W - 128, 56, 64).setDepth(500);
    iconButton(this, W - 52, 56, 'btn_pause', () => this.openPause(), 64).setDepth(500);
    iconButton(this, W - 272, 56, 'hint', () => this.showRules(), 58).setDepth(500);
    this.openPause = bindPause(this, { home: 'Play' });
    footerNote(this);

    void this.wager.info().then((info) => {
      this.info = info;
      if (info) this.applyInfo(info);
      ageGate(this, info, () => {});
    });
  }

  // ------------------------------------------------------------ 画面元素

  private buildBoard() {
    const b = this.board;
    const w = (ROWS + 3) * b.dx + 20;
    const g = this.add.graphics().setDepth(5);
    const y0 = b.top - 40;
    const h = ROWS * b.dy + 40;
    g.fillStyle(0x1d2b53, 0.32).fillRoundedRect(b.cx - w / 2, y0, w, h, 40);
    g.lineStyle(5, 0xffffff, 0.6).strokeRoundedRect(b.cx - w / 2, y0, w, h, 40);
    for (let r = 0; r < ROWS; r++) {
      this.pegs.push(
        pegsOf(b, r).map((p) =>
          this.add.image(p.x, p.y, 'drop', 'peg').setScale(0.78).setDepth(10),
        ),
      );
    }
  }

  private potY() {
    return this.board.top + ROWS * this.board.dy + 26;
  }

  private buildPots() {
    const b = this.board;
    for (let s = 0; s < SLOTS; s++) {
      const c = this.add.container(slotX(b, s), this.potY()).setDepth(12);
      const img = this.add.image(0, 8, 'drop', 'pot').setScale((b.dx + 4) / 60);
      img.setTint(slotColor(s));
      const tx = this.add
        .text(0, 12, '', {
          fontFamily: FONT,
          fontSize: '19px',
          fontStyle: 'bold',
          color: INK,
        })
        .setOrigin(0.5);
      c.add([img, tx]);
      this.pots.push({ c, img, tx });
    }
  }

  private table() {
    return dropTable(this.risk, this.info ?? DEFAULT_CFG);
  }

  private refreshPots() {
    const t = this.table();
    this.pots.forEach((p, s) => {
      p.tx.setText(multText(t[s]!).replace('×', ''));
      p.tx.setScale(1);
      const max = this.board.dx - 14;
      if (p.tx.width > max) p.tx.setScale(max / p.tx.width);
    });
  }

  private chipRow(
    y: number,
    items: Array<{ key: string; text: string }>,
    selected: string,
    width: number,
    onPick: (key: string) => void,
    offsetX = 0,
  ) {
    const n = items.length;
    const gap = 12;
    const w = (width - gap * (n - 1)) / n;
    const out: Array<{ key: string; draw: (on: boolean) => void }> = [];
    items.forEach((it, i) => {
      const x = this.W / 2 + offsetX + (i - (n - 1) / 2) * (w + gap);
      const g = this.add.graphics();
      const tx = this.add
        .text(0, -3, it.text, { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: INK })
        .setOrigin(0.5);
      if (tx.width > w - 20) tx.setScale((w - 20) / tx.width);
      const chip = this.add.container(x, y, [g, tx]).setSize(w, 62).setDepth(40);
      const draw = (on: boolean) => {
        g.clear();
        g.fillStyle(0x1d2b53, 1).fillRoundedRect(-w / 2, -28, w, 62, 31);
        g.fillStyle(on ? 0xffc93c : 0xfff4dc, 1).fillRoundedRect(-w / 2, -32, w, 58, 29);
        g.lineStyle(4, 0x1d2b53, 1).strokeRoundedRect(-w / 2, -32, w, 58, 29);
      };
      chip.setInteractive({ useHandCursor: true });
      chip.on('pointerup', () => {
        if (this.busy) return;
        Sfx.play('ui_click');
        out.forEach((o) => o.draw(o.key === it.key));
        this.tweens.add({ targets: chip, scale: { from: 0.9, to: 1 }, duration: 160 });
        onPick(it.key);
      });
      draw(it.key === selected);
      out.push({ key: it.key, draw });
    });
    return out;
  }

  private buildControls() {
    const { W, H } = this;
    const y = this.potY() + 70;
    this.controlsY = y;
    const panel = this.add.graphics().setDepth(35);
    panel.fillStyle(0xfff4dc, 0.96).fillRoundedRect(14, y - 18, W - 28, H - y - 8, 34);
    panel.lineStyle(5, 0x1d2b53, 1).strokeRoundedRect(14, y - 18, W - 28, H - y - 8, 34);

    const savedRisk = loadJSON<DropRisk>(RISK_KEY, 'mid');
    this.risk = RISKS.includes(savedRisk) ? savedRisk : 'mid';
    const savedBalls = loadJSON<number>(BALLS_KEY, 1);
    this.balls = BALL_CHOICES.includes(savedBalls) ? savedBalls : 1;
    const stakes = [200, 500, 1000, 2000, 5000];
    const savedStake = loadJSON<number>(STAKE_KEY, 500);
    this.stake = stakes.includes(savedStake) ? savedStake : 500;

    this.add
      .text(40, y + 26, t('drop.risk'), {
        fontFamily: FONT,
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#7A6A55',
      })
      .setOrigin(0, 0.5)
      .setDepth(40);
    this.riskChips = this.chipRow(
      y + 26,
      RISKS.map((r) => ({ key: r, text: t(`drop.${r}`) })),
      this.risk,
      440,
      (k) => {
        this.risk = k as DropRisk;
        saveJSON(RISK_KEY, k);
        this.refreshPots();
      },
      80,
    ).map((o) => ({ v: o.key as DropRisk, draw: o.draw }));

    this.add
      .text(40, y + 104, t('drop.balls'), {
        fontFamily: FONT,
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#7A6A55',
      })
      .setOrigin(0, 0.5)
      .setDepth(40);
    this.ballChips = this.chipRow(
      y + 104,
      BALL_CHOICES.map((b) => ({ key: String(b), text: `${b} ●` })),
      String(this.balls),
      440,
      (k) => {
        this.balls = Number(k);
        saveJSON(BALLS_KEY, this.balls);
        this.refreshDrop();
      },
      80,
    ).map((o) => ({ v: Number(o.key), draw: o.draw }));

    this.picker = stakePicker(this, W / 2, y + 186, stakes, this.stake, (v) => {
      this.stake = v;
      saveJSON(STAKE_KEY, v);
      this.refreshDrop();
    });
    this.picker.container.setDepth(40);

    this.lastText = label(this, W / 2, y + 240, '', { size: 24, color: INK }).setDepth(40);
    this.limitText = label(this, W / 2, H - 132, '', {
      size: 20,
      color: '#7A6A55',
      stroke: false,
    }).setDepth(40);
    this.refreshDrop();
  }

  private dropY() {
    return Math.min(this.H - 76, this.controlsY + 300);
  }

  private refreshDrop() {
    this.dropBtn?.destroy();
    this.dropBtn = makeButton(
      this,
      this.W / 2,
      this.dropY(),
      t('drop.drop'),
      () => void this.drop(),
      {
        width: 440,
        height: 100,
        price: this.stake * this.balls,
      },
    ).setDepth(45);
    this.dropBtn.setEnabled(!this.busy);
  }

  private applyInfo(info: WagerInfo) {
    const y = this.picker.container.y;
    this.picker.container.destroy();
    const stakes = info.stakes.length ? info.stakes : [info.minStake];
    if (!stakes.includes(this.stake)) this.stake = stakes[Math.min(1, stakes.length - 1)]!;
    this.picker = stakePicker(this, this.W / 2, y, stakes, this.stake, (v) => {
      this.stake = v;
      saveJSON(STAKE_KEY, v);
      this.refreshDrop();
    });
    this.picker.container.setDepth(40);
    const max = info.lucky.reduce((m, [x]) => Math.max(m, x), 1);
    this.luckyHint.setVisible(max > 1).setText(t('drop.luckyHint', { max }));
    this.limitText.setText(
      info.dailyLossCap > 0
        ? t('wager.limitLine', { used: num(info.lossToday), cap: num(info.dailyLossCap) })
        : '',
    );
    this.refreshPots();
    this.refreshDrop();
  }

  // ------------------------------------------------------------ 下注与演出

  private async drop() {
    if (this.busy) return;
    if (!this.wager.available) return toast(this, t('wager.offline'));
    this.busy = true;
    this.refreshDrop();
    const res = await this.wager.start(
      { stake: this.stake, risk: this.risk, balls: this.balls },
      true,
    );
    if (!res.ok) {
      this.busy = false;
      this.refreshDrop();
      return this.onFail(res.fail);
    }
    Sfx.play('sun_spend');
    const r = res.round;
    this.lastText.setText('');
    this.inFlight = r.state.balls.length;
    // 风险档以服务端为准（理论上一样）
    r.state.balls.forEach((ball, i) => {
      this.time.delayedCall(i * 320, () => this.animateBall(r, i));
    });
    // 球都落地前就允许下一注，手感更快；余额在每局都落地后才在大厅更新
    this.time.delayedCall(Math.min(900, r.state.balls.length * 320), () => {
      this.busy = false;
      this.refreshDrop();
    });
  }

  private animateBall(r: Round, i: number) {
    const ball = r.state.balls[i]!;
    const pts = ballPoints(this.board, ball.path);
    const gold = ball.boost > 1;
    const tint = BALL_TINTS[i % BALL_TINTS.length]!;
    const img = this.add
      .image(this.board.cx, this.board.top - 60, 'drop', gold ? 'ball_gold' : `ball_${i % 4}`)
      .setScale(0.7)
      .setDepth(20);
    if (gold) {
      this.tweens.add({ targets: img, scale: 0.82, duration: 260, yoyo: true, repeat: -1 });
    }
    const R = 18;
    const steps: Array<{ x0: number; y0: number; x1: number; y1: number; peg?: number }> = [];
    steps.push({ x0: this.board.cx, y0: this.board.top - 60, x1: pts[0]!.x, y1: pts[0]!.y - R });
    for (let k = 0; k < ROWS; k++) {
      const a = pts[k]!;
      const b = pts[k + 1]!;
      steps.push({
        x0: a.x,
        y0: a.y - R,
        x1: b.x,
        y1: k + 1 === ROWS ? this.potY() - 6 : b.y - R,
        peg: k,
      });
    }
    const run = (n: number) => {
      if (n >= steps.length) return this.land(r, i, img, tint);
      const s = steps[n]!;
      if (s.peg !== undefined) {
        const peg = this.pegs[s.peg]!.find((p) => Math.abs(p.x - s.x0) < 1);
        if (peg) {
          this.tweens.add({ targets: peg, scale: { from: 1, to: 0.78 }, duration: 160 });
          peg.setTint(tint);
          this.time.delayedCall(220, () => peg.clearTint());
        }
        if (i === 0 || n % 2 === 0)
          Sfx.play('tick', { volume: 0.35, rate: 0.9 + Math.random() * 0.3 });
      }
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: n === 0 ? 260 : STEP_MS,
        onUpdate: (tw) => {
          const u = tw.getValue() ?? 0;
          img.x = s.x0 + (s.x1 - s.x0) * u;
          // 先往上弹一点再落下
          img.y = s.y0 + (s.y1 - s.y0) * u * u - (n === 0 ? 0 : 16 * Math.sin(Math.PI * u));
        },
        onComplete: () => run(n + 1),
      });
    };
    run(0);
  }

  private land(r: Round, i: number, img: Phaser.GameObjects.Image, tint: number) {
    const ball = r.state.balls[i]!;
    const pot = this.pots[ball.slot]!;
    img.destroy();
    Sfx.play('land', { volume: 0.6 });
    this.tweens.add({
      targets: pot.c,
      y: { from: this.potY() + 8, to: this.potY() },
      duration: 220,
      ease: 'Back.Out',
    });
    const splat = this.add
      .image(pot.c.x, pot.c.y - 14, 'drop', 'splat')
      .setTint(ball.boost > 1 ? 0xffc93c : tint)
      .setScale(0.2)
      .setDepth(25);
    this.tweens.add({
      targets: splat,
      scale: ball.x100 >= 300 ? 1.1 : 0.6,
      alpha: 0,
      duration: 650,
      onComplete: () => splat.destroy(),
    });
    if (ball.x100 >= 300) {
      Sfx.play('puff');
      burst(this, pot.c.x, pot.c.y - 20, 'fx-star', 18, {
        tint: [tint, 0xffffff, 0xffc93c],
        speed: { min: 180, max: 480 },
      });
    }
    if (ball.boost > 1) {
      Sfx.play('lucky');
      vibrate([30, 30, 60]);
      this.cameras.main.flash(180, 255, 240, 190);
      floatText(this, this.W / 2, this.board.top + 120, t('drop.golden', { x: ball.boost }), {
        size: 56,
        color: '#FFC93C',
        hold: 900,
        depth: 300,
      });
    }
    if (ball.payout > 0)
      floatText(this, pot.c.x, pot.c.y - 60, `+${num(ball.payout)}`, {
        size: ball.x100 * ball.boost >= 300 ? 34 : 26,
        color: ball.x100 * ball.boost >= 100 ? '#FFC93C' : '#FFFFFF',
        hold: 400,
        depth: 300,
      });
    this.inFlight -= 1;
    // 球按顺序放出、步数相同，最后一颗落地时这一注就演完了
    if (i === r.state.balls.length - 1) this.settle(r);
  }

  /** 这一注的球都落地了：大厅更新余额，显示这一注的总结果。 */
  private settle(r: Round) {
    this.wager.reveal();
    const won = r.payout;
    const stake = r.stake;
    if (won >= stake * 5) {
      Sfx.play('win');
      confetti(this, 120);
      vibrate([30, 30, 80]);
    } else if (won > stake) Sfx.play('sun_gain');
    this.lastText.setText(t('drop.last', { stake: num(stake), won: num(won) }));
    this.lastText.setColor(won >= stake ? '#1FA398' : INK);
    void this.wager.info().then((info) => {
      if (info) {
        this.info = info;
        this.limitText.setText(
          info.dailyLossCap > 0
            ? t('wager.limitLine', { used: num(info.lossToday), cap: num(info.dailyLossCap) })
            : '',
        );
      }
    });
  }

  // ------------------------------------------------------------ 其它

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

  private showRules() {
    const max = (this.info?.lucky ?? DEFAULT_CFG.lucky).reduce((m, [x]) => Math.max(m, x), 1);
    showModal(this, {
      title: t('wager.rules'),
      lines: [1, 2, 3]
        .map((i) => t(`drop.rules${i}`))
        .concat(max > 1 ? [t('drop.rules4', { max })] : [])
        .concat(t('wager.gateNoCash')),
      ok: t('common.ok'),
      icon: 'hint',
    });
  }
}
