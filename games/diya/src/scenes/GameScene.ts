import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { PALETTE, burst, fadeIn, floatText, goto } from '../../../_kit/src/fx';
import { bigWin, impact, loseFx, ring } from '../../../_kit/src/fx2';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { getParty } from '../../../_kit/src/party';
import { continueRace, raceLevelAt, startRace, type RaceCtl } from '../../../_kit/src/race';
import { payEntry, sdkReady, spend, SunSDK, spendError, canSkip } from '../../../_kit/src/sdk';
import {
  dim,
  iconButton,
  itemChip,
  label,
  makeButton,
  makePanel,
  popIn,
  spendButton,
  cornerButton,
  sunPill,
  toast,
} from '../../../_kit/src/ui';
import { Grid, describe, key, type Pos } from '../logic/grid';
import { LEVELS, clearedCount, loadProgress, recordWin } from '../levels';
import { WICK, addBackground, addFlame } from './lamp';

/** 每关最多买几次 +5 步（和 prices.json 的 limits.perRun 一致） */
const MAX_EXTRA_TAPS = 3;
/** 连体砖的宝石颜色 */
const GEM = [0x5fe0c9, 0xff7eb0, 0x7fd1f2, 0xb9a4ff];

interface CellView {
  r: number;
  c: number;
  box: Phaser.GameObjects.Container;
  glow: Phaser.GameObjects.Image;
  wire: Phaser.GameObjects.Image;
  kind: string;
  /** 线圈的目标角度（累计，不取模，转动动画才连贯） */
  angle: number;
  /** 动画中当前显示的角度 */
  shown: number;
  lit: boolean;
  diya?: Phaser.GameObjects.Image;
  flame?: { flame: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image };
  pin?: Phaser.GameObjects.Image;
}

export class GameScene extends Phaser.Scene {
  private grid!: Grid;
  private levelId = 1;
  private views = new Map<number, CellView>();
  private cell = 120;
  private ox = 0;
  private oy = 0;
  private ended = false;
  private busy = false;
  private tapsBought = 0;
  private tapsText!: Phaser.GameObjects.Text;
  private litText!: Phaser.GameObjects.Text;
  private starMeter: Phaser.GameObjects.Image[] = [];
  private chips: Array<ReturnType<typeof itemChip>> = [];
  private tutorialArrow?: Phaser.GameObjects.Image;
  private leaves = 0;
  private warnedLocked = false;
  private openPause!: () => void;
  /** 好友比分：连闯关，第几关、累计分 */
  private party = false;
  private race: RaceCtl | null = null;
  private raceStep = 0;
  private raceScore = 0;

  constructor() {
    super('Game');
  }

  init(data: { level?: number; party?: boolean; raceStep?: number; raceScore?: number }) {
    const seed = data.party ? getParty()?.raceSeed : null;
    this.party = seed != null;
    this.race = null;
    this.raceStep = data.raceStep ?? 0;
    this.raceScore = data.raceScore ?? 0;
    this.levelId =
      seed != null
        ? raceLevelAt(seed >>> 0, this.raceStep, Math.min(8, LEVELS.length), LEVELS.length)
        : Phaser.Math.Clamp(data.level ?? 1, 1, LEVELS.length);
    this.views = new Map();
    this.ended = false;
    this.busy = false;
    this.tapsBought = 0;
    this.chips = [];
    this.starMeter = [];
    this.tutorialArrow = undefined;
    this.warnedLocked = false;
  }

