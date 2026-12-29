import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, confetti, fadeIn, floatText, goto, hitStop } from '../../../_kit/src/fx';
import { comboBanner, comboEdge, impact, loseFx } from '../../../_kit/src/fx2';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { payEntry, sdkReady, spend, SunSDK, spendError, canGet } from '../../../_kit/src/sdk';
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
import { getParty, type PartyMsg } from '../../../_kit/src/party';
import { countdown } from '../../../_kit/src/partyui';
import { Game, SIZE, shapeSize, type Piece, type PlaceResult } from '../logic/blocks';
import { loadBest, saveBest } from '../store';
import { addBackground } from './art';
import { RaceHud, type RaceStart } from './race';

/** 每局最多复活几次、换几次（和 prices.json 的 limits.perRun 一致） */
const MAX_REVIVES = 2;
const MAX_REROLLS = 3;
const CELL = 80;
const BLOCK_SCALE = CELL / 96;
const TRAY_SCALE = 0.6;
/** 拖动时块浮在手指上方多少像素，不被手指挡住 */
const LIFT = 150;
const TINT = [0, 0xf2542d, 0xff9f1c, 0xffc93c, 0x5bba47, 0x1fa398, 0x3b82f6, 0xe84a7f];

interface Slot {
  x: number;
  y: number;
  view: Phaser.GameObjects.Container | null;
}

export class GameScene extends Phaser.Scene {
  private logic!: Game;
  private bx = 0;
  private by = 0;
  private edge?: ReturnType<typeof comboEdge>;
  private views: Array<Array<Phaser.GameObjects.Image | null>> = [];
  private slots: Slot[] = [];
  private ghosts: Phaser.GameObjects.Image[] = [];
  private beams: Phaser.GameObjects.Image[] = [];
  private dragging = -1;
  private target: { r: number; c: number } | null = null;
  private scoreText!: Phaser.GameObjects.Text;
  private shownScore = 0;
  private revives = 0;
  private rerolls = 0;
  private rerollChip?: ReturnType<typeof itemChip>;
  private ended = false;
  private busy = false;
  private openPause!: () => void;
  /** 好友限时比分（同一个种子，服务端按步校验） */
  private race: RaceHud | null = null;
  /** 已发给服务器的步数 */
  private sent = 0;
  private moves: number[][] = [];
  private seed = 0;
  private round = 0;

  constructor() {
    super('Game');
  }

  init(data: { party?: boolean } = {}) {
    this.race = data.party && getParty() ? new RaceHud(this) : null;
    this.sent = 0;
    this.moves = [];
    this.views = [];
    this.slots = [];
    this.ghosts = [];
    this.beams = [];
    this.dragging = -1;
    this.target = null;
    this.shownScore = 0;
    this.revives = 0;
    this.rerolls = 0;
    this.ended = false;
    this.busy = false;
  }

