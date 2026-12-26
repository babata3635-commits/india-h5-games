import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, fadeIn, floatText } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { adsOn, canGet, payEntry, sdkReady, spend, spendError } from '../../../_kit/src/sdk';
import { loadProgress, showResult, showRevive } from '../../../_kit/src/stageui';
import { fmtBig, mixSeed } from '../../../_kit/src/td';
import { addBackground, mergeFx } from '../../../_kit/src/tdui';
import { iconButton, itemChip, label, sunPill, toast } from '../../../_kit/src/ui';
import {
  ICE,
  Jod,
  MAX_TIER,
  STONE,
  WILD,
  type Dir,
  type Goal,
  type MoveResult,
} from '../logic/board';
import { ENDLESS_SIZE, makeStage, stageSeed, tune } from '../logic/stage';
import { startRace, type RaceCtl } from '../../../_kit/src/race';
import { DEF } from '../def';

const MAX_REVIVES = 2;
const MAX_BOXES = 3;
/** 看广告换道具：前 10 关难度不动，之后步数富余乘这个数 */
const AD_EASY_STAGES = 10;
const AD_PAD = 0.6;
const BOX_MOVES = 5;
const SLIDE_MS = 110;

interface GoalView {
  goal: Goal;
  text: Phaser.GameObjects.Text;
  icon: Phaser.GameObjects.Image;
  tick: Phaser.GameObjects.Image;
  done: boolean;
}

/** Laddu Jod 对局：滑动棋盘、合成动画、目标和步数、Sun 道具。 */
export class GameScene extends Phaser.Scene {
  private g!: Jod;
  private stageN = 1;
  private endless = false;
  private attempt = 1;
  private tiles: (Phaser.GameObjects.Image | null)[] = [];
  private blocks: (Phaser.GameObjects.Image | null)[] = [];
  private cell = 150;
  private bx = 0;
  private by = 0;
  private gap = 10;
  private animating = 0;
  private queued: Dir | null = null;
  private ended = false;
  private revives = 0;
  private boxes = 0;
  private movesText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private goalViews: GoalView[] = [];
  private boxChip?: ReturnType<typeof itemChip>;
  private seen = new Set<number>();
  private down: { x: number; y: number } | null = null;

  /** 好友限时比分：大家打同一个种子的无尽模式 */
  private party = false;
  private race: RaceCtl | null = null;

  constructor() {
    super('Game');
  }

  init(data: { stage?: number; endless?: boolean; party?: boolean }) {
    this.party = !!data.party;
    this.race = null;
    this.endless = !!data.endless || this.party;
    this.stageN = Math.max(1, Math.floor(data.stage ?? 1));
    // 同一关每次重来换一副新甜点（可复现）
    const k = `jod:try:${this.endless ? 'e' : this.stageN}`;
    this.attempt = (Number(sessionStorage.getItem(k)) || 0) + 1;
    sessionStorage.setItem(k, String(this.attempt));
    this.tiles = [];
    this.blocks = [];
    this.goalViews = [];
    this.ended = false;
    this.revives = 0;
    this.boxes = 0;
    this.animating = 0;
    this.queued = null;
    this.seen = new Set();
  }

  create() {
    if (!this.party) payEntry(this, { level: this.stageN });
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    addBackground(this, DEF.bg).setY(Math.min(0, (H - 1280 * (W / 720)) / 2));
    if (this.party) this.race = startRace(this, { onStop: () => (this.ended = true) });
    this.g = this.endless
      ? new Jod(
          null,
          this.race
            ? mixSeed(this.race.seed & 0xffffff, 1)
            : mixSeed(Date.now() & 0xffffff, this.attempt),
          ENDLESS_SIZE,
        )
      : new Jod(this.makeStage(), stageSeed(this.stageN, this.attempt));
    for (const v of this.g.cells) if (v > 0) this.seen.add(v);

    // 棋盘：居中偏下，下面留道具栏
    const n = this.g.size;
    this.gap = n === 5 ? 8 : 10;
    const boardW = W - 60;
    this.cell = (boardW - this.gap * (n + 1)) / n;
    // 目标板下沿约 280，底栏留 190：棋盘放在中间
    const top = 300 + Math.max(0, (H - 300 - 190 - boardW) / 2);
    this.bx = (W - boardW) / 2;
    this.by = top;
    const bg = this.add.graphics();
    bg.fillStyle(0x1d2b53, 0.35).fillRoundedRect(
      this.bx - 4,
      this.by + 6,
      boardW + 8,
      boardW + 8,
      34,
    );
    bg.fillStyle(0x8a4f28, 1).fillRoundedRect(this.bx - 4, this.by - 4, boardW + 8, boardW + 8, 34);
    bg.lineStyle(6, 0x1d2b53, 1).strokeRoundedRect(
      this.bx - 4,
      this.by - 4,
      boardW + 8,
      boardW + 8,
      34,
    );
    bg.fillStyle(0x6b3a1c, 1).fillRoundedRect(this.bx + 4, this.by + 4, boardW - 8, boardW - 8, 26);
    const k = this.cell / 150;
    for (let i = 0; i < n * n; i++) {
      const p = this.xy(i);
      this.add.image(p.x, p.y, DEF.atlas, 'cell').setScale(k).setAlpha(0.9);
    }
    for (let i = 0; i < n * n; i++) {
      this.tiles.push(null);
      this.blocks.push(null);
      this.draw(i, false);
    }

    this.buildHud();
    this.bindInput();

    if (this.stageN === 1 && !this.endless)
      this.time.delayedCall(600, () => toast(this, t('jod.tutorial'), 4200));
    else if (
      !this.endless &&
      this.g.stage!.ice.length &&
      !loadProgress('jod').stars[this.stageN - 1]
    )
      this.time.delayedCall(600, () => toast(this, t('jod.iceHint'), 3200));
  }

