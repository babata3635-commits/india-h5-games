import Phaser from 'phaser';
import { Backdrop } from '../core/backdrop';
import { FONT, fadeIn, floatText, formatSun, goto } from '../core/fx';
import { t } from '../core/i18n';
import { getLevel, type LevelConfig } from '../core/levels';
import { SunSDK, sdkInfo } from '../core/sdk';
import { Sfx } from '../core/sfx';
import { makeButton, makePanel, popIn, type GameButton } from '../core/ui';

type State = 'ready' | 'running' | 'dead' | 'reviving' | 'complete';
type ArcadeSprite = Phaser.Types.Physics.Arcade.SpriteWithDynamicBody;

const GRAVITY = 2800;
const JUMP_V = -1050;
const JUMP2_V = -920;
const MAX_REVIVES = 3;
const REVIVE_SECONDS = 6;

/**
 * 示例玩法：无尽跑酷。演示了模板的所有要点——
 * 关卡 JSON、暂停/恢复、死亡 → SunSDK.requestSpend('revive') → 继续、上报进度。
 * 做新游戏时保留 SDK / 暂停相关的写法，替换玩法部分即可。
 */
export class GameScene extends Phaser.Scene {
  private cfg!: LevelConfig;
  private level = 1;
  private baseScore = 0;
  private state: State = 'ready';
  private speed = 0;
  private distance = 0;
  private coinsGot = 0;
  private nextSpawn = 0;
  private jumpsLeft = 2;
  private wasOnGround = true;
  private invincibleUntil = 0;
  private revivesUsed = 0;
  private sdkPaused = false;

  private backdrop!: Backdrop;
  private hero!: ArcadeSprite;
  private obstacles!: Phaser.Physics.Arcade.Group;
  private coins!: Phaser.Physics.Arcade.Group;
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;
  private scoreText!: Phaser.GameObjects.Text;
  private balanceText!: Phaser.GameObjects.Text;
  private progressBar!: Phaser.GameObjects.Graphics;
  private hint?: Phaser.GameObjects.Text;
  private cleanups: Array<() => void> = [];

  constructor() {
    super('Game');
  }

  init(data: { level?: number; score?: number }) {
    this.level = data.level ?? 1;
    this.baseScore = data.score ?? 0;
    this.cfg = getLevel(this.level);
    this.state = 'ready';
    this.speed = this.cfg.speed;
    this.distance = 0;
    this.coinsGot = 0;
    this.nextSpawn = 500;
    this.jumpsLeft = 2;
    this.wasOnGround = true;
    this.invincibleUntil = 0;
    this.revivesUsed = 0;
    this.sdkPaused = false;
    this.cleanups = [];
  }

  get score() {
    return this.baseScore + Math.floor(this.distance / 10) + this.coinsGot * 50;
  }

