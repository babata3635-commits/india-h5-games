import Phaser from 'phaser';
import patternsFile from '../../levels/patterns.json';
import stagesFile from '../../levels/stages.json';
import { GAME_CONFIG } from '../../game.config';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, confetti, fadeIn, floatText, goto } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { getParty } from '../../../_kit/src/party';
import { startRace, type RaceCtl } from '../../../_kit/src/race';
import { bindPause } from '../../../_kit/src/scenes';
import { payEntry, priceOf, sdkReady, spend, SunSDK } from '../../../_kit/src/sdk';
import { loadJSON, saveJSON } from '../../../_kit/src/storage';
import {
  dim,
  iconButton,
  label,
  makeButton,
  makePanel,
  popIn,
  spendButton,
  sunPill,
  toast,
} from '../../../_kit/src/ui';
import {
  Course,
  DELIVERY_EVERY_M,
  MAX_REVIVES,
  NEAR_MISS_BONUS,
  TIFFIN_BONUS,
  deliveryBonus,
  jumpParams,
  makeRng,
  stageAt,
  stageIndexAt,
  totalScore,
  type PatternsFile,
  type Spawn,
  type StagesFile,
} from '../logic/course';
import { Backdrop, PX_PER_M, layout } from '../world';

const STAGES = stagesFile as unknown as StagesFile;
const PATTERNS = (patternsFile as unknown as PatternsFile).patterns;

interface ObsDef {
  frame: string;
  scale: number;
  /**
   * 碰撞盒：以物件中心为 x=0，地面为 y=0，向上为正。
   * 故意比贴图小一圈：最慢速度（7 m/s）下跳过最宽的路障也有约 0.17 秒的起跳窗口。
   */
  hw: number;
  y0: number;
  y1: number;
  /** 贴图底边离地高度 */
  lift?: number;
  anim?: string;
}

const OBS: Record<string, ObsDef> = {
  obs_cone: { frame: 'obs_cone', scale: 1, hw: 20, y0: 0, y1: 78 },
  obs_barrier: { frame: 'obs_barrier', scale: 1, hw: 44, y0: 0, y1: 78 },
  obs_crates: { frame: 'obs_crates', scale: 0.95, hw: 40, y0: 0, y1: 96 },
  obs_puddle: { frame: 'obs_puddle', scale: 1, hw: 52, y0: 0, y1: 12, lift: -14 },
  obs_dog: { frame: 'obs_dog_0', scale: 1, hw: 46, y0: 0, y1: 60, anim: 'dog-run' },
  obs_banner: { frame: 'obs_banner', scale: 1.45, hw: 60, y0: 80, y1: 225 },
  obs_clothesline: { frame: 'obs_clothesline', scale: 1.3, hw: 80, y0: 82, y1: 215, lift: 76 },
};

interface Thing {
  kind: 'obs' | 'coin' | 'shield' | 'magnet' | 'tiffin';
  sprite: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image;
  extra?: Phaser.GameObjects.GameObject[];
  atM: number;
  yPx: number;
  def?: ObsDef;
  moveSpeed: number;
  passed: boolean;
  dead: boolean;
  pulled: boolean;
  type: string;
}

type HeroState = 'run' | 'jump' | 'slide' | 'hit';

/** 等外卖的顾客：站在第 n 个送达点（n × 250m）的家门口。 */
interface Customer {
  n: number;
  atM: number;
  who: string;
  door: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Image;
  heart?: Phaser.GameObjects.Image;
  served: boolean;
}
const CUSTOMERS = ['aunty', 'uncle', 'kid'];
/** 家门画在送达点前面：到达里程碑时主角把便当抛过去，跑过门口时顾客正在挥手 */
const DOOR_AHEAD_PX = 340;

export interface GameData {
  startShield?: boolean;
  /** 好友限时比分 */
  party?: boolean;
}