  // ───────────────────────── 布局

  private xy(i: number) {
    const n = this.g.size;
    const r = Math.floor(i / n);
    const c = i % n;
    return {
      x: this.bx + this.gap + c * (this.cell + this.gap) + this.cell / 2,
      y: this.by + this.gap + r * (this.cell + this.gap) + this.cell / 2,
    };
  }

  private frameOf(v: number) {
    return v === WILD ? 't_wild' : `t_${v}`;
  }

  /** 按逻辑里的格子值（重）画第 i 格。 */
  private draw(i: number, pop: boolean) {
    const v = this.g.cells[i]!;
    const p = this.xy(i);
    const k = this.cell / 150;
    this.tiles[i]?.destroy();
    this.tiles[i] = null;
    if (v === STONE || v === ICE) {
      if (!this.blocks[i])
        this.blocks[i] = this.add
          .image(p.x, p.y, DEF.atlas, v === STONE ? 'stone' : 'ice')
          .setScale(k)
          .setDepth(5);
      return;
    }
    this.blocks[i]?.destroy();
    this.blocks[i] = null;
    if (v === 0) return;
    const img = this.add
      .image(p.x, p.y, DEF.atlas, this.frameOf(v))
      .setScale(pop ? 0 : k)
      .setDepth(10);
    if (pop) this.tweens.add({ targets: img, scale: k, duration: 160, ease: 'Back.Out' });
    this.tiles[i] = img;
  }

  private buildHud() {
    const { width: W } = this.scale;
    // 好友比分：顶部一行给比分条，不能暂停、不用 Sun 道具
    if (!this.race) {
      const open = bindPause(this, {
        home: 'Menu',
        restart: () =>
          this.scene.restart(this.endless ? { endless: true } : { stage: this.stageN }),
      });
      iconButton(this, 56, 58, 'btn_pause', open, 72);
      sunPill(this, W - 236, 58);
      label(
        this,
        110,
        58,
        this.endless ? t('td.endless') : t('td.stage', { n: num(this.stageN) }),
        { size: 32, color: '#FFF4DC' },
      ).setOrigin(0, 0.5);
    }

    // 目标板
    const py = 200;
    const panel = this.add.graphics();
    panel.fillStyle(0x1d2b53, 0.35).fillRoundedRect(24, py - 62, W - 48, 132, 28);
    panel.fillStyle(0xfff4dc, 1).fillRoundedRect(24, py - 68, W - 48, 132, 28);
    panel.lineStyle(5, 0x1d2b53, 1).strokeRoundedRect(24, py - 68, W - 48, 132, 28);
    // 左边：步数 / 无尽是分数
    panel.fillStyle(0xe84a7f, 1).fillRoundedRect(40, py - 54, 150, 104, 22);
    label(this, 115, py - 30, this.endless ? t('common.score') : t('jod.moves'), {
      size: 24,
      color: '#FFF4DC',
    });
    this.movesText = label(this, 115, py + 14, '', { size: 50, color: '#FFFFFF' });
    this.scoreText = label(this, W - 40, this.by - 26, '', {
      size: 28,
      color: '#FFF4DC',
    }).setOrigin(1, 0.5);

    if (this.endless) {
      label(this, (W + 190) / 2, py - 2, t('jod.endlessGoal'), {
        size: 30,
        color: '#1D2B53',
        stroke: false,
        wrap: W - 260,
      });
    } else {
      const goals = this.g.stage!.goals;
      const slot = (W - 220) / goals.length;
      goals.forEach((goal, gi) => {
        const x = 210 + slot * (gi + 0.5);
        const icon = this.add
          .image(x - 34, py - 2, DEF.atlas, goal.kind === 'ice' ? 'ice' : `t_${goal.tier}`)
          .setScale(0.56);
        const text = label(this, x + 30, py - 2, '', {
          size: 38,
          color: '#1D2B53',
          stroke: false,
        }).setOrigin(0, 0.5);
        const tick = this.add
          .image(x - 6, py + 24, 'ui', 'star')
          .setScale(0)
          .setDepth(20);
        this.goalViews.push({ goal, text, icon, tick, done: false });
      });
    }

    // 底栏：补给盒
    const { height: H } = this.scale;
    const boardBottom = this.by + this.cell * this.g.size + this.gap * (this.g.size + 1);
    const barY = Math.min(H - 90, boardBottom + (H - boardBottom) / 2);
    if (sdkReady() && !this.endless) {
      this.boxChip = itemChip(
        this,
        W / 2,
        barY - 16,
        'extra_moves',
        undefined,
        () => void this.buyBox(),
        88,
      );
    }
    label(this, 40, barY, t('jod.swipe'), { size: 24, color: '#FFF4DC' })
      .setOrigin(0, 0.5)
      .setAlpha(0.8);
    this.refreshHud();
  }