  create() {
    const { width: W } = this.scale;
    fadeIn(this);
    this.backdrop = new Backdrop(this, this.cfg.sky);
    const gy = this.backdrop.groundY;

    // 地面（看不见的静态碰撞体）
    const floor = this.add.zone(W / 2, gy + 50, W * 3, 100);
    this.physics.add.existing(floor, true);

    // 主角
    this.hero = this.physics.add
      .sprite(W * 0.24, gy, 'hero-run1')
      .setOrigin(0.5, 1)
      .setDepth(10);
    this.hero.body.setCircle(50, 30, 52);
    this.hero.body.setGravityY(GRAVITY);
    this.hero.play('hero-run');
    this.physics.add.collider(this.hero, floor);

    this.obstacles = this.physics.add.group({ allowGravity: false, immovable: true });
    this.coins = this.physics.add.group({ allowGravity: false });
    this.physics.add.overlap(this.hero, this.obstacles, () => this.onHit());
    this.physics.add.overlap(this.hero, this.coins, (_h, c) =>
      this.collect(c as Phaser.Physics.Arcade.Image),
    );

    // 粒子
    this.dust = this.add.particles(0, 0, 'fx-dust', {
      speedX: { min: -260, max: -120 },
      speedY: { min: -70, max: -10 },
      scale: { start: 0.55, end: 0 },
      alpha: { start: 0.7, end: 0 },
      lifespan: 380,
      frequency: 80,
    });
    this.dust.setDepth(9);
    this.sparks = this.add.particles(0, 0, 'fx-spark', {
      speed: { min: 120, max: 380 },
      scale: { start: 0.9, end: 0 },
      lifespan: 450,
      blendMode: 'ADD',
      emitting: false,
    });
    this.sparks.setDepth(20);

    this.buildHud();

    // 输入：点屏幕任意位置（按钮除外）或空格/上键跳跃
    this.input.on('pointerdown', (_p: Phaser.Input.Pointer, over: unknown[]) => {
      Sfx.unlock();
      if (over.length === 0) this.jump();
    });
    this.input.keyboard?.on('keydown-SPACE', () => this.jump());
    this.input.keyboard?.on('keydown-UP', () => this.jump());
    this.input.keyboard?.on('keydown-ESC', () => this.userPause());

    // 暂停/恢复：大厅弹窗时由 SDK 通知；切后台时自己暂停
    this.cleanups.push(
      SunSDK.onPause(() => {
        this.sdkPaused = true;
        if (this.scene.isActive()) this.scene.pause();
      }),
      SunSDK.onResume(() => {
        this.sdkPaused = false;
        if (this.scene.isPaused() && !this.scene.isActive('Pause')) this.scene.resume();
      }),
      SunSDK.onBalance((b) => this.balanceText.setText(`☀ ${formatSun(b)}`)),
    );
    const onVis = () => {
      if (document.hidden) this.userPause();
    };
    document.addEventListener('visibilitychange', onVis);
    this.cleanups.push(() => document.removeEventListener('visibilitychange', onVis));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanups.forEach((f) => f()));