  create() {
    if (!this.race) payEntry(this);
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    addBackground(this, 'bg_rangoli');
    this.edge = comboEdge(this, 0);
    this.logic = new Game();

    if (this.race) {
      // 好友对战不能暂停（时间照走）：左上角是离开
      this.openPause = () => undefined;
      iconButton(this, 62, 62, 'btn_home', () => this.confirmLeave(), 76);
    } else {
      this.openPause = bindPause(this, { home: 'Menu', restart: () => this.scene.restart() });
      iconButton(this, 62, 62, 'btn_pause', () => this.openPause(), 76);
      sunPill(this, W - 236, 62);
      label(this, W / 2, 132, `${t('common.best')} ${num(loadBest())}`, {
        size: 28,
        color: '#FFC93C',
      });
    }
    // 分数
    this.scoreText = label(this, W / 2, 186, '0', {
      size: 76,
      color: '#FFFFFF',
      strokeThickness: 10,
    });

    // 棋盘：根据屏幕高度在 HUD 和托盘之间居中
    const trayH = 230;
    const top = 250;
    const room = H - top - trayH - (sdkReady() ? 30 : 10);
    this.bx = (W - CELL * SIZE) / 2;
    this.by = top + Math.max(0, (room - CELL * SIZE) / 2);
    this.add.image(W / 2, this.by + (CELL * SIZE) / 2 + 3, 'blocks', 'board');
    for (let r = 0; r < SIZE; r++) {
      this.views.push([]);
      for (let c = 0; c < SIZE; c++) {
        const { x, y } = this.cellXY(r, c);
        this.add.image(x, y, 'blocks', 'cell').setScale(BLOCK_SCALE);
        this.views[r]!.push(null);
      }
    }
    for (let i = 0; i < 9; i++) {
      this.ghosts.push(
        this.add
          .image(0, 0, 'blocks', 'block_1')
          .setScale(BLOCK_SCALE)
          .setAlpha(0.4)
          .setVisible(false)
          .setDepth(5),
      );
    }
    for (let i = 0; i < 6; i++) {
      this.beams.push(
        this.add
          .image(0, 0, 'blocks', 'beam')
          .setVisible(false)
          .setDepth(6)
          .setBlendMode(Phaser.BlendModes.ADD),
      );
    }

    // 托盘
    const trayY = this.by + CELL * SIZE + 30 + trayH / 2;
    for (let i = 0; i < 3; i++) {
      const x = W / 2 + (i - 1) * 222;
      this.add.image(x, trayY, 'blocks', 'tray');
      this.slots.push({ x, y: trayY, view: null });
      const zone = this.add.zone(x, trayY, 214, trayH).setInteractive({ useHandCursor: true });
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => this.startDrag(i, p));
    }
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.moveDrag(p));
    this.input.on('pointerup', () => this.endDrag());
    this.input.on('pointerupoutside', () => this.endDrag());

    if (sdkReady() && !this.race) {
      this.rerollChip = itemChip(
        this,
        W - 76,
        186,
        'reroll',
        undefined,
        () => void this.buyReroll(),
        84,
      );
    }
    if (this.race) this.startRace();
    else this.dealViews(true);
  }

  // ───────────────────────── 好友限时比分

  private startRace() {
    const race = this.race!;
    this.busy = true; // 倒计时结束前不能拖
    let started = false;
    const off = race.party.follow((m: PartyMsg) => {
      if (m.t === 'race:start') {
        if (started) {
          const mv = (m.moves as number[][] | null) ?? [];
          const same =
            m.round === this.round &&
            mv.length <= this.moves.length &&
            mv.every((x, i) => x.join() === this.moves[i]!.join());
          if (same) {
            // 断线重连：服务器记到哪一步，从下一步接着补发
            this.sent = mv.length;
            this.flush();
          } else this.scene.restart({ party: true }); // 房主点了“再来一局”
          return;
        }
        started = true;
        this.onRaceStart(m as unknown as RaceStart);
      } else if (m.t === 'race:score') race.onScore(m);
      else if (m.t === 'race:reject') this.resync(m.moves as number[][]);
      else if (m.t === 'race:end') {
        this.ended = true;
        this.busy = true;
        this.time.delayedCall(300, () => race.results(m));
      }
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
    this.events.on('race:timeup', () => {
      if (this.ended) return;
      this.dragging = -1;
      this.busy = true;
      Sfx.play('gameover', { volume: 0.5 });
      race.waiting(t('party.timeUp'));
    });
  }

  private onRaceStart(st: RaceStart) {
    const race = this.race!;
    this.seed = st.seed;
    this.round = st.round;
    this.logic = new Game(st.seed);
    race.build(st);
    if (st.moves?.length) {
      // 重连：按服务器记下的步重放，还原棋盘
      this.resync(st.moves);
      this.busy = false;
      if (this.logic.over) this.onStuck();
      return;
    }
    this.dealViews(true);
    countdown(this, st.startIn, () => {
      this.busy = false;
    });
  }

  /** 按服务器的步数重建棋盘（重连、或本地和服务器对不上时） */
  private resync(moves: number[][]) {
    const g = new Game(this.seed);
    for (const [slot, r, c] of moves) g.place(slot!, r!, c!);
    this.logic = g;
    this.moves = moves.map((m) => m.slice());
    this.sent = moves.length;
    this.eachBlock((img) => img.destroy());
    for (let r = 0; r < SIZE; r++)
      for (let c = 0; c < SIZE; c++) {
        const col = g.grid[r]![c]!;
        if (!col) {
          this.views[r]![c] = null;
          continue;
        }
        const { x, y } = this.cellXY(r, c);
        this.views[r]![c] = this.add.image(x, y, 'blocks', `block_${col}`).setScale(BLOCK_SCALE);
      }
    this.shownScore = g.score;
    this.scoreText.setText(num(g.score));
    this.dealViews();
  }

  private sendMove(slot: number, r: number, c: number) {
    const mv = [slot, r, c];
    this.moves.push(mv);
    this.flush();
  }

  /** 把还没发出去的步按顺序发给服务器（断线重连后补发） */
  private flush() {
    const party = this.race?.party;
    if (!party) return;
    while (this.sent < this.moves.length) {
      if (!party.send({ t: 'place', n: this.sent, mv: this.moves[this.sent] })) return;
      this.sent++;
    }
  }

  private confirmLeave() {
    const { width: W, height: H } = this.scale;
    const shade = dim(this, 0.55).setDepth(400);
    const panel = this.add.container(W / 2, H / 2).setDepth(401);
    panel.add(makePanel(this, 560, 360));
    panel.add(
      label(this, 0, -90, t('party.leaveAsk'), {
        size: 38,
        color: '#1D2B53',
        stroke: false,
        wrap: 480,
      }),
    );
    panel.add(
      makeButton(
        this,
        -130,
        80,
        t('party.leave'),
        () => {
          this.race?.party.leave();
          goto(this, 'Menu');
        },
        { width: 230, height: 88, style: 'plain' },
      ),
    );
    panel.add(
      makeButton(
        this,
        130,
        80,
        t('common.back'),
        () => {
          shade.destroy();
          panel.destroy();
        },
        { width: 230, height: 88 },
      ),
    );
    popIn(this, panel);
  }

  private cellXY(r: number, c: number) {
    return { x: this.bx + c * CELL + CELL / 2, y: this.by + r * CELL + CELL / 2 };
  }

  // ───────────────────────── 托盘里的块

  private makePiece(p: Piece) {
    const { w, h } = shapeSize(p.shape);
    const c = this.add.container(0, 0);
    for (const [r, cc] of p.shape.cells) {
      c.add(
        this.add
          .image((cc - (w - 1) / 2) * CELL, (r - (h - 1) / 2) * CELL, 'blocks', `block_${p.color}`)
          .setScale(BLOCK_SCALE),
      );
    }
    return c;
  }

  private dealViews(first = false) {
    this.slots.forEach((s, i) => {
      s.view?.destroy();
      s.view = null;
      const p = this.logic.tray[i];
      if (!p) return;
      const v = this.makePiece(p).setPosition(s.x, s.y).setDepth(10);
      v.setScale(0);
      this.tweens.add({
        targets: v,
        scale: TRAY_SCALE,
        duration: 320,
        delay: (first ? 300 : 0) + i * 80,
        ease: 'Back.Out',
      });
      s.view = v;
    });
    this.markUnplayable();
  }

  /** 放不下的块变暗，一眼看出该放哪块 */
  private markUnplayable() {
    this.slots.forEach((s, i) => {
      const p = this.logic.tray[i];
      if (!s.view || !p) return;
      s.view.setAlpha(this.logic.fits(p.shape) ? 1 : 0.4);
    });
  }

  // ───────────────────────── 拖放

  private startDrag(i: number, p: Phaser.Input.Pointer) {
    if (this.ended || this.busy || this.dragging >= 0) return;
    const s = this.slots[i]!;
    if (!s.view || !this.logic.tray[i]) return;
    this.dragging = i;
    Sfx.play('pick', { volume: 0.5 });
    this.tweens.killTweensOf(s.view);
    s.view.setDepth(50);
    this.tweens.add({ targets: s.view, scale: 1, duration: 120, ease: 'Quad.Out' });
    this.moveDrag(p);
  }

  private moveDrag(p: Phaser.Input.Pointer) {
    if (this.dragging < 0) return;
    const s = this.slots[this.dragging]!;
    const piece = this.logic.tray[this.dragging]!;
    const x = p.x;
    const y = p.y - LIFT;
    s.view!.setPosition(x, y);
    const { w, h } = shapeSize(piece.shape);
    const c = Math.round((x - (w * CELL) / 2 - this.bx) / CELL);
    const r = Math.round((y - (h * CELL) / 2 - this.by) / CELL);
    const prev = this.logic.previewClears(piece.shape, r, c);
    this.target = prev ? { r, c } : null;
    this.showPreview(piece, r, c, prev);
  }

  private showPreview(
    piece: Piece,
    r: number,
    c: number,
    prev: { rows: number[]; cols: number[] } | null,
  ) {
    this.ghosts.forEach((g) => g.setVisible(false));
    this.beams.forEach((b) => b.setVisible(false));
    this.eachBlock((img) => img.clearTint());
    if (!prev) return;
    piece.shape.cells.forEach(([dr, dc], k) => {
      const { x, y } = this.cellXY(r + dr, c + dc);
      this.ghosts[k]!.setPosition(x, y).setFrame(`block_${piece.color}`).setVisible(true);
    });
    // 会被消掉的行列：亮一道光，并把上面的块染成正在拖的颜色
    let n = 0;
    const span = CELL * SIZE;
    for (const rr of prev.rows) {
      const { y } = this.cellXY(rr, 0);
      this.beams[n++]
        ?.setPosition(this.bx + span / 2, y)
        .setDisplaySize(span, CELL * 1.1)
        .setAngle(0)
        .setVisible(true);
      for (let cc = 0; cc < SIZE; cc++) this.views[rr]![cc]?.setTint(TINT[piece.color]!);
    }
    for (const cc of prev.cols) {
      const { x } = this.cellXY(0, cc);
      this.beams[n++]
        ?.setPosition(x, this.by + span / 2)
        .setDisplaySize(span, CELL * 1.1)
        .setAngle(90)
        .setVisible(true);
      for (let rr = 0; rr < SIZE; rr++) this.views[rr]![cc]?.setTint(TINT[piece.color]!);
    }
  }

  private eachBlock(fn: (img: Phaser.GameObjects.Image) => void) {
    for (const row of this.views) for (const img of row) if (img) fn(img);
  }

  private endDrag() {
    if (this.dragging < 0) return;
    const i = this.dragging;
    this.dragging = -1;
    const s = this.slots[i]!;
    this.showPreview(this.logic.tray[i]!, 0, 0, null);
    const target = this.target;
    this.target = null;
    if (!target) {
      // 放不下：弹回托盘
      s.view!.setDepth(10);
      this.tweens.add({
        targets: s.view,
        x: s.x,
        y: s.y,
        scale: TRAY_SCALE,
        duration: 200,
        ease: 'Back.Out',
      });
      return;
    }
    const piece = this.logic.tray[i]!;
    const res = this.logic.place(i, target.r, target.c)!;
    if (this.race) this.sendMove(i, target.r, target.c);
    s.view!.destroy();
    s.view = null;
    this.onPlaced(piece, target, res);
  }

  private onPlaced(piece: Piece, at: { r: number; c: number }, res: PlaceResult) {
    Sfx.play('place', { rate: 0.95 + Math.random() * 0.1 });
    vibrate(12);
    for (const [dr, dc] of piece.shape.cells) {
      const r = at.r + dr;
      const c = at.c + dc;
      const { x, y } = this.cellXY(r, c);
      const img = this.add
        .image(x, y, 'blocks', `block_${piece.color}`)
        .setScale(BLOCK_SCALE * 1.15);
      this.tweens.add({ targets: img, scale: BLOCK_SCALE, duration: 160, ease: 'Back.Out' });
      this.views[r]![c] = img;
    }

    const lines = res.rows.length + res.cols.length;
    if (lines) this.playClear(piece, at, res);
    this.bumpScore(res.gained, at);

    // 三块都放完会自动发新的一批
    if (this.slots.every((s) => !s.view)) this.dealViews();
    else this.markUnplayable();

    if (this.logic.over) {
      this.busy = true;
      this.time.delayedCall(lines ? 700 : 400, () => this.onStuck());
    }
  }

  private playClear(piece: Piece, at: { r: number; c: number }, res: PlaceResult) {
    const lines = res.rows.length + res.cols.length;
    const { w, h } = shapeSize(piece.shape);
    const cr = at.r + (h - 1) / 2;
    const cc = at.c + (w - 1) / 2;
    Sfx.play(res.combo >= 2 ? 'combo' : 'clear', { rate: 1 + Math.min(0.3, (lines - 1) * 0.08) });
    if (lines >= 2) {
      hitStop(this, 70);
    }
    // 光带扫过
    const span = CELL * SIZE;
    const sweep = (x: number, y: number, angle: number) => {
      const b = this.add
        .image(x, y, 'blocks', 'beam')
        .setDisplaySize(span, CELL * 1.4)
        .setAngle(angle)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(20);
      this.tweens.add({
        targets: b,
        scaleY: 0,
        alpha: 0,
        duration: 420,
        ease: 'Cubic.In',
        onComplete: () => b.destroy(),
      });
    };
    for (const r of res.rows) sweep(this.bx + span / 2, this.cellXY(r, 0).y, 0);
    for (const c of res.cols) sweep(this.cellXY(0, c).x, this.by + span / 2, 90);

    for (const [r, c] of res.cleared) {
      const img = this.views[r]![c];
      this.views[r]![c] = null;
      if (!img) continue;
      const d = Math.hypot(r - cr, c - cc);
      const color = img.frame.name.split('_')[1]!;
      this.tweens.add({
        targets: img,
        scale: BLOCK_SCALE * 1.25,
        duration: 90,
        delay: d * 28,
        yoyo: true,
        onComplete: () => {
          burst(this, img.x, img.y, 'fx-star', 5, {
            tint: [TINT[Number(color)]!, 0xfff4dc],
            speed: { min: 80, max: 260 },
            scale: { start: 0.6, end: 0 },
            lifespan: 480,
          });
          this.tweens.add({
            targets: img,
            scale: 0,
            angle: Phaser.Math.Between(-40, 40),
            alpha: 0,
            duration: 160,
            onComplete: () => img.destroy(),
          });
        },
      });
    }
    const { x, y } = this.cellXY(cr, cc);
    impact(this, x, y, { color: 0xffe14d, power: Math.min(2, 0.7 + lines * 0.35), depth: 25 });
    this.edge?.update(res.combo >= 2 ? res.combo : 0);
    if (res.perfect) {
      Sfx.play('perfect');
      floatText(this, this.scale.width / 2, this.by + span / 2, t('blocks.perfect'), {
        size: 84,
        color: '#FFC93C',
        hold: 900,
      });
      confetti(this, 90);
    } else if (res.combo >= 2) {
      comboBanner(this, res.combo, { y: this.by - 46, label: t('match3.combo') });
    } else if (lines >= 2) {
      const word = lines >= 4 ? 'd' : lines === 3 ? 'c' : 'b';
      floatText(this, x, y - 40, t(`blocks.praise.${word}`), {
        size: 56,
        color: '#FFC93C',
        hold: 500,
      });
    }
  }

  private bumpScore(gained: number, at: { r: number; c: number }) {
    const target = this.logic.score;
    if (gained >= 10) {
      const { x, y } = this.cellXY(at.r, at.c);
      floatText(this, x + CELL / 2, y, `+${num(gained)}`, { size: 40, color: '#FFFFFF', rise: 70 });
    }
    this.tweens.addCounter({
      from: this.shownScore,
      to: target,
      duration: 380,
      onUpdate: (tw) => this.scoreText.setText(num(tw.getValue() ?? target)),
    });
    this.shownScore = target;
    if (gained >= 10)
      this.tweens.add({ targets: this.scoreText, scale: 1.15, duration: 100, yoyo: true });
  }

  // ───────────────────────── Sun 道具

  private async buyReroll() {
    if (this.ended || this.busy || this.dragging >= 0 || this.rerolls >= MAX_REROLLS) return;
    this.busy = true;
    const r = await spend('reroll');
    this.busy = false;
    if (r !== 'ok') {
      if (r === 'error') toast(this, spendError());
      return;
    }
    this.rerolls++;
    if (this.rerolls >= MAX_REROLLS) this.rerollChip?.setEnabled(false);
    Sfx.play('sun_spend');
    this.logic.reroll();
    this.slots.forEach((s) => {
      if (!s.view) return;
      burst(this, s.x, s.y, 'fx-star', 10, { tint: [0xffc93c, 0xfff4dc] });
    });
    this.dealViews();
  }

  private onStuck() {
    if (this.ended) return;
    if (this.race) {
      // 好友比分：棋盘满了就定分，等其他人打完
      this.busy = true;
      Sfx.play('gameover', { volume: 0.6 });
      this.eachBlock((img) => this.tweens.add({ targets: img, alpha: 0.55, duration: 300 }));
      this.race.waiting(t('blocks.noSpace'));
      return;
    }
    this.ended = true;
    Sfx.play('gameover', { volume: 0.6 });
    // 棋盘上剩下的块变灰
    this.eachBlock((img) => this.tweens.add({ targets: img, alpha: 0.55, duration: 300 }));
    const fx = loseFx(this, { ms: 600 });
    this.time.delayedCall(760, () => {
      fx.restore(220);
      if (canGet('revive') && this.revives < MAX_REVIVES) this.showRevive();
      else this.showResult();
    });
  }

  private showRevive() {
    const { width: W, height: H } = this.scale;
    const shade = dim(this, 0.55).setDepth(300);
    const panel = this.add.container(W / 2, H / 2).setDepth(301);
    panel.add(makePanel(this, 600, 560));
    panel.add(
      label(this, 0, -200, t('blocks.noSpace'), { size: 54, color: '#1D2B53', maxWidth: 520 }),
    );
    panel.add(
      label(this, 0, -120, t('blocks.reviveBody'), {
        size: 28,
        color: '#5a6690',
        stroke: false,
        wrap: 500,
      }),
    );
    panel.add(
      label(this, 0, -40, num(this.logic.score), { size: 72, color: '#F2542D', stroke: false }),
    );
    let busy = false;
    const level = this.revives + 1;
    const btn = spendButton(
      this,
      0,
      80,
      'revive',
      level,
      () => {
        if (busy) return;
        busy = true;
        void spend('revive', level).then((r) => {
          busy = false;
          if (r === 'ok') {
            shade.destroy();
            panel.destroy();
            this.doRevive();
          } else if (r === 'error') toast(this, spendError());
        });
      },
      { width: 480, height: 110 },
    );
    panel.add(btn);
    this.tweens.add({
      targets: btn,
      scale: 1.04,
      duration: 500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    panel.add(
      makeButton(
        this,
        0,
        200,
        t('common.give_up'),
        () => {
          shade.destroy();
          panel.destroy();
          this.showResult();
        },
        { width: 360, height: 88, style: 'plain' },
      ),
    );
    popIn(this, panel);
  }

  private doRevive() {
    this.revives++;
    this.ended = false;
    this.busy = false;
    Sfx.play('sun_spend');
    const cleared = this.logic.revive();
    this.eachBlock((img) => img.setAlpha(1));
    for (const [r, c] of cleared) {
      const img = this.views[r]![c];
      this.views[r]![c] = null;
      if (!img) continue;
      burst(this, img.x, img.y, 'fx-spark', 6, { tint: [0xffc93c, 0xfff4dc] });
      this.tweens.add({
        targets: img,
        scale: 0,
        alpha: 0,
        duration: 260,
        delay: Math.random() * 150,
        onComplete: () => img.destroy(),
      });
    }
    floatText(this, this.scale.width / 2, this.by + (CELL * SIZE) / 2, t('common.revived'), {
      size: 72,
      color: '#5BBA47',
    });
    this.dealViews();
  }

  private showResult() {
    const { width: W, height: H } = this.scale;
    const score = this.logic.score;
    const isBest = saveBest(score);
    SunSDK.reportProgress({ level: this.revives + 1, score });
    SunSDK.gameOver({ level: this.revives + 1, score });
    if (isBest && score > 0) confetti(this, 100);
    dim(this, 0.55).setDepth(300);
    const panel = this.add.container(W / 2, H / 2).setDepth(301);
    panel.add(makePanel(this, 600, 600));
    panel.add(
      label(this, 0, -220, t('common.game_over'), { size: 56, color: '#1D2B53', maxWidth: 520 }),
    );
    panel.add(
      label(this, 0, -120, t('common.score'), { size: 30, color: '#5a6690', stroke: false }),
    );
    panel.add(label(this, 0, -50, num(score), { size: 96, color: '#F2542D', stroke: false }));
    panel.add(
      label(
        this,
        0,
        40,
        isBest && score > 0 ? t('common.new_best') : `${t('common.best')}: ${num(loadBest())}`,
        {
          size: 34,
          color: isBest ? '#5BBA47' : '#5a6690',
          stroke: false,
        },
      ),
    );
    panel.add(
      label(this, 0, 92, t('blocks.lines', { n: this.logic.linesCleared }), {
        size: 28,
        color: '#5a6690',
        stroke: false,
      }),
    );
    panel.add(
      makeButton(this, 0, 190, t('common.playAgain'), () => goto(this, 'Game'), {
        width: 440,
        height: 110,
        icon: 'btn_retry',
      }),
    );
    panel.add(cornerButton(this, 'left', 600, -300, 'btn_home', () => goto(this, 'Menu')));
    popIn(this, panel);
  }
}