  private refreshHud() {
    this.movesText.setText(
      this.endless ? fmtBig(this.g.score) : String(Math.max(0, this.g.movesLeft)),
    );
    if (this.endless) this.movesText.setFontSize(this.g.score >= 10000 ? 34 : 44);
    else this.movesText.setColor(this.g.movesLeft <= 5 ? '#FFE14D' : '#FFFFFF');
    this.race?.report(this.g.score);
    this.scoreText.setText(
      this.endless && !this.race
        ? `${t('common.best')}: ${fmtBig(Math.max(loadProgress('jod').best, this.g.score))}`
        : `${t('common.score')}: ${fmtBig(this.g.score)}`,
    );
    for (const v of this.goalViews) {
      const p = this.g.goalProgress(v.goal);
      v.text.setText(`${num(p.have)}/${num(p.need)}`);
      if (!v.done && p.have >= p.need) {
        v.done = true;
        v.text.setColor('#5BBA47');
        this.tweens.add({ targets: v.tick, scale: 0.34, duration: 300, ease: 'Back.Out' });
        this.tweens.add({ targets: v.icon, scale: 0.7, duration: 150, yoyo: true });
        Sfx.play('goal');
      }
    }
    this.boxChip?.setEnabled(this.boxes < MAX_BOXES && !this.ended);
  }

  // ───────────────────────── 输入