    // 开场提示
    this.hint = this.add
      .text(W / 2, gy - 420, t('common.tap_to_jump'), {
        fontFamily: FONT,
        fontSize: '36px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#3a1503',
        strokeThickness: 7,
        align: 'center',
        wordWrap: { width: W * 0.8 },
      })
      .setOrigin(0.5)
      .setDepth(50);
    this.tweens.add({
      targets: this.hint,
      scale: 1.06,
      duration: 600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    this.showBanner(t('common.level', { n: this.level }));
  }

  // ---------- HUD ----------

  private buildHud() {
    const { width: W } = this.scale;
    const style = {
      fontFamily: FONT,
      fontStyle: 'bold',
      stroke: '#3a1503',
      strokeThickness: 7,
    } as const;
    this.scoreText = this.add
      .text(28, 22, '0', { ...style, fontSize: '60px', color: '#ffffff' })
      .setDepth(100);
    this.balanceText = this.add
      .text(28, 98, `☀ ${formatSun(SunSDK.getBalance())}`, {
        ...style,
        fontSize: '32px',
        color: '#ffe066',
        strokeThickness: 6,
      })
      .setDepth(100)
      .setVisible(!!sdkInfo());

    const pause = this.add
      .text(W - 24, 24, '⏸', {
        fontSize: '52px',
        backgroundColor: 'rgba(0,0,0,.35)',
        padding: { x: 14, y: 8 },
      })
      .setOrigin(1, 0)
      .setDepth(100)
      .setInteractive({ useHandCursor: true });
    pause.on('pointerup', () => this.userPause());

    const barW = Math.min(W * 0.36, 360);
    const bx = W / 2 - barW / 2;
    const track = this.add.graphics().setDepth(100);
    track.fillStyle(0x000000, 0.35).fillRoundedRect(bx - 4, 36, barW + 8, 28, 14);
    this.progressBar = this.add.graphics().setDepth(101);
    this.add
      .text(W / 2, 84, t('common.level', { n: this.level }), {
        ...style,
        fontSize: '28px',
        color: '#fff3c4',
        strokeThickness: 5,
      })
      .setOrigin(0.5, 0)
      .setDepth(100);
    this.progressBar.setData('x', bx).setData('w', barW);
  }

  private drawProgress() {
    const x = this.progressBar.getData('x') as number;
    const w = this.progressBar.getData('w') as number;
    const p = Phaser.Math.Clamp(this.distance / this.cfg.targetDistance, 0, 1);
    this.progressBar.clear();
    this.progressBar.fillStyle(0xffc21a, 1).fillRoundedRect(x, 40, Math.max(20, w * p), 20, 10);
    this.progressBar
      .fillStyle(0xffffff, 0.35)
      .fillRoundedRect(x + 4, 43, Math.max(12, w * p - 8), 6, 3);
  }

  private showBanner(text: string, color = '#fff6d6') {
    const { width: W, height: H } = this.scale;
    const b = this.add
      .text(-W, H * 0.3, text, {
        fontFamily: FONT,
        fontSize: '88px',
        fontStyle: 'bold',
        color,
        stroke: '#7a2b06',
        strokeThickness: 12,
      })
      .setOrigin(0.5)
      .setDepth(200);
    this.tweens.chain({
      targets: b,
      tweens: [
        { x: W / 2, duration: 350, ease: 'Back.Out' },
        { x: W / 2, duration: 700 },
        { x: W * 2, duration: 300, ease: 'Cubic.In' },
      ],
      onComplete: () => b.destroy(),
    });
  }

  // ---------- 玩法 ----------

  private userPause() {
    if (this.state !== 'running' && this.state !== 'ready') return;
    if (!this.scene.isActive()) return;
    this.scene.pause();
    this.scene.launch('Pause');
  }

  private jump() {
    if (this.state === 'ready') {
      this.state = 'running';
      this.hint?.destroy();
      this.hint = undefined;
    }
    if (this.state !== 'running' || this.jumpsLeft <= 0) return;
    const first = this.jumpsLeft === 2;
    this.jumpsLeft--;
    this.hero.setVelocityY(first ? JUMP_V : JUMP2_V);
    Sfx.play(first ? 'jump' : 'jump2');
    // 起跳拉伸
    this.tweens.add({
      targets: this.hero,
      scaleX: 0.82,
      scaleY: 1.2,
      duration: 90,
      yoyo: true,
      ease: 'Quad.Out',
    });
    if (first) this.dust.explode(8, this.hero.x - 10, this.backdrop.groundY - 4);
    else this.sparks.explode(10, this.hero.x, this.hero.y - 40);
  }

  private spawn() {
    const { width: W } = this.scale;
    const gy = this.backdrop.groundY;
    const kind = Phaser.Utils.Array.GetRandom(this.cfg.obstacles);
    const x = W + 120;
    let o: Phaser.Physics.Arcade.Sprite;
    let high = false;

    if (kind === 'bird') {
      high = Math.random() < 0.5;
      const y = gy - (high ? 300 : 70);
      o = this.obstacles.create(x, y, 'obstacle-bird') as Phaser.Physics.Arcade.Sprite;
      o.play('bird-fly');
      o.body!.setSize(86, 46).setOffset(20, 24);
      o.setData('extra', 90);
      this.tweens.add({
        targets: o,
        y: y - 26,
        duration: 420,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    } else if (kind === 'crate') {
      o = this.obstacles.create(x, gy + 6, 'obstacle-crate') as Phaser.Physics.Arcade.Sprite;
      o.setOrigin(0.5, 1);
      o.body!.setSize(108, 80).setOffset(16, 38);
    } else {
      o = this.obstacles.create(x, gy + 6, 'obstacle-pot') as Phaser.Physics.Arcade.Sprite;
      o.setOrigin(0.5, 1);
      o.body!.setSize(56, 116).setOffset(26, 26);
    }
    o.setDepth(8);

    const gap = Phaser.Math.Between(this.cfg.gap[0], this.cfg.gap[1]);
    this.nextSpawn = this.distance + gap;

    if (Math.random() < this.cfg.coinChance) {
      // 地面障碍：金币排成跳跃弧线；高空鸟：金币贴地（引导别跳）；低空鸟：弧线
      for (let i = 0; i < 5; i++) {
        const k = i - 2;
        const cx = x + k * 62;
        const cy = high ? gy - 60 : gy - 250 - (1 - (k * k) / 4) * 90;
        const c = this.coins.create(cx, cy, 'coin') as Phaser.Physics.Arcade.Image;
        c.body!.setCircle(26, 10, 10);
        c.setDepth(7);
        this.tweens.add({
          targets: c,
          scale: 1.12,
          duration: 380,
          yoyo: true,
          repeat: -1,
          delay: i * 70,
          ease: 'Sine.InOut',
        });
      }
    }
  }

  private collect(c: Phaser.Physics.Arcade.Image) {
    if (this.state !== 'running' || !c.active) return;
    const { x, y } = c;
    this.tweens.killTweensOf(c);
    c.destroy();
    this.coinsGot++;
    Sfx.play('coin');
    this.sparks.explode(8, x, y);
    floatText(this, x, y - 20, '+50', '#ffe066', 34);
    this.tweens.add({ targets: this.scoreText, scale: 1.18, duration: 70, yoyo: true });
  }

  private onHit() {
    if (this.state !== 'running' || this.time.now < this.invincibleUntil) return;
    this.state = 'dead';
    Sfx.play('hit');
    this.cameras.main.shake(260, 0.014);
    this.cameras.main.flash(120, 255, 240, 220);
    this.hero.anims.stop();
    this.hero.setTexture('hero-hurt');
    this.hero.setVelocity(0, -820);
    this.tweens.add({ targets: this.hero, angle: -360, duration: 700, ease: 'Cubic.Out' });
    this.sparks.explode(18, this.hero.x + 30, this.hero.y - 70);
    this.setWorldMoving(false);
    this.dust.stop();
    SunSDK.reportProgress({ level: this.level, score: this.score });

    this.time.delayedCall(800, () => {
      const canRevive =
        !!sdkInfo() &&
        this.revivesUsed < MAX_REVIVES &&
        SunSDK.getPrice('revive', this.level) !== undefined;
      if (canRevive) this.showRevivePanel();
      else this.finish();
    });
  }

  private setWorldMoving(moving: boolean) {
    const v = moving ? -this.speed : 0;
    this.obstacles.setVelocityX(v);
    this.coins.setVelocityX(v);
  }

  // ---------- 复活（阳光 SDK 接入示例） ----------

  private showRevivePanel() {
    const { width: W, height: H } = this.scale;
    const price = SunSDK.getPrice('revive', this.level) ?? 0;

    const dim = this.add
      .rectangle(0, 0, W, H, 0x12081f, 0.6)
      .setOrigin(0)
      .setDepth(500)
      .setInteractive()
      .setAlpha(0);
    this.tweens.add({ targets: dim, alpha: 1, duration: 200 });
    const panel = this.add.container(W / 2, H / 2).setDepth(501);
    panel.add(makePanel(this, 580, 640));
    panel.add(
      this.add
        .text(0, -250, t('common.revive_title'), {
          fontFamily: FONT,
          fontSize: '60px',
          fontStyle: 'bold',
          color: '#fff6d6',
        })
        .setOrigin(0.5),
    );

    // 倒计时圆环 + 主角头像
    const ring = this.add.graphics();
    const face = this.add.image(0, -100, 'hero-hurt').setScale(0.95);
    panel.add([ring, face]);
    this.tweens.add({
      targets: face,
      angle: 8,
      duration: 500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    let remaining = REVIVE_SECONDS * 1000;
    let waiting = false;
    let closed = false;
    let lastTick = REVIVE_SECONDS;
    const draw = () => {
      ring.clear();
      ring.lineStyle(14, 0x000000, 0.3).strokeCircle(0, -100, 104);
      ring.lineStyle(14, 0xffc21a, 1);
      ring.beginPath();
      ring.arc(
        0,
        -100,
        104,
        -Math.PI / 2,
        -Math.PI / 2 + (Math.PI * 2 * remaining) / (REVIVE_SECONDS * 1000),
        false,
      );
      ring.strokePath();
    };
    draw();

    const close = () => {
      closed = true;
      timer.remove();
      this.tweens.add({
        targets: [dim, panel],
        alpha: 0,
        duration: 160,
        onComplete: () => (dim.destroy(), panel.destroy()),
      });
    };

    const giveUp = () => {
      if (waiting || closed) return;
      close();
      this.finish();
    };

    const reviveBtn: GameButton = makeButton(
      this,
      0,
      100,
      `${t('common.revive')}  ☀ ${formatSun(price)}`,
      () => {
        if (waiting || closed) return;
        waiting = true;
        reviveBtn.setEnabled(false);
        // 核心：请求花 Sun。确认弹窗由大厅显示；这里只处理结果。
        void SunSDK.requestSpend('revive', { level: this.level }).then((r) => {
          if (closed) return;
          waiting = false;
          if (r.ok) {
            close();
            this.revive();
            return;
          }
          reviveBtn.setEnabled(true);
          remaining = REVIVE_SECONDS * 1000; // 给玩家重新考虑的时间
          lastTick = REVIVE_SECONDS;
          if (r.reason === 'insufficient')
            floatText(this, W / 2, H / 2 - 20, t('common.not_enough_sun'), '#ffb3b3', 44).setDepth(
              600,
            );
        });
      },
      { width: 460, height: 116, fontSize: 46 },
    );
    panel.add(reviveBtn);
    this.tweens.add({
      targets: reviveBtn,
      scaleX: 1.04,
      scaleY: 1.04,
      duration: 500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    panel.add(
      makeButton(this, 0, 232, t('common.give_up'), giveUp, {
        width: 460,
        height: 80,
        fontSize: 34,
        color: 0x5b4a82,
        textColor: '#e6dcff',
      }),
    );
    popIn(this, panel);

    const timer = this.time.addEvent({
      delay: 50,
      loop: true,
      callback: () => {
        if (waiting || closed) return;
        remaining -= 50;
        const sec = Math.ceil(remaining / 1000);
        if (sec < lastTick && sec > 0) {
          lastTick = sec;
          Sfx.play('tick');
        }
        draw();
        if (remaining <= 0) giveUp();
      },
    });
  }

  private revive() {
    this.revivesUsed++;
    Sfx.play('revive');
    const { width: W } = this.scale;
    const gy = this.backdrop.groundY;

    // 清掉面前的障碍，给玩家一段安全距离
    for (const o of this.obstacles.getChildren() as Phaser.Physics.Arcade.Sprite[]) {
      if (o.x < W * 0.9) {
        this.sparks.explode(10, o.x, o.y - 40);
        this.tweens.killTweensOf(o);
        o.destroy();
      }
    }
    this.nextSpawn = Math.max(this.nextSpawn, this.distance + 500);

    this.tweens.killTweensOf(this.hero);
    this.hero
      .setAngle(0)
      .setScale(1)
      .setPosition(W * 0.24, gy - 4)
      .setVelocity(0, 0);
    this.hero.play('hero-run');
    this.jumpsLeft = 2;
    this.invincibleUntil = this.time.now + 2500;
    this.tweens.add({
      targets: this.hero,
      alpha: 0.35,
      duration: 120,
      yoyo: true,
      repeat: 9,
      onComplete: () => this.hero.setAlpha(1),
    });

    this.cameras.main.flash(300, 255, 230, 140);
    this.add
      .particles(this.hero.x, this.hero.y - 70, 'fx-star', {
        speed: { min: 180, max: 460 },
        scale: { start: 0.7, end: 0 },
        rotate: { min: 0, max: 360 },
        tint: [0xffe066, 0xffffff, 0xff9f1c],
        lifespan: 700,
        emitting: false,
      })
      .setDepth(30)
      .explode(28);
    floatText(this, this.hero.x + 60, this.hero.y - 200, t('common.revived'), '#b8ffcf', 52);

    this.state = 'running';
    this.setWorldMoving(true);
    this.dust.start();
  }

  private finish() {
    Sfx.play('lose');
    SunSDK.gameOver({ level: this.level, score: this.score });
    goto(this, 'Result', { mode: 'over', level: this.level, score: this.score }, 400);
  }

  private completeLevel() {
    this.state = 'complete';
    const { width: W, height: H } = this.scale;
    Sfx.play('win');
    SunSDK.reportProgress({ level: this.level, score: this.score });
    this.showBanner(t('common.level_complete'), '#b8ffcf');
    this.hero.body.setAllowGravity(false);
    this.hero.setVelocity(0, 0);
    this.tweens.add({ targets: this.hero, x: W + 200, duration: 1300, ease: 'Cubic.In' });
    this.add
      .particles(W / 2, -20, 'fx-confetti', {
        x: { min: -W / 2, max: W / 2 },
        speedY: { min: 300, max: 700 },
        speedX: { min: -120, max: 120 },
        rotate: { min: 0, max: 360 },
        scale: { min: 0.8, max: 1.6 },
        tint: [0xff6b6b, 0xffd166, 0x19c2b0, 0x7d8cf0, 0xff5fa2],
        lifespan: 2200,
        quantity: 4,
        frequency: 30,
        duration: 1200,
      })
      .setDepth(300);
    this.time.delayedCall(1800, () => {
      // 过关也算一局结束：让大厅结算本局的 ticket
      SunSDK.gameOver({ level: this.level, score: this.score });
      goto(this, 'Result', { mode: 'complete', level: this.level, score: this.score }, 400);
    });
    void H;
  }

  override update(_time: number, delta: number) {
    const dt = delta / 1000;
    const gy = this.backdrop.groundY;
    const onGround = this.hero.body.blocked.down || this.hero.body.touching.down;

    if (this.state === 'ready') {
      this.backdrop.scroll(this.speed * 0.5 * dt, delta);
      this.dust.setPosition(this.hero.x - 46, gy - 6);
      return;
    }
    if (this.state === 'dead' || this.state === 'reviving') return;

    // 主角动画与落地反馈
    if (this.state === 'running') {
      if (onGround) {
        if (!this.wasOnGround) {
          this.jumpsLeft = 2;
          this.hero.play('hero-run');
          this.dust.explode(6, this.hero.x, gy - 4);
          this.tweens.add({
            targets: this.hero,
            scaleX: 1.18,
            scaleY: 0.84,
            duration: 80,
            yoyo: true,
            ease: 'Quad.Out',
          });
        }
      } else {
        this.hero.anims.stop();
        this.hero.setTexture(this.hero.body.velocity.y < 0 ? 'hero-jump' : 'hero-fall');
      }
      this.wasOnGround = onGround;
      this.dust.setPosition(this.hero.x - 46, gy - 6);
      this.dust.emitting = onGround;
    }

    const dx = this.speed * dt;
    this.backdrop.scroll(dx, delta);
    if (this.state !== 'running') return;

    this.speed += this.cfg.speedGain * dt;
    this.distance += dx;
    this.setWorldMoving(true);

    if (this.distance >= this.nextSpawn && this.distance < this.cfg.targetDistance - 700)
      this.spawn();

    for (const g of [this.obstacles, this.coins]) {
      for (const o of g.getChildren() as Phaser.Physics.Arcade.Sprite[]) {
        if (o.x < -200) {
          this.tweens.killTweensOf(o);
          o.destroy();
        }
      }
    }

    this.scoreText.setText(this.score.toLocaleString('en-US'));
    this.drawProgress();
    if (this.distance >= this.cfg.targetDistance) this.completeLevel();
  }
}
