import Phaser from 'phaser';
import { Sfx, sfxReady, vibrate } from '../../../_kit/src/audio';
import { burst, fadeIn, floatText, FONT, INK } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { payEntry, sdkReady, spend, spendError } from '../../../_kit/src/sdk';
import { loadProgress, showResult, showRevive } from '../../../_kit/src/stageui';
import { fmtBig, mixSeed } from '../../../_kit/src/td';
import { iconButton, itemChip, label, sunPill, toast } from '../../../_kit/src/ui';
import { DT, KINDS, MAX_CHARGES, Race, type Ev, type Rider, type Vehicle } from '../logic/race';
import { makeEndless, makeStage } from '../logic/stage';
import { CURVE_DX, SEG_LEN, type SpriteKind, type Zone } from '../logic/track';
import { startRace, type RaceCtl } from '../../../_kit/src/race';
import { DEF } from '../def';

const A = DEF.atlas;
// ───────────────────────── 伪 3D 相机（单位：米）。竖屏下把相机抬高，路在屏幕上不至于太宽。
const W = 720;
const H = 1280;
const HORIZON = 470;
const CAM_H = 8.5;
const CAM_BACK = 5.2;
const DEPTH = 1;
const DRAW = 180;
/** 车辆 / 车手画得比碰撞尺寸大一点（街机惯例），车手更夸张一些，不然在手机上太小。 */
const VEH_VIS = 1.3;
const BIKE_VIS = 1.75;
const MAX_REVIVES = 2;
const MAX_SHIELDS = 2;
const MAX_NITRO_BUYS = 3;
const REVIVE_TIME = 20;

/** 路边景物：画面宽度（米）。 */
const SPRITE_W: Record<SpriteKind, number> = {
  tree: 6.5,
  palm: 5,
  bush: 2.6,
  rock: 3.2,
  cactus: 1.8,
  pole: 2.6,
  lamp: 2.4,
  sign: 4.2,
  milestone: 0.9,
  chevron: 2.4,
  billboard: 9,
  dhaba: 14,
  hut: 9,
  building: 15,
  barrier: 3,
};

interface Palette {
  grass: [number, number];
  rumble: [number, number];
  road: [number, number];
  lane: number;
  fog: number;
}
const PAL: Record<Zone, Palette> = {
  fields: {
    grass: [0x6dbb62, 0x62ad57],
    rumble: [0xe84a4a, 0xffffff],
    road: [0x5a5f73, 0x555a6d],
    lane: 0xffffff,
    fog: 0xd8f2fb,
  },
  city: {
    grass: [0x9aa0a8, 0x8f959e],
    rumble: [0x1d2b53, 0xffd23c],
    road: [0x4a4f63, 0x464b5e],
    lane: 0xffffff,
    fog: 0xf5e6c8,
  },
  coast: {
    grass: [0xf2d9a0, 0xe8cd92],
    rumble: [0xe84a4a, 0xffffff],
    road: [0x5a5f73, 0x555a6d],
    lane: 0xffffff,
    fog: 0xc9f1f5,
  },
  ghat: {
    grass: [0x4f9a52, 0x468d49],
    rumble: [0xffffff, 0x20232e],
    road: [0x60606a, 0x5a5a64],
    lane: 0xffe14d,
    fog: 0xe6f3f7,
  },
  desert: {
    grass: [0xe8b77a, 0xdcab6e],
    rumble: [0xe84a4a, 0xffffff],
    road: [0x6a6070, 0x645a6a],
    lane: 0xffffff,
    fog: 0xffe9c2,
  },
  night: {
    grass: [0x203048, 0x1b2a40],
    rumble: [0xe84a4a, 0xd0d8f0],
    road: [0x2e3348, 0x2a2f43],
    lane: 0xffe58a,
    fog: 0x3a4a9a,
  },
};