  create() {
    if (!this.party) payEntry(this, { level: this.levelId });
    fadeIn(this);
    addBackground(this);
    this.grid = new Grid(LEVELS[this.levelId - 1]!);
    this.leaves = 0;
    this.grid.each((r, c, m) => {
      if (describe(m)?.kind === 'end' && !this.isSource(r, c)) this.leaves++;
    });

    if (this.party) {
      // 好友比分：同一串关卡，限时内解得越多分越高；不能暂停、不用 Sun 道具
      this.openPause = () => undefined;
      const hooks = { barY: 62, onStop: () => (this.ended = true) };
      this.race = (this.raceStep > 0 && continueRace(this, hooks)) || startRace(this, hooks);
    } else {
      this.openPause = bindPause(this, {
        home: 'Menu',
        restart: () => this.scene.restart({ level: this.levelId }),
      });
    }
    this.buildHud();
    this.buildBoard();
    if (sdkReady() && !this.party) this.buildChips();
    if (!this.party) this.showTutorial();
    this.refresh(true);
  }

  private isSource(r: number, c: number) {
    return r === this.grid.source.r && c === this.grid.source.c;
  }

  // ───────────────────────── 布局

  private buildHud() {
    const { width: W } = this.scale;
    if (!this.party) {
      iconButton(this, 62, 62, 'btn_pause', () => this.openPause(), 76);
      label(this, W / 2, 62, t('common.level', { level: this.levelId, n: this.levelId }), {
        size: 46,
        color: '#FFF4DC',
      });
      sunPill(this, W - 236, 62);
    }

    // 步数 / 已点亮 两块面板 + 中间的星级
    const y = 170;
    const card = (x: number, title: string) => {
      const bg = this.add.nineslice(x, y, 'ui', 'panel', 220, 112, 44, 44, 44, 44).setAlpha(0.95);
      label(this, x, y - 30, title, { size: 24, color: '#5a6690', stroke: false, maxWidth: 190 });
      return bg;
    };
    card(140, t('diya.taps'));
    this.tapsText = label(this, 140, y + 14, '', { size: 52, color: '#7B4FC9', stroke: false });
    card(W - 140, t('diya.lit'));
    const icon = this.add.image(W - 196, y + 16, 'diya', 'diya_on').setScale(0.36);
    icon.setDepth(1);
    this.litText = label(this, W - 120, y + 14, '', { size: 46, color: '#D9692B', stroke: false });
    for (let i = 0; i < 3; i++) {
      const s = this.add
        .image(W / 2 + (i - 1) * 54, y + (i === 1 ? -6 : 4), 'ui', 'star')
        .setScale(0.36);
      this.starMeter.push(s);
    }
    // 好友比分：累计分（几关加起来）
    if (this.party)
      label(this, W / 2, y - 50, t('party.yourScore', { n: num(this.raceScore) }), {
        size: 26,
        color: '#FFC93C',
      });
    label(this, W / 2, y + 52, t('diya.goal', { count: this.leaves }), {
      size: 24,
      color: '#FFF4DC',
      maxWidth: 220,
    });
  }

