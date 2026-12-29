import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, fadeIn, floatText, goto } from '../../../_kit/src/fx';
import { bigWin, impact, ring } from '../../../_kit/src/fx2';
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
  cornerButton,
  sunPill,
  toast,
} from '../../../_kit/src/ui';
import { Board, CAP, topRun } from '../logic/sort';
import { LEVELS, clearedCount, loadProgress, recordWin } from '../levels';
import { addBackground } from './art';

/** 每关最多加几个空瓶（和 prices.json 的 limits.perRun 一致） */
const MAX_EXTRA_TUBES = 1;
export const COLOR = [
  0, 0xe84a7f, 0xffc93c, 0x5bba47, 0x3b82f6, 0x7b4fc9, 0xff9f1c, 0xe23b3b, 0x1fa398, 0x8b5a2b,
  0xf4efe6,
];
/** 瓶子帧里第 k 层（从底数）的中心 y（相对瓶子中心） */
const layerY = (k: number) => 109 - 60 * k;

interface TubeView {
  box: Phaser.GameObjects.Container;
  glow: Phaser.GameObjects.Image;
  layers: Phaser.GameObjects.Image[];
  done: Phaser.GameObjects.Image;
  x: number;
  y: number;
}

export class GameScene extends Phaser.Scene {
  private board!: Board;
  private levelId = 1;
  private tubes: TubeView[] = [];
  private k = 1;
  private selected = -1;
  private busy = false;
  private ended = false;
  private movesText!: Phaser.GameObjects.Text;
  private chips: Array<ReturnType<typeof itemChip>> = [];
  private hintMarks: Array<() => void> = [];
  private shelves: Phaser.GameObjects.Image[] = [];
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
        ? raceLevelAt(seed >>> 0, this.raceStep, Math.min(6, LEVELS.length), LEVELS.length)
        : Phaser.Math.Clamp(data.level ?? 1, 1, LEVELS.length);
    this.tubes = [];
    this.selected = -1;
    this.busy = false;
    this.ended = false;
    this.chips = [];
    this.hintMarks = [];
    this.shelves = [];
  }

  create() {
    if (!this.party) payEntry(this, { level: this.levelId });
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    addBackground(this, 'bg_holi');
    this.board = new Board(LEVELS[this.levelId - 1]!);

    if (this.party) {
      // 好友比分：同一串关卡，限时内排好得越多分越高；不能暂停、不用 Sun 道具
      this.openPause = () => undefined;
      const hooks = { barY: 62, onStop: () => (this.ended = true) };
      this.race = (this.raceStep > 0 && continueRace(this, hooks)) || startRace(this, hooks);
    } else {
      this.openPause = bindPause(this, {
        home: 'Menu',
        restart: () => this.scene.restart({ level: this.levelId }),
      });
      iconButton(this, 62, 62, 'btn_pause', () => this.openPause(), 76);
      label(this, W / 2, 62, t('common.level', { level: this.levelId, n: this.levelId }), {
        size: 46,
        color: '#FFFFFF',
      });
      sunPill(this, W - 236, 62);
    }

    // 第二行：步数 + 撤销 + 重来
    label(this, 110, 158, t('rang.moves'), {
      size: 26,
      color: '#1D2B53',
      stroke: '#FFF4DC',
      strokeThickness: 5,
    });
    this.movesText = label(this, 110, 200, '0', { size: 48, color: '#FFFFFF' });
    const undo = this.add
      .image(W - 160, 176, 'rang', 'undo')
      .setScale(0.86)
      .setInteractive({ useHandCursor: true });
    undo.on('pointerup', () => this.doUndo());
    label(this, W - 160, 236, t('rang.undo'), {
      size: 22,
      color: '#1D2B53',
      stroke: '#FFF4DC',
      strokeThickness: 5,
    });
    iconButton(this, W - 62, 176, 'btn_retry', () => this.restartLevel(), 76);

    // 好友比分：累计分（几关加起来）
    if (this.party)
      label(this, W / 2, 176, t('party.yourScore', { n: num(this.raceScore) }), {
        size: 28,
        color: '#FFFFFF',
      });
    this.layout();
    if (sdkReady() && !this.party) {
      const y = H - 128;
      this.chips = [
        itemChip(this, W / 2 - 200, y, 'hint', this.levelId, () => void this.buyHint(), 100),
        itemChip(this, W / 2, y, 'extra_moves', this.levelId, () => void this.buyTube(), 100),
        itemChip(this, W / 2 + 200, y, 'skip_level', this.levelId, () => void this.buySkip(), 100),
      ];
    }
    const tut = this.board.level.tutorial;
    if (tut && !this.party) {
      const y = sdkReady() ? H - 250 : H - 110;
      const tx = label(this, W / 2, y, t(tut), {
        size: 30,
        color: '#FFF4DC',
        wrap: W - 100,
      }).setDepth(5);
      this.add
        .rectangle(W / 2, y, W - 60, tx.height + 28, 0x1d2b53, 0.8)
        .setStrokeStyle(3, 0xffc93c, 0.8)
        .setDepth(4);
    }
    this.refreshHud();
  }

  // ───────────────────────── 摆放瓶子

  private layout() {
    for (const tv of this.tubes) tv.box.destroy();
    for (const sh of this.shelves) sh.destroy();
    this.tubes = [];
    this.shelves = [];
    const { width: W, height: H } = this.scale;
    const n = this.board.tubes.length;
    const rows = n <= 5 ? 1 : 2;
    const perRow = Math.ceil(n / rows);
    const slotW = Math.min(150, (W - 30) / perRow);
    const top = 270;
    const bottom = H - (sdkReady() ? 300 : 170);
    const rowH = (bottom - top) / rows;
    this.k = Math.min(slotW / 128, (rowH - 50) / 320, 1.05);
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / perRow);
      const inRow = row === rows - 1 ? n - perRow * (rows - 1) : perRow;
      const col = i - row * perRow;
      const x = W / 2 + (col - (inRow - 1) / 2) * slotW;
      const y = top + rowH * (row + 0.5);
      const box = this.add.container(x, y).setScale(this.k);
      const glow = this.add.image(0, 0, 'rang', 'tube_sel').setVisible(false);
      const done = this.add.image(0, 0, 'rang', 'tube_done').setVisible(false);
      box.add([glow, this.add.image(0, 0, 'rang', 'tube_back')]);
      const tv: TubeView = { box, glow, layers: [], done, x, y };
      this.tubes.push(tv);
      this.renderLayers(i);
      box.add([this.add.image(0, 0, 'rang', 'tube_front'), done]);
      box.setSize(130, 330).setInteractive({ useHandCursor: true });
      box.on('pointerup', () => this.onTap(i));
    }
    for (let r = 0; r < rows; r++) {
      const y = top + rowH * (r + 0.5) + 150 * this.k + 8;
      const inRow = r === rows - 1 ? n - perRow * (rows - 1) : perRow;
      const shelf = this.add
        .image(W / 2, y, 'rang', 'shelf')
        .setDisplaySize(Math.min(W - 20, inRow * slotW + 20), 40 * this.k)
        .setDepth(-1);
      this.shelves.push(shelf);
    }
    this.tubes.forEach((_, i) => this.markDone(i, false));
  }

  /** 按逻辑重画第 i 瓶的彩粉层（看不见的层画成“?”）。 */
  private renderLayers(i: number) {
    const tv = this.tubes[i]!;
    for (const img of tv.layers) img.destroy();
    tv.layers = this.board.tubes[i]!.map((color, k) => {
      const kind = k === 0 ? 'layerb' : 'layer';
      const frame = this.board.visible(i, k) ? `${kind}_${color}` : `${kind}_hidden`;
      return this.add.image(0, layerY(k), 'rang', frame);
    });
    // 层在 back 和 front 之间
    tv.box.addAt(tv.layers, 2);
  }

  private markDone(i: number, animate: boolean) {
    const tv = this.tubes[i]!;
    const t0 = this.board.tubes[i]!;
    const isDone = t0.length === CAP && topRun(t0).count === CAP;
    if (isDone === tv.done.visible) return;
    tv.done.setVisible(isDone);
    if (!isDone || !animate) return;
    Sfx.play('done');
    vibrate(20);
    const color = COLOR[t0[0]!]!;
    impact(this, tv.box.x, tv.box.y - 60 * this.k, { color, power: 1.1, depth: 790 });
    ring(this, tv.box.x, tv.box.y, {
      color: 0xffe14d,
      from: 40,
      to: 200 * this.k,
      ms: 520,
      depth: 790,
    });
    burst(
      this,
      tv.box.x,
      tv.box.y - 140 * this.k,
      'rang',
      16,
      {
        tint: [color, 0xffffff],
        speed: { min: 80, max: 300 },
        scale: { start: 0.9, end: 0.2 },
        alpha: { start: 0.9, end: 0 },
        lifespan: 900,
        gravityY: -40,
      },
      800,
      'puff',
    );
    this.tweens.add({ targets: tv.box, scale: this.k * 1.08, duration: 140, yoyo: true });
  }

  // ───────────────────────── 操作

  private setSelected(i: number) {
    if (this.selected >= 0) {
      const old = this.tubes[this.selected]!;
      old.glow.setVisible(false);
      this.tweens.add({ targets: old.box, y: old.y, duration: 140, ease: 'Quad.Out' });
    }
    this.selected = i;
    if (i >= 0) {
      const tv = this.tubes[i]!;
      tv.glow.setVisible(true);
      this.tweens.add({ targets: tv.box, y: tv.y - 34 * this.k, duration: 140, ease: 'Quad.Out' });
      Sfx.play('pick', { rate: 0.95 + Math.random() * 0.1 });
    }
  }

  private onTap(i: number) {
    if (this.busy || this.ended) return;
    this.clearHintMarks();
    const tube = this.board.tubes[i]!;
    if (this.selected < 0) {
      if (!tube.length || this.tubes[i]!.done.visible) return;
      this.setSelected(i);
      return;
    }
    if (this.selected === i) {
      this.setSelected(-1);
      return;
    }
    const from = this.selected;
    if (!this.board.canPour(from, i)) {
      Sfx.play('bad', { volume: 0.6 });
      const tv = this.tubes[i]!;
      this.tweens.add({ targets: tv.box, x: tv.x + 8, duration: 50, yoyo: true, repeat: 2 });
      // 点到另一个能倒出的瓶子：直接改选它
      if (tube.length && !tv.done.visible) this.setSelected(i);
      else this.setSelected(-1);
      return;
    }
    void this.animatePour(from, i);
  }

  private async animatePour(from: number, to: number) {
    this.busy = true;
    const src = this.tubes[from]!;
    const dst = this.tubes[to]!;
    src.glow.setVisible(false);
    this.selected = -1;
    const before = this.board.tubes[from]!.length;
    const dstBefore = this.board.tubes[to]!.length;
    const color = this.board.tubes[from]![before - 1]!;
    const hiddenBefore = this.board.revealedFrom[from]!;
    const move = this.board.pour(from, to)!;
    this.refreshHud();

    const side = dst.x >= src.x ? 1 : -1;
    const k = this.k;
    src.box.setDepth(20);
    await this.tween({
      targets: src.box,
      x: dst.x - side * 70 * k,
      y: dst.y - 230 * k,
      angle: side * 72,
      duration: 230,
      ease: 'Quad.Out',
    });
    Sfx.play('pour', { volume: 0.7 });
    // 彩粉流：从瓶口落到目标瓶口
    const mouthX = dst.x - side * 70 * k + side * 140 * k * Math.sin(Phaser.Math.DegToRad(72));
    const em = this.add.particles(mouthX - side * 10 * k, dst.y - 250 * k, 'rang', {
      frame: 'puff',
      tint: COLOR[color]!,
      speedY: { min: 380, max: 520 },
      speedX: { min: -side * 120, max: -side * 60 },
      scale: { start: 0.42 * k, end: 0.22 * k },
      alpha: { start: 0.95, end: 0.6 },
      lifespan: 260,
      frequency: 12,
      quantity: 2,
    });
    em.setDepth(19);
    // 来源顶层逐层消失，目标逐层长出来
    for (let n = 0; n < move.count; n++) {
      const img = src.layers[before - 1 - n];
      if (img)
        this.tweens.add({ targets: img, scaleY: 0, alpha: 0, duration: 120, delay: n * 110 });
      const kk = dstBefore + n;
      const add = this.add.image(
        0,
        layerY(kk),
        'rang',
        `${kk === 0 ? 'layerb' : 'layer'}_${color}`,
      );
      add
        .setScale(1, 0)
        .setOrigin(0.5, 1)
        .setY(layerY(kk) + 30);
      dst.box.addAt(add, 2 + kk);
      dst.layers.push(add);
      this.tweens.add({
        targets: add,
        scaleY: 1,
        duration: 140,
        delay: 80 + n * 110,
        ease: 'Quad.Out',
      });
    }
    await this.wait(120 + move.count * 110 + 60);
    em.stop();
    this.time.delayedCall(400, () => em.destroy());
    burst(
      this,
      dst.x,
      dst.y - 120 * k,
      'rang',
      6,
      {
        tint: COLOR[color]!,
        speed: { min: 30, max: 120 },
        scale: { start: 0.5 * k, end: 0 },
        lifespan: 500,
      },
      800,
      'puff',
    );
    await this.tween({
      targets: src.box,
      x: src.x,
      y: src.y,
      angle: 0,
      duration: 220,
      ease: 'Quad.InOut',
    });
    src.box.setDepth(0);
    this.renderLayers(from);
    this.renderLayers(to);
    // 盖着的层露出来：翻一下
    if (this.board.revealedFrom[from]! < hiddenBefore) {
      const top = src.layers[src.layers.length - 1];
      if (top) {
        top.setScale(0, 1);
        this.tweens.add({ targets: top, scaleX: 1, duration: 220, ease: 'Back.Out' });
      }
    }
    this.markDone(to, true);
    this.busy = false;

    if (this.board.solved) void this.win();
    else if (this.board.stuck) toast(this, t('rang.noMoves'), 2200);
  }

  /** 重来这一关（好友比分时保留关卡序号和累计分） */
  private restartLevel() {
    if (this.party) {
      if (this.race?.live)
        this.scene.restart({ party: true, raceStep: this.raceStep, raceScore: this.raceScore });
    } else this.scene.restart({ level: this.levelId });
  }

  /** 好友比分：这一关排好了，加分，马上进下一关 */
  private async nextRaceLevel(score: number) {
    this.raceScore += score;
    this.race?.report(this.raceScore);
    Sfx.play('win');
    await this.wait(900);
    if (!this.race?.live) return;
    this.scene.restart({ party: true, raceStep: this.raceStep + 1, raceScore: this.raceScore });
  }

  private doUndo() {
    if (this.busy || this.ended) return;
    this.clearHintMarks();
    this.setSelected(-1);
    const m = this.board.undo();
    if (!m) return;
    Sfx.play('pick', { rate: 0.8 });
    this.renderLayers(m.from);
    this.renderLayers(m.to);
    this.markDone(m.to, false);
    this.markDone(m.from, false);
    for (const i of [m.from, m.to]) {
      const tv = this.tubes[i]!;
      this.tweens.add({ targets: tv.box, scale: this.k * 0.95, duration: 80, yoyo: true });
    }
    this.refreshHud();
  }

  private refreshHud() {
    this.movesText.setText(num(this.board.moves));
  }

  private wait(ms: number) {
    return new Promise<void>((res) => this.time.delayedCall(ms, res));
  }

  private tween(cfg: Phaser.Types.Tweens.TweenBuilderConfig) {
    return new Promise<void>((res) => this.tweens.add({ ...cfg, onComplete: () => res() }));
  }

  // ───────────────────────── Sun 道具

  private clearHintMarks() {
    for (const off of this.hintMarks) off();
    this.hintMarks = [];
  }

  private async buyHint() {
    if (this.busy || this.ended) return;
    this.setSelected(-1);
    const step = this.board.hint();
    if (!step) {
      toast(this, t('rang.noHint'), 2200);
      return;
    }
    this.busy = true;
    const r = await spend('hint', this.levelId);
    this.busy = false;
    if (r !== 'ok') {
      if (r === 'error') toast(this, spendError());
      return;
    }
    Sfx.play('sun_spend');
    const [from, to] = step;
    const a = this.tubes[from]!;
    const b = this.tubes[to]!;
    const arrow = (tv: TubeView, up: boolean) => {
      const img = this.add
        .image(tv.x, tv.y - 210 * this.k, 'fx-arrow')
        .setAngle(up ? 0 : 180)
        .setScale(0.5)
        .setDepth(40);
      this.tweens.add({
        targets: img,
        y: img.y - 18,
        duration: 420,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
      this.hintMarks.push(() => img.destroy());
    };
    arrow(a, true);
    arrow(b, false);
    a.glow.setVisible(true);
    b.glow.setVisible(true);
    this.hintMarks.push(() => {
      a.glow.setVisible(false);
      b.glow.setVisible(false);
    });
  }

  private async buyTube() {
    if (this.busy || this.ended || this.board.extraTubes >= MAX_EXTRA_TUBES) return;
    this.busy = true;
    const r = await spend('extra_moves', this.levelId);
    this.busy = false;
    if (r !== 'ok') {
      if (r === 'error') toast(this, spendError());
      return;
    }
    this.clearHintMarks();
    this.setSelected(-1);
    Sfx.play('sun_spend');
    this.board.addTube();
    this.layout();
    const tv = this.tubes[this.tubes.length - 1]!;
    tv.box.setScale(0);
    this.tweens.add({ targets: tv.box, scale: this.k, duration: 320, ease: 'Back.Out' });
    if (this.board.extraTubes >= MAX_EXTRA_TUBES) this.chips[1]?.setEnabled(false);
  }

  private async buySkip() {
    if (this.busy || this.ended) return;
    if (!canSkip(this.levelId, (n) => loadProgress().stars[n])) {
      toast(this, t('spend.skipNeedStar'));
      return;
    }
    this.busy = true;
    const r = await spend('skip_level', this.levelId);
    this.busy = false;
    if (r !== 'ok') {
      if (r === 'error') toast(this, spendError());
      return;
    }
    Sfx.play('sun_spend');
    this.ended = true;
    recordWin(this.levelId, 0); // 跳过的关没有星，下一关就不能再跳
    SunSDK.reportProgress({ level: this.levelId, score: 0, cleared: clearedCount() });
    goto(this, this.levelId < LEVELS.length ? 'Game' : 'Menu', { level: this.levelId + 1 });
  }

  // ───────────────────────── 过关

  private async win() {
    this.ended = true;
    const { width: W, height: H } = this.scale;
    const stars = this.board.stars();
    const score = this.board.score();
    if (this.party) return this.nextRaceLevel(score);
    recordWin(this.levelId, stars);
    SunSDK.reportProgress({ level: this.levelId, score, cleared: clearedCount() });
    SunSDK.gameOver({ level: this.levelId, score, cleared: clearedCount(), won: true });
    await this.wait(300);
    Sfx.play('win');
    // 撒彩粉
    for (let n = 0; n < 6; n++) {
      this.time.delayedCall(n * 160, () => {
        const x = n % 2 ? W * 0.15 : W * 0.85;
        burst(
          this,
          x,
          H * 0.75,
          'rang',
          22,
          {
            tint: [COLOR[1 + ((n * 3) % 8)]!, COLOR[1 + ((n * 5 + 2) % 8)]!],
            angle: { min: n % 2 ? 280 : 200, max: n % 2 ? 340 : 260 },
            speed: { min: 400, max: 900 },
            scale: { start: 1.2, end: 0.3 },
            alpha: { start: 0.85, end: 0 },
            gravityY: 500,
            lifespan: 1300,
          },
          800,
          'puff',
        );
      });
    }
    const praise = ['a', 'b', 'c', 'd'][Math.floor(Math.random() * 4)]!;
    floatText(this, W / 2, H * 0.4, t(`rang.praise.${praise}`), {
      size: 76,
      color: '#E84A7F',
      hold: 900,
    });
    await this.wait(1400);

    dim(this, 0.5).setDepth(300);
    const panel = this.add.container(W / 2, H / 2).setDepth(301);
    panel.add(makePanel(this, 600, 640));
    panel.add(
      label(this, 0, -236, t('gameover.levelComplete'), {
        size: 54,
        color: '#1D2B53',
        maxWidth: 520,
      }),
    );
    panel.add(label(this, 0, 58, t('rang.moves'), { size: 28, color: '#5a6690', stroke: false }));
    panel.add(
      label(this, 0, 108, num(this.board.moves), { size: 80, color: '#E84A7F', stroke: false }),
    );
    const last = this.levelId >= LEVELS.length;
    panel.add(
      makeButton(
        this,
        0,
        214,
        last ? t('common.home') : t('common.next_level'),
        () => goto(this, last ? 'Menu' : 'Game', { level: this.levelId + 1 }),
        {
          width: 440,
          height: 110,
          icon: last ? 'btn_home' : 'btn_play',
        },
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
}