  private bindInput() {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => (this.down = { x: p.x, y: p.y }));
    const finish = (p: Phaser.Input.Pointer) => {
      if (!this.down) return;
      const dx = p.x - this.down.x;
      const dy = p.y - this.down.y;
      this.down = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 28) return;
      this.request(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 0 : 1) : dy < 0 ? 2 : 3);
    };
    this.input.on('pointerup', finish);
    // 滑得够远就不等抬手
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.down && p.isDown && Math.hypot(p.x - this.down.x, p.y - this.down.y) > 70) finish(p);
    });
    const keys: Record<string, Dir> = { LEFT: 0, RIGHT: 1, UP: 2, DOWN: 3, A: 0, D: 1, W: 2, S: 3 };
    for (const [name, d] of Object.entries(keys))
      this.input.keyboard?.on(`keydown-${name}`, () => this.request(d));
  }

  private request(d: Dir) {
    if (this.ended) return;
    if (this.animating > 0) {
      this.queued = d;
      return;
    }
    this.doMove(d);
  }

  // ───────────────────────── 走一步

  private doMove(d: Dir) {
    const before = this.g.best;
    const r = this.g.move(d);
    if (!r.moved) {
      const off = [
        [-8, 0],
        [8, 0],
        [0, -8],
        [0, 8],
      ][d]!;
      for (const img of this.tiles)
        if (img)
          this.tweens.add({
            targets: img,
            x: img.x + off[0]!,
            y: img.y + off[1]!,
            duration: 60,
            yoyo: true,
          });
      return;
    }
    Sfx.play('slide', { rate: 0.9 + Math.random() * 0.2 });
    this.animate(r, before);
  }

  private animate(r: MoveResult, before: number) {
    this.animating++;
    const old = this.tiles.slice();
    const next: (Phaser.GameObjects.Image | null)[] = old.slice();
    for (const s of r.slides) {
      const img = old[s.from];
      if (!img) continue;
      const to = this.xy(s.to);
      next[s.from] = null;
      if (s.merged) {
        this.tweens.add({
          targets: img,
          x: to.x,
          y: to.y,
          duration: SLIDE_MS,
          ease: 'Quad.Out',
          onComplete: () => img.destroy(),
        });
      } else {
        next[s.to] = img;
        this.tweens.add({ targets: img, x: to.x, y: to.y, duration: SLIDE_MS, ease: 'Quad.Out' });
      }
    }
    this.tiles = next;
    this.time.delayedCall(SLIDE_MS, () => {
      // 合成：换成高一级的甜点，按等级给特效
      for (const m of r.merges) {
        this.tiles[m.at]?.destroy();
        this.tiles[m.at] = null;
        this.draw(m.at, false);
        const img = this.tiles[m.at];
        const k = this.cell / 150;
        if (img) {
          img.setScale(k * 0.7);
          this.tweens.add({
            targets: img,
            scale: k * 1.18,
            duration: 110,
            yoyo: true,
            ease: 'Quad.Out',
            onComplete: () => img.setScale(k),
          });
        }
        const p = this.xy(m.at);
        const fresh = !this.seen.has(m.tier);
        this.seen.add(m.tier);
        if (m.tier >= 6 || fresh) {
          mergeFx(
            this,
            p.x,
            p.y,
            m.tier,
            MAX_TIER,
            fresh && m.tier >= 3 ? t(`jod.sweet.${m.tier}`) : undefined,
          );
          if (m.tier >= 9) vibrate(30);
        } else {
          Sfx.play('merge', { rate: 0.85 + m.tier * 0.06 });
          burst(
            this,
            p.x,
            p.y,
            'fx-star',
            6,
            { tint: [0xffc93c, 0xfff4dc], speed: { min: 80, max: 220 } },
            350,
          );
        }
        floatText(this, p.x, p.y - 30, `+${fmtBig(2 ** m.tier * 5)}`, {
          size: 30,
          color: '#FFF4DC',
        });
      }
      if (r.merges.some((m) => m.tier === MAX_TIER)) this.cameras.main.shake(300, 0.008);
      for (const at of r.iceBroken) {
        const p = this.xy(at);
        Sfx.play('ice');
        const crack = this.add
          .image(p.x, p.y, DEF.atlas, 'ice_crack')
          .setScale(this.cell / 150)
          .setDepth(30);
        this.tweens.add({
          targets: crack,
          alpha: 0,
          duration: 300,
          onComplete: () => crack.destroy(),
        });
        burst(
          this,
          p.x,
          p.y,
          DEF.atlas,
          10,
          { speed: { min: 160, max: 420 }, rotate: { min: 0, max: 360 } },
          500,
          'shard',
        );
        this.blocks[at]?.destroy();
        this.blocks[at] = null;
      }
      if (r.spawn) {
        if (r.spawn.tier === WILD) Sfx.play('wild');
        else Sfx.play('spawn');
        this.draw(r.spawn.at, true);
      }
      if (this.g.best > before && this.g.best >= 8)
        this.banner(t('jod.newBest', { name: t(`jod.sweet.${this.g.best}`) }));
      this.refreshHud();
      this.time.delayedCall(60, () => {
        this.animating--;
        this.checkEnd();
        if (!this.ended && this.queued !== null) {
          const d = this.queued;
          this.queued = null;
          this.doMove(d);
        }
      });
    });
  }

  private banner(text: string) {
    const { width: W } = this.scale;
    const tx = label(this, W / 2, this.by - 30, text, { size: 38, color: '#FFC93C' })
      .setDepth(700)
      .setScale(0);
    this.tweens.add({ targets: tx, scale: 1, duration: 260, ease: 'Back.Out' });
    this.tweens.add({
      targets: tx,
      alpha: 0,
      delay: 1400,
      duration: 300,
      onComplete: () => tx.destroy(),
    });
  }

  // ───────────────────────── 结束、道具

  private checkEnd() {
    const s = this.g.state;
    if (s === 'play') return;
    this.ended = true;
    this.queued = null;
    if (s === 'won') {
      this.celebrate();
      return;
    }
    if (this.race) {
      if (s === 'stuck') Sfx.play('stuck');
      this.race.finish(this.g.finalScore());
      return;
    }
    this.time.delayedCall(450, () => {
      if (s === 'stuck') Sfx.play('stuck');
      if (s === 'out' && sdkReady() && this.boxes < MAX_BOXES && canGet('extra_moves'))
        this.offerMoves();
      else if (sdkReady() && this.revives < MAX_REVIVES && canGet('revive')) this.offerRevive();
      else this.finish();
    });
  }

  private celebrate() {
    // 剩下的步数换成分数：一步一颗星飞过
    const left = Math.min(15, Math.max(0, this.g.movesLeft));
    for (let i = 0; i < left; i++) {
      this.time.delayedCall(i * 70, () => {
        const p = this.xy(Math.floor(Math.random() * this.g.cells.length));
        burst(
          this,
          p.x,
          p.y,
          'fx-star',
          5,
          { tint: [0xffc93c], speed: { min: 80, max: 200 } },
          300,
        );
        Sfx.play('star', { rate: 1 + i * 0.03, volume: 0.5 });
      });
    }
    this.time.delayedCall(left * 70 + 500, () => this.finish());
  }

  /**
   * 看广告换道具开着时：每局送 1 个甜点盒，第 11 关起步数富余收紧到 0.6 倍。
   * 机器人演算（tools/adkit.ts 3 6 0.6）：带上送的甜点盒，一次通过率 会玩 80% / 新手 75%。
   */
  private makeStage() {
    tune.pad = adsOn() && this.stageN > AD_EASY_STAGES ? AD_PAD : 1;
    return makeStage(this.stageN);
  }

  private offerMoves() {
    showRevive(this, {
      title: t('jod.outOfMoves'),
      body: t('jod.outBody', { n: BOX_MOVES }),
      item: 'extra_moves',
      onRevive: () => this.applyBox(),
      onGiveUp: () => this.finish(),
    });
  }

  private offerRevive() {
    showRevive(this, {
      title: t('jod.stuck'),
      body: t('jod.reviveBody'),
      level: this.revives + 1,
      onRevive: () => this.doRevive(),
      onGiveUp: () => this.finish(),
    });
  }

  private doRevive() {
    this.revives++;
    const cleared = this.g.revive(this.endless ? 0 : BOX_MOVES);
    for (const i of cleared) {
      const img = this.tiles[i];
      if (!img) continue;
      this.tiles[i] = null;
      burst(
        this,
        img.x,
        img.y,
        'fx-star',
        6,
        { tint: [0xfff4dc, 0xffc93c], speed: { min: 100, max: 300 } },
        400,
      );
      this.tweens.add({
        targets: img,
        scale: 0,
        angle: 90,
        duration: 260,
        delay: Math.random() * 200,
        onComplete: () => img.destroy(),
      });
    }
    this.cameras.main.flash(200, 255, 240, 200);
    this.ended = this.g.state !== 'play';
    this.refreshHud();
    if (this.ended) this.time.delayedCall(400, () => this.checkEnd());
  }

  private async buyBox() {
    if (this.boxes >= MAX_BOXES || this.ended) return;
    const r = await spend('extra_moves');
    if (r === 'ok') {
      Sfx.play('sun_spend');
      this.applyBox();
    } else if (r === 'error') toast(this, spendError('extra_moves'));
  }

  private applyBox() {
    this.boxes++;
    this.g.addMoves(BOX_MOVES);
    this.ended = this.g.state !== 'play';
    const { width: W } = this.scale;
    const box = this.add
      .image(W / 2, this.by + 200, DEF.atlas, 'box')
      .setDepth(700)
      .setScale(0);
    this.tweens.add({
      targets: box,
      scale: 1.8,
      duration: 260,
      ease: 'Back.Out',
      yoyo: true,
      hold: 300,
      onComplete: () => box.destroy(),
    });
    this.tweens.add({ targets: this.movesText, scale: 1.4, duration: 150, yoyo: true, delay: 300 });
    this.refreshHud();
  }

  private finish() {
    this.ended = true;
    const won = this.g.state === 'won';
    showResult(this, {
      gameId: DEF.gameId,
      stage: this.stageN,
      endless: this.endless,
      won,
      stars: this.g.stars(),
      score: this.g.finalScore(),
      reason:
        this.g.state === 'stuck'
          ? t('jod.stuck')
          : this.g.state === 'out'
            ? t('jod.outOfMoves')
            : undefined,
    });
  }
}