  private buildBoard() {
    const { width: W, height: H } = this.scale;
    const g = this.grid;
    const top = 262;
    const bottom = H - (sdkReady() ? 250 : 170);
    this.cell = Math.floor(Math.min(150, (W - 40) / g.cols, (bottom - top) / g.rows));
    const bw = this.cell * g.cols;
    const bh = this.cell * g.rows;
    this.ox = (W - bw) / 2;
    this.oy = top + (bottom - top - bh) / 2;
    const s = this.cell / 160;

    // 棋盘底下一层柔光
    this.add
      .image(W / 2, this.oy + bh / 2, 'fx-glow')
      .setDisplaySize(bw * 1.5, bh * 1.4)
      .setAlpha(0.18)
      .setBlendMode(Phaser.BlendModes.ADD);

    const gemOf = new Map<number, number>();
    this.grid.level.links.forEach((link, i) => link.forEach(([r, c]) => gemOf.set(key(r, c), i)));

    g.each((r, c, m) => {
      const { x, y } = this.cellXY(r, c);
      const d = describe(m)!;
      const box = this.add.container(x, y);
      box.add(this.add.image(0, 0, 'diya', (r + c) % 2 ? 'tile_b' : 'tile_a').setScale(s));
      const glow = this.add
        .image(0, -2 * s, 'diya', 'tile_glow')
        .setScale(s)
        .setAlpha(0);
      box.add(glow);
      if (g.isFixed(r, c)) box.add(this.add.image(0, 0, 'diya', 'nails').setScale(s));
      const wire = this.add
        .image(0, -2 * s, 'diya', `wire_${d.kind}_off`)
        .setScale(s)
        .setAngle(d.rot * 90);
      box.add(wire);
      const view: CellView = {
        r,
        c,
        box,
        glow,
        wire,
        kind: d.kind,
        angle: d.rot * 90,
        shown: d.rot * 90,
        lit: false,
      };

      if (this.isSource(r, c)) {
        const lamp = this.add
          .image(0, -10 * s, 'diya', 'source')
          .setScale((this.cell * 0.92) / 170);
        box.add(lamp);
        const k = lamp.scale;
        for (const fx of [-45, -23, 23, 45]) {
          const f = addFlame(this, x + fx * k, y - 10 * s + (82 - 85) * k, k * 0.5, 2);
          f.flame.setDepth(2);
        }
        const halo = this.add
          .image(x, y, 'fx-glow')
          .setScale((this.cell / 256) * 2.4)
          .setAlpha(0.5)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(1);
        this.tweens.add({ targets: halo, alpha: 0.8, duration: 900, yoyo: true, repeat: -1 });
      } else if (d.kind === 'end') {
        view.diya = this.add.image(0, 4 * s, 'diya', 'diya_off').setScale(s * 0.78);
        box.add(view.diya);
      }
      const gem = gemOf.get(key(r, c));
      if (gem !== undefined) {
        const gi = this.add
          .image(48 * s, -48 * s, 'diya', 'link')
          .setScale(s * 0.85)
          .setTint(GEM[gem % GEM.length]!);
        box.add(gi);
        this.tweens.add({
          targets: gi,
          scale: s * 0.95,
          duration: 800,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
          delay: gem * 200,
        });
      }

      box.setSize(this.cell, this.cell).setInteractive({ useHandCursor: true });
      box.on('pointerdown', () => this.onTap(r, c));
      this.views.set(key(r, c), view);
    });
  }

  private cellXY(r: number, c: number) {
    return { x: this.ox + (c + 0.5) * this.cell, y: this.oy + (r + 0.5) * this.cell };
  }

  private buildChips() {
    const { width: W, height: H } = this.scale;
    const y = H - 128;
    this.chips = [
      itemChip(this, W / 2 - 200, y, 'hint', this.levelId, () => void this.buyHint(), 100),
      itemChip(this, W / 2, y, 'extra_moves', this.levelId, () => void this.buyTaps(), 100),
      itemChip(this, W / 2 + 200, y, 'skip_level', this.levelId, () => void this.buySkip(), 100),
    ];
  }