export class GameScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  private L!: ReturnType<typeof layout>;
  private course!: Course;
  private things: Thing[] = [];
  private customers: Customer[] = [];

  private hero!: Phaser.GameObjects.Sprite;
  private shadow!: Phaser.GameObjects.Ellipse;
  private bubble!: Phaser.GameObjects.Image;
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter;
  private state: HeroState = 'run';
  private heroY = 0;
  private vy = 0;
  private slideT = 0;
  private slideHeld = false;
  private buffered: { act: 'jump' | 'slide'; t: number } | null = null;
  private jump = jumpParams(STAGES.player.jumpHeightM, STAGES.player.jumpTimeS);

  private dist = 0;
  private speed = 0;
  private coins = 0;
  private bonus = 0;
  private deliveries = 0;
  private stageIdx = 0;
  private revives = 0;
  private shield = false;
  private magnetT = 0;
  private invulnT = 0;
  private running = false;
  private over = false;
  private frozen: null | 'jump' | 'slide' = null;
  private tutorial: Array<{ thing: Thing; act: 'jump' | 'slide'; key: string }> = [];
  private tutUi: Phaser.GameObjects.GameObject[] = [];

  private distText!: Phaser.GameObjects.Text;
  private coinText!: Phaser.GameObjects.Text;
  private coinIcon!: Phaser.GameObjects.Image;
  private magnetIcon!: Phaser.GameObjects.Image;
  private openPause!: () => void;
  /** 好友限时比分：同一个种子的赛道，比谁跑得分高 */
  private race: RaceCtl | null = null;
  private swipe: { x: number; y: number; t: number; done: boolean } | null = null;

  constructor() {
    super('Game');
  }

  create(data: GameData) {
    if (!data?.party) payEntry(this);
    this.L = layout(this);
    const { W, groundY, heroX } = this.L;
    fadeIn(this);
    this.backdrop = new Backdrop(this);

    this.things = [];
    this.customers = [];
    this.tutorial = [];
    this.tutUi = [];
    this.state = 'run';
    this.heroY = 0;
    this.vy = 0;
    this.dist = 0;
    this.coins = 0;
    this.bonus = 0;
    this.deliveries = 0;
    this.stageIdx = 0;
    this.revives = 0;
    this.magnetT = 0;
    this.invulnT = 0;
    this.over = false;
    this.frozen = null;
    this.buffered = null;
    this.swipe = null;
    this.speed = STAGES.stages[0]!.speed * 0.6;
    this.shield = !!data?.startShield;

    this.race = null;
    const raceSeed = data?.party ? getParty()?.raceSeed : null;
    this.course = new Course(
      STAGES.stages,
      PATTERNS,
      makeRng(raceSeed != null ? raceSeed >>> 0 : Date.now() & 0xffffffff),
      14,
    );
    if (raceSeed == null && !loadJSON<boolean>(`${GAME_CONFIG.gameId}:tutDone`, false))
      this.setupTutorial();

    this.shadow = this.add.ellipse(heroX, groundY + 2, 96, 20, 0x1d2b53, 0.22).setDepth(9);
    this.hero = this.add
      .sprite(heroX, groundY, 'runner', 'hero_run_0')
      .setOrigin(0.5, 0.92)
      .setDepth(20);
    this.hero.play('hero-run');
    this.bubble = this.add
      .image(heroX, groundY - 90, 'runner', 'fx_shield_bubble')
      .setDepth(21)
      .setAlpha(0.75)
      .setVisible(this.shield);
    this.tweens.add({
      targets: this.bubble,
      scale: { from: 1.05, to: 1.15 },
      duration: 600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    this.dust = this.add.particles(0, 0, 'fx-dust', {
      speedX: { min: -260, max: -120 },
      speedY: { min: -70, max: -10 },
      scale: { start: 0.55, end: 0 },
      alpha: { start: 0.7, end: 0 },
      lifespan: 380,
      frequency: 80,
    });
    this.dust.setDepth(15);
    this.dust.setPosition(heroX - 40, groundY - 4);

    if (raceSeed != null)
      this.race = startRace(this, {
        barY: 170,
        onStop: () => {
          this.running = false;
        },
      });
    this.buildHud();
    this.bindInput();
    this.openPause = bindPause(this, {
      home: 'Menu',
      restart: () => this.scene.start('Game', {}),
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.tweens.timeScale = 1;
      this.time.timeScale = 1;
    });

    this.running = true;
    void W;
  }

  // ───────────────────────── HUD / 输入

  private buildHud() {
    const { W } = this.L;
    this.distText = label(this, W / 2, 84, '0 m', { size: 76 }).setDepth(500);
    this.coinIcon = this.add.image(44, 70, 'ui', 'sun_coin').setScale(0.6).setDepth(500);
    this.coinText = label(this, 80, 70, '0', { size: 40 }).setOrigin(0, 0.5).setDepth(500);
    this.magnetIcon = this.add
      .image(48, 140, 'runner', 'pick_magnet')
      .setScale(0.6)
      .setDepth(500)
      .setVisible(false);
    // 好友比分不能暂停（离开键在比分条上）
    if (!this.race)
      iconButton(this, W - 64, 70, 'btn_pause', () => this.openPause(), 80).setDepth(500);
  }

  private bindInput() {
    const kb = this.input.keyboard;
    if (kb) {
      kb.on('keydown-SPACE', () => this.act('jump'));
      kb.on('keydown-UP', () => this.act('jump'));
      kb.on('keydown-W', () => this.act('jump'));
      const down = () => {
        this.slideHeld = true;
        this.act('slide');
      };
      const up = () => (this.slideHeld = false);
      kb.on('keydown-DOWN', down);
      kb.on('keydown-S', down);
      kb.on('keyup-DOWN', up);
      kb.on('keyup-S', up);
      kb.on('keydown-ESC', () => this.openPause());
      kb.on('keydown-P', () => this.openPause());
    }
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: unknown[]) => {
      if (over.length) return; // 点在按钮上
      this.swipe = { x: p.x, y: p.y, t: this.time.now, done: false };
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const s = this.swipe;
      if (!s || s.done) return;
      const dy = p.y - s.y;
      const dx = p.x - s.x;
      if (Math.abs(dy) > 22 && Math.abs(dy) > Math.abs(dx)) {
        s.done = true;
        if (dy < 0) this.act('jump');
        else {
          this.slideHeld = true;
          this.act('slide');
        }
      }
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      const s = this.swipe;
      this.swipe = null;
      this.slideHeld = false;
      if (s && !s.done) this.tapAct(p.y);
    });
  }

  /** 点按：上半屏跳，下半屏滑。 */
  private tapAct(y: number) {
    this.act(y < this.L.H * 0.6 ? 'jump' : 'slide');
  }

  private act(a: 'jump' | 'slide') {
    if (this.over || !this.running) return;
    if (this.frozen) {
      if (this.frozen !== a) return;
      this.endTutorialFreeze();
    }
    if (a === 'jump') {
      if (this.state === 'run' || this.state === 'slide') this.doJump();
      else this.buffered = { act: 'jump', t: this.time.now };
    } else {
      if (this.state === 'run') this.doSlide();
      else if (this.state === 'jump') {
        // 空中下滑：快速落地，落地后接滑铲
        this.vy = Math.min(this.vy, -this.jump.v0 * PX_PER_M * 1.1);
        this.buffered = { act: 'slide', t: this.time.now + 400 };
      }
    }
  }

  private doJump() {
    this.state = 'jump';
    this.vy = this.jump.v0 * PX_PER_M;
    this.hero.anims.stop();
    this.hero.setFrame('hero_jump').setOrigin(0.5, 0.92);
    this.hero.setScale(0.86, 1.16);
    this.tweens.add({ targets: this.hero, scaleX: 1, scaleY: 1, duration: 180, ease: 'Quad.Out' });
    this.dust.stop();
    burst(
      this,
      this.L.heroX - 10,
      this.L.groundY - 6,
      'fx-dust',
      6,
      {
        speed: { min: 60, max: 200 },
        angle: { min: 180, max: 360 },
        lifespan: 320,
        scale: { start: 0.7, end: 0 },
      },
      15,
    );
    Sfx.play('jump');
  }

  private doSlide() {
    this.state = 'slide';
    this.slideT = STAGES.player.slideTimeS;
    this.hero.anims.stop();
    this.hero.setFrame('hero_slide').setOrigin(0.45, 0.93);
    Sfx.play('slide');
  }

  private toRun() {
    this.state = 'run';
    this.heroY = 0;
    this.vy = 0;
    this.hero.setOrigin(0.5, 0.92);
    this.hero.play('hero-run');
    this.dust.start();
  }

  // ───────────────────────── 教学

  private setupTutorial() {
    const cone = this.spawn({ t: 'obs_cone', x: 0, atM: 16, pattern: 'tut', act: 'jump' });
    const banner = this.spawn({ t: 'obs_banner', x: 0, atM: 38, pattern: 'tut', act: 'slide' });
    if (cone) this.tutorial.push({ thing: cone, act: 'jump', key: 'runner.tut.jump' });
    if (banner) this.tutorial.push({ thing: banner, act: 'slide', key: 'runner.tut.slide' });
    for (let i = 0; i < 6; i++)
      this.spawn({ t: 'sun_coin', x: 0, y: 0.9, atM: 50 + i * 1.5, pattern: 'tut' });
    this.course.skipTo(66);
    this.time.delayedCall(9500, () => {
      if (!this.over && this.tutorial.length === 0) toast(this, t('runner.tut.coins'), 2200);
    });
  }

  private checkTutorial() {
    const step = this.tutorial[0];
    if (!step || this.frozen) return;
    const aheadPx = (step.thing.atM - this.dist) * PX_PER_M;
    const trigger = this.speed * PX_PER_M * (step.act === 'jump' ? 0.3 : 0.34);
    if (aheadPx > trigger) return;
    this.frozen = step.act;
    this.hero.anims.pause();
    this.dust.stop();
    const { W, H } = this.L;
    const up = step.act === 'jump';
    const tip = label(this, W / 2, H * 0.3, t(step.key), { size: 44, wrap: W - 120 }).setDepth(601);
    const plate = this.add
      .rectangle(W / 2, H * 0.3, tip.width + 60, tip.height + 36, 0x101a36, 0.8)
      .setDepth(600);
    const arrow = this.add
      .image(W / 2, H * (up ? 0.56 : 0.46), 'fx-arrow')
      .setDepth(600)
      .setFlipY(!up);
    this.tweens.add({
      targets: arrow,
      y: arrow.y + (up ? -130 : 130),
      alpha: { from: 1, to: 0.15 },
      duration: 750,
      repeat: -1,
      ease: 'Cubic.Out',
    });
    this.tutUi = [tip, plate, arrow];
  }

  private endTutorialFreeze() {
    this.frozen = null;
    this.tutUi.forEach((o) => o.destroy());
    this.tutUi = [];
    this.hero.anims.resume();
    this.tutorial.shift();
    if (this.tutorial.length === 0) saveJSON(`${GAME_CONFIG.gameId}:tutDone`, true);
  }

  // ───────────────────────── 生成

  private spawn(s: Spawn): Thing | null {
    const { groundY } = this.L;
    let thing: Thing;
    if (s.t.startsWith('obs_')) {
      const def = OBS[s.t];
      if (!def) return null;
      const sp = this.add
        .sprite(0, groundY - (def.lift ?? 0), 'runner', def.frame)
        .setOrigin(0.5, 1)
        .setScale(def.scale)
        .setDepth(s.t === 'obs_puddle' ? 8 : 18);
      if (def.anim) sp.play(def.anim);
      const extra: Phaser.GameObjects.GameObject[] = [];
      if (s.t === 'obs_clothesline') {
        // 晾衣绳两端的竹竿
        const h = (def.lift ?? 0) + sp.displayHeight - 8;
        for (const dx of [-sp.displayWidth / 2 + 4, sp.displayWidth / 2 - 4]) {
          const pole = this.add
            .rectangle(0, groundY, 10, h, 0x8a5a3c)
            .setOrigin(0.5, 1)
            .setStrokeStyle(4, 0x1d2b53)
            .setDepth(17);
          pole.setData('dx', dx);
          extra.push(pole);
        }
      }
      thing = {
        kind: 'obs',
        sprite: sp,
        extra,
        atM: s.atM,
        yPx: 0,
        def,
        moveSpeed: s.moves?.speed ?? 0,
        passed: false,
        dead: false,
        pulled: false,
        type: s.t,
      };
    } else {
      const yPx = (s.y ?? 1) * PX_PER_M;
      const map: Record<string, [Thing['kind'], string, string, number]> = {
        sun_coin: ['coin', 'ui', 'sun_coin', 0.62],
        pick_shield: ['shield', 'ui', 'shield', 0.7],
        pick_magnet: ['magnet', 'runner', 'pick_magnet', 0.9],
        pick_tiffin: ['tiffin', 'runner', 'pick_tiffin', 0.95],
      };
      const m = map[s.t];
      if (!m) return null;
      const sp = this.add
        .image(0, groundY - yPx, m[1], m[2])
        .setScale(m[3])
        .setDepth(19);
      if (m[0] !== 'coin') {
        this.tweens.add({
          targets: sp,
          scale: m[3] * 1.15,
          duration: 420,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
        });
      }
      thing = {
        kind: m[0],
        sprite: sp,
        atM: s.atM,
        yPx,
        moveSpeed: 0,
        passed: false,
        dead: false,
        pulled: false,
        type: s.t,
      };
    }
    this.things.push(thing);
    return thing;
  }

  private kill(th: Thing) {
    th.dead = true;
    th.sprite.destroy();
    th.extra?.forEach((e) => e.destroy());
  }

  // ───────────────────────── 主循环

  override update(_time: number, deltaMs: number) {
    if (!this.running) return;
    const dt = Math.min(deltaMs, 50) / 1000;
    const { W, groundY, heroX } = this.L;

    if (this.over) {
      // 撞倒后的抛物线
      if (this.state === 'hit' && (this.heroY > 0 || this.vy > 0)) {
        this.vy -= this.jump.g * PX_PER_M * dt;
        this.heroY = Math.max(0, this.heroY + this.vy * dt);
        this.hero.y = groundY - this.heroY;
      }
      return;
    }

    this.checkTutorial();
    if (this.frozen) return;

    // 速度：平滑追上当前路段的目标速度
    const stage = stageAt(STAGES.stages, this.dist);
    this.speed += (stage.speed - this.speed) * Math.min(1, dt * 1.2);
    const dM = this.speed * dt;
    this.dist += dM;
    this.backdrop.scroll(dM * PX_PER_M, deltaMs);

    const si = stageIndexAt(STAGES.stages, this.dist);
    if (si !== this.stageIdx) {
      this.stageIdx = si;
      floatText(this, W / 2, 190, t('runner.faster'), { size: 48, color: '#FFC93C', hold: 700 });
      Sfx.play('powerup', { rate: 1.2, volume: 0.5 });
    }

    // 送达里程碑
    const del = Math.floor(this.dist / DELIVERY_EVERY_M);
    if (del > this.deliveries) {
      this.deliveries = del;
      const b = deliveryBonus(del);
      this.bonus += b;
      floatText(this, W / 2, 260, t('runner.delivery', { n: del, bonus: num(b) }), {
        size: 46,
        color: '#7CFFB2',
        hold: 900,
      });
      burst(this, heroX, groundY - 120, 'fx-star', 14, { tint: [0xffc93c, 0x5bba47, 0xffffff] });
      Sfx.play('sun_gain');
      this.serveCustomer(del);
      SunSDK.reportProgress({ level: this.revives + 1, score: this.score() });
    }

    // 主角
    if (this.state === 'jump') {
      this.vy -= this.jump.g * PX_PER_M * dt;
      this.heroY += this.vy * dt;
      if (this.heroY <= 0) {
        this.toRun();
        this.hero.setScale(1.14, 0.86);
        this.tweens.add({
          targets: this.hero,
          scaleX: 1,
          scaleY: 1,
          duration: 160,
          ease: 'Back.Out',
        });
        const b = this.buffered;
        if (b && b.act === 'slide' && this.time.now < b.t) this.doSlide();
        else if (b && b.act === 'jump' && this.time.now - b.t < 140) this.doJump();
        this.buffered = null;
      }
    } else if (this.state === 'slide') {
      this.slideT -= dt;
      // 按住可以多滑一会儿（最多加 0.5 秒）
      if (this.slideT <= 0 && !(this.slideHeld && this.slideT > -0.5)) this.toRun();
    }
    this.hero.y = groundY - this.heroY;
    this.shadow.setScale(Math.max(0.45, 1 - this.heroY / 420));
    this.shadow.setVisible(this.state === 'jump');
    this.bubble.setPosition(heroX, groundY - this.heroY - (this.state === 'slide' ? 50 : 92));
    this.bubble.setVisible(this.shield);

    if (this.invulnT > 0) {
      this.invulnT -= dt;
      this.hero.setAlpha(this.invulnT > 0 && Math.floor(this.invulnT * 12) % 2 ? 0.45 : 1);
    }
    if (this.magnetT > 0) {
      this.magnetT -= dt;
      this.magnetIcon.setVisible(this.magnetT > 0);
      this.magnetIcon.setAlpha(this.magnetT < 2 && Math.floor(this.magnetT * 6) % 2 ? 0.3 : 1);
    }

    // 生成：保持屏幕右侧之外有内容
    const horizonM = this.dist + (W - heroX) / PX_PER_M + 6;
    while (this.course.cursorM < horizonM + 10) this.course.next().forEach((s) => this.spawn(s));

    this.updateThings(dt);
    this.updateCustomers();

    this.distText.setText(t('runner.distance', { meters: num(Math.floor(this.dist)) }));
    this.race?.report(this.score());
  }

  // ───────────────────────── 收件顾客

  /** 顾客素材在内容组的图集里；图集还没更新时自动跳过，只保留飘字奖励。 */
  private hasCustomerArt() {
    return this.textures.get('runner').has('cust_aunty_wait');
  }

  private updateCustomers() {
    if (!this.hasCustomerArt()) return;
    const { W, groundY, heroX } = this.L;
    const n = this.deliveries + 1;
    const atM = n * DELIVERY_EVERY_M;
    const visibleM = (W - heroX) / PX_PER_M + 5;
    if (atM - this.dist < visibleM && !this.customers.some((c) => c.n === n)) {
      const who = CUSTOMERS[(n - 1) % CUSTOMERS.length]!;
      const door = this.add
        .image(0, groundY + 2, 'runner', 'door')
        .setOrigin(0.5, 1)
        .setScale(1.25)
        .setDepth(-5);
      const sprite = this.add
        .image(0, groundY + 6, 'runner', `cust_${who}_wait`)
        .setOrigin(0.5, 1)
        .setDepth(12);
      this.tweens.add({
        targets: sprite,
        scaleY: 1.04,
        duration: 380,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
      this.customers.push({ n, atM, who, door, sprite, served: false });
    }
    for (const c of this.customers) {
      const x = heroX + (c.atM - this.dist) * PX_PER_M + DOOR_AHEAD_PX;
      c.door.x = x;
      c.sprite.x = x - 34;
      c.heart?.setX(x + 4);
      if (x < -220) {
        c.door.destroy();
        c.sprite.destroy();
        c.heart?.destroy();
      }
    }
    this.customers = this.customers.filter((c) => c.door.active);
  }

  /** 送达：便当从主角手里飞到顾客那儿，顾客开心挥手、冒爱心。 */
  private serveCustomer(n: number) {
    const c = this.customers.find((k) => k.n === n);
    if (!c || c.served) return;
    c.served = true;
    const { groundY, heroX } = this.L;
    const tiffin = this.add
      .image(heroX + 20, groundY - this.heroY - 110, 'runner', 'pick_tiffin')
      .setScale(0.7)
      .setDepth(25);
    const sx = tiffin.x;
    const sy = tiffin.y;
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 260,
      onUpdate: (tw) => {
        const k = tw.getValue() ?? 1;
        // 顾客在跟着街景移动，所以每帧瞄准它当前的位置
        const tx = c.sprite.x;
        const ty = groundY - 110;
        tiffin.setPosition(sx + (tx - sx) * k, sy + (ty - sy) * k - Math.sin(k * Math.PI) * 90);
        tiffin.setAngle(k * 300);
      },
      onComplete: () => {
        tiffin.destroy();
        if (!c.sprite.active) return;
        c.sprite.setFrame(`cust_${c.who}_happy`);
        this.tweens.add({
          targets: c.sprite,
          y: c.sprite.y - 26,
          duration: 130,
          yoyo: true,
          repeat: 1,
        });
        c.heart = this.add
          .image(c.sprite.x + 38, groundY - 215, 'runner', 'bubble_heart')
          .setDepth(26)
          .setScale(0);
        this.tweens.add({ targets: c.heart, scale: 1, duration: 200, ease: 'Back.Out' });
        this.tweens.add({
          targets: c.heart,
          y: groundY - 250,
          duration: 700,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
        });
      },
    });
  }

  private heroBox() {
    // 相对地面，向上为正
    if (this.state === 'slide') return { x0: -44, x1: 52, y0: 0, y1: 54 };
    return { x0: -26, x1: 28, y0: this.heroY + 8, y1: this.heroY + 150 };
  }

  private updateThings(dt: number) {
    const { W, groundY, heroX } = this.L;
    const hb = this.heroBox();
    const heroCy = groundY - (hb.y0 + hb.y1) / 2;

    for (const th of this.things) {
      if (th.dead) continue;
      let x = heroX + (th.atM - this.dist) * PX_PER_M;
      if (th.moveSpeed && x < W + 120) {
        th.atM += th.moveSpeed * dt;
        if (!th.pulled) {
          th.pulled = true;
          Sfx.play('bark', { volume: 0.6 });
        }
      }
      if (th.kind === 'coin' && th.pulled) {
        // 被磁铁吸过来
        const sp = th.sprite;
        sp.x += (heroX - sp.x) * Math.min(1, dt * 12);
        sp.y += (heroCy - sp.y) * Math.min(1, dt * 12);
        x = sp.x;
      } else {
        th.sprite.x = x;
        th.extra?.forEach((e) => {
          const r = e as Phaser.GameObjects.Rectangle;
          r.x = x + (r.getData('dx') as number);
        });
      }
      if (x < -260) {
        this.kill(th);
        continue;
      }
      const rel = x - heroX;

      if (th.kind === 'obs') {
        const d = th.def!;
        const overlapX = rel + d.hw > hb.x0 && rel - d.hw < hb.x1;
        const overlapY = hb.y1 > d.y0 && hb.y0 < d.y1;
        if (overlapX && overlapY && this.invulnT <= 0) {
          this.onHit(th);
          if (this.over) return;
          continue;
        }
        if (!th.passed && rel + d.hw < hb.x0) {
          th.passed = true;
          // 擦着过去：跳过时脚离障碍顶不到 34px，或滑过时刚好还在滑
          const close =
            (d.y0 === 0 && this.state === 'jump' && this.heroY - d.y1 < 34) ||
            (d.y0 > 0 && this.state === 'slide' && this.slideT < 0.12);
          if (close) {
            this.bonus += NEAR_MISS_BONUS;
            floatText(this, heroX + 60, groundY - 210, `${t('runner.close')} +${NEAR_MISS_BONUS}`, {
              size: 34,
              color: '#7FD1F2',
            });
          }
        }
      } else {
        const sp = th.sprite;
        const dy = groundY - th.yPx - heroCy;
        if (th.kind === 'coin' && this.magnetT > 0 && !th.pulled && Math.abs(rel) < 380)
          th.pulled = true;
        const reach = th.kind === 'coin' ? 58 : 76;
        const hitX = Math.abs(sp.x - heroX) < reach;
        const hitY = th.pulled
          ? Math.abs(sp.y - heroCy) < 50
          : Math.abs(dy) < (hb.y1 - hb.y0) / 2 + 44;
        if (hitX && hitY) this.collect(th);
      }
    }
    if (this.things.length > 80) this.things = this.things.filter((th) => !th.dead);
  }

  private collect(th: Thing) {
    const { x, y } = th.sprite;
    this.kill(th);
    switch (th.kind) {
      case 'coin': {
        this.coins += 1;
        this.coinText.setText(num(this.coins));
        Sfx.play('coin', { volume: 0.5, detune: Phaser.Math.Between(-80, 160) });
        burst(this, x, y, 'fx-spark', 5, { speed: { min: 60, max: 180 }, lifespan: 300 });
        this.tweens.add({ targets: this.coinIcon, scale: 0.78, duration: 70, yoyo: true });
        break;
      }
      case 'shield':
        this.shield = true;
        Sfx.play('powerup');
        floatText(this, x, y - 40, t('runner.pickup.shield'), { color: '#7FD1F2' });
        break;
      case 'magnet':
        this.magnetT = 8;
        Sfx.play('powerup', { rate: 1.15 });
        floatText(this, x, y - 40, t('runner.pickup.magnet'), { color: '#FF9F1C' });
        break;
      case 'tiffin':
        this.bonus += TIFFIN_BONUS;
        Sfx.play('sun_gain');
        floatText(this, x, y - 40, t('runner.pickup.tiffin'), { color: '#FFC93C', size: 44 });
        burst(this, x, y, 'fx-star', 16, { tint: [0xffc93c, 0xff9f1c, 0xffffff] });
        break;
    }
  }

  private score() {
    return totalScore({ meters: this.dist, coins: this.coins, bonus: this.bonus });
  }

  // ───────────────────────── 撞击 / 复活

  private onHit(th: Thing) {
    const { heroX, groundY } = this.L;
    if (this.shield) {
      // 护盾挡一次：障碍被弹飞
      this.shield = false;
      this.invulnT = 1.0;
      Sfx.play('hit', { volume: 0.5, rate: 1.4 });
      burst(this, th.sprite.x, groundY - 80, 'fx-dot', 18, {
        tint: 0x7fd1f2,
        speed: { min: 150, max: 480 },
      });
      const sp = th.sprite;
      th.dead = true;
      th.extra?.forEach((e) => e.destroy());
      this.tweens.add({
        targets: sp,
        x: sp.x + 380,
        y: sp.y - 320,
        angle: 300,
        alpha: 0,
        duration: 520,
        ease: 'Quad.Out',
        onComplete: () => sp.destroy(),
      });
      this.cameras.main.shake(120, 0.006);
      return;
    }
    this.over = true;
    this.state = 'hit';
    this.frozen = null;
    this.dust.stop();
    this.hero.anims.stop();
    this.hero.setFrame('hero_hit').setOrigin(0.5, 0.92).setAlpha(1);
    this.vy = 620;
    this.heroY = Math.max(this.heroY, 1);
    this.tweens.add({
      targets: this.hero,
      x: heroX - 46,
      angle: -14,
      duration: 420,
      ease: 'Quad.Out',
    });
    this.cameras.main.shake(260, 0.014);
    this.cameras.main.flash(120, 255, 255, 255);
    burst(this, heroX + 30, groundY - 100, 'fx-star', 12, { tint: [0xffffff, 0xffc93c] });
    Sfx.play('hit');
    vibrate([40, 30, 60]);
    this.time.delayedCall(750, () => this.afterHit());
  }

  private afterHit() {
    if (this.race) {
      this.running = false;
      this.race.finish(this.score());
      return;
    }
    if (sdkReady() && this.revives < MAX_REVIVES && this.dist > 30) this.showRevivePanel();
    else this.finish();
  }

  private showRevivePanel() {
    const { W, H } = this.L;
    const nth = this.revives + 1;
    const shade = dim(this, 0.55).setDepth(700);
    const panel = this.add.container(W / 2, H / 2).setDepth(710);
    const pill = sunPill(this, W / 2 - 120, H / 2 - 480).setDepth(710);
    panel.add(makePanel(this, 600, 640));
    panel.add(this.add.image(0, -330, 'runner', 'hero_hit').setScale(1.05));
    panel.add(label(this, 0, -190, t('gameover.reviveTitle'), { size: 58, color: '#1D2B53' }));
    panel.add(
      label(this, 0, -120, t('runner.distance', { meters: num(Math.floor(this.dist)) }), {
        size: 44,
        color: '#F2542D',
        stroke: false,
      }),
    );

    // 倒计时圆环
    const ring = this.add.graphics();
    const count = label(this, 0, -10, '5', { size: 64, color: '#1D2B53' });
    panel.add([ring, count]);
    const total = 6000;
    let left = total;
    let busy = false;
    let closed = false;
    const draw = () => {
      ring.clear();
      ring.lineStyle(12, 0xd9dee8, 1).strokeCircle(0, -10, 58);
      ring.lineStyle(12, 0xe84a7f, 1);
      ring.beginPath();
      ring.arc(0, -10, 58, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (left / total));
      ring.strokePath();
      count.setText(String(Math.max(1, Math.ceil(left / 1000))));
    };
    draw();
    const close = () => {
      closed = true;
      timer.remove();
      shade.destroy();
      panel.destroy();
      pill.destroy();
    };
    const timer = this.time.addEvent({
      delay: 50,
      loop: true,
      callback: () => {
        if (busy || closed) return;
        left -= 50;
        draw();
        if (left <= 0) {
          close();
          this.finish();
        }
      },
    });

    const reviveBtn = spendButton(
      this,
      0,
      130,
      'revive',
      nth,
      () => {
        if (busy || closed) return;
        busy = true;
        void spend('revive', nth).then((r) => {
          if (closed) return;
          busy = false;
          if (r === 'ok') {
            close();
            this.revive();
          } else {
            left = Math.max(left, 3500);
            if (r === 'error') toast(this, t('spend.error'));
          }
        });
      },
      { width: 480, height: 112 },
    );
    panel.add(reviveBtn);
    this.tweens.add({
      targets: reviveBtn,
      scale: 1.05,
      duration: 500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    panel.add(
      makeButton(
        this,
        0,
        248,
        t('gameover.noThanks'),
        () => {
          if (busy || closed) return;
          close();
          this.finish();
        },
        { width: 320, height: 76, style: 'plain' },
      ),
    );
    if (priceOf('revive', nth) === undefined) reviveBtn.setEnabled(false);
    popIn(this, panel);
  }

  private revive() {
    const { heroX, groundY } = this.L;
    this.revives += 1;
    // 安全区：清掉前方 30 米内的障碍
    const safeEnd = this.dist + STAGES.reviveSafeZoneM;
    for (const th of this.things) {
      if (!th.dead && th.kind === 'obs' && th.atM < safeEnd) {
        burst(this, th.sprite.x, groundY - 60, 'fx-dust', 6);
        this.kill(th);
      }
    }
    this.course.skipTo(safeEnd);
    this.over = false;
    this.invulnT = 2;
    this.speed *= 0.7;
    this.tweens.killTweensOf(this.hero);
    this.hero.setPosition(heroX, groundY).setAngle(0);
    this.toRun();
    Sfx.play('revive');
    floatText(this, heroX + 40, groundY - 240, t('common.revived'), { size: 52, color: '#7CFFB2' });
    burst(this, heroX, groundY - 90, 'fx-star', 20, { tint: [0xe84a7f, 0xffc93c, 0xffffff] });
    confetti(this, 40);
  }

  private finish() {
    if (!this.running) return;
    this.running = false;
    const score = this.score();
    SunSDK.gameOver({ level: this.revives + 1, score });
    goto(this, 'Result', {
      meters: Math.floor(this.dist),
      coins: this.coins,
      bonus: this.bonus,
      score,
    });
  }
}
