import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, fadeIn, floatText, FONT, INK } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { payEntry, sdkReady, spend, spendError } from '../../../_kit/src/sdk';
import { loadProgress, showResult, showRevive } from '../../../_kit/src/stageui';
import { fmtBig, mixSeed } from '../../../_kit/src/td';
import { addBackground } from '../../../_kit/src/tdui';
import { iconButton, itemChip, label, sunPill, toast } from '../../../_kit/src/ui';
import { COLS, DT, Field, ROWS, clampAngle, type Brick, type Ev } from '../logic/field';
import { makeEndless, makeStage } from '../logic/stage';
import { startRace, type RaceCtl } from '../../../_kit/src/race';
import { DEF } from '../def';

const MAX_REVIVES = 2;
const MAX_JARS = 3;
const JAR_BALLS = 5;
/** 一回合飞了这么久还没结束就自动 ×2、×3 加速。 */
const FAST_AFTER = [4, 8];

interface BrickView {
  c: Phaser.GameObjects.Container;
  img: Phaser.GameObjects.Image;
  tx?: Phaser.GameObjects.Text;
  pulse?: Phaser.Tweens.Tween;
}

/** Kancha Blast 对局：瞄准、弹珠飞行、砖墙下压、Sun 道具。 */
export class GameScene extends Phaser.Scene {
  private f!: Field;
  private stageN = 1;
  private endless = false;
  private fx0 = 0;
  private fy0 = 0;
  private cs = 94;
  private views = new Map<number, BrickView>();
  private marbles: Phaser.GameObjects.Image[] = [];
  private skin = 0;
  private sling!: Phaser.GameObjects.Image;
  private countText!: Phaser.GameObjects.Text;
  private aimG!: Phaser.GameObjects.Graphics;
  private aiming = false;
  private aimAngle = Math.PI / 2;
  private acc = 0;
  private flyTime = 0;
  private speed = 1;
  private ended = false;
  private revives = 0;
  private jars = 0;
  private rowsText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private ballsText!: Phaser.GameObjects.Text;
  private jarChip?: ReturnType<typeof itemChip>;
  private recallBtn!: Phaser.GameObjects.Container;
  private danger!: Phaser.GameObjects.Rectangle;
  private dangerOn = false;
  private unit = 1;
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
    this.views = new Map();
    this.marbles = [];
    this.ended = false;
    this.revives = 0;
    this.jars = 0;
    this.aiming = false;
    this.acc = 0;
    this.flyTime = 0;
    this.speed = 1;
    this.dangerOn = false;
  }

  create() {
    if (!this.party) payEntry(this, { level: this.stageN });
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    addBackground(this, DEF.bg);
    if (this.party) this.race = startRace(this, { onStop: () => (this.ended = true) });
    if (this.endless) {
      const seed = this.race ? this.race.seed & 0xffffff : Date.now() & 0xffffff;
      this.f = new Field(null, makeEndless(mixSeed(seed, 7)));
      this.unit = 1;
    } else {
      const st = makeStage(this.stageN);
      this.f = new Field(st);
      this.unit = st.balls * st.power;
    }
    this.skin = (this.stageN - 1) % 6;

    this.cs = Math.floor((W - 56) / COLS);
    this.fx0 = (W - this.cs * COLS) / 2;
    const room = H - 320;
    this.fy0 = 190 + Math.max(0, (room - this.cs * ROWS) * 0.4);
    const fw = this.cs * COLS;
    const fh = this.cs * ROWS;
    const g = this.add.graphics();
    g.fillStyle(0x140c22, 0.75).fillRoundedRect(this.fx0 - 10, this.fy0 - 10, fw + 20, fh + 20, 24);
    g.lineStyle(4, 0xffffff, 0.25).strokeRoundedRect(
      this.fx0 - 10,
      this.fy0 - 10,
      fw + 20,
      fh + 20,
      24,
    );
    // 发射线（砖压到这里就输）
    g.lineStyle(4, 0xff5e7e, 0.6).lineBetween(
      this.fx0,
      this.py(ROWS - 1),
      this.fx0 + fw,
      this.py(ROWS - 1),
    );
    g.fillStyle(0xff5e7e, 0.08).fillRect(this.fx0, this.py(ROWS - 1), fw, this.cs);
    this.danger = this.add
      .rectangle(W / 2, this.py(ROWS - 1) + this.cs / 2, fw, this.cs, 0xff2e4e, 0)
      .setDepth(2);

    this.aimG = this.add.graphics().setDepth(40);
    this.sling = this.add
      .image(0, 0, DEF.atlas, 'sling')
      .setScale(0.62)
      .setDepth(50)
      .setOrigin(0.5, 0.9);
    this.countText = label(this, 0, 0, '', { size: 28, color: '#FFFFFF' }).setDepth(51);
    this.placeSling();

    this.syncBricks(false);
    this.buildHud();
    this.bindInput();
    if (this.stageN === 1 && !this.endless)
      this.time.delayedCall(500, () => toast(this, t('kancha.tutorial'), 4200));
  }

  // ───────────────────────── 坐标

  private px(x: number) {
    return this.fx0 + x * this.cs;
  }
  private py(y: number) {
    return this.fy0 + y * this.cs;
  }

  private placeSling() {
    const x = this.px(this.f.launchX);
    const y = this.py(ROWS);
    this.sling.setPosition(x, y + 18);
    this.countText.setPosition(x, y + 46).setText(`×${num(this.f.ballCount)}`);
  }

  // ───────────────────────── 砖

  private colorOf(b: Brick) {
    if (this.endless) return Math.min(5, Math.floor(b.hp / 8));
    return Math.max(0, Math.min(5, Math.floor((b.hp / this.unit) * 3.2)));
  }

  private makeView(b: Brick, r: number, c: number): BrickView {
    const x = this.px(c + 0.5);
    const y = this.py(r + 0.5);
    const k = (this.cs - 4) / 96;
    if (b.kind === 'brick' || b.kind === 'bomb') {
      const img = this.add
        .image(0, 0, DEF.atlas, b.kind === 'bomb' ? 'bomb' : `brick_${this.colorOf(b)}`)
        .setScale(k);
      const tx = this.add
        .text(0, b.kind === 'bomb' ? 26 * k : 0, fmtBig(b.hp), {
          fontFamily: FONT,
          fontSize: `${b.kind === 'bomb' ? 26 : 36}px`,
          fontStyle: 'bold',
          color: '#ffffff',
          stroke: INK,
          strokeThickness: 6,
        })
        .setOrigin(0.5);
      this.fitText(tx);
      const c2 = this.add.container(x, y, [img, tx]).setDepth(10);
      return { c: c2, img, tx };
    }
    const img = this.add.image(0, 0, DEF.atlas, b.kind).setScale(k);
    const c2 = this.add.container(x, y, [img]).setDepth(9);
    const pulse = this.tweens.add({
      targets: img,
      scale: k * 1.12,
      duration: 600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    return { c: c2, img, pulse };
  }

  private fitText(tx: Phaser.GameObjects.Text) {
    tx.setScale(1);
    const max = this.cs - 18;
    if (tx.width > max) tx.setScale(max / tx.width);
  }

  /** 让画面上的砖和逻辑一致；drop=true 时整面墙往下滑一格的动画。 */
  private syncBricks(drop: boolean) {
    const alive = new Set<number>();
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const b = this.f.grid[r]![c];
        if (!b) continue;
        alive.add(b.id);
        let v = this.views.get(b.id);
        const x = this.px(c + 0.5);
        const y = this.py(r + 0.5);
        if (!v) {
          v = this.makeView(b, r, c);
          this.views.set(b.id, v);
          if (drop) {
            v.c.setY(y - this.cs).setAlpha(0);
            this.tweens.add({ targets: v.c, y, alpha: 1, duration: 260, ease: 'Quad.Out' });
          }
        } else if (v.c.y !== y || v.c.x !== x) {
          this.tweens.add({ targets: v.c, x, y, duration: 260, ease: 'Quad.Out' });
        }
      }
    for (const [id, v] of this.views) {
      if (alive.has(id)) continue;
      v.pulse?.stop();
      this.tweens.add({
        targets: v.c,
        scale: 0,
        alpha: 0,
        duration: 200,
        onComplete: () => v.c.destroy(),
      });
      this.views.delete(id);
    }
  }

  private refreshBrick(r: number, c: number) {
    const b = this.f.grid[r]?.[c];
    if (!b) return;
    const v = this.views.get(b.id);
    if (!v?.tx) return;
    v.tx.setText(fmtBig(b.hp));
    this.fitText(v.tx);
    if (b.kind === 'brick') v.img.setFrame(`brick_${this.colorOf(b)}`);
    v.img.setTintFill(0xffffff);
    this.time.delayedCall(40, () => v.img.clearTint());
  }

  // ───────────────────────── HUD

  private buildHud() {
    const { width: W, height: H } = this.scale;
    // 好友比分：顶部一行给比分条（计时、对手分数、离开），不能暂停、不用 Sun 道具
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
    const y = 138;
    this.rowsText = label(this, 30, y, '', { size: 28, color: '#FFC93C' }).setOrigin(0, 0.5);
    this.scoreText = label(this, W - 30, y, '', { size: 28, color: '#FFFFFF' }).setOrigin(1, 0.5);
    this.ballsText = label(this, W / 2, y, '', { size: 28, color: '#7FD1F2' });

    const barY = Math.min(H - 70, this.py(ROWS) + 120);
    if (sdkReady() && !this.race)
      this.jarChip = itemChip(
        this,
        86,
        barY - 20,
        'extra_moves',
        undefined,
        () => void this.buyJar(),
        84,
      );
    // 收回弹珠：飞太久时点一下立刻结束这一回合
    const rb = this.add.graphics();
    rb.fillStyle(0x1d2b53, 0.9).fillRoundedRect(-90, -34, 180, 68, 24);
    rb.lineStyle(4, 0xffffff, 0.6).strokeRoundedRect(-90, -34, 180, 68, 24);
    const rt = label(this, 0, 0, t('kancha.recall'), { size: 28, color: '#FFFFFF' });
    this.recallBtn = this.add
      .container(W - 120, barY, [rb, rt])
      .setSize(180, 68)
      .setDepth(500)
      .setVisible(false);
    this.recallBtn.setInteractive({ useHandCursor: true });
    this.recallBtn.on('pointerup', () => {
      Sfx.play('ui_click');
      this.f.recall();
    });
    this.refreshHud();
  }

  private refreshHud() {
    this.rowsText.setText(
      this.endless
        ? `${t('kancha.turn')} ${num(this.f.turn + 1)}`
        : t('kancha.rowsLeft', { n: this.f.rowsLeft() }),
    );
    this.scoreText.setText(`${t('common.score')}: ${fmtBig(this.f.score)}`);
    this.race?.report(this.f.score);
    this.ballsText.setText(
      `● ${num(this.f.ballCount)}${this.f.power > 1 ? `  ⚡${num(this.f.power)}` : ''}`,
    );
    this.countText.setText(`×${num(this.f.ballCount)}`);
    this.jarChip?.setEnabled(this.jars < MAX_JARS && this.f.state === 'aim');
    const low = this.f.lowestRow();
    const on = low >= ROWS - 3;
    if (on !== this.dangerOn) {
      this.dangerOn = on;
      this.tweens.killTweensOf(this.danger);
      if (on) {
        Sfx.play('danger');
        this.danger.setFillStyle(0xff2e4e, 0.35).setAlpha(0.2);
        this.tweens.add({ targets: this.danger, alpha: 1, duration: 450, yoyo: true, repeat: -1 });
      } else this.danger.setAlpha(0);
    }
  }

  // ───────────────────────── 瞄准

  private bindInput() {
    const angleTo = (p: Phaser.Input.Pointer) => {
      const lx = this.px(this.f.launchX);
      const ly = this.py(ROWS);
      return Math.atan2(ly - p.y, p.x - lx);
    };
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.f.state !== 'aim' || this.ended || p.y > this.py(ROWS) + 20 || p.y < this.fy0 - 40)
        return;
      this.aiming = true;
      this.aimAngle = clampAngle(angleTo(p));
      this.drawAim();
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.aiming) return;
      this.aimAngle = clampAngle(angleTo(p));
      this.drawAim();
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (!this.aiming) return;
      this.aiming = false;
      this.aimG.clear();
      // 手指拖回发射线以下 = 取消
      if (p.y > this.py(ROWS - 0.3)) return;
      this.shoot(clampAngle(angleTo(p)));
    });
  }

  private drawAim() {
    const pts = this.f.aimPath(this.aimAngle, 1);
    this.aimG.clear();
    let left = 0;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1]!;
      const [x1, y1] = pts[i]!;
      const len = Math.hypot(x1 - x0, y1 - y0);
      for (let d = left; d < len; d += 0.32) {
        const k = d / len;
        const fade = i === 1 ? 1 : 0.55;
        this.aimG
          .fillStyle(0xffffff, fade)
          .fillCircle(this.px(x0 + (x1 - x0) * k), this.py(y0 + (y1 - y0) * k), 6);
      }
      left = 0;
    }
    const [ex, ey] = pts[pts.length - 1]!;
    this.aimG.lineStyle(4, 0xffffff, 0.8).strokeCircle(this.px(ex), this.py(ey), this.cs * 0.17);
    this.sling.setAngle(90 - Phaser.Math.RadToDeg(this.aimAngle));
  }

  private shoot(a: number) {
    if (!this.f.shoot(a)) return;
    this.flyTime = 0;
    this.speed = 1;
    this.acc = 0;
    this.sling.setAngle(90 - Phaser.Math.RadToDeg(a));
    this.tweens.add({ targets: this.sling, scaleY: 0.5, duration: 70, yoyo: true });
    this.refreshHud();
  }

  // ───────────────────────── 每帧

  override update(_t: number, delta: number) {
    if (this.f.state !== 'fly') return;
    const dt = Math.min(0.1, delta / 1000);
    this.flyTime += dt;
    this.speed = 1 + FAST_AFTER.filter((s) => this.flyTime > s).length;
    this.recallBtn.setVisible(this.flyTime > 2);
    this.acc += dt * this.speed;
    let steps = 0;
    let hits = 0;
    while (this.acc >= DT && steps < 400) {
      this.acc -= DT;
      steps++;
      for (const e of this.f.step()) {
        if (e.t === 'hit') hits++;
        this.onEvent(e);
      }
      if (this.f.state !== 'fly') break;
    }
    if (hits)
      Sfx.play('hit', { rate: 0.9 + Math.random() * 0.3, volume: Math.min(1, 0.4 + hits * 0.1) });
    this.drawBalls();
    if (this.f.state === 'fly')
      this.countText.setText(`×${num(this.f.balls.filter((b) => b.live).length)}`);
  }

  private drawBalls() {
    const live = this.f.balls;
    const k = (this.cs * 0.34) / 40;
    while (this.marbles.length < live.length)
      this.marbles.push(
        this.add.image(0, 0, DEF.atlas, `marble_${this.skin}`).setScale(k).setDepth(30),
      );
    this.marbles.forEach((m, i) => {
      const b = live[i];
      if (!b || !b.live) return m.setVisible(false);
      m.setVisible(true).setPosition(this.px(b.x), this.py(b.y));
    });
  }

  private onEvent(e: Ev) {
    switch (e.t) {
      case 'hit':
        this.refreshBrick(e.r, e.c);
        break;
      case 'break': {
        const x = this.px(e.c + 0.5);
        const y = this.py(e.r + 0.5);
        Sfx.play('break', { rate: 0.9 + Math.random() * 0.25 });
        burst(
          this,
          x,
          y,
          DEF.atlas,
          8,
          {
            speed: { min: 120, max: 360 },
            rotate: { min: 0, max: 360 },
            tint: [0xffffff, 0xffc93c],
          },
          420,
          'chip',
        );
        floatText(this, x, y, '+10', { size: 26, color: '#FFC93C' });
        this.syncBricks(false);
        break;
      }
      case 'boom': {
        const x = this.px(e.c + 0.5);
        const y = this.py(e.r + 0.5);
        Sfx.play('boom');
        vibrate(40);
        const ring = this.add.image(x, y, 'fx-ring').setDepth(60).setTint(0xffc93c).setScale(0.4);
        this.tweens.add({
          targets: ring,
          scale: 3.4,
          alpha: 0,
          duration: 380,
          onComplete: () => ring.destroy(),
        });
        burst(
          this,
          x,
          y,
          'fx-star',
          18,
          { tint: [0xff5e3a, 0xffc93c, 0xffffff], speed: { min: 200, max: 520 } },
          500,
        );
        this.cameras.main.shake(180, 0.006);
        break;
      }
      case 'zap': {
        Sfx.play('zap', { volume: 0.7 });
        const horiz = e.kind === 'rowz';
        const bolt = this.add
          .image(
            horiz ? this.px(COLS / 2) : this.px(e.c + 0.5),
            horiz ? this.py(e.r + 0.5) : this.py(ROWS / 2),
            DEF.atlas,
            'bolt_h',
          )
          .setDepth(55)
          .setAngle(horiz ? 0 : 90);
        bolt.setScale((this.cs * (horiz ? COLS : ROWS)) / 128, 1.4);
        this.tweens.add({
          targets: bolt,
          alpha: 0,
          scaleY: 0.2,
          duration: 260,
          onComplete: () => bolt.destroy(),
        });
        break;
      }
      case 'plus': {
        const x = this.px(e.c + 0.5);
        const y = this.py(e.r + 0.5);
        Sfx.play('plus');
        floatText(this, x, y - 20, '+1', { size: 40, color: '#7FD1F2' });
        this.syncBricks(false);
        break;
      }
      case 'land':
        if (e.first) {
          const x = this.px(Math.max(0.5, Math.min(COLS - 0.5, e.x)));
          this.tweens.add({ targets: [this.sling], x, duration: 200, ease: 'Quad.Out' });
        }
        if (Math.random() < 0.35)
          Sfx.play('land', { rate: 0.9 + Math.random() * 0.3, volume: 0.6 });
        break;
      case 'turnEnd':
        this.endTurn();
        break;
      default:
        break;
    }
  }

  private endTurn() {
    this.marbles.forEach((m) => m.setVisible(false));
    this.recallBtn.setVisible(false);
    if (this.f.state !== 'won') Sfx.play('drop', { volume: 0.6 });
    this.syncBricks(true);
    this.time.delayedCall(10, () => {
      this.placeSling();
      this.refreshHud();
      if (this.f.state === 'won') this.win();
      else if (this.f.state === 'lost') this.lose();
    });
  }

  // ───────────────────────── 结束、道具

  private win() {
    this.ended = true;
    Sfx.play('star');
    this.cameras.main.flash(220, 255, 240, 180);
    this.time.delayedCall(600, () => this.finish());
  }

  private lose() {
    this.ended = true;
    this.cameras.main.shake(300, 0.01);
    vibrate([40, 60, 40]);
    if (this.race) {
      this.race.finish(this.f.finalScore());
      return;
    }
    this.time.delayedCall(600, () => {
      if (sdkReady() && this.revives < MAX_REVIVES)
        showRevive(this, {
          title: t('kancha.lost'),
          body: t('kancha.reviveBody'),
          level: this.revives + 1,
          onRevive: () => this.doRevive(),
          onGiveUp: () => this.finish(),
        });
      else this.finish();
    });
  }

  private doRevive() {
    this.revives++;
    const cleared = this.f.revive();
    for (const [r, c] of cleared) {
      const x = this.px(c + 0.5);
      const y = this.py(r + 0.5);
      burst(
        this,
        x,
        y,
        'fx-star',
        5,
        { tint: [0xffc93c, 0xffffff], speed: { min: 100, max: 300 } },
        400,
      );
    }
    Sfx.play('boom');
    this.cameras.main.flash(200, 255, 230, 160);
    this.syncBricks(false);
    this.ended = false;
    this.refreshHud();
  }

  private async buyJar() {
    if (this.jars >= MAX_JARS || this.f.state !== 'aim' || this.ended) return;
    const r = await spend('extra_moves');
    if (r !== 'ok') {
      if (r === 'error') toast(this, spendError());
      return;
    }
    Sfx.play('sun_spend');
    this.jars++;
    this.f.addBalls(JAR_BALLS);
    const jar = this.add
      .image(this.sling.x, this.sling.y - 120, DEF.atlas, 'jar')
      .setDepth(700)
      .setScale(0);
    this.tweens.add({
      targets: jar,
      scale: 1.5,
      duration: 260,
      ease: 'Back.Out',
      yoyo: true,
      hold: 300,
      onComplete: () => jar.destroy(),
    });
    floatText(this, this.sling.x, this.sling.y - 60, `+${JAR_BALLS}`, {
      size: 44,
      color: '#7FD1F2',
    });
    this.refreshHud();
  }

  private finish() {
    this.ended = true;
    const won = this.f.state === 'won';
    if (this.endless && this.f.score > loadProgress('kancha').best)
      toast(this, t('common.new_best'));
    showResult(this, {
      gameId: DEF.gameId,
      stage: this.stageN,
      endless: this.endless,
      won,
      stars: this.f.stars(),
      score: this.f.finalScore(),
      reason: won ? undefined : t('kancha.lost'),
    });
  }
}