  private showTutorial() {
    const tut = this.grid.level.tutorial;
    if (!tut) return;
    const { width: W, height: H } = this.scale;
    const y = sdkReady() ? H - 236 : H - 110;
    const tx = label(this, W / 2, y, t(tut), { size: 30, color: '#FFF4DC', wrap: W - 100 });
    const bg = this.add
      .rectangle(W / 2, y, W - 60, tx.height + 28, 0x101a36, 0.75)
      .setStrokeStyle(3, 0xffc93c, 0.8);
    tx.setDepth(5);
    bg.setDepth(4);
    if (this.levelId === 1) {
      const g = this.grid.suggest();
      if (!g) return;
      const { x, y: cy } = this.cellXY(g.cells[0]!.r, g.cells[0]!.c);
      this.tutorialArrow = this.add
        .image(x, cy - this.cell * 0.55, 'fx-arrow')
        .setAngle(180)
        .setScale(0.55)
        .setDepth(50);
      this.tweens.add({
        targets: this.tutorialArrow,
        y: cy - this.cell * 0.7,
        duration: 450,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    }
  }

  // ───────────────────────── 操作

  private onTap(r: number, c: number) {
    if (this.ended || this.busy) return;
    const res = this.grid.tap(r, c);
    if (!res.ok) {
      if (res.reason === 'locked') {
        Sfx.play('locked');
        vibrate(30);
        const v = this.views.get(key(r, c))!;
        this.tweens.add({
          targets: v.box,
          x: v.box.x + 6,
          duration: 50,
          yoyo: true,
          repeat: 2,
        });
        if (!this.warnedLocked) {
          this.warnedLocked = true;
          toast(this, t('diya.locked'));
        }
      }
      return;
    }
    this.tutorialArrow?.destroy();
    this.tutorialArrow = undefined;
    Sfx.play('turn', { rate: 0.95 + Math.random() * 0.1 });
    for (const p of res.turned) this.spin(p, 1);
    this.refresh();
    if (res.solved) void this.win();
    else if (res.failed) {
      // 失败演出：画面去色下沉，再弹面板（好友比分不演，直接重来）
      const fx = this.party ? null : loseFx(this, { ms: 600 });
      this.time.delayedCall(fx ? 760 : 450, () => {
        fx?.restore(220);
        this.showFail();
      });
    }
  }

  /** 播放转动动画（turns 次 90°）。 */
  private spin(p: Pos, turns: number) {
    const v = this.views.get(key(p.r, p.c))!;
    v.angle += 90 * turns;
    // Phaser 会把 angle 规范到 ±180，所以补间一个累计角度再写回去
    this.tweens.killTweensOf(v);
    this.tweens.add({
      targets: v,
      shown: v.angle,
      duration: 150 + 60 * turns,
      ease: 'Back.Out',
      onUpdate: () => v.wire.setAngle(v.shown),
    });
    v.box.setScale(0.94);
    this.tweens.add({ targets: v.box, scale: 1, duration: 180, ease: 'Back.Out' });
  }

  /** 根据逻辑刷新点亮状态：新亮的按离灯座远近依次亮起。 */
  private refresh(instant = false) {
    const g = this.grid;
    let litLeaves = 0;
    let newlyLitLeaf = false;
    let newlyLit = 0;
    for (const v of this.views.values()) {
      const dist = g.lit.get(key(v.r, v.c));
      const on = dist !== undefined;
      if (on && v.diya) litLeaves++;
      if (on === v.lit) continue;
      v.lit = on;
      if (on) {
        newlyLit++;
        if (v.diya) newlyLitLeaf = true;
        const delay = instant ? 0 : Math.min(500, dist * 45);
        this.time.delayedCall(delay, () => {
          if (!v.lit) return;
          v.wire.setFrame(`wire_${v.kind}_on`);
          this.tweens.add({ targets: v.glow, alpha: 1, duration: 220 });
          if (v.diya) this.lightDiya(v, instant);
        });
      } else {
        v.wire.setFrame(`wire_${v.kind}_off`);
        this.tweens.killTweensOf(v.glow);
        v.glow.setAlpha(0);
        if (v.diya) this.douseDiya(v);
      }
    }
    if (!instant && newlyLitLeaf) Sfx.play('ignite', { volume: 0.7 });
    else if (!instant && newlyLit)
      Sfx.play('connect', { volume: 0.5, rate: 1 + Math.min(0.5, newlyLit * 0.05) });

    this.tapsText.setText(num(g.tapsLeft));
    this.tapsText.setColor(g.tapsLeft <= 5 ? '#F2542D' : '#7B4FC9');
    if (!instant) {
      this.tweens.add({ targets: this.tapsText, scale: 1.18, duration: 90, yoyo: true });
    }
    this.litText.setText(`${litLeaves}/${this.leaves}`);
    // 星级：用的步数超过阈值就熄掉一颗
    const [three, two] = g.level.stars;
    const now = g.used <= three ? 3 : g.used <= two ? 2 : 1;
    this.starMeter.forEach((s, i) => {
      const want = i < now ? 'star' : 'star_empty';
      if (s.frame.name === want) return;
      s.setFrame(want);
      if (!instant) this.tweens.add({ targets: s, scale: 0.5, duration: 140, yoyo: true });
    });
  }

  private lightDiya(v: CellView, instant: boolean) {
    const d = v.diya!;
    d.setFrame('diya_on');
    if (v.flame) return;
    const s = d.scale;
    const { x, y } = this.cellXY(v.r, v.c);
    v.flame = addFlame(this, x + WICK.x * s, y + 4 * (this.cell / 160) + WICK.y * s, s * 0.75, 3);
    if (!instant) {
      v.flame.flame.setScale(0);
      this.tweens.add({ targets: v.flame.flame, scale: s * 0.75, duration: 260, ease: 'Back.Out' });
      ring(this, x + WICK.x * s, y + WICK.y * s, {
        color: 0xffd76b,
        from: 10,
        to: this.cell * 0.7,
        ms: 420,
        depth: 4,
        add: true,
      });
      burst(this, x + WICK.x * s, y + WICK.y * s, 'fx-spark', 10, {
        speed: { min: 60, max: 200 },
        lifespan: 500,
        tint: [0xffc93c, 0xff9f1c, 0xfff4dc],
      });
    }
  }

  private douseDiya(v: CellView) {
    v.diya!.setFrame('diya_off');
    if (!v.flame) return;
    const { flame, glow } = v.flame;
    v.flame = undefined;
    this.tweens.killTweensOf([flame, glow]);
    this.tweens.add({
      targets: [flame, glow],
      alpha: 0,
      scale: 0,
      duration: 160,
      onComplete: () => {
        flame.destroy();
        glow.destroy();
      },
    });
  }

  // ───────────────────────── Sun 道具

  private toastSpendError(r: string) {
    if (r === 'error') toast(this, spendError());
  }

  private async buyHint() {
    if (this.ended || this.busy) return;
    if (!this.grid.suggest()) {
      toast(this, t('diya.noHint'));
      return;
    }
    this.busy = true;
    const r = await spend('hint', this.levelId);
    this.busy = false;
    if (r !== 'ok') return this.toastSpendError(r);
    const h = this.grid.hint();
    if (!h) return;
    Sfx.play('sun_spend');
    for (const p of h.cells) {
      this.spin(p, h.turns);
      const v = this.views.get(key(p.r, p.c))!;
      v.pin = this.add.image(0, 0, 'diya', 'pinned').setScale(this.cell / 160);
      v.box.add(v.pin);
      const { x, y } = this.cellXY(p.r, p.c);
      burst(this, x, y, 'fx-star', 14, {
        tint: [0xffc93c, 0xfff4dc],
        speed: { min: 80, max: 260 },
      });
    }
    toast(this, t('diya.hintUsed'), 1200);
    this.refresh();
    if (this.grid.solved) void this.win();
  }

  private async buyTaps() {
    if (this.ended || this.busy || this.tapsBought >= MAX_EXTRA_TAPS) return;
    this.busy = true;
    const r = await spend('extra_moves', this.levelId);
    this.busy = false;
    if (r === 'ok') this.grantTaps();
    else this.toastSpendError(r);
  }

  private grantTaps() {
    this.tapsBought++;
    if (this.tapsBought >= MAX_EXTRA_TAPS) this.chips[1]?.setEnabled(false);
    this.grid.addTaps(5);
    Sfx.play('sun_spend');
    floatText(this, 140, 150, '+5', { size: 72, color: '#7B4FC9' });
    this.refresh();
  }

  private async buySkip(): Promise<boolean> {
    if (this.busy) return false;
    if (!canSkip(this.levelId, (n) => loadProgress().stars[n])) {
      toast(this, t('spend.skipNeedStar'));
      return false;
    }
    this.busy = true;
    const r = await spend('skip_level', this.levelId);
    this.busy = false;
    if (r !== 'ok') {
      this.toastSpendError(r);
      return false;
    }
    Sfx.play('sun_spend');
    this.ended = true;
    recordWin(this.levelId, 0); // 跳过的关没有星，下一关就不能再跳
    SunSDK.reportProgress({ level: this.levelId, score: 0, cleared: clearedCount() });
    goto(this, this.levelId < LEVELS.length ? 'Game' : 'Menu', { level: this.levelId + 1 });
    return true;
  }

  // ───────────────────────── 结束

  private wait(ms: number) {
    return new Promise<void>((res) => this.time.delayedCall(ms, res));
  }

  private async win() {
    this.ended = true;
    const { width: W, height: H } = this.scale;
    const g = this.grid;
    await this.wait(550);
    Sfx.play('all_lit');
    vibrate([20, 40, 20]);
    // 所有灯一起闪一下
    for (const v of this.views.values()) {
      this.tweens.add({
        targets: v.box,
        scale: 1.08,
        duration: 160,
        yoyo: true,
        delay: (Math.abs(v.r - g.source.r) + Math.abs(v.c - g.source.c)) * 40,
      });
    }
    const praise = ['a', 'b', 'c', 'd'][Math.floor(Math.random() * 4)]!;
    floatText(this, W / 2, this.oy - 20, t(`diya.praise.${praise}`), {
      size: 64,
      color: '#FFC93C',
      hold: 900,
    });
    // 烟花
    for (let i = 0; i < 4; i++) {
      this.time.delayedCall(300 + i * 320, () => {
        const x = Phaser.Math.Between(120, W - 120);
        const y = Phaser.Math.Between(260, Math.max(300, this.oy + 80));
        Sfx.play('firework', { volume: 0.5 });
        impact(this, x, y, { color: 0xffd76b, power: 1.8, depth: 20 });
        burst(this, x, y, 'fx-spark', 36, {
          speed: { min: 140, max: 420 },
          lifespan: 900,
          gravityY: 260,
          tint: Phaser.Utils.Array.GetRandom([
            [0xffc93c, 0xfff4dc],
            [0xff7eb0, 0xffc93c],
            [0x5fe0c9, 0xfff4dc],
            PALETTE,
          ]) as number[],
          blendMode: Phaser.BlendModes.ADD,
        });
      });
    }
    const stars = g.stars();
    const score = g.score();
    if (this.party) return this.nextRaceLevel(score);
    recordWin(this.levelId, stars);
    SunSDK.reportProgress({ level: this.levelId, score, cleared: clearedCount() });
    SunSDK.gameOver({ level: this.levelId, score, cleared: clearedCount(), won: true });
    await this.wait(1500);

    dim(this, 0.55).setDepth(300);
    const panel = this.add.container(W / 2, H / 2).setDepth(301);
    panel.add(makePanel(this, 600, 640));
    panel.add(
      label(this, 0, -236, t('gameover.levelComplete'), {
        size: 54,
        color: '#1D2B53',
        maxWidth: 520,
      }),
    );
    panel.add(label(this, 0, 58, t('common.score'), { size: 28, color: '#5a6690', stroke: false }));
    panel.add(label(this, 0, 108, num(score), { size: 80, color: '#D9692B', stroke: false }));
    const last = this.levelId >= LEVELS.length;
    panel.add(
      makeButton(
        this,
        0,
        214,
        last ? t('common.home') : t('common.next_level'),
        () => goto(this, last ? 'Menu' : 'Game', { level: this.levelId + 1 }),
        { width: 440, height: 110, icon: last ? 'btn_home' : 'btn_play' },
      ),
    );
    panel.add(
      cornerButton(this, 'left2', 600, -320, 'btn_retry', () =>
        goto(this, 'Game', { level: this.levelId }),
      ),
    );
    panel.add(cornerButton(this, 'left', 600, -320, 'btn_home', () => goto(this, 'Menu')));
    popIn(this, panel);
    this.time.delayedCall(260, () =>
      bigWin(this, {
        stars,
        x: W / 2,
        y: H / 2 - 112,
        size: 104,
        depth: 305,
        onStar: (i) => Sfx.play('sun_gain', { volume: 0.6, rate: 1 + i * 0.18 }),
      }),
    );
  }

  /** 好友比分：这一关解开了，加分，马上进下一关 */
  private async nextRaceLevel(score: number) {
    this.raceScore += score;
    this.race?.report(this.raceScore);
    await this.wait(1000);
    if (!this.race?.live) return;
    this.scene.restart({ party: true, raceStep: this.raceStep + 1, raceScore: this.raceScore });
  }

  private showFail() {
    if (this.grid.solved) return;
    if (this.party) {
      // 好友比分：步数用完就重来这一关（分数不扣）
      this.ended = true;
      toast(this, t('diya.outOfTaps'));
      this.time.delayedCall(1100, () => {
        if (this.race?.live)
          this.scene.restart({ party: true, raceStep: this.raceStep, raceScore: this.raceScore });
      });
      return;
    }
    this.ended = true;
    const { width: W, height: H } = this.scale;
    Sfx.play('lose', { volume: 0.6 });
    const shade = dim(this, 0.55).setDepth(300);
    const panel = this.add.container(W / 2, H / 2).setDepth(301);
    const canSpend = sdkReady();
    const ph = canSpend ? 660 : 420;
    panel.add(makePanel(this, 600, ph));
    panel.add(
      label(this, 0, -ph / 2 + 80, t('diya.outOfTaps'), {
        size: 56,
        color: '#1D2B53',
        maxWidth: 520,
      }),
    );
    const dark = this.grid.total - this.grid.lit.size;
    panel.add(
      label(this, 0, -ph / 2 + 160, t('diya.darkLeft', { count: dark }), {
        size: 30,
        color: '#5a6690',
        stroke: false,
        wrap: 500,
      }),
    );
    let y = -ph / 2 + 280;
    let busy = false;
    const close = () => {
      shade.destroy();
      panel.destroy();
    };
    // 真正放弃这一局时才上报结束（买了 +5 步还会继续玩）
    const leave = (k: string) => {
      SunSDK.gameOver({ level: this.levelId, score: 0, cleared: clearedCount(), won: false });
      goto(this, k, { level: this.levelId });
    };
    if (canSpend && this.tapsBought < MAX_EXTRA_TAPS) {
      const more = spendButton(
        this,
        0,
        y,
        'extra_moves',
        this.levelId,
        () => {
          if (busy) return;
          busy = true;
          void spend('extra_moves', this.levelId).then((r) => {
            busy = false;
            if (r === 'ok') {
              close();
              this.ended = false;
              this.grantTaps();
            } else this.toastSpendError(r);
          });
        },
        { width: 480, height: 110, text: t('diya.extraTaps') },
      );
      panel.add(more);
      this.tweens.add({
        targets: more,
        scale: 1.04,
        duration: 500,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
      y += 124;
    }
    if (canSpend) {
      panel.add(
        spendButton(
          this,
          0,
          y,
          'skip_level',
          this.levelId,
          () => {
            if (busy) return;
            busy = true;
            void this.buySkip().then(() => (busy = false));
          },
          { width: 480, height: 92, style: 'secondary' },
        ),
      );
      y += 124;
    }
    panel.add(
      makeButton(this, 0, y, t('common.retry'), () => leave('Game'), {
        width: 480,
        height: 92,
        style: canSpend ? 'plain' : 'primary',
        icon: 'btn_retry',
      }),
    );
    panel.add(cornerButton(this, 'left', 600, -ph / 2, 'btn_home', () => leave('Menu')));
    popIn(this, panel);
  }
}