function mix(a: number, b: number, k: number) {
  const r = ((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * k;
  const g = ((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * k;
  const bl = (a & 255) + ((b & 255) - (a & 255)) * k;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
}

interface Proj {
  x: number;
  y: number;
  k: number;
  w: number;
}
interface SegView {
  n: number;
  i: number;
  p1: Proj;
  p2: Proj;
  clip: number;
  fog: number;
}

/** Sadak Rush 对局：伪 3D 公路、摩托车、车流、对手、氮气和 Sun 道具。 */
export class GameScene extends Phaser.Scene {
  private r!: Race;
  private stageN = 1;
  private endless = false;
  /** 好友限时比分：大家打同一个种子的无尽模式 */
  private party = false;
  private race: RaceCtl | null = null;
  private acc = 0;
  private ended = false;
  private frozen = false;
  private steer = 0;
  private touchSteer = 0;
  private nitroTap = false;
  private revives = 0;
  private shieldsBought = 0;
  private nitroBought = 0;

  private road!: Phaser.GameObjects.Graphics;
  private sky!: Phaser.GameObjects.TileSprite;
  private skyZone: Zone = 'fields';
  private skyX = 0;
  private pool: Phaser.GameObjects.Image[] = [];
  private used = 0;
  private bike!: Phaser.GameObjects.Image;
  private flames: Phaser.GameObjects.Image[] = [];
  private bubble!: Phaser.GameObjects.Image;
  private lines: Phaser.GameObjects.Image[] = [];
  private engine?: Phaser.Sound.BaseSound;

  private rankText!: Phaser.GameObjects.Text;
  private rankOf!: Phaser.GameObjects.Text;
  private speedText!: Phaser.GameObjects.Text;
  private infoText!: Phaser.GameObjects.Text;
  private bar!: Phaser.GameObjects.Graphics;
  private nitroBtn!: Phaser.GameObjects.Container;
  private nitroCells: Phaser.GameObjects.Rectangle[] = [];
  private shieldChip?: ReturnType<typeof itemChip>;
  private nitroChip?: ReturnType<typeof itemChip>;
  private shieldIcon!: Phaser.GameObjects.Image;
  private big!: Phaser.GameObjects.Text;

  constructor() {
    super('Game');
  }

  init(data: { stage?: number; endless?: boolean; party?: boolean }) {
    this.party = !!data.party;
    this.race = null;
    this.endless = !!data.endless || this.party;
    this.stageN = Math.max(1, Math.floor(data.stage ?? 1));
    this.acc = 0;
    this.ended = false;
    this.frozen = false;
    this.steer = 0;
    this.touchSteer = 0;
    this.nitroTap = false;
    this.revives = 0;
    this.shieldsBought = 0;
    this.nitroBought = 0;
    this.pool = [];
    this.flames = [];
    this.lines = [];
    this.nitroCells = [];
    this.skyX = 0;
  }

  create() {
    if (!this.party) payEntry(this, { level: this.stageN });
    fadeIn(this);
    if (this.party) this.race = startRace(this, { barY: 40, onStop: () => (this.ended = true) });
    const seed = this.race ? this.race.seed & 0xffffff : Date.now() & 0xffffff;
    this.r = new Race(this.endless ? makeEndless(mixSeed(seed, 23)) : makeStage(this.stageN));
    this.skyZone = this.r.track.segmentAt(this.r.player.z).zone;
    this.add.rectangle(0, 0, W, this.scale.height, PAL[this.skyZone].fog).setOrigin(0).setDepth(-3);
    this.sky = this.add
      .tileSprite(0, HORIZON + 30, W, 560, `bg_${this.skyZone}`)
      .setOrigin(0, 1)
      .setDepth(-2);
    this.road = this.add.graphics().setDepth(0);

    this.flames = [-16, 16].map((dx) =>
      this.add
        .image(W / 2 + dx, 0, A, 'flame')
        .setOrigin(0.5, 0)
        .setDepth(4000)
        .setVisible(false),
    );
    this.bike = this.add
      .image(W / 2, H - 150, A, 'bike0_s')
      .setOrigin(0.5, 0.95)
      .setDepth(4001);
    this.bubble = this.add
      .image(W / 2, H - 230, A, 'bubble')
      .setDepth(4002)
      .setVisible(false)
      .setAlpha(0.8);
    for (let i = 0; i < 10; i++)
      this.lines.push(this.add.image(0, 0, A, 'speedline').setDepth(3990).setVisible(false));

    this.buildHud();
    this.bindInput();
    this.render3d();
    if (!this.endless && this.stageN === 1)
      this.time.delayedCall(300, () => toast(this, t('sadak.tutorial'), 4200));

    // 音效在后台下载（见 _kit/audio.ts）：引擎声还没到就等它到了再响。
    // 场景对象会重复使用（下一关、重来）：上一局的引擎声已经销毁，先清掉，不然这一局不会再建新的
    this.engine = undefined;
    const startEngine = () => {
      if (this.engine || !sfxReady(this.game, 'engine')) return;
      this.engine = this.sound.add('engine', { loop: true, volume: 0.32 });
      if (Sfx.muted) return;
      try {
        this.engine.play();
      } catch {
        /* 音频未解锁时忽略 */
      }
    };
    startEngine();
    if (!this.engine) {
      const wait = this.time.addEvent({
        delay: 500,
        repeat: 40,
        callback: () => {
          startEngine();
          if (this.engine) wait.remove();
        },
      });
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.engine?.destroy();
      this.engine = undefined;
    });
    this.events.on(Phaser.Scenes.Events.PAUSE, () => this.engine?.pause());
    this.events.on(Phaser.Scenes.Events.RESUME, () => this.engine?.resume());
  }

  // ───────────────────────── HUD

  private buildHud() {
    // 好友比分：顶部一行给比分条，不能暂停、不用 Sun 道具
    if (!this.race) {
      const open = bindPause(this, {
        home: 'Menu',
        restart: () =>
          this.scene.restart(this.endless ? { endless: true } : { stage: this.stageN }),
      });
      iconButton(this, 56, 58, 'btn_pause', open, 72).setDepth(6000);
      sunPill(this, W - 236, 58);
      label(
        this,
        110,
        44,
        this.endless ? t('td.endless') : t('td.stage', { n: num(this.stageN) }),
        { size: 28, color: '#FFF4DC' },
      )
        .setOrigin(0, 0.5)
        .setDepth(6000);
    }
    // 名次（无尽模式显示剩余时间）
    this.rankText = label(this, 30, 140, '', { size: 92, color: '#FFC93C', strokeThickness: 14 })
      .setOrigin(0, 0.5)
      .setDepth(6000);
    this.rankOf = label(this, 0, 156, '', { size: 34, color: '#FFFFFF' })
      .setOrigin(0, 0.5)
      .setDepth(6000);
    this.infoText = label(this, W - 30, 124, '', { size: 26, color: '#FFFFFF' })
      .setOrigin(1, 0.5)
      .setDepth(6000);
    this.speedText = label(this, 40, this.scale.height - 70, '', {
      size: 56,
      color: '#FFFFFF',
      strokeThickness: 10,
    })
      .setOrigin(0, 0.5)
      .setDepth(6000);
    label(this, 40, this.scale.height - 118, 'km/h', { size: 24, color: '#7FD1F2' })
      .setOrigin(0, 0.5)
      .setDepth(6000);
    this.bar = this.add.graphics().setDepth(6000);
    this.shieldIcon = this.add
      .image(W - 70, 190, A, 'ic_shield')
      .setScale(0.6)
      .setDepth(6000)
      .setVisible(false);

    // 氮气按钮：右下角，三格能量
    const g = this.add.graphics();
    g.fillStyle(0x1d2b53, 0.8).fillCircle(0, 0, 70);
    g.lineStyle(6, 0x7fd1f2, 0.9).strokeCircle(0, 0, 70);
    const icon = this.add.image(0, -12, A, 'ic_nitro').setScale(0.9);
    const parts: Phaser.GameObjects.GameObject[] = [g, icon];
    for (let i = 0; i < MAX_CHARGES; i++) {
      const cell = this.add
        .rectangle(-34 + i * 34, 40, 28, 12, 0x7fd1f2)
        .setStrokeStyle(3, 0xffffff);
      this.nitroCells.push(cell);
      parts.push(cell);
    }
    this.nitroBtn = this.add
      .container(W - 100, this.scale.height - 120, parts)
      .setSize(150, 150)
      .setDepth(6000);
    this.nitroBtn.setInteractive({ useHandCursor: true });
    this.nitroBtn.on('pointerdown', () => this.tapNitro());

    if (sdkReady() && !this.race) {
      this.shieldChip = itemChip(
        this,
        70,
        260,
        'shield',
        undefined,
        () => void this.buyShield(),
        78,
      ).setDepth(6000);
      this.nitroChip = itemChip(
        this,
        70,
        370,
        'extra_moves',
        undefined,
        () => void this.buyNitro(),
        78,
      ).setDepth(6000);
    }
    this.big = this.add
      .text(W / 2, H * 0.3, '', {
        fontFamily: FONT,
        fontSize: '150px',
        fontStyle: 'bold',
        color: '#FFC93C',
        stroke: INK,
        strokeThickness: 18,
      })
      .setOrigin(0.5)
      .setDepth(6500);
  }

  private refreshHud() {
    const r = this.r;
    this.race?.report(r.score);
    if (this.endless) {
      const s = Math.ceil(r.timeLeft);
      this.rankText.setText(`${s}`).setColor(s <= 10 ? '#FF4E6A' : '#FFC93C');
      this.rankOf.setText('s');
      this.infoText.setText(
        `${(r.distance / 1000).toFixed(1)} km   ${t('common.score')}: ${fmtBig(r.score)}`,
      );
    } else {
      this.rankText.setText(`${r.rank}`).setColor(r.rank <= 3 ? '#FFC93C' : '#FF9F9F');
      this.rankOf.setText(`/ ${r.riders.length}`);
      this.infoText.setText(`${t('common.score')}: ${fmtBig(r.score)}`);
    }
    this.rankOf.setX(30 + this.rankText.width + 6);
    this.speedText.setText(`${Math.round(r.kmh)}`);
    const n = r.nitro;
    this.nitroCells.forEach((c, i) => {
      const fill = Phaser.Math.Clamp(n - i, 0, 1);
      c.setFillStyle(fill >= 1 ? 0x7fd1f2 : 0x34406a).setScale(1, fill >= 1 ? 1 : 0.6 + fill * 0.4);
    });
    this.nitroBtn.setAlpha(r.charges > 0 || r.nitroOn ? 1 : 0.6);
    this.shieldIcon.setVisible(r.shield > 0);
    this.shieldChip?.setEnabled(this.shieldsBought < MAX_SHIELDS && r.state !== 'finished');
    this.nitroChip?.setEnabled(
      this.nitroBought < MAX_NITRO_BUYS && r.nitro < MAX_CHARGES && r.state !== 'finished',
    );

    // 右边的进度条：每个车手一个点，玩家是大点
    const g = this.bar.clear();
    if (!this.endless) {
      const x = W - 24;
      const y0 = 260;
      const y1 = H - 260;
      g.fillStyle(0x1d2b53, 0.6).fillRoundedRect(x - 7, y0 - 6, 14, y1 - y0 + 12, 7);
      const fin = r.track.finishZ;
      for (const rd of [...r.riders].reverse()) {
        const p = Phaser.Math.Clamp(rd.z / fin, 0, 1);
        const col = rd.isPlayer ? 0xffc93c : rd.boss ? 0x20232e : 0xffffff;
        g.fillStyle(col, 1).fillCircle(x, y1 - (y1 - y0) * p, rd.isPlayer ? 11 : 6);
        g.lineStyle(3, 0x1d2b53, 1).strokeCircle(x, y1 - (y1 - y0) * p, rd.isPlayer ? 11 : 6);
      }
    }
  }

  // ───────────────────────── 输入：按住左半屏 / 右半屏转向，或者按下后左右拖动

  private bindInput() {
    let downX = 0;
    let dragging = false;
    let active = false;
    const sideOf = (x: number) => (x < W / 2 ? -1 : 1);
    this.input.on(
      'pointerdown',
      (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        if (over.length || this.ended) return;
        active = true;
        downX = p.x;
        dragging = false;
        this.touchSteer = sideOf(p.x);
      },
    );
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!active || !p.isDown) return;
      if (Math.abs(p.x - downX) > 26) dragging = true;
      if (dragging) this.touchSteer = Phaser.Math.Clamp((p.x - downX) / 110, -1, 1);
    });
    const up = () => {
      active = false;
      this.touchSteer = 0;
    };
    this.input.on('pointerup', up);
    this.input.on('pointerupoutside', up);
    const keys = this.input.keyboard?.addKeys('A,D,LEFT,RIGHT,SPACE,UP,W') as
      Record<string, Phaser.Input.Keyboard.Key> | undefined;
    if (keys) {
      keys.SPACE!.on('down', () => this.tapNitro());
      keys.UP!.on('down', () => this.tapNitro());
      keys.W!.on('down', () => this.tapNitro());
      this.events.on('update', () => {
        const k = +(keys.D!.isDown || keys.RIGHT!.isDown) - +(keys.A!.isDown || keys.LEFT!.isDown);
        this.steer = k !== 0 ? k : this.touchSteer;
      });
    }
  }

  private tapNitro() {
    if (this.ended || this.frozen || this.r.state !== 'race') return;
    if (this.r.charges > 0 && !this.r.nitroOn) {
      this.nitroTap = true;
      this.tweens.add({ targets: this.nitroBtn, scale: 0.88, duration: 80, yoyo: true });
    } else if (this.r.charges === 0 && sdkReady() && !this.race) void this.buyNitro();
  }

  // ───────────────────────── 每帧

  override update(_t: number, delta: number) {
    const dt = Math.min(0.1, delta / 1000);
    if (!this.input.keyboard) this.steer = this.touchSteer;
    if (!this.frozen) {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= DT && steps < 6) {
        this.acc -= DT;
        steps++;
        const evs = this.r.step({ steer: this.ended ? 0 : this.steer, nitro: this.nitroTap });
        this.nitroTap = false;
        for (const e of evs) this.onEvent(e);
      }
      if (steps >= 6) this.acc = 0;
    }
    this.render3d();
    this.refreshHud();
    // 引擎声随车速变调
    const eng = this.engine as Phaser.Sound.WebAudioSound | undefined;
    if (eng && 'setRate' in eng) eng.setRate(0.55 + (this.r.kmh / 240) * 1.25);
  }

  // ───────────────────────── 伪 3D 渲染

  private img(frame: string, depth: number) {
    let im = this.pool[this.used];
    if (!im) {
      im = this.add.image(0, 0, A, frame);
      this.pool.push(im);
    }
    this.used++;
    im.setFrame(frame)
      .setVisible(true)
      .setDepth(depth)
      .setAlpha(1)
      .setAngle(0)
      .setFlipX(false)
      .clearTint()
      .setCrop();
    return im;
  }

  private render3d() {
    const r = this.r;
    const tr = r.track;
    const pl = r.player;
    const camZ = pl.z - CAM_BACK;
    tr.ensure(pl.z + DRAW * SEG_LEN + 50);
    const base = tr.segmentAt(Math.max(0, camZ));
    const baseK = (Math.max(0, camZ) - base.i * SEG_LEN) / SEG_LEN;
    const camX = pl.x * tr.halfW;
    const camY = tr.heightAt(pl.z) + CAM_H;
    const g = this.road.clear();
    const views: SegView[] = [];
    let x = 0;
    let dx = -base.curve * CURVE_DX * baseK;
    let maxy = this.scale.height; // 长屏手机：路面和草地一直画到屏幕底
    const project = (wx: number, wy: number, wz: number): Proj => {
      const z = Math.max(0.05, wz - camZ);
      const k = (DEPTH / z) * (W / 2);
      return { x: W / 2 + k * (wx - camX), y: HORIZON - k * (wy - camY), k, w: k * tr.halfW };
    };
    const segs = tr.segments;
    for (let n = 0; n < DRAW; n++) {
      const seg = segs[base.i + n];
      if (!seg) break;
      const z1 = seg.i * SEG_LEN;
      const z2 = z1 + SEG_LEN;
      const p1 = project(x, seg.y1, z1);
      const p2 = project(x + dx, seg.y2, z2);
      x += dx;
      dx += seg.curve * CURVE_DX;
      const fog = Math.min(1, Math.pow(n / DRAW, 1.6) * 1.1);
      const v: SegView = { n, i: seg.i, p1, p2, clip: maxy, fog };
      views.push(v);
      if (z2 - camZ <= 0.1 || p2.y >= maxy || p2.y >= p1.y) continue;
      const pal = PAL[seg.zone];
      const alt = Math.floor(seg.i / 3) % 2;
      const top = p2.y;
      const bot = Math.min(p1.y, maxy);
      g.fillStyle(mix(pal.grass[alt]!, pal.fog, fog), 1).fillRect(0, top, W, bot - top + 1);
      const quad = (x1: number, w1: number, x2: number, w2: number, col: number) => {
        g.fillStyle(mix(col, pal.fog, fog), 1).fillPoints(
          [
            { x: x1 - w1, y: p1.y },
            { x: x1 + w1, y: p1.y },
            { x: x2 + w2, y: p2.y },
            { x: x2 - w2, y: p2.y },
          ],
          true,
        );
      };
      const rw1 = p1.w * 1.12;
      const rw2 = p2.w * 1.12;
      quad(p1.x, rw1, p2.x, rw2, pal.rumble[alt]!);
      quad(p1.x, p1.w, p2.x, p2.w, pal.road[alt]!);
      // 车道线：虚线
      if (alt === 0 && n > 0) {
        const lw1 = Math.max(1, p1.w * 0.035);
        const lw2 = Math.max(1, p2.w * 0.035);
        for (let l = 1; l < tr.lanes; l++) {
          const lx = tr.laneX(l) - 1 / tr.lanes;
          quad(p1.x + p1.w * lx, lw1, p2.x + p2.w * lx, lw2, pal.lane);
        }
      }
      // 终点 / 检查点地面上的白线
      const gateZ = this.gateAt(z1, z2);
      if (gateZ !== null) quad(p1.x, p1.w, p2.x, p2.w, 0xffffff);
      maxy = p2.y;
    }

    // 远景随弯道横移
    const zone = base.zone;
    if (zone !== this.skyZone) {
      this.skyZone = zone;
      this.sky.setTexture(`bg_${zone}`);
    }
    this.skyX += tr.curveAt(pl.z) * pl.speed * 0.006;
    this.sky.tilePositionX = this.skyX;
    this.sky.y =
      HORIZON + 30 + Math.max(-40, Math.min(40, (camY - CAM_H - tr.heightAt(pl.z + 300)) * 0.5));

    // 物体：从远到近
    this.used = 0;
    const byseg = new Map<number, (Vehicle | Rider)[]>();
    const put = (o: Vehicle | Rider) => {
      const i = Math.floor(o.z / SEG_LEN);
      if (i < base.i || i >= base.i + views.length) return;
      let l = byseg.get(i);
      if (!l) byseg.set(i, (l = []));
      l.push(o);
    };
    for (const v of r.traffic) put(v);
    for (const rd of r.riders) if (!rd.isPlayer) put(rd);
    for (let n = views.length - 1; n >= 1; n--) {
      const v = views[n]!;
      const seg = segs[v.i]!;
      const depth = 10 + (DRAW - n) * 20;
      if (v.p1.y <= HORIZON - 400) continue;
      const fogA = 1 - v.fog * 0.6;
      // 路边景物
      for (const s of seg.sprites) {
        const frame = this.frameOf(s.kind, seg.zone, v.i);
        const im = this.img(frame, depth);
        const wm = SPRITE_W[s.kind];
        const k = v.p1.k;
        const sx = v.p1.x + k * s.x * tr.halfW;
        const sw = wm * k;
        im.setOrigin(0.5, 0.97).setPosition(sx, v.p1.y);
        im.setDisplaySize(sw, (sw * im.height) / im.width).setAlpha(fogA);
        if (s.x < 0 && (s.kind === 'chevron' || s.kind === 'sign'))
          im.setFlipX(s.kind === 'chevron');
        this.clipImg(im, v.clip);
      }
      // 终点拱门 / 检查点
      const gz = this.gateAt(v.i * SEG_LEN, (v.i + 1) * SEG_LEN);
      if (gz !== null) {
        const im = this.img(tr.endless ? 'gate_check' : 'gate_finish', depth + 2);
        const sw = v.p1.w * 2 * 1.16 * (1008 / 928);
        im.setOrigin(0.5, 1)
          .setPosition(v.p1.x, v.p1.y + 4)
          .setDisplaySize(sw, (sw * 400) / 1008);
        this.clipImg(im, v.clip);
      }
      // 车辆和对手
      const list = byseg.get(v.i);
      if (list) {
        list.sort((a, b) => b.z - a.z);
        list.forEach((o, j) => {
          const kk = (o.z - v.i * SEG_LEN) / SEG_LEN;
          const px = v.p1.x + (v.p2.x - v.p1.x) * kk;
          const py = v.p1.y + (v.p2.y - v.p1.y) * kk;
          const k = v.p1.k + (v.p2.k - v.p1.k) * kk;
          const sx = px + k * o.x * tr.halfW;
          if ('kind' in o) this.drawVehicle(o, sx, py, k, depth + 5 + j, v.clip, fogA);
          else this.drawRider(o, sx, py, k, depth + 5 + j, v.clip, fogA);
        });
      }
    }
    for (let i = this.used; i < this.pool.length; i++) this.pool[i]!.setVisible(false);

    // 玩家：固定在屏幕下方中间，按倾斜换帧
    const lean = pl.lean;
    const f = Math.abs(lean) > 0.3 ? 'bike0_l' : 'bike0_s';
    const p0 = project(camX, tr.heightAt(pl.z), pl.z);
    const pk = p0.k;
    const bw = BIKE_VIS * KINDS.bike.w * pk * 1.6;
    this.bike
      .setFrame(f)
      .setFlipX(lean > 0.3)
      .setPosition(p0.x + (pl.crashed > 0 ? Math.sin(this.time.now / 30) * 10 : 0), p0.y);
    this.bike.setDisplaySize(bw, (bw * 200) / 150).setAngle(lean * 8);
    this.bike.setAlpha(
      pl.invuln > 0 && pl.invuln < 50 && Math.floor(this.time.now / 90) % 2 ? 0.5 : 1,
    );
    this.bubble
      .setVisible(r.shield > 0)
      .setPosition(this.bike.x, this.bike.y - this.bike.displayHeight * 0.48);
    this.bubble.setDisplaySize(this.bike.displayWidth * 1.25, this.bike.displayHeight * 1.15);
    const on = r.nitroOn;
    this.flames.forEach((fl, i) => {
      fl.setVisible(on)
        .setPosition(this.bike.x + (i ? 14 : -14), this.bike.y - 18)
        .setScale(0.8, 0.6 + Math.random() * 0.5);
    });
    // 速度线
    const fast = (r.kmh - 150) / 90;
    this.lines.forEach((ln, i) => {
      if (fast <= 0) return ln.setVisible(false);
      const a = (i / this.lines.length) * Math.PI * 2 + this.time.now / 400;
      const d = 260 + ((this.time.now * 1.5 + i * 97) % 380);
      ln.setVisible(true)
        .setPosition(W / 2 + Math.cos(a) * d, HORIZON + 140 + Math.sin(a) * d * 0.9)
        .setRotation(a + Math.PI / 2)
        .setAlpha(Math.min(0.7, fast) * (on ? 1 : 0.6));
    });
  }

  private gateAt(z1: number, z2: number) {
    const tr = this.r.track;
    if (!tr.endless) return tr.finishZ >= z1 && tr.finishZ < z2 ? tr.finishZ : null;
    for (const c of tr.checkpoints) if (c >= z1 && c < z2) return c;
    return null;
  }

  private frameOf(kind: SpriteKind, zone: Zone, i: number) {
    if (kind === 'billboard') return `s_billboard_${i % 3}`;
    if (kind === 'building')
      return zone === 'night' ? `s_building_lit_${i % 2}` : `s_building_${i % 4}`;
    if (kind === 'lamp') return zone === 'night' ? 's_lamp_lit' : 's_lamp';
    return `s_${kind}`;
  }

  /** 被前面坡顶挡住的部分裁掉。 */
  private clipImg(im: Phaser.GameObjects.Image, clip: number) {
    const bottom = im.y + im.displayHeight * (1 - im.originY);
    if (im.y - im.displayHeight * im.originY >= clip) {
      im.setVisible(false);
      return;
    }
    if (bottom > clip) {
      const visible = (clip - (im.y - im.displayHeight * im.originY)) / im.scaleY;
      im.setCrop(0, 0, im.width, Math.max(0, visible));
    }
  }

  private drawVehicle(
    v: Vehicle,
    x: number,
    y: number,
    k: number,
    depth: number,
    clip: number,
    a: number,
  ) {
    const frame = v.kind === 'car' ? `car_${v.id % 4}` : v.kind;
    const im = this.img(frame, depth);
    const w = KINDS[v.kind].w * VEH_VIS * k * 1.1;
    im.setOrigin(0.5, 0.95)
      .setPosition(x, y)
      .setDisplaySize(w, (w * im.height) / im.width)
      .setAlpha(a);
    this.clipImg(im, clip);
    if (v.blink && Math.floor(this.time.now / 250) % 2) {
      const b = this.img('blink', depth + 1);
      const s = w * 0.25;
      b.setPosition(x + (v.blink * w) / 2.4, y - im.displayHeight * 0.3).setDisplaySize(s, s);
      this.clipImg(b, clip);
    }
  }

  private drawRider(
    o: Rider,
    x: number,
    y: number,
    k: number,
    depth: number,
    clip: number,
    a: number,
  ) {
    const lean = o.lean;
    const im = this.img(`bike${o.color}_${Math.abs(lean) > 0.3 ? 'l' : 's'}`, depth);
    const w = BIKE_VIS * KINDS.bike.w * k * 1.6;
    im.setOrigin(0.5, 0.95)
      .setPosition(x + (o.crashed > 0 ? Math.sin(this.time.now / 30) * w * 0.1 : 0), y)
      .setDisplaySize(w, (w * 200) / 150)
      .setFlipX(lean > 0.3)
      .setAngle(lean * 8)
      .setAlpha(a);
    this.clipImg(im, clip);
    if (o.nitro) {
      const f = this.img('flame', depth - 1);
      f.setOrigin(0.5, 0)
        .setPosition(x, y - w * 0.15)
        .setDisplaySize(w * 0.25, w * 0.5);
    }
    // 冠军头上一个皇冠标记，近处的对手显示名字首字
    if (o.boss && k > 4) {
      const c = this.img('dot', depth + 1);
      c.setPosition(x, y - w * 1.45)
        .setDisplaySize(w * 0.18, w * 0.18)
        .setTint(0xffc93c);
    }
  }

  // ───────────────────────── 事件

  private onEvent(e: Ev) {
    const r = this.r;
    switch (e.t) {
      case 'countdown':
        Sfx.play('beep');
        this.bigText(String(e.n), '#FFFFFF');
        break;
      case 'go':
        Sfx.play('go');
        this.bigText(t('sadak.go'), '#5BBA47');
        break;
      case 'crash':
        if (e.rider === 0) {
          Sfx.play('crash');
          vibrate([50, 30, 80]);
          this.cameras.main.shake(320, 0.014);
          burst(
            this,
            this.bike.x,
            this.bike.y - 60,
            A,
            14,
            { speed: { min: 150, max: 420 } },
            4500,
            'spark',
          );
          burst(
            this,
            this.bike.x,
            this.bike.y - 20,
            A,
            6,
            { speed: { min: 40, max: 140 }, scale: { start: 1.4, end: 2.6 }, lifespan: 700 },
            4500,
            'dust',
          );
          floatText(this, W / 2, this.bike.y - 230, t('sadak.crash'), {
            size: 46,
            color: '#FF4E6A',
            depth: 6200,
          });
        } else if (Math.random() < 0.6) Sfx.play('bump', { volume: 0.4 });
        break;
      case 'shieldPop':
        Sfx.play('shield');
        this.cameras.main.flash(200, 127, 209, 242);
        floatText(this, W / 2, this.bike.y - 230, t('sadak.saved'), {
          size: 44,
          color: '#7FD1F2',
          depth: 6200,
        });
        break;
      case 'bump':
        if (e.rear === 0 || e.front === 0) {
          Sfx.play('bump');
          this.cameras.main.shake(120, 0.005);
        }
        break;
      case 'nearMiss':
        Sfx.play('whoosh', { rate: 0.9 + Math.random() * 0.3 });
        if (e.scored)
          floatText(
            this,
            W / 2 + (e.side < 0 ? -170 : 170),
            this.bike.y - 200,
            e.combo > 1 ? `${t('sadak.close')} ×${e.combo}` : t('sadak.close'),
            { size: 44, color: '#FFE14D', depth: 6200, rise: 60 },
          );
        break;
      case 'overtake':
        Sfx.play('overtake');
        if (!this.endless)
          floatText(this, W / 2, this.bike.y - 300, `P${e.rank}`, {
            size: 54,
            color: '#FFC93C',
            depth: 6200,
          });
        break;
      case 'nitroOn':
        Sfx.play('nitro');
        this.cameras.main.flash(120, 127, 209, 242);
        break;
      case 'nitroReady':
        Sfx.play('ready');
        this.tweens.add({ targets: this.nitroBtn, scale: 1.15, duration: 140, yoyo: true });
        break;
      case 'offroad':
        if (e.on) Sfx.play('skid', { volume: 0.5 });
        break;
      case 'laneChange':
        if (Math.random() < 0.3)
          Sfx.play('horn', { volume: 0.25, rate: 0.9 + Math.random() * 0.25 });
        break;
      case 'checkpoint':
        Sfx.play('check');
        this.bigText(`+${Math.round(e.bonus)}s`, '#5BBA47');
        break;
      case 'timeLow':
        Sfx.play('tick');
        break;
      case 'finished':
        this.onFinished(e.rank, e.dnf);
        break;
      case 'timeUp':
        this.onTimeUp();
        break;
      default:
        break;
    }
    if (r.state === 'finished') this.engine?.stop();
  }

  private bigText(s: string, color: string) {
    this.tweens.killTweensOf(this.big);
    this.big.setText(s).setColor(color).setScale(0.4).setAlpha(1);
    this.tweens.add({ targets: this.big, scale: 1, duration: 220, ease: 'Back.Out' });
    this.tweens.add({ targets: this.big, alpha: 0, delay: 650, duration: 250 });
  }

  // ───────────────────────── Sun 道具

  private async buy(item: 'shield' | 'extra_moves') {
    this.frozen = true;
    const res = await spend(item);
    this.frozen = false;
    this.acc = 0;
    if (res === 'ok') Sfx.play('sun_spend');
    else if (res === 'error') toast(this, spendError());
    return res === 'ok';
  }

  private async buyShield() {
    if (this.shieldsBought >= MAX_SHIELDS || this.ended || this.frozen) return;
    if (!(await this.buy('shield'))) return;
    this.shieldsBought++;
    this.r.addShield(1);
    Sfx.play('shield');
    floatText(this, W / 2, this.bike.y - 250, t('sadak.shieldOn'), {
      size: 40,
      color: '#7FD1F2',
      depth: 6200,
    });
  }

  private async buyNitro() {
    if (this.nitroBought >= MAX_NITRO_BUYS || this.ended || this.frozen) return;
    if (!(await this.buy('extra_moves'))) return;
    this.nitroBought++;
    this.r.addNitro(MAX_CHARGES);
    Sfx.play('ready');
    floatText(this, this.nitroBtn.x, this.nitroBtn.y - 100, t('sadak.nitroFull'), {
      size: 38,
      color: '#7FD1F2',
      depth: 6200,
    });
  }

  // ───────────────────────── 结束

  private onFinished(rank: number, dnf: boolean) {
    this.ended = true;
    const cleared = rank <= 3 && !dnf;
    this.bigText(
      cleared ? `${t('sadak.place', { n: rank })}` : t('sadak.finish'),
      cleared ? '#FFC93C' : '#FFFFFF',
    );
    if (cleared) Sfx.play('star');
    this.time.delayedCall(1800, () => this.finish());
  }

  private onTimeUp() {
    this.ended = true;
    this.bigText(t('sadak.timeUp'), '#FF4E6A');
    if (this.race) {
      this.race.finish(this.r.result?.score ?? this.r.score);
      return;
    }
    this.time.delayedCall(900, () => {
      if (sdkReady() && this.revives < MAX_REVIVES)
        this.onTop(() =>
          showRevive(this, {
            title: t('sadak.timeUp'),
            body: t('sadak.reviveBody', { n: REVIVE_TIME }),
            level: this.revives + 1,
            onRevive: () => {
              this.revives++;
              this.r.addTime(REVIVE_TIME);
              this.ended = false;
              this.acc = 0;
              try {
                this.engine?.play();
              } catch {
                /* 忽略 */
              }
            },
            onGiveUp: () => this.finish(),
          }),
        );
      else this.finish();
    });
  }

  private finish() {
    this.ended = true;
    const res = this.r.result;
    const won = !this.endless && !!res?.cleared;
    const score = res?.score ?? this.r.score;
    if (this.endless && score > loadProgress(DEF.gameId).best) toast(this, t('common.new_best'));
    this.onTop(() =>
      showResult(this, {
        gameId: DEF.gameId,
        stage: this.stageN,
        endless: this.endless,
        won,
        stars: won ? res!.stars : 0,
        score,
        // 记录榜比第 1 关赛道的最快用时：每关赛道不一样长，只有同一条能比
        timeMs: won && this.stageN === 1 ? Math.round(res!.time * 1000) : undefined,
        reason: won
          ? undefined
          : this.endless
            ? t('sadak.timeUp')
            : t('sadak.lost', { n: res?.rank ?? 6 }),
      }),
    );
  }

  /** 弹窗是 kit 做的（深度 800），这里的 HUD 在 6000 上下：把新加的东西整体抬到最上面。 */
  private onTop(fn: () => void) {
    const before = new Set(this.children.list);
    fn();
    for (const o of this.children.list)
      if (!before.has(o))
        (o as unknown as Phaser.GameObjects.Components.Depth).setDepth?.(
          9000 + ((o as unknown as { depth: number }).depth ?? 0),
        );
  }
}
